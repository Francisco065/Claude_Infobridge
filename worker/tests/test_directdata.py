"""Testes da integração Direct Data com respostas simuladas (nenhuma chamada real).

Rodar na pasta worker:  python -m pytest tests -q
"""
import asyncio
import json
import os
import sys
import types

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if 'structlog' not in sys.modules:  # testes não dependem do structlog instalado
    try:
        import structlog  # noqa: F401
    except ImportError:
        fake = types.ModuleType('structlog')
        fake.get_logger = lambda *a, **k: types.SimpleNamespace(
            info=lambda *a, **k: None, error=lambda *a, **k: None, warning=lambda *a, **k: None)
        sys.modules['structlog'] = fake

from consultas import directdata as dd  # noqa: E402
from consultas import rotina_multas  # noqa: E402

TOKEN = 'TOKEN-DE-TESTE-123'


def rodar(c):
    return asyncio.new_event_loop().run_until_complete(c)


RADAR = {
    'metaDados': {'consultaUid': 'uid-radar', 'mensagem': 'Consulta realizada'},
    'retorno': {'placa': 'ABC1D23', 'quantidadeInfracoes': 1, 'infracoes': [{
        'dataInfracao': '10/12/2026', 'situacao': 'Em aberto', 'descricaoInfracao': 'Excesso de velocidade',
        'detalhes': {'numeroAutoInfracao': 'S012345678', 'orgaoAutuador': 'DER-SP', 'infracao': '74550',
                     'dataHora': '10/12/2026 14:32', 'municipio': 'Campinas', 'ufCometimento': 'SP',
                     'local': 'SP-330 km 98', 'descricao': 'Transitar em velocidade superior à máxima',
                     'pontos': 4, 'gravidade': 'Grave', 'valor': 'R$ 195,23'}}]},
}
PRF = {'metaDados': {'consultaUid': 'uid-prf'}, 'retorno': {'possuiInfracao': True, 'infracoes': [{
    'autoInfracao': 'T987654', 'localInfracao': 'BR-050 km 120', 'dataInfracao': '01/11/2026',
    'codigoInfracao': '5185', 'descricaoInfracao': 'Deixar de usar cinto', 'pontos': '5',
    'statusInfracao': 'Notificada', 'valorFinal': '293,47', 'dataLimiteDefesaAutuacao': '20/01/2027',
    'dataLimiteRecursoVencimentoPenalidade': None}]}}
RENAINF = {'retorno': {'placa': 'ABC1D23', 'registros': [{
    'autoInfracao': 'R1', 'dataInfracao': '05/10/2026', 'exigibilidade': 'Exigível',
    'infracao': 'Avançar sinal vermelho', 'orgaoAutuador': 'PREF CAMPINAS',
    'detalhes': {'codigoInfracao': '6050', 'horaInfracao': '08:10', 'valorInfracao': '293.47',
                 'ufOrgaoAutuador': 'SP'}}]}}


def test_url_sem_token_e_parametros():
    assert dd.montar_url('multas_radar', {'placa': 'abc-1d23'}) == \
        'https://apiv3.directd.com.br/api/ConsultaVeicularMultasRadar?Placa=ABC1D23'
    u = dd.montar_url('prf_infracoes', {'placa': 'ABC1D23', 'renavam': '123.456.789-01'})
    assert 'PLACA=ABC1D23' in u and 'RENAVAM=12345678901' in u and 'TOKEN' not in u


def test_bearer_no_header_e_token_limpo():
    visto = {}

    async def enviar(url, headers):
        visto.update(url=url, headers=headers)
        return 200, json.dumps({'metaDados': {'mensagem': f'eco {TOKEN}'}, 'retorno': {}})

    r = rodar(dd.consultar('renainf', {'placa': 'ABC1D23'}, TOKEN, enviar=enviar))
    assert visto['headers']['Authorization'] == f'Bearer {TOKEN}'
    assert TOKEN not in visto['url'] and TOKEN not in (r.mensagem or '')


def test_status_e_erro_de_rede():
    assert dd.resultado_do_status(403) == 'sem_saldo'
    assert dd.resultado_do_status(404) == 'nao_encontrado'
    assert dd.resultado_do_status(202) == 'em_processamento'

    async def cai(url, headers):
        raise TimeoutError(f'caiu {TOKEN}')

    r = rodar(dd.consultar('renainf', {'placa': 'ABC1D23'}, TOKEN, enviar=cai))
    assert r.status_http == 0 and r.resultado == 'erro' and TOKEN not in r.mensagem


