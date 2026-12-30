// Propostas comerciais — tipos, cálculo e textos padrão.
// O cálculo é o MESMO da API (api/src/modules/propostas/propostas.service.ts → totalItem/totais).

import { permissoesDaSessao, carregarSessao } from "@/lib/api";

export type TipoItem = "mensal" | "unico";
export type StatusProposta = "emitida" | "aceita" | "recusada" | "cancelada";

export type ItemProposta = {
  descricao: string;
  tipo: TipoItem;
  quantidade: number;
  valorUnitario: number;
  descontoPerc: number;
};

export type Proposta = {
  id: string;
  ano: number;
  numero: number;
  empresaId: string | null;
  clienteNome: string;
  clienteCnpj: string | null;
  clienteContato: string | null;
  clienteEmail: string | null;
  clienteTelefone: string | null;
  clienteCidade: string | null;
  clienteUf: string | null;
  quantidadeVeiculos: number;
  /** completa = plataforma com rastreador; multas = só consulta de multas. */
  modalidade?: Modalidade;
  itens: ItemProposta[];
  totalMensal: number;
  totalUnico: number;
  validadeDias: number;
  dataEmissao: string;
  formaPagamento: string | null;
  prazoImplantacao: string | null;
  observacoes: string | null;
  status: StatusProposta;
  emitidoPor: string | null;
  assinaInfobridgeNome: string | null;
  assinaInfobridgeCargo: string | null;
  assinaClienteNome: string | null;
  assinaClienteCargo: string | null;
  criadoEm: string;
};

export const STATUS: { v: StatusProposta; label: string; cor: string; fundo: string }[] = [
  { v: "emitida", label: "Emitida", cor: "var(--c4)", fundo: "var(--c8)" },
  { v: "aceita", label: "Aceita", cor: "var(--c3)", fundo: "var(--c7)" },
  { v: "recusada", label: "Recusada", cor: "var(--c6)", fundo: "var(--c28)" },
  { v: "cancelada", label: "Cancelada", cor: "var(--c10)", fundo: "var(--c21)" },
];
export const statusInfo = (s: string) => STATUS.find((x) => x.v === s) ?? STATUS[0];

/**
 * Administração interna da Infobridge: admin, acesso total e SEM empresa
 * vinculada. Mesma regra da API (AdminInternoGuard).
 */
export function ehAdminInterno(): boolean {
  const p = permissoesDaSessao();
  if (p.perfil !== "admin" || !p.acessoTotal) return false;
  const s = carregarSessao();
  try {
    const b64 = (s?.token ?? "").split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(decodeURIComponent(escape(window.atob(b64))));
    return !payload.empresaId;
  } catch {
    return false;
  }
}

const arred = (v: number) => Math.round(v * 100) / 100;

export function totalItem(i: ItemProposta): number {
  return arred((Number(i.quantidade) || 0) * (Number(i.valorUnitario) || 0) * (1 - (Number(i.descontoPerc) || 0) / 100));
}

export function totais(itens: ItemProposta[]) {
  let mensal = 0; let unico = 0;
  for (const i of itens) {
    if (i.tipo === "mensal") mensal += totalItem(i);
    else unico += totalItem(i);
  }
  return { totalMensal: arred(mensal), totalUnico: arred(unico) };
}

export const brl = (v: number) =>
  (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const numeroProposta = (p: { numero: number; ano: number }) =>
  `${String(p.numero).padStart(4, "0")}/${p.ano}`;

export const dataBR = (iso?: string | null) => {
  if (!iso) return "—";
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
};

/** Data de validade: emissão + dias. */
export function validoAte(dataEmissao: string, dias: number): string {
  const [a, m, d] = dataEmissao.slice(0, 10).split("-").map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d + dias));
  return dt.toISOString().slice(0, 10);
}

export const fmtCnpj = (c?: string | null) =>
  c && c.replace(/\D/g, "").length === 14
    ? c.replace(/\D/g, "").replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")
    : (c ?? "");

export type Modalidade = "completa" | "multas";

