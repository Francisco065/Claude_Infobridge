import { Injectable }       from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource }       from 'typeorm';

/**
 * Fator de emissão do diesel.
 *
 * Fonte: EPE (2025), fatores de uso/queima da RenovaCalc, publicados no
 * "Relatório de Intensidade de Carbono" do MDIC (2025), Tabela A1:
 * óleo diesel A (sem biodiesel) = 3.098,8 g de CO₂ fóssil por kg queimado.
 * O CO₂ do biodiesel é biogênico (vem da planta) e não entra na conta.
 *
 * Conversão para litro: densidade de referência 0,840 kg/L (o diesel S10 da
 * ANP fica entre 0,815 e 0,850 kg/L a 20 °C) → 2,603 kg de CO₂ por litro de
 * diesel A. O diesel vendido na bomba é diesel B: só a parte fóssil emite
 * CO₂ fóssil, então o fator por litro abastecido é 2,603 × (1 − biodiesel).
 *
 * PERC_BIODIESEL é a mistura obrigatória considerada. Se o CNPE mudar a
 * mistura, basta trocar este número (o valor aparece na tela).
 */
export const FATOR_CO2 = {
  kgCo2PorKgDieselA: 3.0988,
  densidadeKgL: 0.84,
  percBiodiesel: 15,
  fonte: 'EPE (2025) / RenovaCalc, em "Relatório de Intensidade de Carbono", MDIC 2025, Tabela A1',
  fonteUrl: 'https://www.gov.br/mdic/pt-br/assuntos/sdic/setor-automotivo/Relatorio_Intensidade_de_carbono_AEA_2025_v15.12.25.pdf',
};
export const KG_CO2_POR_LITRO_DIESEL_A = +(FATOR_CO2.kgCo2PorKgDieselA * FATOR_CO2.densidadeKgL).toFixed(3); // 2,603
export const KG_CO2_POR_LITRO = +(KG_CO2_POR_LITRO_DIESEL_A * (1 - FATOR_CO2.percBiodiesel / 100)).toFixed(3); // 2,213

/**
 * Compensação: quanto plantar ou comprar para equilibrar o CO₂ do período.
 * É uma estimativa e não apaga a emissão.
 *
 * Árvores: estudo do Instituto Totum e da ESALQ/USP com a Fundação SOS Mata
 * Atlântica (2013), 2.496 árvores de 128 espécies nativas em restauração de
 * Mata Atlântica (SP e RJ): cada árvore retira em média 163,14 kg de CO₂e nos
 * primeiros 20 anos. A absorção é lenta (20 anos) e varia com espécie, solo e
 * clima; o próprio estudo é uma projeção a partir de plantios de 3 a 11 anos.
 *
 * Créditos: pela Lei 15.042/2024 (SBCE), art. 2º, um crédito de carbono e um
 * CRVE representam 1 tCO₂e. Sem preço: varia por projeto e por data.
 */
export const COMPENSACAO = {
  kgCo2PorArvore: 163.14,
  anosArvore: 20,
  fonteArvore: 'Instituto Totum e ESALQ/USP com a Fundação SOS Mata Atlântica (2013), restauração de Mata Atlântica',
  fonteArvoreUrl: 'https://www.sosma.org.br/noticias/cada-arvore-da-mata-atlantica-chega-a-retirar-163-kg-de-gas-carbonico-da-atmosfera/',
  tCo2PorCredito: 1,
  fonteCredito: 'Lei 15.042/2024 (Sistema Brasileiro de Comércio de Emissões), art. 2º',
  fonteCreditoUrl: 'https://www.planalto.gov.br/ccivil_03/_Ato2023-2026/2024/Lei/L15042.htm',
};

// Leituras com motor ligado e parado só contam para medir litros/hora se o
// intervalo entre elas for curto e o salto do contador for plausível.
const DT_MAX_OCIOSO_S = 600;
const LITROS_MAX_POR_INTERVALO = 5;
// Precisa de pelo menos 30 min de marcha lenta medida para confiar no L/h.
const MIN_SEGUNDOS_TAXA = 1800;