def test_valor_reais():
    assert dd.valor_reais('R$ 1.234,56') == 1234.56
    assert dd.valor_reais('195.23') == 195.23
    assert dd.valor_reais('') is None


def test_normalizar_radar_prf_renainf():
    m = dd.normalizar('multas_radar', 'ABC1D23', RADAR['retorno'])[0]
    assert m['numero_auto'] == 'S012345678' and m['valor'] == 195.23 and m['pontos'] == 4
    assert m['uf'] == 'SP' and m['orgao_autuador'] == 'DER-SP'
    p = dd.normalizar('prf_infracoes', 'ABC1D23', PRF['retorno'])[0]
    assert p['orgao_autuador'] == 'PRF' and p['valor'] == 293.47 and p['limite_defesa'] == '20/01/2027'
    r = dd.normalizar('renainf', 'ABC1D23', RENAINF['retorno'])[0]
    assert r['data_infracao'] == '05/10/2026 08:10' and r['valor'] == 293.47
    assert dd.normalizar('estadual', 'ABC1D23', {'debitos': {}}) == []
    assert dd.normalizar('multas_radar', 'ABC1D23', None) == []


class BancoFalso:
    """Simula o asyncpg o bastante para a rotina."""

    def __init__(self, veiculos):
        self.veiculos = veiculos
        self.registros, self.multas = [], []

    async def fetchval(self, sql, *a):
        return True

    async def fetch(self, sql, *a):
        if 'FROM servico_consulta_cliente' in sql:
            return [{'tenant_id': 't1', 'empresa_id': 'e1', 'servicos': json.dumps([
                {'servico': 'multas_radar', 'ativo': True, 'intervaloDias': 7},
                {'servico': 'prf_infracoes', 'ativo': True, 'intervaloDias': 7},
                {'servico': 'renainf', 'ativo': False, 'intervaloDias': 30}])}]
        return self.veiculos

    async def execute(self, sql, *a):
        (self.registros if 'consulta_registro' in sql else self.multas).append(a)


VEICULOS = [{'veiculo_id': 'v1', 'placa': 'ABC1D23', 'renavam': '12345678901'},
            {'veiculo_id': 'v2', 'placa': 'XYZ9876', 'renavam': None}]


def test_rotina_dry_nao_chama():
    async def nao_pode(url, headers):
        raise AssertionError('dry não pode chamar a Direct Data')

    db = BancoFalso(VEICULOS)
    res = rodar(rotina_multas.rodar(db, TOKEN, dry=True, enviar=nao_pode))
    # Radar: 2 veículos; PRF: 1 (o outro não tem RENAVAM); Renainf desligado.
    assert res['consultas'] == 3 and res['pulados_sem_renavam'] == 1
    assert res['custo_estimado'] == 1.08 and not db.registros


def test_rotina_grava_registro_e_multas():
    async def enviar(url, headers):
        if 'MultasRadar' in url:
            return (200, json.dumps(RADAR)) if 'ABC1D23' in url else (404, '{}')
        return 200, json.dumps(PRF)

    db = BancoFalso(VEICULOS)
    res = rodar(rotina_multas.rodar(db, TOKEN, enviar=enviar))
    assert res['consultas'] == 3 and len(db.registros) == 3
    assert res['por_resultado'] == {'ok': 2, 'nao_encontrado': 1}
    assert len(db.multas) == 2
    finalidades = {r[5] for r in db.registros}
    assert finalidades == {rotina_multas.FINALIDADE}
    assert all(TOKEN not in str(r) for r in db.registros + db.multas)


def test_rotina_para_sem_saldo_e_no_limite():
    chamadas = []

    async def sem_saldo(url, headers):
        chamadas.append(url)
        return 403, '{}'

    db = BancoFalso(VEICULOS)
    res = rodar(rotina_multas.rodar(db, TOKEN, enviar=sem_saldo))
    assert res['parou_por'] == 'sem_saldo' and len(chamadas) == 1
    assert db.registros[0][9] == 0  # recusa por falta de saldo não conta custo

    res = rodar(rotina_multas.rodar(BancoFalso(VEICULOS), TOKEN, dry=True, limite=1))
    assert res['consultas'] == 1 and res['parou_no_limite']
