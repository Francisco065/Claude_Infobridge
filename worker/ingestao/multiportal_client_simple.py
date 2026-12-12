"""
Cliente HTTP para a Multiportal sem dependência de Redis.
Token é cacheado em memória dentro da instância.
"""
from __future__ import annotations

import time
import httpx
import structlog

log = structlog.get_logger(__name__)


class MultiportalClientSimple:
    def __init__(self, base_url: str, username: str, password: str, appid: int) -> None:
        self._base_url   = base_url.rstrip('/')
        self._username   = username
        self._password   = password
        self._appid      = appid
        self._token: str | None = None
        self._token_exp: float  = 0
        # Diagnóstico da última resposta de _post (status HTTP e tamanho em bytes)
        self.ultimo_status: int | None = None
        self.ultimo_bytes: int | None  = None
        self._http = httpx.AsyncClient(
            timeout=httpx.Timeout(30.0, connect=10.0),
            headers={'Content-Type': 'application/json'},
        )

    async def _get_token(self) -> str:
        if self._token and time.time() < self._token_exp:
            return self._token

        resp = await self._http.post(
            f'{self._base_url}/seguranca/logon',
            json={
                'username':   self._username,
                'password':   self._password,
                'appid':      self._appid,
                'token':      None,
                'expiration': None,
            },
        )
        resp.raise_for_status()
        obj = resp.json()['object']
        self._token = obj['token']
        exp_ms = obj.get('expiration')
        self._token_exp = (exp_ms / 1000 - 60) if exp_ms else (time.time() + 3540)
        log.info('multiportal.token_obtido')
        return self._token

    async def _post(self, path: str, body: dict | None = None,
                    headers_extra: dict | None = None) -> dict:
        token = await self._get_token()
        headers = {'Content-Type': 'application/json', 'token': token}
        if headers_extra:
            headers.update(headers_extra)
        resp = await self._http.post(
            f'{self._base_url}{path}', json=body or {}, headers=headers,
        )
        if resp.status_code == 401:
            self._token = None  # força renovação
            token = await self._get_token()
            headers['token'] = token
            resp = await self._http.post(
                f'{self._base_url}{path}', json=body or {}, headers=headers,
            )
        resp.raise_for_status()
        self.ultimo_status = resp.status_code
        self.ultimo_bytes  = len(resp.content)
        return resp.json()

    async def dados_novos(self) -> list[dict]:
        """Fila de posições novas. Quando não há posição nova, a Multiportal
        devolve `object` nulo: tratamos isso como lista vazia (zero posições),
        não como erro."""
        data = await self._post('/integracao/dados_novos')
        veiculos = (data or {}).get('object') or []
        if not veiculos:
            log.info('multiportal.dados_novos_vazio',
                     status=self.ultimo_status, bytes=self.ultimo_bytes,
                     object_nulo=(data or {}).get('object') is None)
        return veiculos

    async def veiculos(self) -> list[dict]:
        """Frota cadastrada na Multiportal (traz o id usado em posicoes_veiculo)."""
        data = await self._post('/veiculos')
        return data.get('object', []) or []

    async def posicoes_veiculo(self, id_multiportal: int,
                               inicio_ms: int, fim_ms: int) -> list[dict]:
        """Histórico de posições de UM veículo num intervalo fechado.

        Diferente de /integracao/dados_novos — que é uma fila consumida na
        leitura e só entrega o que ainda não foi lido — este endpoint aceita
        intervalo de datas e pode ser reconsultado. É o que permite recuperar
        períodos em que a ingestão esteve parada.

        As datas vão em CABEÇALHO (não no corpo), em epoch MILISSEGUNDOS —
        mesma unidade de `dataEquipamento` nas posições.
        """
        data = await self._post(
            '/posicoes/veiculo',
            {'id': id_multiportal},
            {'dataInicial': str(int(inicio_ms)), 'dataFinal': str(int(fim_ms))},
        )
        return data.get('object', []) or []

    async def close(self) -> None:
        await self._http.aclose()
