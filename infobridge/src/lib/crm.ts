// CRM comercial — tipos, nomes das etapas, leitura da planilha e links do WhatsApp.
// As etapas e regras são as MESMAS da API (api/src/modules/crm).

export type EtapaCrm = "lista_fria" | "primeiro_contato" | "conversa" | "reuniao" | "proposta" | "piloto" | "cliente" | "perdido";
export type FasePosVenda = "implantacao" | "ativo" | "renovacao" | "em_risco" | "cancelado";
export type SaudeCliente = "verde" | "amarelo" | "vermelho";
export type TipoAtividade = "nota" | "ligacao" | "whatsapp" | "email" | "reuniao" | "tarefa" | "etapa" | "proposta" | "sistema";
export type ClasseWhatsapp = "interesse" | "reuniao" | "preco" | "suporte" | "sem_interesse" | "outros";

export type ProximaAcao = { titulo: string; previstaPara: string } | null;

export type ContaResumo = {
  id: string;
  nome: string;
  cnpj: string | null;
  tipo: string | null;
  segmento: string | null;
  bairro: string | null;
  cidade: string | null;
  uf: string | null;
  telefones: string | null;
  whatsapp: string | null;
  email: string | null;
  prioridade: string | null;
  etapa: EtapaCrm;
  etapaDesde: string;
  valorMensalEstimado: number | null;
  frotaEstimada: number | null;
  responsavel: string | null;
  ultimoContatoEm: string | null;
  naoAbordar: boolean;
  relacaoInsignia: string | null;
  empresaId: string | null;
  propostaId: string | null;
  pilotoInicio: string | null;
  pilotoFim: string | null;
  posVendaFase: FasePosVenda | null;
  saude: SaudeCliente | null;
  renovacaoEm: string | null;
  clienteDesde: string | null;
  alertas: string | null;
  porte: string | null;
  origem: string | null;
  proximaAcao?: ProximaAcao;
};

export type Contato = {
  id: string; nome: string; cargo: string | null; telefone: string | null; whatsapp: string | null;
  email: string | null; principal: boolean; observacoes: string | null;
};

export type Atividade = {
  id: string; contaId: string; tipo: TipoAtividade; titulo: string; descricao: string | null;
  previstaPara: string | null; concluidaEm: string | null; autor: string | null; automatica: boolean; criadoEm: string;
};

export type CanalConversa = "whatsapp" | "instagram";

export type MensagemWa = {
  id: string; telefone: string; canal?: CanalConversa; nomePerfil: string | null; direcao: "entrada" | "saida"; origem: "cliente" | "app" | "crm";
  texto: string | null; tipoMidia: string; status: string | null; erro?: string | null; classificacao: ClasseWhatsapp | null; lida: boolean;
  enviadaEm: string; contaId: string | null;
};

export type PropostaResumo = {
  id: string; ano: number; numero: number; status: string; totalMensal: number; totalUnico: number;
  quantidadeVeiculos: number; dataEmissao: string; clienteNome: string;
};

export type ContaCompleta = ContaResumo & {
  razaoSocial: string | null; endereco: string | null; site: string | null; redes: string | null;
  notas: string | null; fontes: string | null; jaLevantado: string | null; mensagemWhatsapp: string | null;
  assuntoEmail: string | null; mensagemEmail: string | null; motivoPerda: string | null; naoAbordarMotivo: string | null;
  contatos: Contato[]; atividades: Atividade[]; mensagens: MensagemWa[]; propostas: PropostaResumo[];
  empresa: { id: string; nome: string; cnpj: string | null } | null;
};

export type Painel = {
  etapas: { etapa: EtapaCrm; nome: string; quantidade: number; valor: number; naoAbordar: number }[];
  listaFriaPorPrioridade: { prioridade: string; quantidade: number }[];
  followUps: { atrasados: number; ate_hoje: number; abertos: number };
  saudeClientes: { saude: string; quantidade: number }[];
  pilotos: { id: string; nome: string; piloto_inicio: string | null; piloto_fim: string | null }[];
  whatsappNaoLidas: number;
  totais: { total: number; trabalhadas: number; clientes: number; perdidas: number; insignia: number; contatadas7d: number; taxaGanho: number | null };
};

