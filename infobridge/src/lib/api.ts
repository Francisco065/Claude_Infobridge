// Todas as chamadas passam pelo proxy Next.js /api/backend/*
// A URL do backend fica em BACKEND_URL no servidor — sem depender do build

const PROXY = "/api/backend";

// ── Persistência da sessão (token) ────────────────────────────
const AUTH_KEY = "infobridge_auth";

export type SessaoSalva = { token: string; nome: string };

export function salvarSessao(token: string, nome: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AUTH_KEY, JSON.stringify({ token, nome }));
  } catch { /* ignora storage indisponível */ }
}

export function carregarSessao(): SessaoSalva | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(AUTH_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as SessaoSalva;
    // Token vencido: descarta já aqui, para a página ir direto ao login em vez
    // de abrir o painel, levar 401 e recarregar.
    if (tokenVencido(s?.token)) {
      window.localStorage.removeItem(AUTH_KEY);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

function tokenVencido(token?: string): boolean {
  if (!token) return true;
  try {
    const b64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const p = JSON.parse(window.atob(b64));
    return typeof p.exp === "number" && p.exp * 1000 <= Date.now();
  } catch {
    return false; // formato inesperado: deixa o backend decidir
  }
}

export function limparSessao() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(AUTH_KEY);
  } catch { /* ignora */ }
}

// ── Permissões (lidas do JWT da sessão) ───────────────────────
// Telas liberáveis por usuário. A MESMA lista e regra existem na API
// (api/src/common/permissoes.ts). Mudou aqui, mude lá.
export const TELAS = [
  { key: "info-analise", label: "Info Análise", icone: "ti-chart-dots", href: "/info-analise" },
  { key: "performance", label: "Performance", icone: "ti-report-analytics", href: "/performance" },
  { key: "ranking", label: "Ranking", icone: "ti-trophy", href: "/ranking" },
  { key: "mapa-ao-vivo", label: "Mapa ao vivo", icone: "ti-map-2", href: "/mapa-ao-vivo" },
  { key: "cadastros", label: "Cadastros", icone: "ti-folder", href: "/cadastros" },
  { key: "usuarios", label: "Usuários", icone: "ti-users", href: "/usuarios" },
  { key: "app-motorista", label: "App do motorista", icone: "ti-device-mobile", href: "/app-motorista" },
] as const;

const TELAS_MARCA_V2 = "_v2";

/**
 * Telas que a lista gravada libera de fato. Lista salva antes desta versão (sem
 * a marca "_v2"): Performance e Ranking seguem a Info Análise, e o gestor tem
 * Usuários e App do motorista, como era antes. Assim ninguém perde acesso.
 */
export function telasEfetivas(perfil: string | undefined, telas: string[] | undefined | null): string[] {
  const t = new Set((telas ?? []).filter((k) => typeof k === "string"));
  if (!t.has(TELAS_MARCA_V2)) {
    if (t.has("info-analise")) { t.add("performance"); t.add("ranking"); }
    if (perfil === "gestor") { t.add("usuarios"); t.add("app-motorista"); }
  }
  t.delete(TELAS_MARCA_V2);
  return Array.from(t);
}

export type Permissoes = { id?: string; acessoTotal: boolean; telas: string[]; perfil?: string; nome?: string; empresaId?: string | null; telemetria?: boolean };

export function permissoesDaSessao(): Permissoes {
  const s = carregarSessao();
  if (!s?.token) return { acessoTotal: false, telas: [] };
  try {
    const b64 = s.token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const p = JSON.parse(decodeURIComponent(escape(window.atob(b64))));
    // Token expirado: limpa a sessão e trata como não autenticado (não decide
    // UI/rotas com claims vencidos — evita "Sem acesso" enganoso e loops).
    if (p.exp && p.exp * 1000 <= Date.now()) {
      limparSessao();
      return { acessoTotal: false, telas: [] };
    }
    return {
      id: p.sub,
      acessoTotal: !!p.acessoTotal,
      telas: Array.isArray(p.telas) ? p.telas : [],
      perfil: p.perfil,
      nome: p.nome,
      empresaId: p.empresaId ?? null,
      // Token antigo (sem o campo) vale como cliente com telemetria.
      telemetria: p.telemetria !== false,
    };
  } catch {
    return { acessoTotal: false, telas: [] };
  }
}

