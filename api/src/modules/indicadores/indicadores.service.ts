import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository }              from '@nestjs/typeorm';
import { Repository }                    from 'typeorm';
import { IndicadorPeriodo }              from '../../database/entities/indicador-periodo.entity';
import { RespostaPaginadaDto }           from '../../common/dto/paginacao.dto';
import { FiltroIndicadorDto, RankingFiltroDto } from './indicadores.dto';

// Mesma regra de pontuação do worker (worker/config.py: peso_pontos_*).
const PONTOS_PERFORMANCE = 600;
const PONTOS_KM = 400;
const round2 = (n: number) => Math.round(n * 100) / 100;

@Injectable()
export class IndicadoresService {
  constructor(
    @InjectRepository(IndicadorPeriodo)
    private readonly repo: Repository<IndicadorPeriodo>,
  ) {}


  // ── Listar com filtros ────────────────────────────────────

  async listar(tenantId: string, filtro: FiltroIndicadorDto, empresaId?: string) {
    const paginacao = { pagina: filtro.pagina ?? 1, limite: filtro.limite ?? 20, skip: filtro.skip };

    const qb = this.repo
      .createQueryBuilder('i')
      .leftJoinAndSelect('i.motorista', 'm')
      .leftJoinAndSelect('i.veiculo', 'v')
      .where('i.tenant_id = :tenantId', { tenantId })
      .orderBy('i.periodoInicio', 'DESC');

    if (empresaId) qb.andWhere('m.empresa_id = :empresaId', { empresaId });
    if (filtro.motoristaId) qb.andWhere('i.motorista_id = :motoristaId', { motoristaId: filtro.motoristaId });
    if (filtro.veiculoId)   qb.andWhere('i.veiculo_id = :veiculoId', { veiculoId: filtro.veiculoId });
    if (filtro.tipoPeriodo) qb.andWhere('i.tipo_periodo = :tp', { tp: filtro.tipoPeriodo });
    if (filtro.dataInicio)  qb.andWhere('i.periodo_inicio >= :di', { di: filtro.dataInicio });
    if (filtro.dataFim)     qb.andWhere('i.periodo_fim <= :df', { df: filtro.dataFim });

    const [dados, total] = await qb.skip(paginacao.skip).take(paginacao.limite).getManyAndCount();
    return RespostaPaginadaDto.de(dados, total, paginacao as any);
  }

  // ── Detalhe de um indicador ───────────────────────────────

  async buscarPorId(tenantId: string, id: string, empresaId?: string) {
    const qb = this.repo
      .createQueryBuilder('i')
      .leftJoinAndSelect('i.motorista', 'm')
      .leftJoinAndSelect('i.veiculo', 'v')
      .where('i.id = :id AND i.tenant_id = :tenantId', { id, tenantId });

    if (empresaId) qb.andWhere('m.empresa_id = :empresaId', { empresaId });

    const indicador = await qb.getOne();
    if (!indicador) throw new NotFoundException(`Indicador ${id} não encontrado`);
    return indicador;
  }

  // ── Histórico de um motorista ─────────────────────────────

  async historicoPorMotorista(tenantId: string, motoristaId: string, filtro: FiltroIndicadorDto, empresaId?: string) {
    const paginacao = { pagina: filtro.pagina ?? 1, limite: filtro.limite ?? 20, skip: filtro.skip };

    const qb = this.repo
      .createQueryBuilder('i')
      .leftJoinAndSelect('i.veiculo', 'v')
      .where('i.tenant_id = :tenantId AND i.motorista_id = :motoristaId', { tenantId, motoristaId })
      .orderBy('i.periodoInicio', 'DESC');

    if (empresaId) {
      qb.innerJoin('i.motorista', 'm').andWhere('m.empresa_id = :empresaId', { empresaId });
    }

    if (filtro.tipoPeriodo) qb.andWhere('i.tipo_periodo = :tp', { tp: filtro.tipoPeriodo });
    if (filtro.dataInicio)  qb.andWhere('i.periodo_inicio >= :di', { di: filtro.dataInicio });
    if (filtro.dataFim)     qb.andWhere('i.periodo_fim <= :df', { df: filtro.dataFim });

    const [dados, total] = await qb.skip(paginacao.skip).take(paginacao.limite).getManyAndCount();
    return RespostaPaginadaDto.de(dados, total, paginacao as any);
  }

  // ── Ranking de motoristas por nota ───────────────────────

