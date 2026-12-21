// Cálculos de margem, payback e retorno por cliente — telas Margem e Simulador.
// Funções puras (sem React, sem fetch): a tela de Margem usa os contratos salvos,
// o Simulador usa os mesmos cálculos com valores digitados, sem salvar nada.
// Base: planilha "Retorno por veículo em comodato" (15/12/2026).

export type FaixaPlataforma = { ate: number; valor: number };
/** Item de custo com nome livre. Fixo = por mês (rateado pela frota); variável = por veículo/mês. */
export type CustoItem = { nome: string; valor: number };
/** preco = compra (null = sem preço de compra); aluguelMensal = comodato com o fornecedor, por aparelho/mês (null = ainda sem valor). */
export type Equipamento = { codigo: string; nome: string; fornecedor?: string | null; preco: number | null; aluguelMensal: number | null };

export type ConfigMargem = {
  custosVariaveis: CustoItem[];
  plataformaFaixas: FaixaPlataforma[];
  plataformaMinimo: number;
  custosFixos: CustoItem[];
  equipamentos: Equipamento[];
  custoInstalacao: number;
  impostosPerc: number;
  metaPaybackMeses: number;
  salvo?: boolean;
};

export type ModeloContrato = "comodato" | "venda" | "so_plataforma";

export const MODELOS: { v: ModeloContrato; label: string; explica: string }[] = [
  { v: "comodato", label: "Comodato", explica: "A Infobridge compra o aparelho, ele continua dela, e o cliente paga a mensalidade." },
  { v: "venda", label: "Venda do aparelho", explica: "O cliente compra o aparelho. O preço de venda abate o custo." },
  { v: "so_plataforma", label: "Só plataforma", explica: "O cliente já tem o aparelho. A Infobridge cobra só o uso do sistema." },
];
export type Aquisicao = "compra" | "aluguel";
export const AQUISICOES: { v: Aquisicao; label: string; explica: string }[] = [
  { v: "compra", label: "Aparelho comprado", explica: "A Infobridge paga o aparelho no começo e recupera com a mensalidade." },
  { v: "aluguel", label: "Aparelho alugado", explica: "Comodato com o fornecedor: sem compra, paga um aluguel por aparelho todo mês." },
];

export const modeloLabel = (m?: string) => MODELOS.find((x) => x.v === m)?.label ?? m ?? "—";

/** Campos do contrato que entram na conta (o mesmo formato da API). */
export type TermosContrato = {
  modelo: ModeloContrato;
  /** Só no comodato. Sem valor = compra. */
  aquisicao?: Aquisicao;
  /** Para achar o aluguel no cadastro de equipamentos. */
  equipamentoCodigo?: string | null;
  /** Aluguel por aparelho/mês digitado na hora (simulador). Sem valor = usa o do cadastro. */
  aluguelMensal?: number | null;
  custoEquipamento: number;
  precoVendaEquipamento: number;
  quantidadeVeiculos: number;
  mensalidade: number;
  fidelidadeMeses: number;
  taxaAdesao: number;
  custoInstalacao: number;
};

export type Contrato = TermosContrato & {
  id: string;
  empresaId: string;
  aquisicao: Aquisicao;
  equipamentoCodigo: string | null;
  inicio: string | null;
  observacao: string | null;
  ativo: boolean;
  empresa: { id: string; nome: string; nomeFantasia?: string; ativo: boolean } | null;
  veiculosCadastrados: number;
};

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v) || 0);

/** Preço da plataforma por unidade na faixa em que a frota inteira cai. */
export function precoFaixa(frota: number, faixas: FaixaPlataforma[]): number {
  const ord = [...faixas].sort((a, b) => a.ate - b.ate);
  if (ord.length === 0) return 0;
  const f = ord.find((x) => frota <= x.ate) ?? ord[ord.length - 1];
  return num(f.valor);
}

export type CustosVeiculo = {
  frota: number;          // frota usada no rateio (mínimo 1)
  precoFaixa: number;     // R$ por unidade na faixa da plataforma
  variaveis: number;      // soma dos custos por veículo (chip...)
  plataforma: number;     // por veículo, já com o mínimo mensal rateado
  fixos: number;          // custos fixos do mês rateados por veículo
  total: number;          // variáveis + plataforma + fixos (sem aluguel de aparelho)
  plataformaTotal: number;
  fixosTotal: number;
  minimoAplicado: boolean;
};

