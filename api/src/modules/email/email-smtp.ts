/**
 * Envio de e-mail por SMTP (caixa de e-mail do domínio na Hostinger).
 *
 * Sem dependência do Nest de propósito: dá para testar com um servidor SMTP
 * falso, sem subir a API.
 *
 * Variáveis (só no Railway, nunca no código):
 *   SMTP_HOST            ex.: smtp.hostinger.com
 *   SMTP_PORT            465 (SSL) ou 587 (STARTTLS). Padrão 465.
 *   SMTP_USER            a caixa de envio, ex.: no-reply@infobridge.com.br
 *   SMTP_PASS            senha dessa caixa
 *   SMTP_FROM            opcional; padrão = SMTP_USER
 *   SMTP_FROM_NOME       opcional; padrão "Infobridge"
 *   EMAIL_SO_PARA        opcional; lista separada por vírgula. Quando existe,
 *                        só esses endereços recebem (bom para o primeiro teste).
 */
import * as nodemailer from 'nodemailer';

export type ConfigSmtp = {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
  fromNome: string;
  soPara: string[];
  /** Só para teste local com servidor falso (sem TLS). */
  semTls?: boolean;
};

export type Mensagem = { para: string; assunto: string; html: string; texto: string };

export type ResultadoEnvio = { enviado: true } | { enviado: false; motivo: string };

type Env = Record<string, string | undefined>;

export function lerConfigSmtp(env: Env): ConfigSmtp | null {
  const host = (env.SMTP_HOST ?? '').trim();
  const user = (env.SMTP_USER ?? '').trim();
  const pass = env.SMTP_PASS ?? '';
  if (!host || !user || !pass) return null;
  const port = Number(env.SMTP_PORT ?? 465) || 465;
  const soPara = (env.EMAIL_SO_PARA ?? '')
    .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return {
    host, port, user, pass,
    from: (env.SMTP_FROM ?? '').trim() || user,
    fromNome: (env.SMTP_FROM_NOME ?? '').trim() || 'Infobridge',
    soPara,
    semTls: env.SMTP_SEM_TLS === '1',
  };
}

export function criarTransporte(cfg: ConfigSmtp) {
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.port === 465,
    requireTLS: cfg.port !== 465 && !cfg.semTls,
    ignoreTLS: !!cfg.semTls,
    auth: { user: cfg.user, pass: cfg.pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
}

/** Tira quebras de linha e aspas de um nome usado no cabeçalho From/assunto. */
function limparCabecalho(s: string) {
  return s.replace(/[\r\n"]+/g, ' ').trim();
}

export async function enviarPorSmtp(
  cfg: ConfigSmtp | null,
  msg: Mensagem,
  transporte?: ReturnType<typeof criarTransporte>,
): Promise<ResultadoEnvio> {
  if (!cfg) return { enviado: false, motivo: 'O envio de e-mail ainda não foi configurado no servidor.' };
  const para = msg.para.trim().toLowerCase();
  if (cfg.soPara.length && !cfg.soPara.includes(para)) {
    return { enviado: false, motivo: 'Envio em modo de teste: este endereço não está na lista liberada.' };
  }
  try {
    const t = transporte ?? criarTransporte(cfg);
    await t.sendMail({
      from: { name: limparCabecalho(cfg.fromNome), address: cfg.from },
      to: para,
      subject: limparCabecalho(msg.assunto),
      text: msg.texto,
      html: msg.html,
    });
    return { enviado: true };
  } catch (e: any) {
    // Nunca devolve a senha da caixa: só o tipo do erro.
    const codigo = e?.code ?? e?.responseCode ?? 'erro';
    return { enviado: false, motivo: `O servidor de e-mail recusou o envio (${codigo}).` };
  }
}
