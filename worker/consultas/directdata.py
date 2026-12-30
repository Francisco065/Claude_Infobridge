"""
consultas/directdata.py — Cliente das APIs de multas da Direct Data (apiv3)
e normalização das infrações para a tabela `multas`.

Regras:
  - Token SEMPRE no header Authorization: Bearer, nunca na URL (?TOKEN= é
    legado e fica gravado em log de proxy).
  - O token nunca entra em log, mensagem gravada ou retorno.
  - Cada chamada real desconta do saldo pré-pago: quem decide se pode chamar
    é a rotina (DIRECTDATA_ROTINA_ATIVA).

Parâmetros conferidos na central de ajuda da Direct Data em 30/12/2026:
Radar (Placa, Renavam), PRF (PLACA, RENAVAM, TIPO), Renainf (PLACA),
Estadual (PLACA, CHASSI). O mesmo catálogo existe na API, em
api/src/modules/consultas/directdata.client.ts: mantenha os dois iguais.
"""
from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass
from typing import Any, Awaitable, Callable
from urllib.parse import urlencode

BASE_URL = 'https://apiv3.directd.com.br'


def so_alfanumerico(v: Any) -> str:
    return re.sub(r'[^A-Z0-9]', '', str(v or '').upper())


def so_digitos(v: Any) -> str:
    return re.sub(r'\D', '', str(v or ''))


def _params_prf(d: dict) -> dict:
    p = {'PLACA': so_alfanumerico(d.get('placa')), 'RENAVAM': so_digitos(d.get('renavam'))}
    # TIPO é obrigatório segundo a central de ajuda, mas os valores aceitos não
    # estão documentados. Configurável até a Direct Data responder.
    tipo = os.getenv('DIRECTDATA_PRF_TIPO')
    if tipo:
        p['TIPO'] = tipo
    return p


# servico -> (caminho, preço de tabela em 30/12/2026, montagem dos parâmetros, exige renavam)
SERVICOS: dict[str, dict] = {
    'multas_radar': {
        'caminho': '/api/ConsultaVeicularMultasRadar', 'preco': 0.36, 'exige_renavam': False,
        'params': lambda d: {'Placa': so_alfanumerico(d.get('placa')),
                             **({'Renavam': so_digitos(d['renavam'])} if d.get('renavam') else {})},
    },
    'prf_infracoes': {
        'caminho': '/api/PRFInfracoes', 'preco': 0.36, 'exige_renavam': True,
        'params': _params_prf,
    },
    'renainf': {
        'caminho': '/api/ConsultaVeicularRenainf', 'preco': 2.10, 'exige_renavam': False,
        'params': lambda d: {'PLACA': so_alfanumerico(d.get('placa'))},
    },
    'estadual': {
        'caminho': '/api/ConsultaVeicularEstadual', 'preco': 1.90, 'exige_renavam': False,
        'params': lambda d: {'PLACA': so_alfanumerico(d.get('placa'))},
    },
}


def montar_url(servico: str, dados: dict, base: str = BASE_URL) -> str:
    s = SERVICOS[servico]
    return f"{base}{s['caminho']}?{urlencode(s['params'](dados))}"


def resultado_do_status(status: int) -> str:
    if status == 200:
        return 'ok'
    if status in (201, 202):
        return 'em_processamento'
    return {401: 'nao_autenticado', 403: 'sem_saldo', 404: 'nao_encontrado',
            503: 'manutencao'}.get(status, 'erro')


def limpar(msg: Any, token: str) -> str | None:
    if msg is None:
        return None
    m = str(msg)
    if token:
        m = m.replace(token, '***')
    return m[:500]


@dataclass
class Resposta:
    status_http: int
    resultado: str
    consulta_uid: str | None
    mensagem: str | None
    retorno: Any


# Função que faz o GET: (url, headers) -> (status, texto). Injetável nos testes.
Enviar = Callable[[str, dict], Awaitable[tuple[int, str]]]


async def _enviar_httpx(url: str, headers: dict) -> tuple[int, str]:
    import httpx  # importado aqui para os testes não dependerem dele
    async with httpx.AsyncClient(timeout=60) as c:
        r = await c.get(url, headers=headers)
        return r.status_code, r.text


async def consultar(servico: str, dados: dict, token: str,
                    enviar: Enviar | None = None) -> Resposta:
    """Faz UMA consulta. Falhas da Direct Data voltam como Resposta, não exceção."""
    if not token:
        raise RuntimeError('DIRECTDATA_TOKEN não configurado')
    url = montar_url(servico, dados)
    headers = {'Authorization': f'Bearer {token}', 'Accept': 'application/json'}
    try:
        status, texto = await (enviar or _enviar_httpx)(url, headers)
    except Exception as e:  # rede, timeout
        return Resposta(0, 'erro', None, limpar(f'{type(e).__name__}: {e}', token), None)
    try:
        corpo = json.loads(texto) if texto else None
    except ValueError:
        corpo = None
    corpo = corpo if isinstance(corpo, dict) else {}
    meta = corpo.get('metaDados') or corpo.get('MetaDados') or {}
    return Resposta(
        status_http=status,
        resultado=resultado_do_status(status),
        consulta_uid=meta.get('consultaUid') or meta.get('ConsultaUid'),
        mensagem=limpar(meta.get('mensagem') or meta.get('Mensagem'), token),
        retorno=corpo.get('retorno') or corpo.get('Retorno'),
    )


