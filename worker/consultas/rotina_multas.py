"""
consultas/rotina_multas.py — Rotina de multas da frota pela Direct Data.

Para cada cliente com serviços ligados (tabela servico_consulta_cliente,
criada pela API), consulta cada veículo ativo cujo último resultado válido
(ok ou não encontrado) daquele serviço tem mais de `intervaloDias`.

Grava:
  - consulta_registro: uma linha por consulta (finalidade, data, custo).
    É o registro de repasse; o resultado bruto não é guardado.
  - multas: infrações normalizadas, uma por auto e fonte (upsert).

Proteções contra gasto:
  - Só roda com DIRECTDATA_ROTINA_ATIVA=true (o loop confere antes).
  - No máximo DIRECTDATA_LIMITE_POR_CICLO consultas por ciclo (padrão 200).
  - Um veículo que teve tentativa nas últimas 20 h não é consultado de novo
    no mesmo serviço (evita repetir em erro ou em processamento, que a Direct
    Data também pode cobrar). Sem saldo e token recusado não contam.
  - Dentro do intervalo do serviço (7 dias no semanal), um veículo com
    resultado válido não é consultado de novo; com erro, no máximo 3
    tentativas cobráveis no intervalo.
  - dry=True só conta o que seria consultado, sem chamar a Direct Data.
"""
from __future__ import annotations

import os
from typing import Any

import structlog

from consultas import directdata as dd

log = structlog.get_logger(__name__)

FINALIDADE = 'Rotina de multas da frota do cliente'

# Recusas antes de consultar: não são cobradas e não travam o veículo (com saldo
# ou token corrigido, a próxima rodada consulta de novo).
SEM_CUSTO = ('sem_saldo', 'nao_autenticado')

_SQL_PENDENTES = """
    SELECT v.id::text AS veiculo_id, v.placa, v.renavam
      FROM veiculos v
     WHERE v.tenant_id = $1::uuid AND v.empresa_id = $2::uuid
       AND v.ativo = true AND v.placa IS NOT NULL AND v.placa <> ''
       AND NOT EXISTS (
             SELECT 1 FROM consulta_registro r
              WHERE r.tenant_id = v.tenant_id AND r.servico = $3 AND r.origem = 'rotina'
                AND r.chave = regexp_replace(upper(v.placa), '[^A-Z0-9]', '', 'g')
                AND (   (r.resultado IN ('ok', 'nao_encontrado')
                         AND r.criado_em > NOW() - make_interval(days => $4::int))
                     OR (r.criado_em > NOW() - interval '20 hours'
                         AND r.resultado NOT IN ('sem_saldo', 'nao_autenticado'))))
       -- No máximo 3 tentativas cobráveis por veículo e serviço dentro do
       -- intervalo (erro ou em processamento também podem ser cobrados).
       AND (SELECT COUNT(*) FROM consulta_registro r
             WHERE r.tenant_id = v.tenant_id AND r.servico = $3 AND r.origem = 'rotina'
               AND r.chave = regexp_replace(upper(v.placa), '[^A-Z0-9]', '', 'g')
               AND r.resultado NOT IN ('sem_saldo', 'nao_autenticado')
               AND r.criado_em > NOW() - make_interval(days => $4::int)) < 3
     ORDER BY v.placa
"""

_SQL_REGISTRO = """
    INSERT INTO consulta_registro (
        tenant_id, empresa_id, fornecedor, servico, origem, chave, veiculo_id,
        finalidade, status_http, resultado, consulta_uid, custo, mensagem
    ) VALUES ($1::uuid, $2::uuid, 'directdata', $3, 'rotina', $4, $5::uuid,
              $6, $7, $8, $9, $10::float8, $11)
"""

_SQL_MULTA = """
    INSERT INTO multas (
        tenant_id, empresa_id, veiculo_id, placa, fonte, numero_auto,
        orgao_autuador, codigo_infracao, descricao, data_infracao, local,
        municipio, uf, pontos, gravidade, valor, situacao, limite_defesa,
        limite_recurso, visto_em
    ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, $9, $10, $11,
              $12, $13, $14, $15, $16::float8, $17, $18, $19, NOW())
    ON CONFLICT (tenant_id, fonte, numero_auto) DO UPDATE SET
        situacao       = EXCLUDED.situacao,
        valor          = COALESCE(EXCLUDED.valor, multas.valor),
        pontos         = COALESCE(EXCLUDED.pontos, multas.pontos),
        limite_defesa  = COALESCE(EXCLUDED.limite_defesa, multas.limite_defesa),
        limite_recurso = COALESCE(EXCLUDED.limite_recurso, multas.limite_recurso),
        visto_em       = NOW(),
        atualizado_em  = NOW()
"""


