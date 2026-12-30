// ============================================================
// directdata.client.ts — Cliente das APIs da Direct Data (apiv3).
//
// Sem dependência do Nest de propósito: dá para testar isolado.
//
// Regras:
//  - O token vai SEMPRE no header Authorization: Bearer. Nunca na URL
//    (a forma ?TOKEN= é legado e fica gravada em log de proxy).
//  - O token nunca entra em log, mensagem de erro ou retorno.
//  - Cada chamada real desconta do saldo pré-pago. Quem chama decide se
//    pode chamar (ver DIRECTDATA_CONSULTAS_ATIVAS no serviço).
//
// Nomes dos parâmetros conferidos na central de ajuda da Direct Data em
// 30/12/2026: Radar (Placa, Renavam), PRF (PLACA, RENAVAM, TIPO), Renainf
// (PLACA), Estadual (PLACA, CHASSI), CNH (CPF), ANTT (CPF, CNPJ, RNTRC).
// Gravame, Renajud e Roubo e Furto: a documentação recebida não lista os
// parâmetros; usamos PLACA, a confirmar com a Direct Data.
// ============================================================

export const DIRECTDATA_BASE_URL = 'https://apiv3.directd.com.br';

export type TipoChave = 'placa' | 'cpf' | 'documento_antt';

export interface DefinicaoServico {
  caminho: string;
  nome: string;
  /** Preço de tabela por consulta, lido no marketplace em 30/12/2026. */
  preco: number;
  chave: TipoChave;
  /** Monta a query a partir dos dados informados. */
  parametros: (d: DadosConsulta) => Record<string, string>;
  /** Campos obrigatórios além da chave. */
  exige?: (keyof DadosConsulta)[];
}

export interface DadosConsulta {
  placa?: string;
  renavam?: string;
  chassi?: string;
  cpf?: string;
  cnpj?: string;
  rntrc?: string;
}

