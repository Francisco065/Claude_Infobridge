/**
 * Envio de e-mail pela API HTTPS do Resend (no-reply do sistema).
 *
 * Por que HTTPS e não SMTP: o Railway bloqueia SMTP de saída nos planos
 * Free, Trial e Hobby (só libera no Pro). A API do Resend usa a porta 443,
 * que funciona em qualquer plano.
 *
 * Sem dependência nova: usa o fetch nativo do Node 18+.
 *
 * Variáveis (só no Railway, nunca no código):
 *   RESEND_API_KEY       chave da API do Resend (re_...). Quando existe, o
 *                        sistema envia pelo Resend e ignora as SMTP_*.
 *   EMAIL_FROM           opcional; padrão no-reply@infobridge.com.br
 *                        (o domínio precisa estar verificado no Resend)
 *   EMAIL_FROM_NOME      opcional; padrão "Infobridge"
 *   EMAIL_RESPONDER_PARA opcional; endereço que recebe se alguém clicar em
 *                        "Responder" (ex.: o e-mail de contato da equipe)
 *   EMAIL_SO_PARA        opcional; lista separada por vírgula. Quando existe,
 *                        só esses endereços recebem (bom para o primeiro teste).
 */
import type { Mensagem, ResultadoEnvio } from './email-smtp';

export type ConfigResend = {
  apiKey: string;
  from: string;
  fromNome: string;
  responderPara: string | null;
  soPara: string[];
  /** Só para teste: troca o endereço da API. */
  urlApi?: string;
};

type Env = Record<string, string | undefined>;

const URL_API = 'https://api.resend.com/emails';

export function lerConfigResend(env: Env): ConfigResend | null {
  const apiKey = (env.RESEND_API_KEY ?? '').trim();
  if (!apiKey) return null;
  const soPara = (env.EMAIL_SO_PARA ?? '')
    .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return {
    apiKey,
    from: (env.EMAIL_FROM ?? '').trim() || 'no-reply@infobridge.com.br',
    fromNome: (env.EMAIL_FROM_NOME ?? '').trim() || 'Infobridge',
    responderPara: (env.EMAIL_RESPONDER_PARA ?? '').trim() || null,
    soPara,
  };
}

/** Tira quebras de linha, aspas e sinais de endereço de um nome de cabeçalho. */
function limparCabecalho(s: string) {
  return s.replace(/[\r\n"<>]+/g, ' ').trim();
}

export async function enviarPorResend(
  cfg: ConfigResend | null,
  msg: Mensagem,
  fetchFn: typeof fetch = fetch,
): Promise<ResultadoEnvio> {
  if (!cfg) return { enviado: false, motivo: 'O envio de e-mail ainda não foi configurado no servidor.' };
  const para = msg.para.trim().toLowerCase();
  if (cfg.soPara.length && !cfg.soPara.includes(para)) {
    return { enviado: false, motivo: 'Envio em modo de teste: este endereço não está na lista liberada.' };
  }
  const corpo: Record<string, unknown> = {
    from: `${limparCabecalho(cfg.fromNome)} <${cfg.from}>`,
    to: [para],
    subject: limparCabecalho(msg.assunto),
    html: msg.html,
    text: msg.texto,
  };
  if (cfg.responderPara) corpo.reply_to = cfg.responderPara;

  try {
    const r = await fetchFn(cfg.urlApi ?? URL_API, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(20_000),
    });
    if (r.ok) return { enviado: true };
    // Nunca devolve a chave: só o código e o tipo do erro que o Resend manda.
    let nome = '';
    try { nome = String(((await r.json()) as any)?.name ?? ''); } catch { /* corpo sem JSON */ }
    return { enviado: false, motivo: `O serviço de e-mail recusou o envio (${r.status}${nome ? ` ${nome}` : ''}).` };
  } catch (e: any) {
    const codigo = e?.name === 'TimeoutError' ? 'tempo esgotado' : (e?.code ?? 'sem conexão');
    return { enviado: false, motivo: `Não foi possível falar com o serviço de e-mail (${codigo}).` };
  }
}
