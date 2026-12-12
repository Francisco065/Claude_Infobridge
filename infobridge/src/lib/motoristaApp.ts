// ============================================================
// App do motorista (/m) — tipos, dados de demonstração e acesso
//
// O backend é o módulo "motorista-app" da API (api/src/modules/motorista-app):
// convite do gestor, CPF + PIN e um token que só enxerga o próprio motorista.
// Por padrão o app usa os dados reais. O MODO DEMONSTRAÇÃO, com dados
// fictícios, só liga se o front for compilado com
// NEXT_PUBLIC_APP_MOTORISTA_DEMO=true (é embutido no build, não em execução).
// Ver docs/APP_MOTORISTA.md.
// ============================================================

export const MODO_DEMO = process.env.NEXT_PUBLIC_APP_MOTORISTA_DEMO === "true";
const API = "/api/backend/motorista-app";

// Mesmos cortes da nota no Info Análise e no Ranking (≥70 bom · ≥40 atenção).
export const CORTE = { bom: 70, atencao: 40 };

export type ComponenteNota = {
  chave: "faixa_verde" | "embalo" | "motor_ocioso" | "acelerando_critico" | "excesso_velocidade";
  titulo: string;
  peso: number;          // % na nota (25, 10, 20, 25, 10)
  score: number;         // 0–100
  frase: string;         // linguagem simples para o motorista
  disponivel: boolean;   // false quando o veículo não manda RPM/pedal
};

export type Dica = {
  tipo: string;
  titulo: string;
  explicacao: string;    // vem do texto que o motor já gera (nota_gerada.insights)
  ganhoPontos: number;   // quanto a nota sobe se corrigir (estimativa)
  componente: ComponenteNota["chave"];
};

export type TipoEvento = "frenagem_brusca" | "excesso_velocidade" | "motor_ocioso";

export type Evento = {
  id: string;
  tipo: TipoEvento;
  quando: string;        // ISO
  local: string;
  detalhe: string;
  lat: number;
  lng: number;
  placa: string;
  // "respondida": o gestor respondeu sem aceitar; a resposta vem junto.
  justificativa: { texto: string; enviadaEm: string; status: "enviada" | "aceita" | "respondida"; resposta?: string | null } | null;
};

export type Meta = {
  titulo: string;
  alvo: number;
  atual: number;
  unidade: string;
  definidaPor: string;
};

/**
 * Bônus do grupo de meta. Só o próprio motorista vê (nunca entra no
 * ranking). Durante o mês é estimativa; o valor final sai quando o gestor
 * aprova o fechamento.
 */
export type Bonus = {
  grupo: string;
  kmMinimo: number;
  km: number;
  notaAlvo: number;
  nota: number | null;
  notaMinima: number | null;   // null = só ganha quem bate a nota alvo
  percentualMinimo: number;
  valorBonus: number;          // bônus cheio, em R$
  percentual: number;          // 0 a 100
  valorEstimado: number;       // em R$
  faltaKm: number;
  faltaPontos: number;
  parcial: boolean;            // mês em andamento
  fechado: boolean;            // gestor já aprovou o fechamento
};

export type Selo = { id: string; titulo: string; descricao: string; icone: string; conquistado: boolean; progresso?: string };

export type LinhaRankingMotorista = { posicao: number; nome: string; nota: number; voce: boolean };

export type ResumoMotorista = {
  motorista: { primeiroNome: string; empresa: string; placaAtual: string };
  mes: string;                 // AAAA-MM
  atualizadoEm: string;        // ISO
  parcial: boolean;            // mês ainda aberto
  nota: number;
  notaMesAnterior: number | null;
  historico: { mes: string; nota: number }[];
  componentes: ComponenteNota[];
  dicas: Dica[];
  feedbackLido: boolean;
  eventos: Evento[];
  meta: Meta | null;
  bonus?: Bonus | null;
  selos: Selo[];
  ranking: {
    esconderNomes: boolean;    // decisão do gestor
    totalMotoristas: number;
    minhaPosicao: number;
    top: LinhaRankingMotorista[];
  };
};