/** Custo mensal de cada veículo, com plataforma e custos fixos rateados pela frota inteira. */
export function custosPorVeiculo(cfg: ConfigMargem, frotaTotal: number): CustosVeiculo {
  const frota = Math.max(1, Math.round(num(frotaTotal)));
  const preco = precoFaixa(frota, cfg.plataformaFaixas);
  const pelaFaixa = frota * preco;
  const plataformaTotal = Math.max(num(cfg.plataformaMinimo), pelaFaixa);
  const fixosTotal = cfg.custosFixos.reduce((s, c) => s + num(c.valor), 0);
  const variaveis = (cfg.custosVariaveis ?? []).reduce((s, c) => s + num(c.valor), 0);
  const plataforma = plataformaTotal / frota;
  const fixos = fixosTotal / frota;
  return {
    frota, precoFaixa: preco, variaveis, plataforma, fixos, total: variaveis + plataforma + fixos,
    plataformaTotal, fixosTotal, minimoAplicado: num(cfg.plataformaMinimo) > pelaFaixa,
  };
}

/** O que a Infobridge põe do bolso por veículo para começar o contrato (negativo = entra dinheiro). */
export function alugado(t: TermosContrato): boolean {
  return t.modelo === "comodato" && t.aquisicao === "aluguel";
}

/** Aluguel por aparelho/mês do contrato: o digitado, senão o do cadastro. null = sem valor ainda. */
export function aluguelDoContrato(cfg: ConfigMargem, t: TermosContrato): number | null {
  if (!alugado(t)) return 0;
  if (t.aluguelMensal != null && Number.isFinite(Number(t.aluguelMensal))) return num(t.aluguelMensal);
  const q = cfg.equipamentos.find((x) => x.codigo === t.equipamentoCodigo);
  return q && q.aluguelMensal != null ? num(q.aluguelMensal) : null;
}

export function investimentoPorVeiculo(t: TermosContrato): number {
  const aparelho = t.modelo === "so_plataforma" || alugado(t) ? 0 : num(t.custoEquipamento);
  const venda = t.modelo === "venda" ? num(t.precoVendaEquipamento) : 0;
  return aparelho + num(t.custoInstalacao) - num(t.taxaAdesao) - venda;
}

export type Situacao = "na_meta" | "no_contrato" | "nao_paga";

export type ResultadoContrato = {
  custos: CustosVeiculo;
  // por veículo, por mês
  mensalidade: number;
  impostos: number;
  aluguel: number;             // aluguel do aparelho por mês (0 se comprado)
  aluguelSemValor: boolean;    // alugado, mas o aluguel ainda não foi cadastrado
  custoVeiculo: number;        // custos.total + aluguel
  margemVeiculo: number;
  margemPerc: number | null;   // margem / mensalidade
  investimentoVeiculo: number;
  paybackMeses: number | null; // null = nunca paga (margem ≤ 0)
  lucroVeiculoFim: number;     // no fim da fidelidade
  mensalidadeMinima: number;   // para pagar o investimento na meta de payback
  // contrato inteiro
  veiculos: number;
  receitaMensal: number;
  margemMensal: number;
  investimento: number;
  lucroFim: number;
  situacao: Situacao;
};

/** Resultado de um contrato, com a frota total da Infobridge usada no rateio. */
export function calcularContrato(cfg: ConfigMargem, t: TermosContrato, frotaTotal: number): ResultadoContrato {
  const custos = custosPorVeiculo(cfg, frotaTotal);
  const imp = Math.min(Math.max(num(cfg.impostosPerc), 0), 99) / 100;
  const mensalidade = num(t.mensalidade);
  const impostos = mensalidade * imp;
  const aluguelValor = aluguelDoContrato(cfg, t);
  const aluguel = aluguelValor ?? 0;
  const custoVeiculo = custos.total + aluguel;
  const margemVeiculo = mensalidade - impostos - custoVeiculo;
  const inv = investimentoPorVeiculo(t);
  const fid = Math.max(1, Math.round(num(t.fidelidadeMeses)));
  const payback = inv <= 0 ? 0 : margemVeiculo > 0 ? inv / margemVeiculo : null;
  const meta = Math.max(1, num(cfg.metaPaybackMeses));
  const veiculos = Math.max(0, Math.round(num(t.quantidadeVeiculos)));
  const lucroVeiculoFim = margemVeiculo * fid - inv;
  const situacao: Situacao = payback == null || payback > fid ? "nao_paga" : payback <= meta ? "na_meta" : "no_contrato";
  return {
    custos, mensalidade, impostos, aluguel, aluguelSemValor: aluguelValor == null, custoVeiculo, margemVeiculo,
    margemPerc: mensalidade > 0 ? margemVeiculo / mensalidade : null,
    investimentoVeiculo: inv, paybackMeses: payback, lucroVeiculoFim,
    mensalidadeMinima: (Math.max(inv, 0) / meta + custoVeiculo) / (1 - imp),
    veiculos,
    receitaMensal: mensalidade * veiculos,
    margemMensal: margemVeiculo * veiculos,
    investimento: inv * veiculos,
    lucroFim: lucroVeiculoFim * veiculos,
    situacao,
  };
}

