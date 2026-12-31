import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource }   from '@nestjs/typeorm';
import { DataSource, IsNull, MoreThan } from 'typeorm';
import { createHash, randomBytes } from 'crypto';

import { Usuario }    from '../../database/entities/usuario.entity';
import { TokenSenha } from '../../database/entities/token-senha.entity';
import { enviarPorSmtp, lerConfigSmtp, Mensagem, ResultadoEnvio } from './email-smtp';
import { enviarPorResend, lerConfigResend } from './email-resend';
import { emailBoasVindas, emailConvite, emailRedefinir } from './email.templates';

const HORA = 60 * 60_000;

/** Validade dos links. */
export const VALIDADE = {
  convite:        { ms: 72 * HORA, texto: '72 horas' },
  esqueciSenha:   { ms: 1 * HORA,  texto: '1 hora' },
  linkDoAdmin:    { ms: 24 * HORA, texto: '24 horas' },
};

export function gerarToken() {
  const bruto = randomBytes(32).toString('base64url');
  return { bruto, hash: hashToken(bruto) };
}

export function hashToken(bruto: string) {
  return createHash('sha256').update(bruto, 'utf8').digest('hex');
}

/**
 * E-mails de acesso (cadastro, troca de senha) e os links de uso único.
 * O token só sai daqui dentro do e-mail; no banco fica o hash.
 */
@Injectable()
export class AcessoEmailService {
  private readonly logger = new Logger(AcessoEmailService.name);

  constructor(@InjectDataSource() private readonly db: DataSource) {}

  /** Endereço do painel usado nos links. */
  get appUrl() {
    return (process.env.APP_URL ?? 'https://app.infobridge.com.br').replace(/\/+$/, '');
  }

  /** Resend (API HTTPS) quando há RESEND_API_KEY; senão, SMTP. */
  get configurado() {
    return lerConfigResend(process.env) !== null || lerConfigSmtp(process.env) !== null;
  }

  private async enviar(msg: Mensagem, contexto: string): Promise<ResultadoEnvio> {
    const resend = lerConfigResend(process.env);
    const r = resend
      ? await enviarPorResend(resend, msg)
      : await enviarPorSmtp(lerConfigSmtp(process.env), msg);
    if (r.enviado) this.logger.log(`E-mail de ${contexto} enviado para ${msg.para}`);
    else this.logger.warn(`E-mail de ${contexto} não saiu para ${msg.para}: ${r.motivo}`);
    return r;
  }

  /** Cria um link novo e invalida os anteriores ainda não usados da mesma pessoa. */
  private async emitirLink(usuarioId: string, tipo: 'criar' | 'redefinir', validadeMs: number, criadoPor: string | null) {
    const repo = this.db.getRepository(TokenSenha);
    await repo.update({ usuarioId, usadoEm: IsNull() }, { usadoEm: new Date() });
    const { bruto, hash } = gerarToken();
    await repo.save(repo.create({
      usuarioId, tipo, tokenHash: hash, criadoPor,
      expiraEm: new Date(Date.now() + validadeMs),
      usadoEm: null,
    }));
    // Token no fragmento (#): não vai para logs do servidor nem para outros sites.
    return `${this.appUrl}/definir-senha#t=${bruto}`;
  }

  /** Cadastro novo sem senha: manda o link para a pessoa criar a própria. */
  async enviarConvite(u: Pick<Usuario, 'id' | 'nome' | 'email'>, criadoPor: string | null) {
    if (!this.configurado) return this.enviar(emailBoasVindas({ appUrl: this.appUrl, nome: u.nome, email: u.email }), 'convite');
    const link = await this.emitirLink(u.id, 'criar', VALIDADE.convite.ms, criadoPor);
    return this.enviar(emailConvite({ appUrl: this.appUrl, nome: u.nome, email: u.email, link, validadeTexto: VALIDADE.convite.texto }), 'convite');
  }

  /** Cadastro em que a senha já foi definida: só avisa login e endereço. */
  async enviarBoasVindas(u: Pick<Usuario, 'nome' | 'email'>) {
    return this.enviar(emailBoasVindas({ appUrl: this.appUrl, nome: u.nome, email: u.email }), 'boas-vindas');
  }

  /**
   * Link para trocar a senha. `criadoPor` nulo = "Esqueci minha senha".
   * Quem ainda não entrou nenhuma vez recebe o convite de novo (texto de cadastro).
   */
  async enviarRedefinicao(u: Pick<Usuario, 'id' | 'nome' | 'email' | 'ultimoLogin'>, criadoPor: string | null) {
    if (!this.configurado) return { enviado: false, motivo: 'O envio de e-mail ainda não foi configurado no servidor.' } as ResultadoEnvio;
    if (!u.ultimoLogin && criadoPor) return this.enviarConvite(u, criadoPor);
    const validade = criadoPor ? VALIDADE.linkDoAdmin : VALIDADE.esqueciSenha;
    const link = await this.emitirLink(u.id, 'redefinir', validade.ms, criadoPor);
    return this.enviar(emailRedefinir({
      appUrl: this.appUrl, nome: u.nome, email: u.email, link,
      validadeTexto: validade.texto, pedidoPeloAdmin: !!criadoPor,
    }), criadoPor ? 'link de senha (admin)' : 'esqueci a senha');
  }

  /** Link válido (não usado, no prazo) de um usuário ativo, ou nulo. */
  async buscarLinkValido(bruto: string) {
    if (!bruto || bruto.length < 20 || bruto.length > 100) return null;
    const token = await this.db.getRepository(TokenSenha).findOne({
      where: { tokenHash: hashToken(bruto), usadoEm: IsNull(), expiraEm: MoreThan(new Date()) },
    });
    if (!token) return null;
    const usuario = await this.db.getRepository(Usuario).findOne({ where: { id: token.usuarioId, ativo: true } });
    if (!usuario) return null;
    return { token, usuario };
  }

  /**
   * Marca o link como usado. Devolve falso se outro pedido usou primeiro
   * (dois cliques ao mesmo tempo): só um consegue.
   */
  async consumirLink(tokenId: string, usuarioId: string) {
    const r = await this.db.getRepository(TokenSenha).update(
      { id: tokenId, usadoEm: IsNull() }, { usadoEm: new Date() },
    );
    if (!r.affected) return false;
    // Qualquer outro link pendente da mesma pessoa deixa de valer.
    await this.db.getRepository(TokenSenha).update({ usuarioId, usadoEm: IsNull() }, { usadoEm: new Date() });
    return true;
  }
}