/** Modelos de item para adicionar com um clique (valores ficam em branco para preencher). */
export const MODELOS_ITEM: { label: string; item: Omit<ItemProposta, "quantidade" | "valorUnitario">; modalidade?: Modalidade }[] = [
  { label: "Plataforma por veículo", modalidade: "completa", item: { descricao: "Plataforma Infobridge por veículo: painel de gestão, app do motorista e rastreador com chip de dados inclusos", tipo: "mensal", descontoPerc: 0 } },
  { label: "Instalação", modalidade: "completa", item: { descricao: "Instalação do rastreador, por veículo", tipo: "unico", descontoPerc: 0 } },
  { label: "Consulta de multas por veículo", item: { descricao: "Consulta automática de multas por veículo, toda semana, com painel e prazos de defesa e recurso", tipo: "mensal", descontoPerc: 0 } },
  { label: "Implantação", modalidade: "completa", item: { descricao: "Implantação: cadastro da frota, configuração e treinamento dos gestores", tipo: "unico", descontoPerc: 0 } },
  { label: "Implantação", modalidade: "multas", item: { descricao: "Implantação: cadastro da frota e treinamento dos gestores", tipo: "unico", descontoPerc: 0 } },
];

/** Modelos que valem para a modalidade (sem modalidade = vale para as duas). */
export const modelosDaModalidade = (m: Modalidade) => MODELOS_ITEM.filter((x) => !x.modalidade || x.modalidade === m);

export const PADROES = {
  validadeDias: 15,
  formaPagamento: "Mensalidade por boleto, com vencimento no dia 10 de cada mês. Valores únicos na primeira fatura.",
  prazoImplantacao: "Até 15 dias após a assinatura, conforme agenda de instalação dos veículos.",
};

/** O que a Infobridge entrega — texto fixo da proposta. */
export const SOLUCOES: { icone: string; titulo: string; texto: string }[] = [
  { icone: "ti-chart-dots", titulo: "Info Análise", texto: "Indicadores de condução por motorista e por veículo: excesso de velocidade, frenagem brusca, motor ligado parado, faixa verde e consumo." },
  { icone: "ti-trophy", titulo: "Nota e ranking", texto: "Cada motorista recebe uma nota de 0 a 100 todo mês, com ranking da frota para reconhecer quem dirige bem." },
  { icone: "ti-report-analytics", titulo: "Performance", texto: "Evolução mês a mês da frota, com comparação entre veículos, motoristas e períodos." },
  { icone: "ti-map-2", titulo: "Mapa ao vivo", texto: "Posição de cada veículo em tempo real, com situação, velocidade e nível do tanque." },
  { icone: "ti-leaf", titulo: "Carbono", texto: "Estimativa do CO₂ emitido pela frota a partir do diesel consumido, para relatórios de sustentabilidade." },
  { icone: "ti-device-mobile", titulo: "App do motorista", texto: "O motorista acompanha a própria nota, recebe dicas, vê metas e justifica eventos pelo celular." },
];

/** O que a Infobridge entrega na proposta só de multas. Cita só órgãos públicos. */
export const SOLUCOES_MULTAS: { icone: string; titulo: string; texto: string }[] = [
  { icone: "ti-receipt-2", titulo: "Multas da frota", texto: "Consulta automática toda semana das multas de cada veículo na Senatran, na PRF e no Detran, sem precisar entrar em cada site." },
  { icone: "ti-calendar-due", titulo: "Prazos", texto: "Prazo de defesa e de recurso de cada multa, para não perder a data e evitar pagar mais." },
  { icone: "ti-chart-bar", titulo: "Painel", texto: "Valor, pontos e gravidade por veículo, por órgão e por mês, para ver onde agir primeiro." },
  { icone: "ti-user-search", titulo: "Consulta avulsa", texto: "Consulta de veículo, motorista ou transportador terceiro antes de contratar, com comprovante para guardar." },
];

/** Frase de abertura do resumo da proposta, conforme a modalidade. */
export const resumoModalidade = (m: Modalidade | undefined) => m === "multas"
  ? "com a consulta automática de multas da Infobridge: multas, pontos e prazos de cada veículo num só lugar, sem precisar entrar no site de cada órgão."
  : "com a plataforma Infobridge: dados do motor transformados em indicadores, nota do motorista e ações pra reduzir custo e risco na estrada.";

export const EMPRESA_EMISSORA = {
  razaoSocial: "INFOBRIDGE CONSULTORIA AVANCADA EM DADOS LTDA",
  cnpj: "62.112.048/0001-49",
  site: "infobridge.com.br",
  email: "contato@infobridge.com.br",
  foro: "Uberlândia-MG",
};
