import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

// ============================================================
// Grupos de meta e bônus do app do motorista.
//
// Regras combinadas com o gestor (docs/APP_MOTORISTA.md):
//  - cada grupo tem km mínimo (piso), nota alvo (100% do bônus),
//    nota mínima opcional (abaixo do alvo, proporcional a partir dela;
//    sem nota mínima = tudo ou nada) e o valor do bônus individual;
//  - o motorista entra no grupo (não o veículo);
//  - mudança de regra ou de grupo vale a partir do mês seguinte.
//    Exceções: grupo criado neste mês ainda pode ser ajustado no mês, e
//    motorista que não tinha grupo entra já no mês corrente;
//  - a meta individual (meta_motorista) só troca a nota alvo daquele
//    motorista naquele mês;
//  - o sistema calcula; o pagamento é feito fora, depois que o gestor
//    aprova o fechamento.
// ============================================================

const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const mesBrt = (d = new Date()) => d.toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 7);
const somaMes = (mes: string, n: number) => {
  const [a, m] = mes.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const limitesMes = (mes: string) => {
  const [a, m] = mes.split('-').map(Number);
  const fim = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return { inicio: `${mes}-01`, fim: `${mes}-${String(fim).padStart(2, '0')}` };
};
const num = (x: any): number | null => (x === null || x === undefined ? null : Number(x));
const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
const linhas = (res: any): any[] => (Array.isArray(res?.[0]) ? res[0] : res);

export type RegraBonus = {
  kmMinimo: number;
  notaAlvo: number;
  notaMinima: number | null;
  percentualMinimo: number;
  valorBonus: number;
};

export type SituacaoBonus = 'cheio' | 'parcial' | 'abaixo_nota' | 'abaixo_km' | 'sem_dados';

/** Percentual do bônus para uma nota e um km, pelas regras do grupo. Puro, sem banco. */
export function calcularPercentual(regra: RegraBonus, nota: number | null, km: number, alvoNota = regra.notaAlvo) {
  if (nota === null) return { percentual: 0, situacao: 'sem_dados' as SituacaoBonus };
  if (km < regra.kmMinimo) return { percentual: 0, situacao: 'abaixo_km' as SituacaoBonus };
  if (nota >= alvoNota) return { percentual: 100, situacao: 'cheio' as SituacaoBonus };
  const min = regra.notaMinima;
  if (min === null || nota < min || min >= alvoNota) return { percentual: 0, situacao: 'abaixo_nota' as SituacaoBonus };
  const p = regra.percentualMinimo + ((100 - regra.percentualMinimo) * (nota - min)) / (alvoNota - min);
  return { percentual: Math.min(100, Math.max(0, Math.round(p))), situacao: 'parcial' as SituacaoBonus };
}

export type LinhaBonus = {
  motoristaId: string;
  nome: string;
  grupoId: string;
  grupo: string;
  km: number;
  nota: number | null;
  kmMinimo: number;
  notaAlvo: number;
  ajusteIndividual: boolean;
  notaMinima: number | null;
  percentualMinimo: number;
  valorBonus: number;
  percentual: number;
  valor: number;
  situacao: SituacaoBonus;
  faltaKm: number;
  faltaPontos: number;
};

@Injectable()
export class MetasBonusService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  // ── Cálculo ───────────────────────────────────────────────

  /**
   * Bônus do mês de cada motorista que está num grupo. Km e nota vêm do
   * último registro de cada veículo dirigido no mês (mesma regra do
   * Ranking e do app): nota = média, km = soma.
   */
  async calcular(tenantId: string, mes: string, empresaId?: string | null, motoristaId?: string): Promise<LinhaBonus[]> {
    if (!MES.test(mes)) throw new BadRequestException('Mês inválido');
    const { inicio, fim } = limitesMes(mes);
    const res = await this.db.query(
      `WITH membro AS (
         SELECT DISTINCT ON (gm.motorista_id) gm.motorista_id, gm.grupo_id
           FROM grupo_meta_motorista gm
          WHERE gm.tenant_id = $1 AND gm.mes_inicio <= $2
            AND ($6::uuid IS NULL OR gm.motorista_id = $6::uuid)
          ORDER BY gm.motorista_id, gm.mes_inicio DESC
       ),
       regra AS (
         SELECT DISTINCT ON (r.grupo_id) r.*
           FROM grupo_meta_regra r
          WHERE r.tenant_id = $1 AND r.mes_inicio <= $2
          ORDER BY r.grupo_id, r.mes_inicio DESC
       ),
       ult AS (
         SELECT DISTINCT ON (i.motorista_id, i.veiculo_id) i.motorista_id, i.nota_desempenho, i.km_total
           FROM indicador_periodo i
           JOIN membro mb ON mb.motorista_id = i.motorista_id
          WHERE i.tenant_id = $1
            AND i.periodo_inicio >= $3::date AND i.periodo_inicio <= $4::date
            AND i.nota_desempenho IS NOT NULL
          ORDER BY i.motorista_id, i.veiculo_id, i.periodo_fim DESC
       ),
       agg AS (
         SELECT motorista_id, AVG(nota_desempenho)::float AS nota, COALESCE(SUM(km_total), 0)::float AS km
           FROM ult GROUP BY motorista_id
       )
       SELECT m.id::text AS "motoristaId", m.nome, g.id::text AS "grupoId", g.nome AS grupo,
              a.nota, COALESCE(a.km, 0)::float AS km,
              r.km_minimo::float AS "kmMinimo", r.nota_alvo::float AS "notaAlvo",
              r.nota_minima::float AS "notaMinima", r.percentual_minimo::float AS "percentualMinimo",
              r.valor_bonus::float AS "valorBonus", mm.alvo::float AS "alvoIndividual"
         FROM membro mb
         JOIN grupo_meta g ON g.id = mb.grupo_id AND (g.ultimo_mes IS NULL OR g.ultimo_mes >= $2)
         JOIN regra r ON r.grupo_id = g.id
         JOIN motoristas m ON m.id = mb.motorista_id
         LEFT JOIN agg a ON a.motorista_id = m.id
         LEFT JOIN meta_motorista mm ON mm.tenant_id = $1 AND mm.motorista_id = m.id AND mm.mes = $2
        WHERE m.tenant_id = $1
          AND ($5::uuid IS NULL OR m.empresa_id = $5::uuid)
        ORDER BY g.nome, m.nome`,
      [tenantId, mes, inicio, fim, empresaId ?? null, motoristaId ?? null],
    );
    return linhas(res).map((l: any) => {
      const regra: RegraBonus = {
        kmMinimo: Number(l.kmMinimo), notaAlvo: Number(l.notaAlvo), notaMinima: num(l.notaMinima),
        percentualMinimo: Number(l.percentualMinimo), valorBonus: Number(l.valorBonus),
      };
      const ajuste = l.alvoIndividual !== null && l.alvoIndividual !== undefined;
      const alvo = ajuste ? Number(l.alvoIndividual) : regra.notaAlvo;
      const nota = num(l.nota) === null ? null : r1(Number(l.nota));
      const km = r1(Number(l.km));
      const { percentual, situacao } = calcularPercentual(regra, nota, km, alvo);
      return {
        motoristaId: l.motoristaId, nome: l.nome, grupoId: l.grupoId, grupo: l.grupo,
        km, nota, kmMinimo: regra.kmMinimo, notaAlvo: alvo, ajusteIndividual: ajuste,
        notaMinima: regra.notaMinima, percentualMinimo: regra.percentualMinimo, valorBonus: regra.valorBonus,
        percentual, valor: r2((regra.valorBonus * percentual) / 100), situacao,
        faltaKm: Math.max(0, r1(regra.kmMinimo - km)),
        faltaPontos: nota === null ? alvo : Math.max(0, r1(alvo - nota)),
      };
    });
  }

  /** O que o motorista vê no app: só a própria linha, e o valor aprovado se o mês já foi fechado. */
  async doMotorista(tenantId: string, motoristaId: string, empresaId: string | null, mes: string) {
    const fechado = await this.fechamentoAprovado(tenantId, empresaId, mes);
    if (fechado) {
      const item = (fechado.itens as LinhaBonus[]).find((i) => i.motoristaId === motoristaId);
      return item ? { ...item, fechado: true, parcial: false } : null;
    }
    const [linha] = await this.calcular(tenantId, mes, empresaId, motoristaId);
    return linha ? { ...linha, fechado: false, parcial: mes >= mesBrt() } : null;
  }

  // ── Grupos ────────────────────────────────────────────────

  async listarGrupos(tenantId: string, empresaId?: string | null) {
    const atual = mesBrt();
    const prox = somaMes(atual, 1);
    const res = await this.db.query(
      `SELECT g.id::text AS id, g.nome, g.ultimo_mes AS "ultimoMes",
              (SELECT row_to_json(x) FROM (
                 SELECT r.mes_inicio AS "mesInicio", r.km_minimo::float AS "kmMinimo", r.nota_alvo::float AS "notaAlvo",
                        r.nota_minima::float AS "notaMinima", r.percentual_minimo::float AS "percentualMinimo",
                        r.valor_bonus::float AS "valorBonus", r.definida_por_nome AS "definidaPor"
                   FROM grupo_meta_regra r WHERE r.grupo_id = g.id AND r.mes_inicio <= $3
                  ORDER BY r.mes_inicio DESC LIMIT 1) x) AS "regraAtual",
              (SELECT row_to_json(x) FROM (
                 SELECT r.mes_inicio AS "mesInicio", r.km_minimo::float AS "kmMinimo", r.nota_alvo::float AS "notaAlvo",
                        r.nota_minima::float AS "notaMinima", r.percentual_minimo::float AS "percentualMinimo",
                        r.valor_bonus::float AS "valorBonus", r.definida_por_nome AS "definidaPor"
                   FROM grupo_meta_regra r WHERE r.grupo_id = g.id AND r.mes_inicio > $3
                  ORDER BY r.mes_inicio DESC LIMIT 1) x) AS "regraProxima",
              (SELECT COUNT(*)::int FROM (
                 SELECT DISTINCT ON (gm.motorista_id) gm.grupo_id
                   FROM grupo_meta_motorista gm JOIN motoristas m ON m.id = gm.motorista_id
                  WHERE gm.tenant_id = $1 AND gm.mes_inicio <= $3
                    AND ($2::uuid IS NULL OR m.empresa_id = $2::uuid)
                  ORDER BY gm.motorista_id, gm.mes_inicio DESC) y
                WHERE y.grupo_id = g.id) AS motoristas
         FROM grupo_meta g
        WHERE g.tenant_id = $1 AND g.empresa_id IS NOT DISTINCT FROM $2::uuid
          AND (g.ultimo_mes IS NULL OR g.ultimo_mes >= $3)
        ORDER BY g.nome`,
      [tenantId, empresaId ?? null, atual],
    );
    return { mesAtual: atual, proximoMes: prox, grupos: linhas(res) };
  }

  async criarGrupo(tenantId: string, nome: string, regra: RegraBonus, gestorId: string, empresaId?: string | null) {
    this.validarRegra(regra);
    await this.nomeLivre(tenantId, nome, empresaId ?? null);
    const mes = mesBrt();
    const gestorNome = await this.nomeGestor(tenantId, gestorId);
    return this.db.transaction(async (tx) => {
      const [g] = linhas(await tx.query(
        `INSERT INTO grupo_meta (tenant_id, empresa_id, nome) VALUES ($1, $2::uuid, $3) RETURNING id::text AS id`,
        [tenantId, empresaId ?? null, nome],
      ));
      await this.gravarRegra(tx, tenantId, g.id, mes, regra, gestorId, gestorNome);
      return { id: g.id, nome, valeAPartirDe: mes };
    });
  }

  /**
   * Edita um grupo. O nome muda na hora; a regra vale a partir do mês
   * seguinte, a não ser que o grupo tenha sido criado neste mês.
   */
  async editarGrupo(tenantId: string, grupoId: string, nome: string | undefined, regra: RegraBonus,
                    gestorId: string, empresaId?: string | null) {
    this.validarRegra(regra);
    const g = await this.grupo(tenantId, grupoId, empresaId ?? null);
    if (nome && nome !== g.nome) await this.nomeLivre(tenantId, nome, empresaId ?? null, grupoId);
    const atual = mesBrt();
    const [primeira] = linhas(await this.db.query(
      `SELECT MIN(mes_inicio) AS mes FROM grupo_meta_regra WHERE grupo_id = $1`, [grupoId],
    ));
    const mes = primeira?.mes === atual ? atual : somaMes(atual, 1);
    const gestorNome = await this.nomeGestor(tenantId, gestorId);
    await this.db.transaction(async (tx) => {
      if (nome && nome !== g.nome) {
        await tx.query(`UPDATE grupo_meta SET nome = $2, atualizado_em = NOW() WHERE id = $1`, [grupoId, nome]);
      }
      await this.gravarRegra(tx, tenantId, grupoId, mes, regra, gestorId, gestorNome);
    });
    return { id: grupoId, valeAPartirDe: mes };
  }

  /** Encerra o grupo no fim do mês corrente: o bônus deste mês continua valendo. */
  async encerrarGrupo(tenantId: string, grupoId: string, empresaId?: string | null) {
    await this.grupo(tenantId, grupoId, empresaId ?? null);
    const atual = mesBrt();
    await this.db.query(`UPDATE grupo_meta SET ultimo_mes = $2, atualizado_em = NOW() WHERE id = $1`, [grupoId, atual]);
    return { id: grupoId, ultimoMes: atual };
  }

  // ── Motoristas nos grupos ─────────────────────────────────

  /** Motoristas do escopo com frota/placa do veículo atual, grupo de agora e o já agendado. */
  async motoristas(tenantId: string, empresaId?: string | null) {
    const atual = mesBrt();
    return this.db.query(
      `SELECT m.id::text AS id, m.nome,
              v.placa, v.frota, v.modelo,
              ga.grupo_id::text AS "grupoId", gga.nome AS grupo,
              gp.mes_inicio AS "mudancaEm", gp.grupo_id::text AS "grupoProximoId", ggp.nome AS "grupoProximo"
         FROM motoristas m
         LEFT JOIN LATERAL (
           SELECT vv.veiculo_id FROM vinculo_motorista_veiculo vv
            WHERE vv.motorista_id = m.id AND vv.tenant_id = m.tenant_id
            ORDER BY (vv.fim IS NULL) DESC, vv.inicio DESC LIMIT 1) vc ON true
         LEFT JOIN veiculos v ON v.id = vc.veiculo_id
         LEFT JOIN LATERAL (
           SELECT gm.grupo_id FROM grupo_meta_motorista gm
            WHERE gm.tenant_id = m.tenant_id AND gm.motorista_id = m.id AND gm.mes_inicio <= $3
            ORDER BY gm.mes_inicio DESC LIMIT 1) ga ON true
         LEFT JOIN grupo_meta gga ON gga.id = ga.grupo_id
         LEFT JOIN LATERAL (
           SELECT gm.grupo_id, gm.mes_inicio FROM grupo_meta_motorista gm
            WHERE gm.tenant_id = m.tenant_id AND gm.motorista_id = m.id AND gm.mes_inicio > $3
            ORDER BY gm.mes_inicio DESC LIMIT 1) gp ON true
         LEFT JOIN grupo_meta ggp ON ggp.id = gp.grupo_id
        WHERE m.tenant_id = $1 AND m.ativo = true
          AND ($2::uuid IS NULL OR m.empresa_id = $2::uuid)
        ORDER BY m.nome`,
      [tenantId, empresaId ?? null, atual],
    );
  }

  /**
   * Coloca (ou tira) motoristas de um grupo. Quem não tinha grupo entra já
   * neste mês; quem troca de grupo ou sai, só a partir do mês seguinte.
   */
  async definirMembros(tenantId: string, motoristaIds: string[], grupoId: string | null,
                       gestorId: string, empresaId?: string | null) {
    const ids = [...new Set(motoristaIds)];
    if (grupoId) await this.grupo(tenantId, grupoId, empresaId ?? null, true);
    const atual = mesBrt();
    const prox = somaMes(atual, 1);
    const validos = linhas(await this.db.query(
      `SELECT m.id::text AS id,
              (SELECT gm.grupo_id::text FROM grupo_meta_motorista gm
                 JOIN grupo_meta g ON g.id = gm.grupo_id AND (g.ultimo_mes IS NULL OR g.ultimo_mes >= $4)
                WHERE gm.tenant_id = $1 AND gm.motorista_id = m.id AND gm.mes_inicio <= $4
                ORDER BY gm.mes_inicio DESC LIMIT 1) AS "grupoAtual"
         FROM motoristas m
        WHERE m.tenant_id = $1 AND m.id = ANY($2::uuid[]) AND ($3::uuid IS NULL OR m.empresa_id = $3::uuid)`,
      [tenantId, ids, empresaId ?? null, atual],
    ));
    if (validos.length !== ids.length) throw new NotFoundException('Motorista não encontrado');

    const resultado: { motoristaId: string; valeAPartirDe: string | null }[] = [];
    await this.db.transaction(async (tx) => {
      for (const v of validos) {
        if (v.grupoAtual === grupoId) {
          // Já está nesse grupo neste mês: só desfaz uma troca agendada.
          await tx.query(
            `DELETE FROM grupo_meta_motorista WHERE tenant_id = $1 AND motorista_id = $2 AND mes_inicio > $3`,
            [tenantId, v.id, atual],
          );
          resultado.push({ motoristaId: v.id, valeAPartirDe: null });
          continue;
        }
        const mes = v.grupoAtual ? prox : atual;
        if (!v.grupoAtual && !grupoId) {
          // Sem grupo e pedindo "sem grupo": nada a fazer além de limpar agendamentos.
          await tx.query(
            `DELETE FROM grupo_meta_motorista WHERE tenant_id = $1 AND motorista_id = $2 AND mes_inicio > $3`,
            [tenantId, v.id, atual],
          );
          resultado.push({ motoristaId: v.id, valeAPartirDe: null });
          continue;
        }
        await tx.query(
          `INSERT INTO grupo_meta_motorista (tenant_id, motorista_id, grupo_id, mes_inicio, definido_por)
           VALUES ($1, $2::uuid, $3::uuid, $4, $5::uuid)
           ON CONFLICT (tenant_id, motorista_id, mes_inicio)
           DO UPDATE SET grupo_id = EXCLUDED.grupo_id, definido_por = EXCLUDED.definido_por`,
          [tenantId, v.id, grupoId, mes, gestorId ?? null],
        );
        await tx.query(
          `DELETE FROM grupo_meta_motorista WHERE tenant_id = $1 AND motorista_id = $2 AND mes_inicio > $3`,
          [tenantId, v.id, mes],
        );
        resultado.push({ motoristaId: v.id, valeAPartirDe: mes });
      }
    });
    return resultado;
  }

  // ── Fechamento do mês ─────────────────────────────────────

  async fechamento(tenantId: string, mes: string, empresaId?: string | null) {
    const aprovado = await this.fechamentoAprovado(tenantId, empresaId ?? null, mes);
    if (aprovado) {
      return {
        mes, status: 'aprovado' as const, parcial: false,
        aprovadoPor: aprovado.aprovado_por_nome, aprovadoEm: aprovado.aprovado_em,
        valorTotal: Number(aprovado.valor_total), itens: aprovado.itens as LinhaBonus[],
      };
    }
    const itens = await this.calcular(tenantId, mes, empresaId);
    return {
      mes, status: 'aberto' as const, parcial: mes >= mesBrt(),
      aprovadoPor: null, aprovadoEm: null,
      valorTotal: r2(itens.reduce((s, i) => s + i.valor, 0)), itens,
    };
  }

  async aprovarFechamento(tenantId: string, mes: string, gestorId: string, empresaId?: string | null) {
    if (mes >= mesBrt()) throw new BadRequestException('Só dá pra fechar um mês que já terminou');
    if (await this.fechamentoAprovado(tenantId, empresaId ?? null, mes)) {
      throw new ConflictException('Este mês já foi fechado');
    }
    const itens = await this.calcular(tenantId, mes, empresaId);
    const total = r2(itens.reduce((s, i) => s + i.valor, 0));
    const gestorNome = await this.nomeGestor(tenantId, gestorId);
    try {
      await this.db.query(
        `INSERT INTO fechamento_meta (tenant_id, empresa_id, mes, aprovado_por, aprovado_por_nome, valor_total, itens)
         VALUES ($1, $2::uuid, $3, $4::uuid, $5, $6, $7::jsonb)`,
        [tenantId, empresaId ?? null, mes, gestorId ?? null, gestorNome, total, JSON.stringify(itens)],
      );
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('Este mês já foi fechado');
      throw e;
    }
    return this.fechamento(tenantId, mes, empresaId);
  }

  /** Reabre um mês fechado (só administrador). O valor volta a ser calculado na hora. */
  async reabrirFechamento(tenantId: string, mes: string, empresaId?: string | null) {
    const res = await this.db.query(
      `DELETE FROM fechamento_meta WHERE tenant_id = $1 AND empresa_id IS NOT DISTINCT FROM $2::uuid AND mes = $3 RETURNING id`,
      [tenantId, empresaId ?? null, mes],
    );
    if (!linhas(res).length) throw new NotFoundException('Este mês não está fechado');
    return this.fechamento(tenantId, mes, empresaId);
  }

  // ── Apoio ─────────────────────────────────────────────────

  private validarRegra(r: RegraBonus) {
    if (r.notaMinima !== null && r.notaMinima !== undefined && r.notaMinima >= r.notaAlvo) {
      throw new BadRequestException('A nota mínima precisa ser menor que a nota alvo');
    }
  }

  private async gravarRegra(tx: any, tenantId: string, grupoId: string, mes: string, r: RegraBonus,
                            gestorId: string, gestorNome: string | null) {
    await tx.query(
      `INSERT INTO grupo_meta_regra
         (tenant_id, grupo_id, mes_inicio, km_minimo, nota_alvo, nota_minima, percentual_minimo, valor_bonus,
          definida_por, definida_por_nome)
       VALUES ($1, $2::uuid, $3, $4, $5, $6, $7, $8, $9::uuid, $10)
       ON CONFLICT (grupo_id, mes_inicio)
       DO UPDATE SET km_minimo = EXCLUDED.km_minimo, nota_alvo = EXCLUDED.nota_alvo,
                     nota_minima = EXCLUDED.nota_minima, percentual_minimo = EXCLUDED.percentual_minimo,
                     valor_bonus = EXCLUDED.valor_bonus, definida_por = EXCLUDED.definida_por,
                     definida_por_nome = EXCLUDED.definida_por_nome, atualizado_em = NOW()`,
      [tenantId, grupoId, mes, r.kmMinimo, r.notaAlvo, r.notaMinima ?? null, r.percentualMinimo ?? 50,
       r.valorBonus, gestorId ?? null, gestorNome],
    );
  }

  private async grupo(tenantId: string, grupoId: string, empresaId: string | null, emUso = false) {
    const [g] = linhas(await this.db.query(
      `SELECT id, nome, ultimo_mes FROM grupo_meta
        WHERE id = $1::uuid AND tenant_id = $2 AND empresa_id IS NOT DISTINCT FROM $3::uuid`,
      [grupoId, tenantId, empresaId],
    ));
    if (!g) throw new NotFoundException('Grupo não encontrado');
    if (emUso && g.ultimo_mes) throw new BadRequestException('Este grupo foi encerrado');
    return g;
  }

  private async nomeLivre(tenantId: string, nome: string, empresaId: string | null, ignorar?: string) {
    const [g] = linhas(await this.db.query(
      `SELECT id FROM grupo_meta
        WHERE tenant_id = $1 AND empresa_id IS NOT DISTINCT FROM $2::uuid AND lower(nome) = lower($3)
          AND ultimo_mes IS NULL AND ($4::uuid IS NULL OR id <> $4::uuid)`,
      [tenantId, empresaId, nome, ignorar ?? null],
    ));
    if (g) throw new ConflictException('Já existe um grupo com esse nome');
  }

  private async nomeGestor(tenantId: string, gestorId: string): Promise<string | null> {
    if (!gestorId) return null;
    const [g] = linhas(await this.db.query(
      `SELECT nome FROM usuarios WHERE id = $1::uuid AND tenant_id = $2`, [gestorId, tenantId],
    ));
    return g?.nome ?? null;
  }

  private async fechamentoAprovado(tenantId: string, empresaId: string | null, mes: string) {
    const [f] = linhas(await this.db.query(
      `SELECT aprovado_por_nome, aprovado_em, valor_total, itens FROM fechamento_meta
        WHERE tenant_id = $1 AND empresa_id IS NOT DISTINCT FROM $2::uuid AND mes = $3`,
      [tenantId, empresaId, mes],
    ));
    return f ?? null;
  }
}
