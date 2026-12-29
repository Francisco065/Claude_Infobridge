/**
 * Telas do painel e regra de acesso — a MESMA regra existe no frontend
 * (infobridge/src/lib/api.ts → telasEfetivas). Mudou aqui, mude lá.
 *
 * Chaves de tela liberáveis por usuário (quando acessoTotal=false):
 *   info-analise, performance, ranking, mapa-ao-vivo, cadastros, usuarios, app-motorista, sac
 *
 * "sac" é um perfil à parte, da equipe interna (usuário sem empresa vinculada):
 * quem tem só a caixa de mensagens (WhatsApp e direct). Com ele marcado, o usuário
 * não acessa mais nada da API além da caixa e da troca de senha (ehSomenteSac e
 * JwtStrategy), mesmo que outras telas estejam marcadas. Serve, por exemplo, para
 * o analista da Meta testar o app sem ver clientes, propostas ou margens.
 *
 * Compatibilidade com listas antigas: antes, Performance e Ranking seguiam a
 * Info Análise, e Usuários / App do motorista seguiam o perfil gestor. Uma lista
 * salva antes desta versão não tem a marca TELAS_MARCA_V2; para ela, valem as
 * regras antigas, e ninguém perde acesso ao publicar. Quando a lista é salva de
 * novo pela tela de Usuários, o backend grava a marca e passa a valer só o que
 * foi marcado.
 */
export const TELAS_CHAVES = [
  'info-analise', 'performance', 'ranking', 'mapa-ao-vivo', 'cadastros', 'usuarios', 'app-motorista', 'sac',
] as const;

export const TELAS_MARCA_V2 = '_v2';

export function telasEfetivas(perfil: string | undefined, telas: string[] | undefined | null): string[] {
  const t = new Set((telas ?? []).filter((k) => typeof k === 'string'));
  if (!t.has(TELAS_MARCA_V2)) {
    if (t.has('info-analise')) { t.add('performance'); t.add('ranking'); }
    if (perfil === 'gestor') { t.add('usuarios'); t.add('app-motorista'); }
  }
  t.delete(TELAS_MARCA_V2);
  return [...t];
}

export function podeAcessarTela(
  user: { perfil?: string; acessoTotal?: boolean; telas?: string[] } | null | undefined,
  tela: string,
): boolean {
  if (!user) return false;
  if (user.perfil === 'admin' || user.acessoTotal === true) return true;
  return telasEfetivas(user.perfil, user.telas).includes(tela);
}

/** Lista a gravar no banco: só chaves conhecidas, sem repetição, com a marca da versão. */
export function normalizarTelasParaSalvar(telas: string[] | undefined | null): string[] {
  const conhecidas = new Set<string>(TELAS_CHAVES);
  const limpas = [...new Set((telas ?? []).filter((k) => conhecidas.has(k)))];
  // SAC é exclusivo: quem tem SAC não fica com outras telas.
  if (limpas.includes('sac')) return ['sac', TELAS_MARCA_V2];
  return [...limpas, TELAS_MARCA_V2];
}

/**
 * Usuário só do SAC: perfil que não é admin, sem acesso total, sem empresa
 * vinculada e com a tela "sac" marcada. Ele só alcança as rotas da caixa de
 * mensagens (ROTAS_SAC) e a troca da própria senha.
 */
export function ehSomenteSac(
  user: { perfil?: string; acessoTotal?: boolean; telas?: string[]; empresaId?: string | null } | null | undefined,
): boolean {
  if (!user || user.perfil === 'admin' || user.acessoTotal === true || user.empresaId) return false;
  return telasEfetivas(user.perfil, user.telas).includes('sac');
}

/** Rotas que o usuário só do SAC pode chamar (caminho sem a parte ?query). */
const ROTAS_SAC: RegExp[] = [
  /^\/api\/v1\/crm\/whatsapp\/status$/,
  /^\/api\/v1\/crm\/whatsapp\/eventos$/,
  /^\/api\/v1\/crm\/whatsapp\/conversas$/,
  /^\/api\/v1\/crm\/whatsapp\/conversas\/[^/]+$/,
  /^\/api\/v1\/crm\/whatsapp\/conversas\/[^/]+\/lidas$/,
  /^\/api\/v1\/crm\/whatsapp\/mensagens\/[^/]+$/,
  /^\/api\/v1\/crm\/whatsapp\/enviar$/,
  /^\/api\/v1\/auth\/alterar-senha$/,
];

export function rotaPermitidaSac(caminho: string): boolean {
  const limpo = (caminho ?? '').split('?')[0].replace(/\/+$/, '');
  return ROTAS_SAC.some((r) => r.test(limpo));
}
