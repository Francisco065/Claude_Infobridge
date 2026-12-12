import { ConflictException, Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { MetasBonusService } from './metas-bonus.service';
import { DataSource } from 'typeorm';
import { MotoristaLogado } from './motorista.guard';

// Mesmos pesos e cortes do worker (worker/config.py) e das telas do gestor.
const PESOS = { faixa_verde: 25, embalo: 10, motor_ocioso: 20, acelerando_critico: 25, excesso_velocidade: 10 } as const;
const SOMA_PESOS = 90;
const CORTE_BOM = 70;
const EVENTO_FREADA = 13654;
const DIAS_EVENTOS = 15;
const MAX_EVENTOS = 40;
const LIMIAR_FREADA = 2.94;   // m/s², o mesmo do mapa (PerformanceService.rota)
const LIMIAR_VELOCIDADE = 90; // km/h

type Chave = keyof typeof PESOS;
type TipoEvento = 'frenagem_brusca' | 'excesso_velocidade';

const r1 = (n: number) => Math.round(n * 10) / 10;
const num = (x: any): number | null => (x === null || x === undefined ? null : Number(x));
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
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Tudo o que o motorista vê no app, sempre restrito a ele mesmo. */
@Injectable()
export class MotoristaPainelService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly metasBonus: MetasBonusService,
  ) {}

  // ── Resumo (contrato: ResumoMotorista, infobridge/src/lib/motoristaApp.ts) ──
  async resumo(eu: MotoristaLogado, mesPedido?: string) {
    const perfil = await this.perfil(eu);
    const meses = await this.mesesComNota(eu);
    if (!meses.length) {
      throw new NotFoundException('Sua nota aparece aqui assim que chegarem os primeiros dados do seu veículo.');
    }
    const mes = mesPedido && meses.includes(mesPedido) ? mesPedido : meses[0];
    const mesAnterior = somaMes(mes, -1);

    const [atual, historico, notasMes, notaGerada, meta, config, eventos, rankingAnterior, bonus] = await Promise.all([
      this.indicadorMes(eu, mes),
      this.historico(eu, mes),
      this.notasDoGrupo(eu, mes),
      this.notaGerada(eu, mes),
      this.meta(eu, mes),
      this.esconderNomes(eu),
      this.eventos(eu),
      this.notasDoGrupo(eu, mesAnterior),
      this.metasBonus.doMotorista(eu.tenantId, eu.motoristaId, eu.empresaId, mes),
    ]);
    if (!atual) throw new NotFoundException('Ainda não há nota para este mês.');

    const nota = r1(atual.nota);
    const anterior = historico.find((h) => h.mes === mesAnterior);
    const notaMesAnterior = anterior ? anterior.nota : null;
    const componentes = this.componentes(atual);
    const dicas = this.dicas(notaGerada?.insights ?? [], componentes);

    // Ranking do mês só pela nota (sem km), entre os motoristas da mesma empresa.
    const ordem = notasDoRanking(notasMes);
    const minhaPosicao = ordem.findIndex((l) => l.motoristaId === eu.motoristaId) + 1;
    const top = ordem.slice(0, 5);
    if (minhaPosicao > 5) top.push(ordem[minhaPosicao - 1]);
    const rankingTop = top.map((l) => ({
      posicao: l.posicao,
      nome: config ? '' : nomeCurto(l.nome),
      nota: r1(l.nota),
      voce: l.motoristaId === eu.motoristaId,
    }));
    const primeiroMesAnterior = notasDoRanking(rankingAnterior)[0];

    return {
      motorista: { primeiroNome: perfil.primeiroNome, empresa: perfil.empresa, placaAtual: perfil.placa },
      mes,
      atualizadoEm: new Date(atual.calculadoEm ?? Date.now()).toISOString(),
      parcial: mes === mesBrt(),
      nota,
      notaMesAnterior,
      historico,
      componentes,
      dicas,
      feedbackLido: notaGerada ? !!notaGerada.visualizado : true,
      eventos,
      meta: meta
        ? { titulo: 'Nota do mês', alvo: Number(meta.alvo), atual: nota, unidade: 'pontos', definidaPor: meta.definidaPor }
        : bonus
          ? { titulo: 'Nota do mês', alvo: bonus.notaAlvo, atual: nota, unidade: 'pontos', definidaPor: `grupo ${bonus.grupo}` }
          : null,
      // Bônus do grupo de meta: só o próprio motorista vê (nunca entra no ranking).
      bonus: bonus
        ? {
            grupo: bonus.grupo,
            kmMinimo: bonus.kmMinimo, km: bonus.km,
            notaAlvo: bonus.notaAlvo, nota: bonus.nota,
            notaMinima: bonus.notaMinima, percentualMinimo: bonus.percentualMinimo,
            valorBonus: bonus.valorBonus, percentual: bonus.percentual, valorEstimado: bonus.valor,
            faltaKm: bonus.faltaKm, faltaPontos: bonus.faltaPontos,
            parcial: bonus.parcial, fechado: bonus.fechado,
          }
        : null,
      selos: this.selos({
        nota, notaMesAnterior, eventos,
        motoristaDoMes: primeiroMesAnterior?.motoristaId === eu.motoristaId,
      }),
      ranking: {
        esconderNomes: config,
        totalMotoristas: ordem.length,
        minhaPosicao: minhaPosicao || ordem.length,
        top: rankingTop,
      },
    };
  }

  // ── Justificar um evento ──────────────────────────────────
  async justificar(eu: MotoristaLogado, chave: string, texto: string) {
    const ev = lerChave(chave);
    if (!ev) throw new BadRequestException('Evento não reconhecido');

    // O evento tem de ser deste motorista: confere na telemetria.
    const [ponto] = await this.db.query(
      `SELECT latitude, longitude
         FROM leitura_telemetria
        WHERE tenant_id = $1 AND veiculo_id = $2 AND motorista_id = $3
          AND ts >= to_timestamp($4::double precision / 1000)
          AND ts <  to_timestamp(($4::double precision + 1) / 1000)
        LIMIT 1`,
      [eu.tenantId, ev.veiculoId, eu.motoristaId, ev.ms],
    );
    if (!ponto) throw new NotFoundException('Não achei esse evento no seu histórico');

    try {
      const [linha] = await this.db.query(
        `INSERT INTO justificativa_evento
           (tenant_id, motorista_id, veiculo_id, evento_chave, evento_tipo, evento_ts, latitude, longitude, texto, status)
         VALUES ($1, $2, $3, $4, $5, to_timestamp($6::double precision / 1000), $7, $8, $9, 'pendente')
         RETURNING criado_em`,
        [eu.tenantId, eu.motoristaId, ev.veiculoId, chave, ev.tipo, ev.ms, ponto.latitude, ponto.longitude, texto],
      );
      return { enviadaEm: new Date(linha.criado_em).toISOString() };
    } catch (e: any) {
      if (e?.code === '23505') throw new ConflictException('Você já explicou este evento');
      throw e;
    }
  }

  // ── Marcar o feedback do mês como lido ────────────────────
  async marcarLido(eu: MotoristaLogado, mes?: string) {
    const alvo = mes ?? mesBrt();
    const { inicio, fim } = limitesMes(alvo);
    await this.db.query(
      `UPDATE nota_gerada SET visualizado = true, visualizado_em = NOW()
        WHERE tenant_id = $1 AND motorista_id = $2 AND visualizado = false
          AND periodo_inicio >= $3::date AND periodo_inicio <= $4::date`,
      [eu.tenantId, eu.motoristaId, inicio, fim],
    );
    return { mes: alvo, lido: true };
  }

  // ── Consultas ─────────────────────────────────────────────
  private async perfil(eu: MotoristaLogado) {
    const [p] = await this.db.query(
      `SELECT m.nome, COALESCE(e.nome_fantasia, e.nome) AS empresa,
              (SELECT v.placa FROM vinculo_motorista_veiculo vv JOIN veiculos v ON v.id = vv.veiculo_id
                WHERE vv.motorista_id = m.id AND vv.tenant_id = m.tenant_id
                ORDER BY (vv.fim IS NULL) DESC, vv.inicio DESC LIMIT 1) AS placa
         FROM motoristas m
         LEFT JOIN empresas e ON e.id = m.empresa_id
        WHERE m.id = $1 AND m.tenant_id = $2`,
      [eu.motoristaId, eu.tenantId],
    );
    if (!p) throw new NotFoundException('Motorista não encontrado');
    return { primeiroNome: String(p.nome ?? '').trim().split(/\s+/)[0] ?? '', empresa: p.empresa ?? '', placa: p.placa ?? '' };
  }

  private async mesesComNota(eu: MotoristaLogado): Promise<string[]> {
    const linhas = await this.db.query(
      `SELECT DISTINCT to_char(periodo_inicio, 'YYYY-MM') AS mes
         FROM indicador_periodo
        WHERE tenant_id = $1 AND motorista_id = $2 AND nota_desempenho IS NOT NULL
        ORDER BY 1 DESC LIMIT 24`,
      [eu.tenantId, eu.motoristaId],
    );
    return linhas.map((l: any) => l.mes);
  }

  /**
   * Indicadores do mês: último registro de cada veículo que o motorista
   * dirigiu, combinados por média. É a mesma regra da tela de Ranking
   * (IndicadoresService.rankingMensal), para a nota bater com a do gestor.
   */
  private async indicadorMes(eu: MotoristaLogado, mes: string) {
    const { inicio, fim } = limitesMes(mes);
    const [l] = await this.db.query(
      `WITH ult AS (
         SELECT DISTINCT ON (i.veiculo_id) i.*
           FROM indicador_periodo i
          WHERE i.tenant_id = $1 AND i.motorista_id = $2
            AND i.periodo_inicio >= $3::date AND i.periodo_inicio <= $4::date
            AND i.nota_desempenho IS NOT NULL
          ORDER BY i.veiculo_id, i.periodo_fim DESC
       )
       SELECT COUNT(*)::int AS n,
              AVG(nota_desempenho)::float          AS nota,
              AVG(score_faixa_verde)::float        AS faixa_verde,
              AVG(score_embalo)::float             AS embalo,
              AVG(score_motor_ocioso)::float       AS motor_ocioso,
              AVG(score_acelerando_critico)::float AS acelerando_critico,
              AVG(score_excesso_velocidade)::float AS excesso_velocidade,
              AVG(perc_embalo)::float              AS perc_embalo,
              AVG(perc_motor_ocioso)::float        AS perc_motor_ocioso,
              AVG(perc_excesso_velocidade)::float  AS perc_excesso_velocidade,
              MAX(calculado_em)                    AS "calculadoEm"
         FROM ult`,
      [eu.tenantId, eu.motoristaId, inicio, fim],
    );
    return l && l.n > 0 ? l : null;
  }

  private async historico(eu: MotoristaLogado, mes: string) {
    const desde = `${somaMes(mes, -5)}-01`;
    const { fim } = limitesMes(mes);
    const linhas = await this.db.query(
      `WITH ult AS (
         SELECT DISTINCT ON (to_char(i.periodo_inicio, 'YYYY-MM'), i.veiculo_id)
                to_char(i.periodo_inicio, 'YYYY-MM') AS mes, i.nota_desempenho
           FROM indicador_periodo i
          WHERE i.tenant_id = $1 AND i.motorista_id = $2
            AND i.periodo_inicio >= $3::date AND i.periodo_inicio <= $4::date
            AND i.nota_desempenho IS NOT NULL
          ORDER BY to_char(i.periodo_inicio, 'YYYY-MM'), i.veiculo_id, i.periodo_fim DESC
       )
       SELECT mes, ROUND(AVG(nota_desempenho)::numeric, 1)::float AS nota
         FROM ult GROUP BY mes ORDER BY mes`,
      [eu.tenantId, eu.motoristaId, desde, fim],
    );
    return linhas.map((l: any) => ({ mes: l.mes, nota: Number(l.nota) }));
  }

  /** Nota do mês de cada motorista do mesmo grupo (empresa do motorista, ou o tenant). */
  private async notasDoGrupo(eu: MotoristaLogado, mes: string) {
    const { inicio, fim } = limitesMes(mes);
    return this.db.query(
      `WITH ult AS (
         SELECT DISTINCT ON (i.motorista_id, i.veiculo_id) i.motorista_id, i.nota_desempenho
           FROM indicador_periodo i
           JOIN motoristas m ON m.id = i.motorista_id
          WHERE i.tenant_id = $1
            AND i.periodo_inicio >= $2::date AND i.periodo_inicio <= $3::date
            AND i.nota_desempenho IS NOT NULL
            AND m.ativo = true
            AND ($4::uuid IS NULL OR m.empresa_id = $4::uuid)
          ORDER BY i.motorista_id, i.veiculo_id, i.periodo_fim DESC
       )
       SELECT u.motorista_id::text AS "motoristaId", m.nome, AVG(u.nota_desempenho)::float AS nota
         FROM ult u JOIN motoristas m ON m.id = u.motorista_id
        GROUP BY u.motorista_id, m.nome`,
      [eu.tenantId, inicio, fim, eu.empresaId],
    );
  }

  private async notaGerada(eu: MotoristaLogado, mes: string) {
    const { inicio, fim } = limitesMes(mes);
    const [n] = await this.db.query(
      `SELECT insights, visualizado
         FROM nota_gerada
        WHERE tenant_id = $1 AND motorista_id = $2
          AND periodo_inicio >= $3::date AND periodo_inicio <= $4::date
        ORDER BY criado_em DESC LIMIT 1`,
      [eu.tenantId, eu.motoristaId, inicio, fim],
    );
    return n ?? null;
  }

  private async meta(eu: MotoristaLogado, mes: string) {
    const [m] = await this.db.query(
      `SELECT alvo, definida_por_nome FROM meta_motorista WHERE tenant_id = $1 AND motorista_id = $2 AND mes = $3`,
      [eu.tenantId, eu.motoristaId, mes],
    );
    if (!m) return null;
    const nome = String(m.definida_por_nome ?? '').trim().split(/\s+/)[0];
    return { alvo: Number(m.alvo), definidaPor: nome || 'seu gestor' };
  }

  /** Padrão discreto: sem linha de configuração, o ranking não mostra nomes. */
  private async esconderNomes(eu: MotoristaLogado): Promise<boolean> {
    const [c] = await this.db.query(
      `SELECT esconder_nomes FROM config_app_motorista
        WHERE tenant_id = $1 AND (empresa_id = $2::uuid OR empresa_id IS NULL)
        ORDER BY (empresa_id IS NULL) ASC LIMIT 1`,
      [eu.tenantId, eu.empresaId],
    );
    return c ? c.esconder_nomes !== false : true;
  }

  /**
   * Eventos dos últimos dias, com as mesmas regras do mapa do gestor:
   * frenagem brusca (evento do rastreador ou Δv/Δt ≥ 2,94 m/s²) e trechos
   * acima de 90 km/h (agrupados: um trecho contínuo vira um evento só).
   */
  private async eventos(eu: MotoristaLogado) {
    const linhas: any[] = await this.db.query(
      `WITH r AS (
         SELECT lt.veiculo_id, lt.ts, lt.latitude, lt.longitude, lt.velocidade, lt.evento_id, lt.endereco,
                LAG(lt.velocidade) OVER w AS vel_ant,
                LEAST(EXTRACT(EPOCH FROM (lt.ts - LAG(lt.ts) OVER w)), 3600) AS dt
           FROM leitura_telemetria lt
          WHERE lt.tenant_id = $1 AND lt.motorista_id = $2
            AND lt.ts >= NOW() - ($3::int * INTERVAL '1 day')
            AND lt.latitude IS NOT NULL AND lt.longitude IS NOT NULL
         WINDOW w AS (PARTITION BY lt.veiculo_id ORDER BY lt.ts)
       )
       SELECT r.veiculo_id::text AS veiculo_id, (EXTRACT(EPOCH FROM r.ts) * 1000)::bigint AS ms,
              r.latitude, r.longitude, r.velocidade, r.vel_ant, r.dt, r.evento_id, r.endereco, v.placa
         FROM r JOIN veiculos v ON v.id = r.veiculo_id
        WHERE r.velocidade > $4
           OR r.evento_id = $5
           OR (r.dt > 0 AND r.vel_ant > 0 AND (r.vel_ant - r.velocidade) / 3.6 / r.dt >= $6)
        ORDER BY r.veiculo_id, r.ts`,
      [eu.tenantId, eu.motoristaId, DIAS_EVENTOS, LIMIAR_VELOCIDADE, EVENTO_FREADA, LIMIAR_FREADA],
    );

    type Bruto = { tipo: TipoEvento; veiculoId: string; ms: number; lat: number; lng: number; placa: string; detalhe: string; local: string };
    const brutos: Bruto[] = [];
    let trecho: { ini: any; fim: any; max: number } | null = null;
    let ultimaFreada: { veiculo: string; ms: number } | null = null;

    const fecharTrecho = () => {
      if (!trecho) return;
      const min = Math.round((Number(trecho.fim.ms) - Number(trecho.ini.ms)) / 60000);
      brutos.push({
        tipo: 'excesso_velocidade', veiculoId: trecho.ini.veiculo_id, ms: Number(trecho.ini.ms),
        lat: Number(trecho.ini.latitude), lng: Number(trecho.ini.longitude), placa: trecho.ini.placa ?? '', local: trecho.ini.endereco ?? '',
        detalhe: min >= 1 ? `Chegou a ${Math.round(trecho.max)} km/h por cerca de ${min} min` : `Chegou a ${Math.round(trecho.max)} km/h`,
      });
      trecho = null;
    };

    for (const l of linhas) {
      const vel = Number(l.velocidade ?? 0), velAnt = Number(l.vel_ant ?? 0), dt = Number(l.dt ?? 0), ms = Number(l.ms);

      if (vel > LIMIAR_VELOCIDADE) {
        // Mesmo trecho se for o mesmo veículo e a leitura anterior acima de 90 foi há menos de 2 min.
        if (trecho && (trecho.ini.veiculo_id !== l.veiculo_id || ms - Number(trecho.fim.ms) > 120_000)) fecharTrecho();
        if (!trecho) trecho = { ini: l, fim: l, max: vel };
        else { trecho.fim = l; trecho.max = Math.max(trecho.max, vel); }
      }

      const freada = Number(l.evento_id) === EVENTO_FREADA || (dt > 0 && velAnt > 0 && (velAnt - vel) / 3.6 / dt >= LIMIAR_FREADA);
      if (freada) {
        // Várias leituras da mesma freada (até 1 min) contam uma vez.
        if (!(ultimaFreada && ultimaFreada.veiculo === l.veiculo_id && ms - ultimaFreada.ms < 60_000)) {
          brutos.push({
            tipo: 'frenagem_brusca', veiculoId: l.veiculo_id, ms,
            lat: Number(l.latitude), lng: Number(l.longitude), placa: l.placa ?? '', local: l.endereco ?? '',
            detalhe: velAnt > 0 ? `Desaceleração forte a ${Math.round(velAnt)} km/h` : 'Freada forte registrada pelo rastreador',
          });
        }
        ultimaFreada = { veiculo: l.veiculo_id, ms };
      }
    }
    fecharTrecho();

    brutos.sort((a, b) => b.ms - a.ms);
    const lista = brutos.slice(0, MAX_EVENTOS).map((b) => ({ ...b, id: `${b.tipo}.${b.veiculoId}.${b.ms}` }));
    if (!lista.length) return [];

    const justs: any[] = await this.db.query(
      `SELECT evento_chave, texto, criado_em, status, resposta_gestor
         FROM justificativa_evento
        WHERE tenant_id = $1 AND motorista_id = $2 AND evento_chave = ANY($3::text[])`,
      [eu.tenantId, eu.motoristaId, lista.map((e) => e.id)],
    );
    const porChave = new Map(justs.map((j) => [j.evento_chave, j]));

    return lista.map((e) => {
      const j = porChave.get(e.id);
      return {
        id: e.id,
        tipo: e.tipo,
        quando: new Date(e.ms).toISOString(),
        local: String(e.local ?? '').slice(0, 120),
        detalhe: e.detalhe,
        lat: +e.lat.toFixed(5),
        lng: +e.lng.toFixed(5),
        placa: e.placa,
        justificativa: j
          ? {
              texto: j.texto,
              enviadaEm: new Date(j.criado_em).toISOString(),
              status: j.status === 'pendente' ? 'enviada' : j.status === 'aceita' ? 'aceita' : 'respondida',
              resposta: j.resposta_gestor ?? null,
            }
          : null,
      };
    });
  }

  // ── Montagem ──────────────────────────────────────────────
  private componentes(a: any) {
    const sc = (k: Chave) => num(a[k]);
    const pct = (k: string) => num(a[k]);
    const item = (chave: Chave, titulo: string, frase: (s: number) => string) => {
      const s = sc(chave);
      return { chave, titulo, peso: PESOS[chave], score: s === null ? 0 : Math.round(s), frase: s === null ? 'Este veículo não envia esse dado.' : frase(s), disponivel: s !== null };
    };
    return [
      item('faixa_verde', 'Faixa verde', (s) => s >= CORTE_BOM
        ? 'Você manteve bem o giro na faixa verde, onde o motor gasta menos.'
        : 'Dá pra ficar mais tempo com o giro na faixa verde, onde o motor gasta menos.'),
      item('embalo', 'Embalo', (s) => {
        const p = pct('perc_embalo');
        return p !== null ? `Em ${Math.round(p)}% do tempo você aproveitou o embalo, sem acelerar.`
          : s >= CORTE_BOM ? 'Você aproveitou bem o embalo.' : 'Dá pra aproveitar mais o embalo, tirando o pé antes.';
      }),
      item('motor_ocioso', 'Motor ligado parado', (s) => {
        const p = pct('perc_motor_ocioso');
        return p !== null ? `O motor ficou ligado parado além do normal em ${Math.round(p)}% do tempo.`
          : s >= CORTE_BOM ? 'Pouco tempo de motor ligado parado. Bom!' : 'O motor ficou bastante tempo ligado parado.';
      }),
      item('acelerando_critico', 'Acelerando acima do verde', (s) => s >= CORTE_BOM
        ? 'Bom controle do acelerador. Siga assim!'
        : 'Aliviar o pé no acelerador, principalmente na faixa do freio motor, ajuda a nota.'),
      item('excesso_velocidade', 'Velocidade', (s) => {
        const p = pct('perc_excesso_velocidade');
        return p !== null && p < 1 ? 'Quase sempre abaixo de 90 km/h. Siga assim.'
          : p !== null ? `Acima de 90 km/h em ${r1(p)}% do tempo em movimento.`
          : s >= CORTE_BOM ? 'Velocidade sob controle.' : 'Segurar a velocidade abaixo de 90 km/h ajuda a nota.';
      }),
    ];
  }

  private dicas(insights: any[], comps: ReturnType<MotoristaPainelService['componentes']>) {
    const ganho = (chave: Chave) => {
      const c = comps.find((x) => x.chave === chave);
      if (!c || !c.disponivel) return 0;
      return r1(((100 - c.score) * PESOS[chave]) / SOMA_PESOS / 2);   // metade do caminho até 100
    };
    // semPontos: a frenagem brusca não entra na nota, e o consumo é um elogio/aviso;
    // viram dicas sem prometer pontos (e vão para o fim da lista).
    const mapa: Record<string, { chave: Chave; titulo: (i: any) => string; semPontos?: boolean }> = {
      motor_ocioso:           { chave: 'motor_ocioso',       titulo: () => 'Desligue o motor nas paradas longas' },
      acelerador_critico:     { chave: 'acelerando_critico', titulo: () => 'Alivie o pé no acelerador' },
      freio_motor_acelerando: { chave: 'acelerando_critico', titulo: () => 'Na faixa do freio motor, solte o acelerador' },
      frenagem_brusca:        { chave: 'excesso_velocidade', titulo: () => 'Mais distância, menos freada forte', semPontos: true },
      consumo_kml:            { chave: 'faixa_verde',        titulo: (i) => (i.delta > 0 ? 'Seu consumo melhorou' : 'Sua média de consumo'), semPontos: true },
    };
    return (Array.isArray(insights) ? insights : [])
      .filter((i) => i && mapa[i.tipo] && typeof i.mensagem === 'string')
      .map((i) => ({
        tipo: String(i.tipo),
        componente: mapa[i.tipo].chave,
        titulo: mapa[i.tipo].titulo(i),
        explicacao: i.mensagem,
        ganhoPontos: mapa[i.tipo].semPontos ? 0 : ganho(mapa[i.tipo].chave),
      }))
      .sort((a, b) => b.ganhoPontos - a.ganhoPontos)
      .slice(0, 3);
  }

  private selos(x: { nota: number; notaMesAnterior: number | null; eventos: any[]; motoristaDoMes: boolean }) {
    const freadas = x.eventos.filter((e) => e.tipo === 'frenagem_brusca').map((e) => new Date(e.quando).getTime());
    const diasSemFreada = freadas.length
      ? Math.min(DIAS_EVENTOS, Math.floor((Date.now() - Math.max(...freadas)) / 86400_000))
      : DIAS_EVENTOS;
    const subiu = x.notaMesAnterior === null ? null : x.nota - x.notaMesAnterior;
    return [
      { id: 'evolucao', titulo: 'Evolução do mês', descricao: 'Subiu 5 pontos ou mais em relação ao mês passado', icone: 'ti-trending-up',
        conquistado: subiu !== null && subiu >= 5,
        progresso: subiu === null || subiu >= 5 ? undefined : `${subiu >= 0 ? '+' : ''}${String(r1(subiu)).replace('.', ',')} de 5 pontos` },
      { id: 'pe-leve', titulo: 'Pé leve', descricao: `${DIAS_EVENTOS} dias seguidos sem frenagem brusca`, icone: 'ti-feather',
        conquistado: diasSemFreada >= DIAS_EVENTOS, progresso: `${diasSemFreada} de ${DIAS_EVENTOS} dias` },
      { id: 'no-verde', titulo: 'No verde', descricao: `Nota do mês em ${CORTE_BOM} ou mais`, icone: 'ti-leaf',
        conquistado: x.nota >= CORTE_BOM },
      { id: 'motorista-do-mes', titulo: 'Motorista do mês', descricao: 'Maior nota da empresa no mês passado', icone: 'ti-trophy',
        conquistado: x.motoristaDoMes },
    ];
  }
}

// ── Funções soltas ──────────────────────────────────────────
function notasDoRanking(linhas: { motoristaId: string; nome: string; nota: number }[]) {
  return [...linhas]
    .sort((a, b) => b.nota - a.nota || String(a.nome).localeCompare(String(b.nome)))
    .map((l, i) => ({ ...l, nota: Number(l.nota), posicao: i + 1 }));
}

function nomeCurto(nome: string) {
  const p = String(nome ?? '').trim().split(/\s+/);
  return p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}.` : p[0] ?? '';
}

function lerChave(chave: string): { tipo: TipoEvento; veiculoId: string; ms: number } | null {
  const [tipo, veiculoId, ms] = String(chave ?? '').split('.');
  if (tipo !== 'frenagem_brusca' && tipo !== 'excesso_velocidade') return null;
  if (!UUID.test(veiculoId ?? '') || !/^\d{12,14}$/.test(ms ?? '')) return null;
  return { tipo, veiculoId, ms: Number(ms) };
}