// ── Textos de apoio ───────────────────────────────────────────
export const ROTULO_EVENTO: Record<TipoEvento, { titulo: string; icone: string }> = {
  frenagem_brusca: { titulo: "Frenagem brusca", icone: "ti-alert-circle" },
  excesso_velocidade: { titulo: "Acima de 90 km/h", icone: "ti-gauge" },
  motor_ocioso: { titulo: "Motor ligado parado", icone: "ti-clock-pause" },
};

// Respostas prontas para justificar sem digitar muito (sempre com o veículo parado).
export const JUSTIFICATIVAS_PRONTAS: Record<TipoEvento, string[]> = {
  frenagem_brusca: ["Pedestre atravessou", "Veículo cortou na frente", "Animal na pista", "Buraco ou obstáculo"],
  excesso_velocidade: ["Ultrapassagem segura", "Descida longa", "Erro do equipamento"],
  motor_ocioso: ["Fila para carregar/descarregar", "Ar-condicionado com carga sensível", "Trânsito parado", "Aguardando liberação"],
};

// ── Dados fictícios ───────────────────────────────────────────
function diasAtras(d: number, hora: number, min: number): string {
  const x = new Date();
  x.setDate(x.getDate() - d);
  x.setHours(hora, min, 0, 0);
  return x.toISOString();
}

