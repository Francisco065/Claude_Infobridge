"""Execução única: reingere 15 a 17/12/2026 depois da correção da altitude.

Roda o mesmo _backfill() do endpoint /jobs/backfill (idempotente, ON CONFLICT
DO NOTHING) e mostra quantas leituras existiam antes e depois no período.
Serviço temporário: apagar depois de rodar.
"""
import asyncio
import json
import os
import sys
from datetime import date

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import asyncpg  # noqa: E402
import main     # noqa: E402

DE, ATE = date(2026, 12, 15), date(2026, 12, 17)
SQL_CONTAR = """
    SELECT tenant_id::text AS tenant_id, count(*) AS n
    FROM   leitura_telemetria
    WHERE  ts >= '2026-12-15 00:00-03' AND ts < '2026-12-18 00:00-03'
    GROUP  BY tenant_id
"""


async def contar() -> dict:
    db = await asyncpg.connect(main.cfg.database_url)
    try:
        return {r['tenant_id']: r['n'] for r in await db.fetch(SQL_CONTAR)}
    finally:
        await db.close()


async def rodar() -> None:
    antes = await contar()
    resumo = await main._backfill(DE, ATE)
    depois = await contar()
    print('BACKFILL_RESULTADO ' + json.dumps({
        'antes': antes, 'depois': depois,
        'posicoes_recebidas': resumo['posicoes_recebidas'],
        'leituras_enviadas': resumo['leituras_gravadas'],
        'meses_recalculados': resumo.get('meses_recalculados'),
        'veiculos_com_erro': [v for v in resumo['veiculos'] if 'erro' in v],
    }, default=str), flush=True)


if __name__ == '__main__':
    asyncio.run(rodar())