# ── Normalização ──────────────────────────────────────────────

def valor_reais(v: Any) -> float | None:
    """'R$ 1.234,56' -> 1234.56; '195.23' -> 195.23; vazio -> None."""
    if v is None or v == '':
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = re.sub(r'[^\d,.\-]', '', str(v))
    if not s:
        return None
    if ',' in s:
        s = s.replace('.', '').replace(',', '.')
    try:
        return round(float(s), 2)
    except ValueError:
        return None


def inteiro(v: Any) -> int | None:
    d = so_digitos(v)
    return int(d) if d else None


def _txt(v: Any, n: int) -> str | None:
    if v is None:
        return None
    s = str(v).strip()
    return s[:n] if s else None


def _multa(placa: str, fonte: str, numero: Any, **campos) -> dict | None:
    numero = _txt(numero, 40)
    if not numero:
        return None
    return {
        'placa': so_alfanumerico(placa)[:10], 'fonte': fonte, 'numero_auto': numero,
        'orgao_autuador': _txt(campos.get('orgao'), 200),
        'codigo_infracao': _txt(campos.get('codigo'), 20),
        'descricao': _txt(campos.get('descricao'), 2000),
        'data_infracao': _txt(campos.get('data'), 40),
        'local': _txt(campos.get('local'), 2000),
        'municipio': _txt(campos.get('municipio'), 120),
        'uf': _txt(campos.get('uf'), 2),
        'pontos': inteiro(campos.get('pontos')),
        'gravidade': _txt(campos.get('gravidade'), 30),
        'valor': valor_reais(campos.get('valor')),
        'situacao': _txt(campos.get('situacao'), 80),
        'limite_defesa': _txt(campos.get('limite_defesa'), 20),
        'limite_recurso': _txt(campos.get('limite_recurso'), 20),
    }


def normalizar(servico: str, placa: str, retorno: Any) -> list[dict]:
    """Lista de multas no formato da tabela `multas`. Estadual não traz
    infrações uma a uma (só totais de débito), então volta vazio."""
    if not isinstance(retorno, dict):
        return []
    saida: list[dict | None] = []
    if servico == 'multas_radar':
        for i in retorno.get('infracoes') or []:
            d = i.get('detalhes') or {}
            saida.append(_multa(
                placa, servico, d.get('numeroAutoInfracao') or d.get('codigoRenainf'),
                orgao=d.get('orgaoAutuador'), codigo=d.get('infracao'),
                descricao=d.get('descricao') or i.get('descricaoInfracao'),
                data=d.get('dataHora') or i.get('dataInfracao'), local=d.get('local'),
                municipio=d.get('municipio'), uf=d.get('ufCometimento') or d.get('uf'),
                pontos=d.get('pontos'), gravidade=d.get('gravidade'), valor=d.get('valor'),
                situacao=i.get('situacao')))
    elif servico == 'prf_infracoes':
        for i in retorno.get('infracoes') or []:
            saida.append(_multa(
                placa, servico, i.get('autoInfracao'),
                orgao='PRF', codigo=i.get('codigoInfracao'), descricao=i.get('descricaoInfracao'),
                data=i.get('dataInfracao'), local=i.get('localInfracao'), pontos=i.get('pontos'),
                valor=i.get('valorFinal') or i.get('valorDevido') or i.get('valorMulta'),
                situacao=i.get('statusInfracao') or i.get('faseAutuacao'),
                limite_defesa=i.get('dataLimiteDefesaAutuacao'),
                limite_recurso=i.get('dataLimiteRecursoVencimentoPenalidade')))
    elif servico == 'renainf':
        for i in retorno.get('registros') or []:
            d = i.get('detalhes') or {}
            data = ' '.join(x for x in (d.get('dataInfracao') or i.get('dataInfracao'),
                                        d.get('horaInfracao')) if x)
            saida.append(_multa(
                placa, servico, i.get('autoInfracao') or d.get('numeroAutoInfracao'),
                orgao=i.get('orgaoAutuador') or d.get('orgaoAutuador'),
                codigo=d.get('codigoInfracao'), descricao=i.get('infracao'), data=data,
                local=d.get('localInfracao'), uf=d.get('ufOrgaoAutuador'),
                valor=d.get('valorInfracao'), situacao=i.get('exigibilidade')))
    return [m for m in saida if m]