export type ItemAgenda = {
  id: string; contaId: string; tipo: TipoAtividade; titulo: string; descricao: string | null; previstaPara: string;
  automatica: boolean; contaNome: string; etapa: EtapaCrm; prioridade: string | null; whatsapp: string | null;
  telefones: string | null; naoAbordar: boolean;
};

export type Conversa = {
  canal: CanalConversa; telefone: string; ultimoTexto: string | null; ultimaDirecao: "entrada" | "saida"; ultimaEm: string;
  ultimaClassificacao: ClasseWhatsapp | null; contaId: string | null; contaNome: string | null; etapa: EtapaCrm | null;
  naoAbordar: boolean | null; nomePerfil: string | null; naoLidas: number; ultimaEntradaEm: string | null;
};

export type StatusWhatsapp = {
  recebimento: "ligado" | "desligado"; envio: "ligado" | "desligado"; provedor: string;
  tenantConfere: boolean | null; seuTenantId: string; faltando: string[]; caminhoWebhook: string; numero?: string | null;
  instagram?: { recebimento: "ligado" | "desligado"; envio: "ligado" | "desligado"; usuario: string | null; tokenExpiraEm: string | null };
};

/** Link para abrir a conversa fora do CRM: wa.me no WhatsApp, ig.me no Instagram (precisa do @). */
export function linkConversa(canal: CanalConversa, telefone: string, nomePerfil: string | null, texto?: string): string | null {
  if (canal === "instagram") return nomePerfil?.startsWith("@") ? `https://ig.me/m/${encodeURIComponent(nomePerfil.slice(1))}` : null;
  return linkWaMe(telefone, texto);
}

// ── Etapas e rótulos ─────────────────────────────────────────

export const ETAPAS: { v: EtapaCrm; label: string; curta: string; cor: string; fundo: string; icone: string }[] = [
  { v: "lista_fria", label: "Lista fria", curta: "Lista fria", cor: "var(--c10)", fundo: "var(--c21)", icone: "ti-snowflake" },
  { v: "primeiro_contato", label: "Primeiro contato", curta: "1º contato", cor: "var(--c37)", fundo: "var(--c98)", icone: "ti-send" },
  { v: "conversa", label: "Em conversa", curta: "Conversa", cor: "var(--c4)", fundo: "var(--c8)", icone: "ti-messages" },
  { v: "reuniao", label: "Reunião / demonstração", curta: "Reunião", cor: "var(--c2)", fundo: "var(--c25)", icone: "ti-presentation" },
  { v: "proposta", label: "Proposta", curta: "Proposta", cor: "var(--c61)", fundo: "var(--c64)", icone: "ti-file-invoice" },
  { v: "piloto", label: "Piloto (30 dias)", curta: "Piloto", cor: "var(--c61)", fundo: "var(--c64)", icone: "ti-truck" },
  { v: "cliente", label: "Cliente", curta: "Cliente", cor: "var(--c3)", fundo: "var(--c7)", icone: "ti-circle-check" },
  { v: "perdido", label: "Perdido", curta: "Perdido", cor: "var(--c6)", fundo: "var(--c28)", icone: "ti-circle-x" },
];
export const etapaInfo = (e: string) => ETAPAS.find((x) => x.v === e) ?? ETAPAS[0];

export const FASES: { v: FasePosVenda; label: string }[] = [
  { v: "implantacao", label: "Implantação" },
  { v: "ativo", label: "Ativo" },
  { v: "renovacao", label: "Renovação" },
  { v: "em_risco", label: "Em risco" },
  { v: "cancelado", label: "Cancelado" },
];
export const SAUDES: { v: SaudeCliente; label: string; cor: string; fundo: string }[] = [
  { v: "verde", label: "Saudável", cor: "var(--c3)", fundo: "var(--c7)" },
  { v: "amarelo", label: "Atenção", cor: "var(--c61)", fundo: "var(--c64)" },
  { v: "vermelho", label: "Em risco", cor: "var(--c62)", fundo: "var(--c28)" },
];