export const soAlfanumerico = (v?: string | null) =>
  (v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const soDigitos = (v?: string | null) => (v ?? '').replace(/\D/g, '');

/** Catálogo dos serviços usados pelo Infobridge. A chave é o ServicoConsulta. */
export const SERVICOS_DIRECTDATA: Record<string, DefinicaoServico> = {
  multas_radar: {
    caminho: '/api/ConsultaVeicularMultasRadar', nome: 'Multas pela placa (base nacional de infrações)',
    preco: 0.36, chave: 'placa',
    parametros: (d) => ({
      Placa: soAlfanumerico(d.placa),
      ...(d.renavam ? { Renavam: soDigitos(d.renavam) } : {}),
    }),
  },
  prf_infracoes: {
    caminho: '/api/PRFInfracoes', nome: 'Infrações da PRF',
    preco: 0.36, chave: 'placa', exige: ['renavam'],
    // TIPO é obrigatório segundo a central de ajuda, mas a página não diz os
    // valores aceitos. Fica configurável até a Direct Data responder.
    parametros: (d) => ({
      PLACA: soAlfanumerico(d.placa),
      RENAVAM: soDigitos(d.renavam),
      ...(process.env.DIRECTDATA_PRF_TIPO ? { TIPO: process.env.DIRECTDATA_PRF_TIPO } : {}),
    }),
  },
  renainf: {
    caminho: '/api/ConsultaVeicularRenainf', nome: 'RENAINF',
    preco: 2.10, chave: 'placa',
    parametros: (d) => ({ PLACA: soAlfanumerico(d.placa) }),
  },
  estadual: {
    caminho: '/api/ConsultaVeicularEstadual', nome: 'Detran do estado',
    preco: 1.90, chave: 'placa',
    parametros: (d) => ({
      PLACA: soAlfanumerico(d.placa),
      ...(d.chassi ? { CHASSI: soAlfanumerico(d.chassi) } : {}),
    }),
  },
  cnh_completa: {
    caminho: '/api/CnhCompleta', nome: 'CNH completa',
    preco: 4.85, chave: 'cpf',
    parametros: (d) => ({ CPF: soDigitos(d.cpf) }),
  },
  cnh_plus: {
    caminho: '/api/CnhPlus', nome: 'CNH plus',
    preco: 1.45, chave: 'cpf',
    parametros: (d) => ({ CPF: soDigitos(d.cpf) }),
  },
  antt_regularidade: {
    caminho: '/api/ANTTConsultaRegularidadeTransportadora', nome: 'Regularidade na ANTT',
    preco: 0.36, chave: 'documento_antt',
    // "Informe apenas um único documento por requisição."
    parametros: (d) => {
      if (d.rntrc) return { RNTRC: soDigitos(d.rntrc) };
      if (d.cnpj)  return { CNPJ: soDigitos(d.cnpj) };
      return { CPF: soDigitos(d.cpf) };
    },
  },
  gravame: {
    caminho: '/api/ConsultaVeicularGravame', nome: 'Gravame',
    preco: 1.80, chave: 'placa',
    parametros: (d) => ({ PLACA: soAlfanumerico(d.placa) }),
  },
  renajud: {
    caminho: '/api/ConsultaVeicularRenajud', nome: 'Renajud',
    preco: 1.90, chave: 'placa',
    parametros: (d) => ({ PLACA: soAlfanumerico(d.placa) }),
  },
  roubo_furto: {
    caminho: '/api/ConsultaVeicularRouboFurto', nome: 'Roubo e furto',
    preco: 1.45, chave: 'placa',
    parametros: (d) => ({ PLACA: soAlfanumerico(d.placa) }),
  },
};

/** Valor que identifica a consulta no registro (placa, CPF, CNPJ ou RNTRC). */
export function chaveDaConsulta(servico: string, d: DadosConsulta): string {
  const def = SERVICOS_DIRECTDATA[servico];
  if (!def) return '';
  if (def.chave === 'placa') return soAlfanumerico(d.placa);
  if (def.chave === 'cpf')   return soDigitos(d.cpf);
  return soDigitos(d.rntrc || d.cnpj || d.cpf);
}

/** Diz o que falta para a consulta ser válida, ou null se está completa. */
export function faltaParaConsultar(servico: string, d: DadosConsulta): string | null {
  const def = SERVICOS_DIRECTDATA[servico];
  if (!def) return `Serviço desconhecido: ${servico}`;
  const chave = chaveDaConsulta(servico, d);
  if (def.chave === 'placa' && !/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(chave)) return 'Placa inválida';
  if (def.chave === 'cpf' && chave.length !== 11) return 'CPF inválido';
  if (def.chave === 'documento_antt' && ![9, 11, 14].includes(chave.length)) return 'Informe CPF, CNPJ ou RNTRC';
  for (const campo of def.exige ?? []) {
    if (campo === 'renavam' && soDigitos(d.renavam).length !== 11) return 'RENAVAM inválido (11 dígitos)';
  }
  return null;
}

export type ResultadoConsulta =
  'ok' | 'nao_encontrado' | 'em_processamento' | 'sem_saldo' | 'erro' | 'manutencao' | 'nao_autenticado';

/** Traduz o status HTTP da Direct Data (tabela "Códigos de resposta"). */
export function resultadoDoStatus(status: number): ResultadoConsulta {
  if (status === 200) return 'ok';
  if (status === 201 || status === 202) return 'em_processamento';
  if (status === 401) return 'nao_autenticado';
  if (status === 403) return 'sem_saldo';
  if (status === 404) return 'nao_encontrado';
  if (status === 503) return 'manutencao';
  return 'erro';
}

export interface RespostaDirectData {
  statusHttp: number;
  resultado: ResultadoConsulta;
  consultaUid: string | null;
  mensagem: string | null;
  retorno: any;
}

/** Monta a URL da consulta. O token nunca entra aqui. */
export function montarUrl(servico: string, d: DadosConsulta, base = DIRECTDATA_BASE_URL): string {
  const def = SERVICOS_DIRECTDATA[servico];
  if (!def) throw new Error(`Serviço desconhecido: ${servico}`);
  const qs = new URLSearchParams(def.parametros(d));
  return `${base}${def.caminho}?${qs.toString()}`;
}

type Fetch = (url: string, init: any) => Promise<{ status: number; text(): Promise<string> }>;

/**
 * Faz UMA consulta. Lança só por erro de programação (serviço desconhecido,
 * token ausente); falhas da Direct Data voltam como resultado.
 */
export async function consultarDirectData(
  servico: string,
  dados: DadosConsulta,
  token: string,
  opcoes: { fetch?: Fetch; timeoutMs?: number; base?: string } = {},
): Promise<RespostaDirectData> {
  if (!token) throw new Error('DIRECTDATA_TOKEN não configurado');
  const url = montarUrl(servico, dados, opcoes.base);
  const f: Fetch = opcoes.fetch ?? (globalThis as any).fetch;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opcoes.timeoutMs ?? 60_000);
  try {
    const resp = await f(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: ctrl.signal,
    });
    const texto = await resp.text();
    let corpo: any = null;
    try { corpo = texto ? JSON.parse(texto) : null; } catch { corpo = null; }
    const meta = corpo?.metaDados ?? corpo?.MetaDados ?? null;
    return {
      statusHttp: resp.status,
      resultado: resultadoDoStatus(resp.status),
      consultaUid: meta?.consultaUid ?? meta?.ConsultaUid ?? null,
      mensagem: limparMensagem(meta?.mensagem ?? meta?.Mensagem ?? null, token),
      retorno: corpo?.retorno ?? corpo?.Retorno ?? null,
    };
  } catch (e: any) {
    const tempo = e?.name === 'AbortError';
    return {
      statusHttp: 0,
      resultado: 'erro',
      consultaUid: null,
      mensagem: tempo ? 'A consulta demorou demais para responder' : limparMensagem(String(e?.message ?? e), token),
      retorno: null,
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Garante que o token não vaze numa mensagem que vai para o banco. */
export function limparMensagem(msg: string | null, token: string): string | null {
  if (msg == null) return null;
  let m = String(msg);
  if (token) m = m.split(token).join('***');
  return m.slice(0, 500);
}