// Admin do tenant e quem tem acessoTotal enxergam tudo; demais, só as telas liberadas.
// Somente leitura não gerencia usuários nem o app do motorista (a API recusa).
/** Telas que dependem do rastreador: somem para o cliente só de multas. */
const TELAS_TELEMETRIA = new Set(["info-analise", "performance", "ranking", "mapa-ao-vivo", "app-motorista"]);

/** Falso só para usuário de cliente contratado só para a consulta de multas. */
export function temTelemetria(): boolean {
  return permissoesDaSessao().telemetria !== false;
}

export function podeAcessar(tela: string): boolean {
  const p = permissoesDaSessao();
  if (p.telemetria === false && TELAS_TELEMETRIA.has(tela)) return false;
  if (p.perfil === "readonly" && (tela === "usuarios" || tela === "app-motorista")) return false;
  if (p.perfil === "admin" || p.acessoTotal) return true;
  return telasEfetivas(p.perfil, p.telas).includes(tela);
}

/**
 * Usuário só do SAC (equipe interna, sem empresa, perfil que não é admin, com a
 * tela "sac"): só entra na caixa de mensagens. A mesma regra está na API
 * (common/permissoes.ts → ehSomenteSac).
 */
export function ehSomenteSac(): boolean {
  const p = permissoesDaSessao();
  if (!p.perfil || p.perfil === "admin" || p.acessoTotal || p.empresaId) return false;
  return telasEfetivas(p.perfil, p.telas).includes("sac");
}

// Href da primeira tela que o usuário pode acessar (para redirecionamento/fallback).
export function primeiraTelaPermitida(): string {
  if (ehSomenteSac()) return "/crm?aba=whatsapp";
  if (!temTelemetria()) return "/multas";
  const t = TELAS.find((x) => podeAcessar(x.key));
  return t?.href ?? "/info-analise";
}

// Sessão expirada/token inválido (401): limpa a sessão e volta à tela de login.
let _redirecionando = false;
function sessaoExpirou() {
  limparSessao();
  if (typeof window !== "undefined" && !_redirecionando) {
    _redirecionando = true;
    window.location.reload(); // a página remonta sem sessão → mostra o login
  }
}

export async function apiLogin(email: string, senha: string) {
  const res = await fetch(`${PROXY}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, senha }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message ?? err?.mensagem ?? err?.message ?? "Credenciais inválidas");
  }

  return res.json() as Promise<{
    accessToken: string;
    usuario: { nome: string; perfil: string; precisaTrocarSenha?: boolean };
  }>;
}

export async function apiFetch<T>(path: string, token: string): Promise<T> {
  const res = await fetch(`${PROXY}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    if (res.status === 401) sessaoExpirou();
    const err = await res.json().catch(() => ({}));
    const e = new Error(err?.error?.message ?? err?.mensagem ?? err?.message ?? `Erro ${res.status}: ${path}`);
    // Status numérico disponível para os chamadores (checar 401/403 pela
    // mensagem não funciona — ela raramente contém o código).
    (e as Error & { status?: number }).status = res.status;
    throw e;
  }
  return res.json() as Promise<T>;
}

// Perfil é gestor ou admin (gerencia usuários, cadastros etc.)
export function ehGestorOuAdmin(): boolean {
  const p = permissoesDaSessao().perfil;
  return p === "admin" || p === "gestor";
}

// Administrador interno Infobridge com acesso total — única condição para ver "Empresas".
export function ehAdminTotal(): boolean {
  const p = permissoesDaSessao();
  return p.perfil === "admin" && p.acessoTotal;
}

// Administração interna da Infobridge: admin, acesso total e SEM empresa vinculada.
// Única condição para ver Margem e Simulador (custos, contratos e retorno são dados
// internos). A API aplica a mesma regra (AdminInternoGuard).
export function ehAdminInterno(): boolean {
  const p = permissoesDaSessao();
  return p.perfil === "admin" && p.acessoTotal && !p.empresaId;
}

// ── Tipos de Empresa (cliente) ────────────────────────────────
export type ResponsavelEmpresa = { nome: string; email?: string; telefone?: string };