export function resumoDemo(): ResumoMotorista {
  const hoje = new Date();
  const mes = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}`;
  const mesAnt = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
  const ym = (dt: Date) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
  const mesesAtras = (n: number) => ym(new Date(hoje.getFullYear(), hoje.getMonth() - n, 1));

  return {
    motorista: { primeiroNome: "Carlos", empresa: "Transportes Exemplo", placaAtual: "ABC-1D23" },
    mes,
    atualizadoEm: diasAtras(0, 6, 10),
    parcial: true,
    nota: 74.6,
    notaMesAnterior: 68.2,
    historico: [
      { mes: mesesAtras(5), nota: 58.4 },
      { mes: mesesAtras(4), nota: 61.0 },
      { mes: mesesAtras(3), nota: 63.7 },
      { mes: mesesAtras(2), nota: 66.9 },
      { mes: ym(mesAnt), nota: 68.2 },
      { mes, nota: 74.6 },
    ],
    componentes: [
      { chave: "faixa_verde", titulo: "Faixa verde", peso: 25, score: 71, disponivel: true,
        frase: "Você ficou 71% do tempo com o giro na faixa verde, onde o motor gasta menos." },
      { chave: "embalo", titulo: "Embalo", peso: 10, score: 38, disponivel: true,
        frase: "Em 38% do tempo você aproveitou o embalo, sem acelerar." },
      { chave: "motor_ocioso", titulo: "Motor ligado parado", peso: 20, score: 82, disponivel: true,
        frase: "O motor ficou ligado parado além do normal em 18% do tempo." },
      { chave: "acelerando_critico", titulo: "Acelerando acima do verde", peso: 25, score: 86, disponivel: true,
        frase: "Você acelerou na faixa de freio motor em só 14% do tempo. Bom controle!" },
      { chave: "excesso_velocidade", titulo: "Velocidade", peso: 10, score: 93, disponivel: true,
        frase: "Quase sempre abaixo de 90 km/h. Siga assim." },
    ],
    dicas: [
      { tipo: "motor_ocioso", componente: "motor_ocioso", ganhoPontos: 3.2, titulo: "Desligue o motor nas paradas longas",
        explicacao: "O motor ficou ligado parado por 96 minutos além da tolerância neste mês. Em fila de carga ou espera, desligar ajuda muito." },
      { tipo: "embalo", componente: "embalo", ganhoPontos: 2.4, titulo: "Aproveite mais o embalo",
        explicacao: "Ao ver o semáforo fechando ou uma descida, tire o pé antes. O caminhão segue no embalo sem gastar diesel." },
      { tipo: "consumo_kml", componente: "faixa_verde", ganhoPontos: 1.5, titulo: "Seu consumo melhorou",
        explicacao: "Sua média subiu para 2,74 km/L (+0,12 em relação ao mês passado). Manter o giro no verde segura esse ganho." },
    ],
    feedbackLido: false,
    eventos: [
      { id: "e1", tipo: "frenagem_brusca", quando: diasAtras(1, 14, 32), local: "BR-050, km 63 · Uberlândia/MG",
        detalhe: "Desaceleração forte a 58 km/h", lat: -18.94, lng: -48.28, placa: "ABC-1D23", justificativa: null },
      { id: "e2", tipo: "motor_ocioso", quando: diasAtras(2, 9, 5), local: "CD Exemplo · Araguari/MG",
        detalhe: "42 min ligado parado", lat: -18.65, lng: -48.19, placa: "ABC-1D23",
        justificativa: { texto: "Fila para carregar/descarregar", enviadaEm: diasAtras(2, 18, 40), status: "aceita" } },
      { id: "e3", tipo: "excesso_velocidade", quando: diasAtras(3, 16, 48), local: "BR-365, km 610 · Monte Alegre de Minas/MG",
        detalhe: "96 km/h por 2 min", lat: -18.87, lng: -48.88, placa: "ABC-1D23", justificativa: null },
      { id: "e4", tipo: "frenagem_brusca", quando: diasAtras(5, 7, 21), local: "Av. João Naves de Ávila · Uberlândia/MG",
        detalhe: "Desaceleração forte a 41 km/h", lat: -18.92, lng: -48.26, placa: "ABC-1D23",
        justificativa: { texto: "Pedestre atravessou", enviadaEm: diasAtras(5, 19, 2), status: "enviada" } },
    ],
    meta: { titulo: "Nota do mês", alvo: 80, atual: 74.6, unidade: "pontos", definidaPor: "seu gestor" },
    bonus: {
      grupo: "LS e rodotrem", kmMinimo: 8000, km: 9120, notaAlvo: 80, nota: 74.6, notaMinima: 70, percentualMinimo: 50,
      valorBonus: 300, percentual: 73, valorEstimado: 219, faltaKm: 0, faltaPontos: 5.4, parcial: true, fechado: false,
    },
    selos: [
      { id: "s1", titulo: "Evolução do mês", descricao: "Subiu mais de 5 pontos em relação ao mês passado", icone: "ti-trending-up", conquistado: true },
      { id: "s2", titulo: "Pé leve", descricao: "15 dias seguidos sem frenagem brusca", icone: "ti-feather", conquistado: false, progresso: "9 de 15 dias" },
      { id: "s3", titulo: "Motor consciente", descricao: "Uma semana sem motor ligado parado além do normal", icone: "ti-leaf", conquistado: false, progresso: "4 de 7 dias" },
      { id: "s4", titulo: "Motorista do mês", descricao: "Maior nota da empresa no mês fechado", icone: "ti-trophy", conquistado: false },
    ],
    ranking: {
      esconderNomes: false,
      totalMotoristas: 18,
      minhaPosicao: 5,
      top: [
        { posicao: 1, nome: "Ana P.", nota: 86.1, voce: false },
        { posicao: 2, nome: "Rogério M.", nota: 82.4, voce: false },
        { posicao: 3, nome: "Juliana S.", nota: 79.0, voce: false },
        { posicao: 4, nome: "Marcos T.", nota: 76.3, voce: false },
        { posicao: 5, nome: "Carlos", nota: 74.6, voce: true },
      ],
    },
  };
}

// ── Sessão do motorista (separada da sessão do gestor) ────────
const CHAVE_SESSAO = "infobridge_motorista";
type SessaoMotorista = { token: string | null; primeiroNome: string; demo: boolean };

function lerSessao(): SessaoMotorista | null {
  try {
    const raw = window.localStorage.getItem(CHAVE_SESSAO);
    const s = raw ? (JSON.parse(raw) as SessaoMotorista) : null;
    // Sessão de demonstração não vale no modo real, e vice-versa.
    if (!s || s.demo !== MODO_DEMO || (!MODO_DEMO && !s.token)) return null;
    return s;
  } catch { return null; }
}
function gravarSessao(s: SessaoMotorista) {
  try { window.localStorage.setItem(CHAVE_SESSAO, JSON.stringify(s)); } catch { /* sem storage */ }
}
export function temSessaoMotorista(): boolean {
  return typeof window !== "undefined" && !!lerSessao();
}
export function sairMotorista() {
  try { window.localStorage.removeItem(CHAVE_SESSAO); } catch { /* sem storage */ }
}

export const soDigitos = (v: string) => (v ?? "").replace(/\D/g, "");

export function cpfValido(valor: string): boolean {
  const c = soDigitos(valor);
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (base: number) => {
    let soma = 0;
    for (let i = 0; i < base; i++) soma += parseInt(c[i], 10) * (base + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === parseInt(c[9], 10) && dv(10) === parseInt(c[10], 10);
}

export const fmtCpf = (v: string) => {
  const c = soDigitos(v).slice(0, 11);
  return c
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1-$2");
};

// ── Chamadas ao backend ───────────────────────────────────────
/** Erro de sessão: o app volta para a tela de entrada. */
export class SessaoExpirada extends Error {}

async function chamar<T>(caminho: string, init: RequestInit = {}, comToken = true): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (comToken) {
    const s = lerSessao();
    if (!s?.token) throw new SessaoExpirada("Entre de novo com seu CPF e PIN.");
    headers.authorization = `Bearer ${s.token}`;
  }
  let res: Response;
  try {
    res = await fetch(`${API}${caminho}`, { ...init, headers });
  } catch {
    throw new Error("Sem conexão agora. Tente de novo daqui a pouco.");
  }
  const corpo = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    // O filtro de erros da API devolve { mensagem, erros[] } (erros = validação).
    const texto: string | undefined = corpo?.erros?.[0] ?? corpo?.mensagem;
    if (res.status === 401 && comToken) { sairMotorista(); throw new SessaoExpirada(texto ?? "Entre de novo com seu CPF e PIN."); }
    throw new Error(texto ?? "Algo deu errado. Tente de novo.");
  }
  return corpo as T;
}

/** Entra com CPF + PIN. Com convite, cria o PIN e já entra. */
export async function entrarMotorista(cpf: string, pin: string, convite?: string | null): Promise<void> {
  if (MODO_DEMO) {
    gravarSessao({ token: null, primeiroNome: "Carlos", demo: true });
    return;
  }
  const corpo = JSON.stringify(convite ? { convite, cpf: soDigitos(cpf), pin } : { cpf: soDigitos(cpf), pin });
  const r = await chamar<{ token: string; primeiroNome: string }>(convite ? "/ativar" : "/login", { method: "POST", body: corpo }, false);
  gravarSessao({ token: r.token, primeiroNome: r.primeiroNome, demo: false });
}

// Ponto único de leitura dos dados. Em demonstração, devolve o fictício.
export async function carregarResumo(): Promise<ResumoMotorista> {
  if (MODO_DEMO) return resumoDemo();
  return chamar<ResumoMotorista>("/resumo");
}

export async function enviarJustificativa(eventoId: string, texto: string): Promise<{ enviadaEm: string }> {
  if (MODO_DEMO) return { enviadaEm: new Date().toISOString() };
  return chamar(`/eventos/${encodeURIComponent(eventoId)}/justificativa`, { method: "POST", body: JSON.stringify({ texto }) });
}

/** Marca o feedback do mês como lido (o gestor vê quem leu). */
export async function marcarFeedbackLido(mes: string): Promise<void> {
  if (MODO_DEMO) return;
  await chamar(`/feedback/lido?mes=${encodeURIComponent(mes)}`, { method: "PATCH" }).catch(() => undefined);
}