/** Saldo acumulado do contrato mês a mês: começa em −investimento e soma a margem de cada mês. */
export function saldoMesAMes(r: ResultadoContrato, meses: number): number[] {
  const n = Math.max(1, Math.round(meses));
  return Array.from({ length: n + 1 }, (_, m) => r.margemMensal * m - r.investimento);
}

/** Meses inteiros desde o início do contrato até hoje (null sem data). */
export function mesesDecorridos(inicio: string | null | undefined, hoje = new Date()): number | null {
  if (!inicio || !/^\d{4}-\d{2}-\d{2}/.test(inicio)) return null;
  const [a, m, d] = inicio.slice(0, 10).split("-").map(Number);
  let meses = (hoje.getFullYear() - a) * 12 + (hoje.getMonth() + 1 - m);
  if (hoje.getDate() < d) meses -= 1;
  return Math.max(0, meses);
}

/** Frota que entra no rateio: soma dos veículos dos contratos ativos. */
export function frotaDosContratos(contratos: Pick<Contrato, "ativo" | "quantidadeVeiculos">[]): number {
  return contratos.filter((c) => c.ativo).reduce((s, c) => s + Math.max(0, Math.round(num(c.quantidadeVeiculos))), 0);
}

export type LinhaMargem = { contrato: Contrato; r: ResultadoContrato; meses: number | null; saldoHoje: number | null };

export type ResumoCarteira = {
  frota: number;
  custos: CustosVeiculo;
  receitaMensal: number;
  impostosMensal: number;
  custoMensal: number;
  margemMensal: number;
  margemPerc: number | null;
  investimento: number;
  paybackMeses: number | null;
  lucroFim: number;
  aluguelMensal: number;          // aluguel de aparelhos da carteira por mês
  contratosSemAluguel: number;    // alugados sem valor de aluguel cadastrado
  linhas: LinhaMargem[];
};

/** Todos os contratos ativos com o mesmo rateio de custos, e os totais da carteira. */
export function resumirCarteira(cfg: ConfigMargem, contratos: Contrato[], hoje = new Date()): ResumoCarteira {
  const frota = frotaDosContratos(contratos);
  const custos = custosPorVeiculo(cfg, frota);
  const linhas: LinhaMargem[] = contratos.map((c) => {
    const r = calcularContrato(cfg, c, frota);
    const meses = mesesDecorridos(c.inicio, hoje);
    const saldoHoje = meses == null ? null : r.margemMensal * Math.min(meses, Math.max(1, c.fidelidadeMeses)) - r.investimento;
    return { contrato: c, r, meses, saldoHoje };
  });
  const ativos = linhas.filter((l) => l.contrato.ativo);
  const soma = (f: (l: LinhaMargem) => number) => ativos.reduce((s, l) => s + f(l), 0);
  const receitaMensal = soma((l) => l.r.receitaMensal);
  const impostosMensal = soma((l) => l.r.impostos * l.r.veiculos);
  const custoMensal = soma((l) => l.r.custoVeiculo * l.r.veiculos);
  const margemMensal = soma((l) => l.r.margemMensal);
  const investimento = soma((l) => l.r.investimento);
  return {
    frota, custos, receitaMensal, impostosMensal, custoMensal, margemMensal,
    margemPerc: receitaMensal > 0 ? margemMensal / receitaMensal : null,
    investimento,
    paybackMeses: investimento <= 0 ? 0 : margemMensal > 0 ? investimento / margemMensal : null,
    lucroFim: soma((l) => l.r.lucroFim),
    aluguelMensal: soma((l) => l.r.aluguel * l.r.veiculos),
    contratosSemAluguel: ativos.filter((l) => l.r.aluguelSemValor).length,
    linhas,
  };
}

// ── Formatação ────────────────────────────────────────────────
export const brl = (v: number | null | undefined, casas = 2) =>
  v == null || !Number.isFinite(v) ? "—"
    : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: casas, maximumFractionDigits: casas });
export const pct = (v: number | null | undefined) =>
  v == null || !Number.isFinite(v) ? "—" : `${(v * 100).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
export const meses = (v: number | null | undefined) => {
  if (v == null) return "não paga";
  if (v <= 0) return "na hora";
  const n = v.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `${n} ${v === 1 ? "mês" : "meses"}`;
};