export const TIPOS_ATIVIDADE: { v: TipoAtividade; label: string; icone: string; manual: boolean }[] = [
  { v: "ligacao", label: "Ligação", icone: "ti-phone", manual: true },
  { v: "whatsapp", label: "WhatsApp", icone: "ti-brand-whatsapp", manual: true },
  { v: "email", label: "E-mail", icone: "ti-mail", manual: true },
  { v: "reuniao", label: "Reunião", icone: "ti-users", manual: true },
  { v: "tarefa", label: "Tarefa", icone: "ti-checkbox", manual: true },
  { v: "nota", label: "Anotação", icone: "ti-note", manual: true },
  { v: "etapa", label: "Mudança de etapa", icone: "ti-arrows-right", manual: false },
  { v: "proposta", label: "Proposta", icone: "ti-file-invoice", manual: false },
  { v: "sistema", label: "Sistema", icone: "ti-settings", manual: false },
];
export const tipoAtividade = (t: string) => TIPOS_ATIVIDADE.find((x) => x.v === t) ?? TIPOS_ATIVIDADE[5];

export const CLASSES: { v: ClasseWhatsapp; label: string; cor: string; fundo: string }[] = [
  { v: "interesse", label: "Interesse", cor: "var(--c3)", fundo: "var(--c7)" },
  { v: "reuniao", label: "Quer reunião", cor: "var(--c2)", fundo: "var(--c25)" },
  { v: "preco", label: "Preço / proposta", cor: "var(--c61)", fundo: "var(--c64)" },
  { v: "suporte", label: "Suporte", cor: "var(--c37)", fundo: "var(--c98)" },
  { v: "sem_interesse", label: "Sem interesse", cor: "var(--c62)", fundo: "var(--c28)" },
  { v: "outros", label: "Outros", cor: "var(--c10)", fundo: "var(--c21)" },
];
export const classeInfo = (c?: string | null) => CLASSES.find((x) => x.v === c) ?? CLASSES[5];

/** Sugestão de resposta por tipo de mensagem (o Francisco edita antes de mandar). */
export const RESPOSTAS_SUGERIDAS: Record<ClasseWhatsapp, string> = {
  interesse: "Que bom! Em 20 minutos te mostro como a Infobridge mostra o custo de cada caminhão e a condução de cada motorista. Qual dia e horário ficam bons pra você esta semana?",
  reuniao: "Perfeito! Tenho horário amanhã às 10h ou às 15h. Qual fica melhor? Pode ser por vídeo ou passo aí.",
  preco: "A mensalidade é por veículo, já com o rastreador e o app do motorista inclusos. Pra te passar o valor certo, quantos caminhões vocês têm hoje? Também dá pra começar com um piloto de 3 caminhões por 30 dias, sem custo.",
  suporte: "Oi! Já vou ver isso pra você. Me conta a placa do veículo e o que aparece na tela, por favor.",
  sem_interesse: "Tudo bem, obrigado pelo retorno! Não vou mais te mandar mensagens. Se um dia quiser conversar sobre custo de frota, é só chamar.",
  outros: "Oi! Obrigado pela mensagem. Como posso te ajudar?",
};

// ── Datas e números ──────────────────────────────────────────

export const brl = (v?: number | null) =>
  (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

export const hojeIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

export function dataBR(iso?: string | null): string {
  if (!iso) return "—";
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) { const [a, m, d] = iso.split("-"); return `${d}/${m}/${a}`; }
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

export function dataHoraBR(iso?: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/** "hoje", "amanhã", "há 3 dias", "em 5 dias". */
export function quandoRelativo(iso?: string | null): string {
  if (!iso) return "";
  const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));
  const d = Math.round((Date.parse(dia) - Date.parse(hojeIso())) / 86400000);
  if (d === 0) return "hoje";
  if (d === 1) return "amanhã";
  if (d === -1) return "ontem";
  return d < 0 ? `há ${-d} dias` : `em ${d} dias`;
}

export function atrasado(iso?: string | null): boolean {
  if (!iso) return false;
  const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));
  return dia < hojeIso();
}

/** Dia do piloto (1 a 30) e quanto falta. */
export function diaDoPiloto(inicio?: string | null, fim?: string | null) {
  if (!inicio) return null;
  const hoje = Date.parse(hojeIso());
  const dia = Math.floor((hoje - Date.parse(inicio)) / 86400000) + 1;
  const total = fim ? Math.round((Date.parse(fim) - Date.parse(inicio)) / 86400000) : 30;
  return { dia: Math.max(1, dia), total, faltam: total - dia + 1 };
}