export type Empresa = {
  id: string;
  cnpj?: string;
  nome: string;
  nomeFantasia?: string;
  endereco?: string;
  cep?: string;
  logradouro?: string;
  numero?: string;
  bairro?: string;
  cidade?: string;
  uf?: string;
  representanteComercial?: string;
  tipo: "transportadora" | "embarcador" | "consultoria" | "outros";
  responsaveis: ResponsavelEmpresa[];
  /** Falso = cliente só de multas, sem rastreador. */
  telemetria?: boolean;
  ativo: boolean;
  veiculos?: { id: string; placa?: string }[];
  totalVeiculos?: number;
  totalMotoristas?: number;
};

// Valida um CNPJ real (14 dígitos + dígitos verificadores).
export function cnpjValido(valor: string): boolean {
  const c = (valor ?? "").replace(/\D/g, "");
  if (c.length !== 14 || /^(\d)\1{13}$/.test(c)) return false;
  const calc = (base: number): number => {
    const pesos = base === 12
      ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
      : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let soma = 0;
    for (let i = 0; i < base; i++) soma += parseInt(c[i], 10) * pesos[i];
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return calc(12) === parseInt(c[12], 10) && calc(13) === parseInt(c[13], 10);
}

export const fmtCnpj = (c?: string) =>
  c && c.replace(/\D/g, "").length === 14
    ? c.replace(/\D/g, "").replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")
    : (c ?? "—");

export const EMPRESA_TIPOS = [
  { v: "transportadora", label: "Transportadora" },
  { v: "embarcador", label: "Embarcador" },
  { v: "consultoria", label: "Consultoria" },
  { v: "outros", label: "Outros" },
] as const;

export async function apiPatch<T>(path: string, token: string, body: unknown): Promise<T> {
  const res = await fetch(`${PROXY}${path}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    if (res.status === 401) sessaoExpirou();
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message ?? err?.mensagem ?? err?.message ?? `Erro ${res.status}: ${path}`);
  }
  return res.json().catch(() => ({})) as Promise<T>;
}

// "Esqueci minha senha" — rota pública. A API manda um link por e-mail (vale
// 1 hora). Sem e-mail configurado, o pedido aparece na tela de Usuários.
// A resposta é sempre igual, exista ou não o e-mail.
export async function apiSolicitarReset(email: string): Promise<void> {
  await fetch(`${PROXY}/auth/solicitar-reset-senha`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
}

async function _postPublico<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${PROXY}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message ?? err?.mensagem ?? err?.message ?? `Erro ${res.status}`);
  }
  return res.json().catch(() => ({})) as Promise<T>;
}

// Link de criar/trocar senha mandado por e-mail (rotas públicas).
export function apiValidarLinkSenha(token: string) {
  return _postPublico<{ nome: string; email: string; tipo: "criar" | "redefinir"; expiraEm: string }>(
    "/auth/validar-link-senha", { token });
}

export function apiDefinirSenhaPeloLink(token: string, novaSenha: string) {
  return _postPublico<Record<string, never>>("/auth/confirmar-reset-senha", { token, novaSenha });
}

export async function apiPost<T>(path: string, token: string, body: unknown): Promise<T> {
  const res = await fetch(`${PROXY}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    if (res.status === 401) sessaoExpirou();
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message ?? err?.mensagem ?? err?.message ?? `Erro ${res.status}: ${path}`);
  }
  // Respostas sem corpo (204 No Content — ex.: POST /auth/alterar-senha) fazem
  // res.json() rejeitar. Sem este catch a troca de senha concluía no servidor
  // mas exibia erro na tela, prendendo o usuário fora do painel.
  return res.json().catch(() => ({})) as Promise<T>;
}

export async function apiDelete<T>(path: string, token: string): Promise<T> {
  const res = await fetch(`${PROXY}${path}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    if (res.status === 401) sessaoExpirou();
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message ?? err?.mensagem ?? err?.message ?? `Erro ${res.status}: ${path}`);
  }
  return res.json().catch(() => ({})) as Promise<T>;
}

export async function apiPut<T>(path: string, token: string, body: unknown): Promise<T> {
  const res = await fetch(`${PROXY}${path}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    if (res.status === 401) sessaoExpirou();
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.erros?.[0] ?? err?.error?.message ?? err?.mensagem ?? err?.message ?? `Erro ${res.status}: ${path}`);
  }
  return res.json().catch(() => ({})) as Promise<T>;
}