  async ranking(tenantId: string, filtro: RankingFiltroDto, empresaId?: string) {
    const qb = this.repo
      .createQueryBuilder('i')
      .select([
        'i.motorista_id AS "motoristaId"',
        'm.nome AS "nomeMotorista"',
        'ROUND(AVG(i.nota_desempenho)::numeric, 2) AS "mediaNotaDesempenho"',
        'ROUND(AVG(i.media_km_l)::numeric, 3) AS "mediaKmL"',
        'SUM(i.km_total)::numeric AS "kmTotal"',
        'SUM(i.frenagens_bruscas)::integer AS "frenagensBruscas"',
        'COUNT(*)::integer AS "periodos"',
      ])
      .innerJoin('i.motorista', 'm')
      .where('i.tenant_id = :tenantId AND i.nota_desempenho IS NOT NULL', { tenantId })
      .groupBy('i.motorista_id, m.nome')
      .orderBy('"mediaNotaDesempenho"', 'DESC')
      .limit(filtro.limite ?? 10);

    if (empresaId) qb.andWhere('m.empresa_id = :empresaId', { empresaId });
    if (filtro.tipoPeriodo) qb.andWhere('i.tipo_periodo = :tp', { tp: filtro.tipoPeriodo });
    if (filtro.dataInicio)  qb.andWhere('i.periodo_inicio >= :di', { di: filtro.dataInicio });
    if (filtro.dataFim)     qb.andWhere('i.periodo_fim <= :df', { df: filtro.dataFim });

    return qb.getRawMany();
  }

  // ── Resumo geral do tenant ────────────────────────────────

  async resumoTenant(tenantId: string, filtro: RankingFiltroDto, empresaId?: string) {
    const qb = this.repo
      .createQueryBuilder('i')
      .select([
        'COUNT(DISTINCT i.motorista_id)::integer AS "totalMotoristas"',
        'ROUND(AVG(i.nota_desempenho)::numeric, 2) AS "mediaNotaGeral"',
        'ROUND(AVG(i.media_km_l)::numeric, 3) AS "mediaKmL"',
        'SUM(i.km_total)::numeric AS "kmTotalFrota"',
        'SUM(i.frenagens_bruscas)::integer AS "frenagensBruscasTotais"',
        'ROUND(AVG(i.perc_motor_ocioso)::numeric, 2) AS "mediaPercOcioso"',
        'ROUND(AVG(i.perc_excesso_velocidade)::numeric, 2) AS "mediaExcessoVelocidade"',
      ])
      .where('i.tenant_id = :tenantId', { tenantId });

    if (empresaId) {
      qb.innerJoin('i.motorista', 'm').andWhere('m.empresa_id = :empresaId', { empresaId });
    }
    if (filtro.tipoPeriodo) qb.andWhere('i.tipo_periodo = :tp', { tp: filtro.tipoPeriodo });
    if (filtro.dataInicio)  qb.andWhere('i.periodo_inicio >= :di', { di: filtro.dataInicio });
    if (filtro.dataFim)     qb.andWhere('i.periodo_fim <= :df', { df: filtro.dataFim });

    return qb.getRawOne();
  }

  // ── Ranking do mês (tela Ranking) ─────────────────────────
  //
  // Uma linha por motorista no mês, com:
  //  - nota de desempenho, km e principais indicadores (indicador_periodo);
  //  - pontuação e posição. Se o mês já foi fechado pelo worker, usa a
  //    pontuação oficial (pontuacao_periodo). Senão, calcula uma PARCIAL com a
  //    mesma regra do worker (calculador_pontuacao.py), sem gravar nada:
  //        pontos_performance = nota / maior_nota_do_grupo × 600
  //        pontos_km          = km   / maior_km_do_grupo   × 400
  //  - o feedback ao condutor mais recente do mês (nota_gerada).