// ── Telefones e WhatsApp ─────────────────────────────────────

/** Números brasileiros num texto livre, no formato do WhatsApp (55 + DDD + número). */
export function telefonesBR(texto?: string | null): string[] {
  if (!texto) return [];
  const achados = new Set<string>();
  const re = /(\+?55\s*)?\(?(\d{2})\)?\s*(9?\s*\d{4})[\s.-]?(\d{4})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(texto)) !== null) {
    const ddd = m[2];
    const numero = (m[3] + m[4]).replace(/\D/g, "");
    if (ddd.startsWith("0") || numero.length < 8) continue;
    achados.add(`55${ddd}${numero}`);
  }
  return Array.from(achados);
}

export const ehCelular = (wa: string) => /^55\d{2}9\d{8}$/.test(wa);

export function fmtTelefone(wa: string): string {
  const d = wa.replace(/\D/g, "").replace(/^55/, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return wa;
}

/** Números para abrir conversa, o WhatsApp comercial primeiro e celulares antes de fixos. */
export function numerosParaWhatsapp(c: { whatsapp?: string | null; telefones?: string | null }, contatos: Contato[] = []) {
  const lista: { numero: string; origem: string; celular: boolean }[] = [];
  const add = (txt: string | null | undefined, origem: string) => {
    for (const n of telefonesBR(txt)) if (!lista.some((x) => x.numero === n)) lista.push({ numero: n, origem, celular: ehCelular(n) });
  };
  for (const k of contatos) { add(k.whatsapp, `WhatsApp de ${k.nome}`); add(k.telefone, `Telefone de ${k.nome}`); }
  add(c.whatsapp, "WhatsApp comercial");
  add(c.telefones, "Telefone do cadastro (não testado)");
  return lista.sort((a, b) => Number(b.celular) - Number(a.celular));
}

/** Link que abre o WhatsApp do celular ou do computador com a mensagem pronta. Nada é enviado sozinho. */
export const linkWaMe = (numero: string, texto?: string | null) =>
  `https://wa.me/${numero.replace(/\D/g, "")}${texto ? `?text=${encodeURIComponent(texto)}` : ""}`;

// ── Importação da planilha ───────────────────────────────────

export type LinhaImportacao = {
  nome: string; razaoSocial?: string | null; cnpj?: string | null; tipo?: string | null; segmento?: string | null;
  endereco?: string | null; bairro?: string | null; telefones?: string | null; whatsapp?: string | null; email?: string | null;
  site?: string | null; redes?: string | null; porte?: string | null; prioridade?: string | null; alertas?: string | null;
  notas?: string | null; fontes?: string | null; jaLevantado?: string | null; relacaoInsignia?: string | null;
  mensagemWhatsapp?: string | null; assuntoEmail?: string | null; mensagemEmail?: string | null;
};

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** Cabeçalho da planilha → campo do CRM. Aceita variações de nome. */
const COLUNAS: [keyof LinhaImportacao, RegExp][] = [
  ["prioridade", /^prioridade$/],
  ["nome", /^(empresa|nome|nome fantasia)$/],
  ["razaoSocial", /^razao social/],
  ["cnpj", /^cnpj/],
  ["tipo", /^tipo$/],
  ["segmento", /^segmento/],
  ["endereco", /^endereco/],
  ["bairro", /^bairro/],
  ["telefones", /^telefone/],
  ["whatsapp", /^whatsapp/],
  ["email", /^e-?mail comercial|^e-?mail$/],
  ["site", /^site/],
  ["redes", /^(instagram|linkedin|redes)/],
  ["porte", /^porte/],
  ["fontes", /^fontes?/],
  ["alertas", /^alertas?/],
  ["notas", /^(visao claude|visao|observac|notas)/],
  ["jaLevantado", /^ja levantado/],
  ["relacaoInsignia", /^relacao com a insignia/],
  ["mensagemWhatsapp", /^mensagem whatsapp/],
  ["assuntoEmail", /^assunto do e-?mail/],
  ["mensagemEmail", /^mensagem e-?mail/],
];

const LIMITES: Partial<Record<keyof LinhaImportacao, number>> = {
  nome: 200, razaoSocial: 300, cnpj: 300, tipo: 150, segmento: 250, endereco: 300, bairro: 120, telefones: 300,
  whatsapp: 60, email: 250, site: 250, redes: 400, porte: 400, alertas: 5000, notas: 10000, fontes: 2000,
  jaLevantado: 2000, relacaoInsignia: 2000, mensagemWhatsapp: 4000, assuntoEmail: 300, mensagemEmail: 10000,
};

/** Converte as linhas de uma aba (1ª linha = cabeçalho) em empresas para importar. */
export function linhasParaImportacao(linhas: (string | null)[][]): { linhas: LinhaImportacao[]; colunasReconhecidas: string[] } {
  const iCab = linhas.findIndex((l) => l.some((c) => c && /^(empresa|nome)$/i.test(c.trim())));
  if (iCab < 0) return { linhas: [], colunasReconhecidas: [] };
  const cab = linhas[iCab].map((c) => semAcento(c ?? ""));
  const mapa = new Map<number, keyof LinhaImportacao>();
  cab.forEach((h, i) => {
    const achou = COLUNAS.find(([, re]) => re.test(h));
    if (achou && !Array.from(mapa.values()).includes(achou[0])) mapa.set(i, achou[0]);
  });
  const saida: LinhaImportacao[] = [];
  for (const l of linhas.slice(iCab + 1)) {
    const item: Record<string, string | null> = {};
    for (const [i, campo] of mapa) {
      const v = l[i]?.toString().trim();
      if (v) item[campo] = v.slice(0, LIMITES[campo] ?? 500);
    }
    if (!item.nome) continue;
    if (item.prioridade) {
      const p = item.prioridade.toUpperCase().charAt(0);
      item.prioridade = ["A", "B", "C", "D"].includes(p) ? p : null;
    }
    saida.push(item as LinhaImportacao);
  }
  return { linhas: saida, colunasReconhecidas: Array.from(mapa.values()) };
}

/** Aba preferida para importar: a que tiver mais linhas com "Empresa" no cabeçalho. */
export function melhorAba(abas: { nome: string; linhas: (string | null)[][] }[]) {
  const comCab = abas.filter((a) => a.linhas.some((l) => l.some((c) => c && /^(empresa|nome)$/i.test(c.trim()))));
  return comCab.sort((a, b) => b.linhas.length - a.linhas.length)[0] ?? null;
}

// ── Custo da API do WhatsApp ─────────────────────────────────

export type CategoriaPreco = "service" | "utility" | "marketing" | "authentication";
export const CATEGORIAS_PRECO: { id: CategoriaPreco; label: string; ajuda: string }[] = [
  { id: "service", label: "Serviço (respostas)", ajuda: "Resposta livre dentro das 24h da última mensagem do cliente, sua ou de um bot. As primeiras do mês saem grátis (franquia)." },
  { id: "utility", label: "Utilidade (modelo)", ajuda: "Modelo aprovado com aviso sobre algo que o cliente já contratou (pedido, cobrança, piloto)." },
  { id: "marketing", label: "Marketing (modelo)", ajuda: "Modelo aprovado de oferta, convite ou novidade. É a categoria mais cara." },
  { id: "authentication", label: "Autenticação (modelo)", ajuda: "Código de acesso de uso único." },
];

export interface CustosWhatsapp {
  mes: string;
  franquiaServico: number;
  servicoUsado: number;
  servicoRestante: number;
  categorias: { categoria: CategoriaPreco; enviadas: number; falhas: number; gratis: number; cobradas: number; estimadas: number; preco: number | null; custo: number }[];
  porDia: { dia: string; enviadas: number; cobradas: number; custo: number }[];
  total: number;
  limiteMensal: number | null;
  acaoLimite: "avisar" | "pausar";
  percentualLimite: number | null;
  pausadoPorLimite: boolean;
  precosFaltando: CategoriaPreco[];
  configurado: boolean;
  instagram?: { enviadas: number; custo: number };
}

export const reais = (v?: number | null) =>
  (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 2 });