async def tabelas_prontas(db) -> bool:
    """A API cria as tabelas (synchronize). Até ela subir com a versão nova, pula."""
    r = await db.fetchval(
        "SELECT to_regclass('servico_consulta_cliente') IS NOT NULL "
        "AND to_regclass('consulta_registro') IS NOT NULL "
        "AND to_regclass('multas') IS NOT NULL "
        "AND EXISTS (SELECT 1 FROM information_schema.columns "
        "            WHERE table_name = 'veiculos' AND column_name = 'renavam')")
    return bool(r)


def _servicos_ativos(cfg_servicos: Any) -> list[tuple[str, int]]:
    if isinstance(cfg_servicos, str):
        import json
        cfg_servicos = json.loads(cfg_servicos)
    saida = []
    for s in cfg_servicos or []:
        nome = s.get('servico')
        if s.get('ativo') and nome in dd.SERVICOS:
            saida.append((nome, max(1, int(s.get('intervaloDias') or 7))))
    return saida


async def rodar(db, token: str, dry: bool = False, limite: int | None = None,
                enviar: dd.Enviar | None = None) -> dict:
    limite = limite if limite is not None else int(os.getenv('DIRECTDATA_LIMITE_POR_CICLO', '200'))
    resumo: dict = {'consultas': 0, 'multas_gravadas': 0, 'pulados_sem_renavam': 0,
                    'custo_estimado': 0.0, 'por_resultado': {}, 'parou_no_limite': False,
                    'dry': dry}
    if not await tabelas_prontas(db):
        resumo['aviso'] = 'tabelas de consulta ainda não existem (API sem a versão nova)'
        return resumo

    configs = await db.fetch(
        # Conta de demonstração (dados fictícios) nunca entra: não gera consulta nem custo.
        """SELECT s.tenant_id::text, s.empresa_id::text, s.servicos
             FROM servico_consulta_cliente s
             JOIN tenants t ON t.id = s.tenant_id
            WHERE t.demonstracao IS NOT TRUE""")
    for cfg in configs:
        for servico, intervalo in _servicos_ativos(cfg['servicos']):
            preco = dd.SERVICOS[servico]['preco']
            veiculos = await db.fetch(_SQL_PENDENTES, cfg['tenant_id'], cfg['empresa_id'],
                                      servico, intervalo)
            for v in veiculos:
                if dd.SERVICOS[servico]['exige_renavam'] and len(dd.so_digitos(v['renavam'])) != 11:
                    resumo['pulados_sem_renavam'] += 1
                    continue
                if resumo['consultas'] >= limite:
                    resumo['parou_no_limite'] = True
                    return resumo
                resumo['consultas'] += 1
                if dry:
                    resumo['custo_estimado'] = round(resumo['custo_estimado'] + preco, 2)
                    continue
                dados = {'placa': v['placa'], 'renavam': v['renavam']}
                r = await dd.consultar(servico, dados, token, enviar=enviar)
                resumo['por_resultado'][r.resultado] = resumo['por_resultado'].get(r.resultado, 0) + 1
                # sem_saldo, token recusado e falha de rede não chegam a ser cobrados
                custo = 0 if r.resultado in SEM_CUSTO or r.status_http == 0 else preco
                resumo['custo_estimado'] = round(resumo['custo_estimado'] + custo, 2)
                await db.execute(
                    _SQL_REGISTRO, cfg['tenant_id'], cfg['empresa_id'], servico,
                    dd.so_alfanumerico(v['placa']), v['veiculo_id'], FINALIDADE,
                    r.status_http, r.resultado, r.consulta_uid, custo, r.mensagem)
                if r.resultado == 'ok':
                    for m in dd.normalizar(servico, v['placa'], r.retorno):
                        await db.execute(
                            _SQL_MULTA, cfg['tenant_id'], cfg['empresa_id'], v['veiculo_id'],
                            m['placa'], m['fonte'], m['numero_auto'], m['orgao_autuador'],
                            m['codigo_infracao'], m['descricao'], m['data_infracao'], m['local'],
                            m['municipio'], m['uf'], m['pontos'], m['gravidade'], m['valor'],
                            m['situacao'], m['limite_defesa'], m['limite_recurso'])
                        resumo['multas_gravadas'] += 1
                if r.resultado in ('sem_saldo', 'nao_autenticado'):
                    # Sem saldo ou token errado: parar tudo, nada adiante vai passar.
                    log.error('multas.parou', motivo=r.resultado)
                    resumo['parou_por'] = r.resultado
                    return resumo
    return resumo
