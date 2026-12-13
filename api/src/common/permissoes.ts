/**
 * Telas do painel e regra de acesso — a MESMA regra existe no frontend
 * (infobridge/src/lib/api.ts → telasEfetivas). Mudou aqui, mude lá.
 *
 * Chaves de tela liberáveis por usuário (quando acessoTotal=false):
 *   info-analise, performance, ranking, mapa-ao-vivo, cadastros, usuarios, app-motorista
 *
 * Compatibilidade com listas antigas: antes, Performance e Ranking seguiam a
 * Info Análise, e Usuários / App do motorista seguiam o perfil gestor. Uma lista
 * salva antes desta versão não tem a marca TELAS_MARCA_V2; para ela, valem as
 * regras antigas, e ninguém perde acesso ao publicar. Quando a lista é salva de
 * novo pela tela de Usuários, o backend grava a marca e passa a valer só o que
 * foi marcado.
 */
export const TELAS_CHAVES = [
  'info-analise', 'performance', 'ranking', 'mapa-ao-vivo', 'cadastros', 'usuarios', 'app-motorista',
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
  return [...limpas, TELAS_MARCA_V2];
}
