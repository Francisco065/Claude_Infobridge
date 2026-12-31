/**
 * Modelos dos e-mails de acesso, em português, com a marca Infobridge.
 * HTML simples em tabela (funciona em Gmail, Outlook e celular) e versão em
 * texto puro para quem não abre HTML.
 */
import type { Mensagem } from './email-smtp';

const VINHO = '#6E1414';
const VINHO_ESCURO = '#4A0D0D';
const FUNDO = '#F5F1F1';
const TEXTO = '#2B2323';
const CINZA = '#6B6262';

function esc(s: string) {
  return s
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function primeiroNome(nome: string) {
  return (nome || '').trim().split(/\s+/)[0] || 'tudo bem';
}

function layout(opts: {
  appUrl: string;
  titulo: string;
  paragrafos: string[];      // já em HTML seguro
  login: string;
  botao?: { texto: string; url: string };
  rodape: string;            // já em HTML seguro
}) {
  const logo = `${opts.appUrl}/logo-full-branco.png`;
  const botao = opts.botao ? `
          <tr><td style="padding:8px 0 20px">
            <a href="${esc(opts.botao.url)}" style="display:inline-block;background:${VINHO};color:#FFFFFF;text-decoration:none;font-weight:600;font-size:15px;padding:12px 24px;border-radius:10px">${esc(opts.botao.texto)}</a>
          </td></tr>
          <tr><td style="font-size:12px;color:${CINZA};padding-bottom:18px;line-height:1.5">
            Se o botão não abrir, copie este endereço no navegador:<br>
            <span style="word-break:break-all;color:${VINHO_ESCURO}">${esc(opts.botao.url)}</span>
          </td></tr>` : '';

  return `<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(opts.titulo)}</title></head>
<body style="margin:0;padding:0;background:${FUNDO};font-family:Arial,Helvetica,sans-serif;color:${TEXTO}">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${FUNDO};padding:24px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border-radius:14px;overflow:hidden">
        <tr><td style="background:${VINHO};padding:20px 28px">
          <img src="${esc(logo)}" alt="Infobridge" height="36" style="display:block;height:36px;border:0;color:#FFFFFF;font-size:20px;font-weight:700">
        </td></tr>
        <tr><td style="padding:26px 28px 6px">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            <tr><td style="font-size:19px;font-weight:700;padding-bottom:14px">${esc(opts.titulo)}</td></tr>
            ${opts.paragrafos.map((p) => `<tr><td style="font-size:14.5px;line-height:1.6;padding-bottom:12px">${p}</td></tr>`).join('\n            ')}
            <tr><td style="padding:4px 0 18px">
              <table role="presentation" cellpadding="0" cellspacing="0" style="background:${FUNDO};border-radius:10px;width:100%">
                <tr><td style="padding:12px 16px;font-size:13.5px;line-height:1.7">
                  <b>Seu login:</b> ${esc(opts.login)}<br>
                  <b>Endereço do sistema:</b> <a href="${esc(opts.appUrl)}" style="color:${VINHO}">${esc(opts.appUrl.replace(/^https?:\/\//, ''))}</a>
                </td></tr>
              </table>
            </td></tr>${botao}
            <tr><td style="font-size:12px;color:${CINZA};line-height:1.5;border-top:1px solid #EEE6E6;padding:14px 0 22px">${opts.rodape}</td></tr>
          </table>
        </td></tr>
      </table>
      <div style="font-size:11px;color:${CINZA};padding-top:12px">Infobridge · Transformando dados em economia</div>
    </td></tr>
  </table>
</body></html>`;
}

const RODAPE_PADRAO = 'Este e-mail foi enviado automaticamente pelo Infobridge. Ninguém da equipe vai pedir a sua senha.';

/** Cadastro novo: a pessoa cria a própria senha pelo link. */
export function emailConvite(p: { appUrl: string; nome: string; email: string; link: string; validadeTexto: string }): Mensagem {
  const titulo = 'Seu acesso ao Infobridge';
  return {
    para: p.email,
    assunto: titulo,
    html: layout({
      appUrl: p.appUrl, titulo, login: p.email,
      paragrafos: [
        `Olá, ${esc(primeiroNome(p.nome))}.`,
        'Criamos um acesso para você no painel do Infobridge. Para entrar, crie a sua senha pelo botão abaixo.',
        `O link vale por ${esc(p.validadeTexto)} e só funciona uma vez.`,
      ],
      botao: { texto: 'Criar minha senha', url: p.link },
      rodape: `Se você não esperava este e-mail, pode ignorar. ${RODAPE_PADRAO}`,
    }),
    texto: [
      `Olá, ${primeiroNome(p.nome)}.`, '',
      'Criamos um acesso para você no painel do Infobridge.', '',
      `Seu login: ${p.email}`,
      `Endereço do sistema: ${p.appUrl}`, '',
      `Crie a sua senha por este link (vale por ${p.validadeTexto} e só funciona uma vez):`,
      p.link, '',
      'Se você não esperava este e-mail, pode ignorar.',
      RODAPE_PADRAO,
    ].join('\n'),
  };
}

/** Esqueci a senha, ou link mandado por quem gerencia usuários. */
export function emailRedefinir(p: { appUrl: string; nome: string; email: string; link: string; validadeTexto: string; pedidoPeloAdmin: boolean }): Mensagem {
  const titulo = 'Troca de senha do Infobridge';
  const motivo = p.pedidoPeloAdmin
    ? 'Quem cuida dos usuários do painel pediu um link para você criar uma senha nova.'
    : 'Recebemos um pedido para trocar a senha do seu acesso ao Infobridge.';
  return {
    para: p.email,
    assunto: titulo,
    html: layout({
      appUrl: p.appUrl, titulo, login: p.email,
      paragrafos: [
        `Olá, ${esc(primeiroNome(p.nome))}.`,
        esc(motivo),
        `Crie a senha nova pelo botão abaixo. O link vale por ${esc(p.validadeTexto)} e só funciona uma vez.`,
      ],
      botao: { texto: 'Criar senha nova', url: p.link },
      rodape: `Se não foi você que pediu, ignore este e-mail: a sua senha atual continua valendo. ${RODAPE_PADRAO}`,
    }),
    texto: [
      `Olá, ${primeiroNome(p.nome)}.`, '',
      motivo, '',
      `Seu login: ${p.email}`,
      `Endereço do sistema: ${p.appUrl}`, '',
      `Crie a senha nova por este link (vale por ${p.validadeTexto} e só funciona uma vez):`,
      p.link, '',
      'Se não foi você que pediu, ignore este e-mail: a sua senha atual continua valendo.',
      RODAPE_PADRAO,
    ].join('\n'),
  };
}

/** Cadastro em que quem gerencia já definiu a senha: só avisa login e endereço. */
export function emailBoasVindas(p: { appUrl: string; nome: string; email: string }): Mensagem {
  const titulo = 'Seu acesso ao Infobridge';
  return {
    para: p.email,
    assunto: titulo,
    html: layout({
      appUrl: p.appUrl, titulo, login: p.email,
      paragrafos: [
        `Olá, ${esc(primeiroNome(p.nome))}.`,
        'Criamos um acesso para você no painel do Infobridge.',
        'A senha foi definida por quem fez o seu cadastro e vai chegar por um canal combinado com você. Por segurança, ela não vai neste e-mail.',
      ],
      botao: { texto: 'Abrir o Infobridge', url: p.appUrl },
      rodape: `Esqueceu a senha? Use "Esqueci minha senha" na tela de entrada. ${RODAPE_PADRAO}`,
    }),
    texto: [
      `Olá, ${primeiroNome(p.nome)}.`, '',
      'Criamos um acesso para você no painel do Infobridge.', '',
      `Seu login: ${p.email}`,
      `Endereço do sistema: ${p.appUrl}`, '',
      'A senha foi definida por quem fez o seu cadastro e vai chegar por um canal combinado com você. Por segurança, ela não vai neste e-mail.', '',
      'Esqueceu a senha? Use "Esqueci minha senha" na tela de entrada.',
      RODAPE_PADRAO,
    ].join('\n'),
  };
}