  async rankingMensal(tenantId: string, mes?: string, empresaId?: string) {
    const empresa = empresaId ?? null;

    const meses: { mes: string }[] = await this.repo.query(
      `SELECT DISTINCT to_char(i.periodo_inicio, 'YYYY-MM') AS mes
         FROM indicador_periodo i
         JOIN motoristas m ON m.id = i.motorista_id
        WHERE i.tenant_id = $1 AND i.nota_desempenho IS NOT NULL
          AND ($2::uuid IS NULL OR m.empresa_id = $2::uuid)
        ORDER BY 1 DESC
        LIMIT 24`,
      [tenantId, empresa],
    );
    const mesesDisponiveis = meses.map((r) => r.mes);
    const mesAtivo = mes ?? mesesDisponiveis[0];

    const regra = { pontosNota: PONTOS_PERFORMANCE, pontosKm: PONTOS_KM };
    if (!mesAtivo) {
      return { mes: null, periodoInicio: null, periodoFim: null, oficial: false, regra, mesesDisponiveis, motoristas: [] };
    }

    const [ano, m] = mesAtivo.split('-').map(Number);
    const inicio = `${mesAtivo}-01`;
    const fim = `${mesAtivo}-${String(new Date(Date.UTC(ano, m, 0)).getUTCDate()).padStart(2, '0')}`;

    // Último indicador de cada par motorista + veículo no mês, agregado por motorista.
    const linhas: any[] = await this.repo.query(
      `WITH ult AS (
         SELECT DISTINCT ON (i.motorista_id, i.veiculo_id)
                i.motorista_id, i.veiculo_id, i.periodo_fim,
                i.nota_desempenho, i.km_total, i.media_km_l,
                i.frenagens_bruscas, i.frenagens_alta_velocidade,
                i.perc_motor_ocioso, i.perc_excesso_velocidade
           FROM indicador_periodo i
           JOIN motoristas m ON m.id = i.motorista_id
          WHERE i.tenant_id = $1
            AND i.periodo_inicio >= $2::date AND i.periodo_inicio <= $3::date
            AND i.nota_desempenho IS NOT NULL
            AND ($4::uuid IS NULL OR m.empresa_id = $4::uuid)
          ORDER BY i.motorista_id, i.veiculo_id, i.periodo_fim DESC
       )
       SELECT u.motorista_id::text                                   AS "motoristaId",
              m.nome                                                 AS "nome",
              COALESCE(array_agg(DISTINCT v.placa) FILTER (WHERE v.placa IS NOT NULL), '{}') AS "placas",
              ROUND(AVG(u.nota_desempenho)::numeric, 2)::float       AS "nota",
              COALESCE(SUM(u.km_total), 0)::float                    AS "km",
              ROUND(AVG(u.media_km_l)::numeric, 2)::float            AS "kmL",
              COALESCE(SUM(u.frenagens_bruscas), 0)::int             AS "frenagensBruscas",
              COALESCE(SUM(u.frenagens_alta_velocidade), 0)::int     AS "frenagensAltaVelocidade",
              ROUND(AVG(u.perc_motor_ocioso)::numeric, 1)::float     AS "percMotorOcioso",
              ROUND(AVG(u.perc_excesso_velocidade)::numeric, 1)::float AS "percExcessoVelocidade"
         FROM ult u
         JOIN motoristas m ON m.id = u.motorista_id
         LEFT JOIN veiculos v ON v.id = u.veiculo_id
        GROUP BY u.motorista_id, m.nome`,
      [tenantId, inicio, fim, empresa],
    );

    if (!linhas.length) {
      return { mes: mesAtivo, periodoInicio: inicio, periodoFim: fim, oficial: false, regra, mesesDisponiveis, motoristas: [] };
    }
    const ids = linhas.map((l) => l.motoristaId);

    const oficiais: any[] = await this.repo.query(
      `SELECT motorista_id::text AS "motoristaId",
              pontos_performance::float AS "pontosPerformance",
              pontos_km::float          AS "pontosKm",
              pontuacao_final::float    AS "pontuacao",
              posicao_ranking           AS "posicao"
         FROM pontuacao_periodo
        WHERE tenant_id = $1 AND periodo_inicio = $2::date AND periodo_fim = $3::date
          AND motorista_id = ANY($4::uuid[])`,
      [tenantId, inicio, fim, ids],
    );
    // Só vale como oficial se todos os motoristas exibidos têm pontuação gravada.
    // Com filtro por empresa a posição oficial é a do grupo inteiro (tenant).
    const oficial = oficiais.length === linhas.length;
    const porId = new Map(oficiais.map((o) => [o.motoristaId, o]));

    const notaMax = Math.max(...linhas.map((l) => l.nota ?? 0));
    const kmMax = Math.max(...linhas.map((l) => l.km ?? 0));

    const feedbacks: any[] = await this.repo.query(
      `SELECT DISTINCT ON (motorista_id)
              motorista_id::text AS "motoristaId", texto_nota AS "texto",
              insights, criado_em AS "geradoEm"
         FROM nota_gerada
        WHERE tenant_id = $1
          AND periodo_inicio >= $2::date AND periodo_inicio <= $3::date
          AND motorista_id = ANY($4::uuid[])
        ORDER BY motorista_id, criado_em DESC`,
      [tenantId, inicio, fim, ids],
    );
    const fbPorId = new Map(feedbacks.map((f) => [f.motoristaId, f]));

    const motoristas = linhas.map((l) => {
      const o = oficial ? porId.get(l.motoristaId) : undefined;
      const pontosPerformance = o?.pontosPerformance ?? (notaMax > 0 ? round2((l.nota / notaMax) * PONTOS_PERFORMANCE) : 0);
      const pontosKm = o?.pontosKm ?? (kmMax > 0 ? round2((l.km / kmMax) * PONTOS_KM) : 0);
      const fb = fbPorId.get(l.motoristaId);
      return {
        ...l,
        pontosPerformance,
        pontosKm,
        pontuacao: o?.pontuacao ?? round2(pontosPerformance + pontosKm),
        posicaoOficial: o?.posicao ?? null,
        feedback: fb ? { texto: fb.texto, insights: fb.insights ?? [], geradoEm: fb.geradoEm } : null,
      };
    });

    // Mesmo critério de desempate do worker: pontuação, depois nota.
    motoristas.sort((a, b) => b.pontuacao - a.pontuacao || b.nota - a.nota);
    const porNota = [...motoristas].sort((a, b) => b.nota - a.nota || b.km - a.km);
    const posNota = new Map(porNota.map((x, i) => [x.motoristaId, i + 1]));

    return {
      mes: mesAtivo,
      periodoInicio: inicio,
      periodoFim: fim,
      oficial,
      regra,
      mesesDisponiveis,
      motoristas: motoristas.map((x, i) => ({ posicao: i + 1, posicaoPorNota: posNota.get(x.motoristaId), ...x })),
    };
  }
}