const r1 = (n: number | null) => (n == null ? null : Math.round(n * 10) / 10);
const r2 = (n: number | null) => (n == null ? null : Math.round(n * 100) / 100);
const num = (x: any) => (x === null || x === undefined ? null : Number(x));

export type ParIndicador = {
  motoristaId: string; nome: string; veiculoId: string; placa: string; modelo: string | null;
  mes: string; km: number; litros: number | null;
  ociosoS: number; totalS: number;
  /** Km/L de referência do cadastro do veículo (consumo_referencia_kml). */
  kmLRef?: number | null;
};
export type TaxaOcioso = { veiculoId: string; litros: number; segundos: number };

function mesAnteriorDe(ym: string) {
  const [a, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
function fimDoMes(ym: string) {
  const [a, m] = ym.split('-').map(Number);
  return `${ym}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`;
}

/**
 * Monta a resposta da tela a partir dos indicadores mensais (mês e mês
 * anterior), da taxa de litros/hora parado medida pelo contador do motor e
 * da série diária. Função pura para poder ser testada sem banco.
 */
export function montarCarbono(
  mes: string,
  pares: ParIndicador[],
  taxas: TaxaOcioso[],
  diario: { dia: string; litros: number; litrosEstimados?: number }[],
) {
  const mesAnt = mesAnteriorDe(mes);
  // Veículo sem consumo medido no mês (nem contador do motor, nem nível do
  // tanque com capacidade) mas com km rodado e km/L de referência cadastrado:
  // litros estimados = km ÷ km/L de referência. Só vale por veículo e por mês
  // inteiro, para não misturar medido com estimado no mesmo veículo.
  const medidoNoMes = new Set<string>();
  for (const p of pares) if (p.litros != null && p.litros > 0) medidoNoMes.add(`${p.veiculoId}|${p.mes}`);
  const estimadoNoMes = new Set<string>();
  pares = pares.map((p) => {
    const ref = p.kmLRef != null && p.kmLRef > 0 ? p.kmLRef : null;
    if (medidoNoMes.has(`${p.veiculoId}|${p.mes}`) || ref == null || !(p.km > 0)) return p;
    estimadoNoMes.add(`${p.veiculoId}|${p.mes}`);
    return { ...p, litros: p.km / ref };
  });
  const kg = (l: number | null) => (l == null ? null : l * KG_CO2_POR_LITRO);
  const lph = new Map<string, number>();
  for (const t of taxas) {
    if (t.segundos >= MIN_SEGUNDOS_TAXA && t.litros > 0) lph.set(t.veiculoId, t.litros / (t.segundos / 3600));
  }

  // ── Por veículo ───────────────────────────────────────────
  type Acum = { km: number; litros: number; temLitros: boolean; ociosoS: number; totalS: number };
  const novo = (): Acum => ({ km: 0, litros: 0, temLitros: false, ociosoS: 0, totalS: 0 });
  const soma = (a: Acum, p: ParIndicador) => {
    a.km += p.km || 0;
    if (p.litros != null && p.litros > 0) { a.litros += p.litros; a.temLitros = true; }
    a.ociosoS += p.ociosoS || 0;
    a.totalS += p.totalS || 0;
  };
  const veic = new Map<string, { placa: string; modelo: string | null; motoristas: Set<string>; atual: Acum; ant: Acum }>();
  for (const p of pares) {
    if (!veic.has(p.veiculoId)) veic.set(p.veiculoId, { placa: p.placa, modelo: p.modelo, motoristas: new Set(), atual: novo(), ant: novo() });
    const v = veic.get(p.veiculoId)!;
    if (p.mes === mes) { soma(v.atual, p); v.motoristas.add(p.nome); }
    else if (p.mes === mesAnt) soma(v.ant, p);
  }

  const veiculos = [...veic.entries()]
    .filter(([, v]) => v.atual.km > 0 || v.atual.temLitros || v.atual.totalS > 0)
    .map(([id, v]) => {
      const a = v.atual, b = v.ant;
      const litros = a.temLitros ? a.litros : null;
      const estimado = estimadoNoMes.has(`${id}|${mes}`);
      const estimadoAnt = estimadoNoMes.has(`${id}|${mesAnt}`);
      // Km/L e economia só com consumo medido: o estimado é o próprio km/L de referência.
      const kmL = !estimado && litros && a.km > 0 ? a.km / litros : null;
      const kmLAnt = !estimadoAnt && b.temLitros && b.litros > 0 && b.km > 0 ? b.km / b.litros : null;
      // Litros que o mesmo km teria gasto com o km/L do mês anterior, menos os
      // litros reais. Positivo = deixou de queimar; negativo = queimou a mais.
      const litrosEconomia = !estimado && litros != null && kmLAnt ? a.km / kmLAnt - litros : null;
      const taxa = lph.get(id) ?? null;
      const horasOcioso = a.ociosoS / 3600;
      const percOcioso = a.totalS > 0 ? (a.ociosoS / a.totalS) * 100 : null;
      const percOciosoAnt = b.totalS > 0 ? (b.ociosoS / b.totalS) * 100 : null;
      // Horas paradas a menos que no mês anterior, na mesma proporção do tempo
      // de uso (o mês corrente ainda não fechou, então compara a fatia, não o total).
      const horasOciosoMenos = percOcioso != null && percOciosoAnt != null
        ? ((percOciosoAnt - percOcioso) / 100) * (a.totalS / 3600) : null;
      return {
        veiculoId: id,
        placa: v.placa,
        modelo: v.modelo,
        motoristas: [...v.motoristas].sort(),
        estimado,
        km: r1(a.km)!,
        litros: r1(litros),
        kgCo2: r1(kg(litros)),
        gCo2PorKm: litros != null && a.km > 0 ? Math.round((kg(litros)! * 1000) / a.km) : null,
        kmL: r2(kmL),
        kmLAnterior: r2(kmLAnt),
        litrosEconomia: r1(litrosEconomia),
        kgCo2Evitado: r1(litrosEconomia == null ? null : litrosEconomia * KG_CO2_POR_LITRO),
        horasOcioso: r1(horasOcioso)!,
        percOcioso: r1(percOcioso),
        percOciosoAnterior: r1(percOciosoAnt),
        litrosPorHoraParado: r2(taxa),
        kgCo2Ocioso: taxa != null ? r1(horasOcioso * taxa * KG_CO2_POR_LITRO) : null,
        kgCo2EvitadoOcioso: taxa != null && horasOciosoMenos != null
          ? r1(horasOciosoMenos * taxa * KG_CO2_POR_LITRO) : null,
      };
    })
    .sort((x, y) => (y.kgCo2 ?? -1) - (x.kgCo2 ?? -1) || y.km - x.km);

  // ── Por motorista (só o mês) ──────────────────────────────
  const mot = new Map<string, { nome: string; placas: Set<string>; km: number; litros: number; temLitros: boolean; estimado: boolean; ociosoS: number; kgOcioso: number; temOcioso: boolean }>();
  for (const p of pares.filter((x) => x.mes === mes)) {
    if (!mot.has(p.motoristaId)) mot.set(p.motoristaId, { nome: p.nome, placas: new Set(), km: 0, litros: 0, temLitros: false, estimado: false, ociosoS: 0, kgOcioso: 0, temOcioso: false });
    const m = mot.get(p.motoristaId)!;
    if (estimadoNoMes.has(`${p.veiculoId}|${mes}`)) m.estimado = true;
    m.placas.add(p.placa);
    m.km += p.km || 0;
    if (p.litros != null && p.litros > 0) { m.litros += p.litros; m.temLitros = true; }
    m.ociosoS += p.ociosoS || 0;
    const taxa = lph.get(p.veiculoId);
    if (taxa != null) { m.kgOcioso += ((p.ociosoS || 0) / 3600) * taxa * KG_CO2_POR_LITRO; m.temOcioso = true; }
  }
  const motoristas = [...mot.entries()].map(([id, m]) => {
    const litros = m.temLitros ? m.litros : null;
    return {
      motoristaId: id, nome: m.nome, placas: [...m.placas].sort(), estimado: m.estimado,
      km: r1(m.km)!, litros: r1(litros), kgCo2: r1(kg(litros)),
      gCo2PorKm: litros != null && m.km > 0 ? Math.round((kg(litros)! * 1000) / m.km) : null,
      kmL: !m.estimado && litros && m.km > 0 ? r2(m.km / litros) : null,
      horasOcioso: r1(m.ociosoS / 3600)!,
      kgCo2Ocioso: m.temOcioso ? r1(m.kgOcioso) : null,
    };
  }).sort((x, y) => (x.gCo2PorKm ?? Infinity) - (y.gCo2PorKm ?? Infinity));

  // ── Totais ────────────────────────────────────────────────
  const somaN = (xs: (number | null)[]) => {
    const v = xs.filter((x): x is number => x != null);
    return v.length ? v.reduce((s, x) => s + x, 0) : null;
  };
  const kmTotal = veiculos.reduce((s, v) => s + v.km, 0);
  const litrosTotal = somaN(veiculos.map((v) => v.litros));
  const kmComLitros = veiculos.filter((v) => v.litros != null).reduce((s, v) => s + v.km, 0);
  const medidos = veiculos.filter((v) => v.litros != null && !v.estimado);
  const litrosMedidos = medidos.reduce((s, v) => s + (v.litros ?? 0), 0);
  const kmMedidos = medidos.reduce((s, v) => s + v.km, 0);
  const antes = [...veic.values()].map((v) => v.ant);
  const litrosAnt = antes.some((b) => b.temLitros) ? antes.reduce((s, b) => s + (b.temLitros ? b.litros : 0), 0) : null;
  const kmAntComLitros = antes.filter((b) => b.temLitros).reduce((s, b) => s + b.km, 0);
  const economias = veiculos.map((v) => v.kgCo2Evitado).filter((x): x is number => x != null);
  const ocioso = veiculos.map((v) => v.kgCo2EvitadoOcioso).filter((x): x is number => x != null);

  let acum = 0;
  const serie = diario.map((d) => {
    const k = d.litros * KG_CO2_POR_LITRO;
    acum += k;
    return {
      dia: d.dia, litros: r1(d.litros)!, kgCo2: r1(k)!, kgCo2Acumulado: r1(acum)!,
      kgCo2Estimado: r1((d.litrosEstimados ?? 0) * KG_CO2_POR_LITRO)!,
    };
  });

  return {
    mes,
    mesAnterior: mesAnt,
    periodoInicio: `${mes}-01`,
    periodoFim: fimDoMes(mes),
    fator: {
      kgCo2PorLitro: KG_CO2_POR_LITRO,
      kgCo2PorLitroDieselA: KG_CO2_POR_LITRO_DIESEL_A,
      kgCo2PorKgDieselA: FATOR_CO2.kgCo2PorKgDieselA,
      densidadeKgL: FATOR_CO2.densidadeKgL,
      percBiodiesel: FATOR_CO2.percBiodiesel,
      fonte: FATOR_CO2.fonte,
      fonteUrl: FATOR_CO2.fonteUrl,
    },
    totais: {
      km: r1(kmTotal)!,
      litros: r1(litrosTotal),
      kgCo2: r1(kg(litrosTotal)),
      gCo2PorKm: litrosTotal != null && kmComLitros > 0 ? Math.round((kg(litrosTotal)! * 1000) / kmComLitros) : null,
      kmL: litrosMedidos > 0 && kmMedidos > 0 ? r2(kmMedidos / litrosMedidos) : null,
      litrosAnterior: r1(litrosAnt),
      kgCo2Anterior: r1(kg(litrosAnt)),
      kmLAnterior: litrosAnt && kmAntComLitros > 0 ? r2(kmAntComLitros / litrosAnt) : null,
      kgCo2Evitado: economias.length ? r1(economias.filter((x) => x > 0).reduce((s, x) => s + x, 0)) : null,
      kgCo2AMais: economias.length ? r1(-economias.filter((x) => x < 0).reduce((s, x) => s + x, 0)) : null,
      veiculosComparados: economias.length,
      horasOcioso: r1(veiculos.reduce((s, v) => s + v.horasOcioso, 0))!,
      kgCo2Ocioso: r1(somaN(veiculos.map((v) => v.kgCo2Ocioso))),
      kgCo2EvitadoOcioso: ocioso.length ? r1(ocioso.reduce((s, x) => s + x, 0)) : null,
      veiculosComTaxaOcioso: veiculos.filter((v) => v.litrosPorHoraParado != null).length,
      veiculosSemConsumo: veiculos.filter((v) => v.litros == null).map((v) => v.placa),
      veiculosEstimados: veiculos.filter((v) => v.estimado).map((v) => v.placa),
      litrosEstimados: r1(veiculos.filter((v) => v.estimado).reduce((s, v) => s + (v.litros ?? 0), 0)),
    },
    compensacao: compensacaoDe(kg(litrosTotal)),
    veiculos,
    motoristas,
    diario: serie,
  };
}

/** Árvores e créditos que equilibrariam esse CO₂ (arredondados para cima). */
export function compensacaoDe(kgCo2: number | null) {
  const base = {
    kgCo2PorArvore: COMPENSACAO.kgCo2PorArvore, anosArvore: COMPENSACAO.anosArvore,
    fonteArvore: COMPENSACAO.fonteArvore, fonteArvoreUrl: COMPENSACAO.fonteArvoreUrl,
    tCo2PorCredito: COMPENSACAO.tCo2PorCredito,
    fonteCredito: COMPENSACAO.fonteCredito, fonteCreditoUrl: COMPENSACAO.fonteCreditoUrl,
  };
  if (kgCo2 == null || kgCo2 <= 0) return { ...base, tCo2: null, arvores: null, creditos: null };
  const t = kgCo2 / 1000;
  return {
    ...base,
    tCo2: r2(t),
    arvores: Math.ceil(kgCo2 / COMPENSACAO.kgCo2PorArvore),
    creditos: Math.ceil(t / COMPENSACAO.tCo2PorCredito - 1e-9),
  };
}

@Injectable()
export class CarbonoService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async carbono(tenantId: string, mes?: string, empresaId?: string) {
    const empresa = empresaId ?? null;
    const meses: { mes: string }[] = await this.db.query(
      `SELECT DISTINCT to_char(i.periodo_inicio, 'YYYY-MM') AS mes
         FROM indicador_periodo i
         JOIN motoristas m ON m.id = i.motorista_id
        WHERE i.tenant_id = $1 AND i.tipo_periodo = 'mensal'
          AND (COALESCE(i.km_total, 0) > 0 OR COALESCE(i.consumo_total_litros, 0) > 0)
          AND ($2::uuid IS NULL OR m.empresa_id = $2::uuid)
        ORDER BY 1 DESC
        LIMIT 24`,
      [tenantId, empresa],
    );
    const mesesDisponiveis = meses.map((r) => r.mes);
    const mesAtivo = mes ?? mesesDisponiveis[0];
    if (!mesAtivo) {
      return { ...montarCarbono(this.mesHoje(), [], [], []), mes: null, mesesDisponiveis, parcial: false };
    }
    const mesAnt = mesAnteriorDe(mesAtivo);

    // Indicadores mensais do mês e do anterior. DISTINCT ON fica com o
    // período mais completo de cada par (mesma deduplicação da Performance).
    const pares: any[] = await this.db.query(
      `SELECT ip.motorista_id::text AS "motoristaId", m.nome AS "nome",
              ip.veiculo_id::text  AS "veiculoId", v.placa AS "placa",
              NULLIF(TRIM(CONCAT_WS(' ', v.marca, v.modelo)), '') AS "modelo",
              to_char(ip.periodo_inicio, 'YYYY-MM') AS "mes",
              COALESCE(ip.km_total, 0)::float AS "km",
              ip.consumo_total_litros::float AS "litros",
              v.consumo_referencia_kml::float AS "kmLRef",
              COALESCE(ip.tempo_motor_ocioso_penalizado_s, 0)::int AS "ociosoS",
              COALESCE(ip.tempo_total_s, 0)::int AS "totalS"
         FROM (
           SELECT DISTINCT ON (motorista_id, veiculo_id, periodo_inicio) *
             FROM indicador_periodo
            WHERE tenant_id = $1 AND tipo_periodo = 'mensal'
              AND periodo_inicio IN (($2 || '-01')::date, ($3 || '-01')::date)
            ORDER BY motorista_id, veiculo_id, periodo_inicio, periodo_fim DESC
         ) ip
         JOIN veiculos v   ON v.id = ip.veiculo_id
         JOIN motoristas m ON m.id = ip.motorista_id
        WHERE ($4::uuid IS NULL OR m.empresa_id = $4::uuid)`,
      [tenantId, mesAtivo, mesAnt, empresa],
    );

    // Litros por hora com o motor ligado e o veículo parado, medidos pelo
    // contador de consumo do motor (CAN/OBD) no mês. LAG só sobre leituras
    // com contador, como o worker faz.
    const taxas: any[] = await this.db.query(
      `SELECT veiculo_id::text AS "veiculoId",
              COALESCE(SUM(d_l), 0)::float AS "litros",
              COALESCE(SUM(dt), 0)::float AS "segundos"
         FROM (
           SELECT lt.veiculo_id, lt.is_motor_ocioso, lt.rpm,
                  LAG(lt.is_motor_ocioso) OVER w AS ocioso_ant,
                  lt.consumo_total_l - LAG(lt.consumo_total_l) OVER w AS d_l,
                  EXTRACT(EPOCH FROM (lt.ts - LAG(lt.ts) OVER w)) AS dt
             FROM leitura_telemetria lt
             JOIN veiculos v ON v.id = lt.veiculo_id
            WHERE lt.tenant_id = $1
              AND lt.ts >= (($2 || '-01')::date AT TIME ZONE 'America/Sao_Paulo')
              AND lt.ts <  ((($2 || '-01')::date + interval '1 month') AT TIME ZONE 'America/Sao_Paulo')
              AND lt.consumo_total_l IS NOT NULL AND lt.consumo_total_l > 0
              AND ($3::uuid IS NULL OR v.empresa_id = $3::uuid)
           WINDOW w AS (PARTITION BY lt.veiculo_id ORDER BY lt.ts)
         ) s
        -- rpm > 0: motor girando de verdade (chave ligada com motor desligado
        -- não entra, como no cálculo do motor ocioso do worker).
        WHERE is_motor_ocioso IS TRUE AND ocioso_ant IS TRUE AND rpm > 0
          AND dt > 0 AND dt <= $4
          AND d_l >= 0 AND d_l <= $5
        GROUP BY veiculo_id`,
      [tenantId, mesAtivo, empresa, DT_MAX_OCIOSO_S, LITROS_MAX_POR_INTERVALO],
    );

    // Litros por dia: contador do motor quando o veículo envia; senão queda do
    // nível do tanque × capacidade (mesma prioridade do worker).
    const diario: any[] = await this.db.query(
      `WITH lt AS (
         SELECT lt.veiculo_id, (lt.ts AT TIME ZONE 'America/Sao_Paulo')::date AS dia,
                lt.ts, lt.consumo_total_l, lt.nivel_combustivel_pct, v.capacidade_tanque_l AS cap
           FROM leitura_telemetria lt
           JOIN veiculos v ON v.id = lt.veiculo_id
          WHERE lt.tenant_id = $1
            AND lt.ts >= (($2 || '-01')::date AT TIME ZONE 'America/Sao_Paulo')
            AND lt.ts <  ((($2 || '-01')::date + interval '1 month') AT TIME ZONE 'America/Sao_Paulo')
            AND ($3::uuid IS NULL OR v.empresa_id = $3::uuid)
       ),
       cont AS (
         SELECT veiculo_id, dia, SUM(d) AS litros
           FROM (SELECT veiculo_id, dia,
                        consumo_total_l - LAG(consumo_total_l) OVER (PARTITION BY veiculo_id ORDER BY ts) AS d
                   FROM lt WHERE consumo_total_l IS NOT NULL) s
          WHERE d > 0 AND d <= 50
          GROUP BY veiculo_id, dia
       ),
       niv AS (
         SELECT veiculo_id, dia, SUM(LEAST(GREATEST(ant - nivel, 0), 100)) * MAX(cap) / 100.0 AS litros
           FROM (SELECT veiculo_id, dia, cap, nivel_combustivel_pct AS nivel,
                        LAG(nivel_combustivel_pct) OVER (PARTITION BY veiculo_id ORDER BY ts) AS ant
                   FROM lt WHERE nivel_combustivel_pct IS NOT NULL) s
          WHERE cap IS NOT NULL
          GROUP BY veiculo_id, dia
       ),
       -- Um veículo com contador no mês usa só o contador (não mistura fontes).
       com_contador AS (SELECT DISTINCT veiculo_id FROM cont WHERE litros > 0),
       com_nivel AS (SELECT DISTINCT veiculo_id FROM niv WHERE litros > 0),
       -- Sem nenhuma medição no mês: km rodado do dia ÷ km/L de referência.
       est AS (
         SELECT k.veiculo_id, k.dia, SUM(k.km) / MAX(v.consumo_referencia_kml) AS litros
           FROM (SELECT veiculo_id, dia, km FROM (
                   SELECT lt.veiculo_id, (lt.ts AT TIME ZONE 'America/Sao_Paulo')::date AS dia, lt.km_rodado AS km
                     FROM leitura_telemetria lt
                     JOIN veiculos v ON v.id = lt.veiculo_id
                    WHERE lt.tenant_id = $1
                      AND lt.ts >= (($2 || '-01')::date AT TIME ZONE 'America/Sao_Paulo')
                      AND lt.ts <  ((($2 || '-01')::date + interval '1 month') AT TIME ZONE 'America/Sao_Paulo')
                      AND ($3::uuid IS NULL OR v.empresa_id = $3::uuid)
                      AND lt.km_rodado > 0) x) k
           JOIN veiculos v ON v.id = k.veiculo_id
          WHERE v.consumo_referencia_kml > 0
            AND k.veiculo_id NOT IN (SELECT veiculo_id FROM com_contador)
            AND k.veiculo_id NOT IN (SELECT veiculo_id FROM com_nivel)
          GROUP BY k.veiculo_id, k.dia
       )
       SELECT dia::text AS "dia", ROUND(SUM(litros)::numeric, 2)::float AS "litros",
              ROUND(SUM(CASE WHEN fonte = 'est' THEN litros ELSE 0 END)::numeric, 2)::float AS "litrosEstimados"
         FROM (
           SELECT veiculo_id, dia, litros, 'med' AS fonte FROM cont
           UNION ALL
           SELECT n.veiculo_id, n.dia, n.litros, 'med' FROM niv n
            WHERE n.veiculo_id NOT IN (SELECT veiculo_id FROM com_contador)
           UNION ALL
           SELECT veiculo_id, dia, litros, 'est' FROM est
         ) u
        GROUP BY dia
        ORDER BY dia`,
      [tenantId, mesAtivo, empresa],
    );

    const resp = montarCarbono(
      mesAtivo,
      pares.map((p) => ({ ...p, km: Number(p.km), litros: num(p.litros), kmLRef: num(p.kmLRef), ociosoS: Number(p.ociosoS), totalS: Number(p.totalS) })),
      taxas.map((t) => ({ veiculoId: t.veiculoId, litros: Number(t.litros), segundos: Number(t.segundos) })),
      diario.map((d) => ({ dia: d.dia, litros: Number(d.litros), litrosEstimados: Number(d.litrosEstimados ?? 0) })),
    );
    return { ...resp, mesesDisponiveis, parcial: mesAtivo === this.mesHoje() };
  }

  private mesHoje() {
    const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }
}
