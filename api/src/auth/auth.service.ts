import {
  Injectable, UnauthorizedException, BadRequestException, ForbiddenException, Logger,
  HttpException, HttpStatus,
} from '@nestjs/common';

import { InjectDataSource }  from '@nestjs/typeorm';
import { DataSource }        from 'typeorm';
import { JwtService }        from '@nestjs/jwt';
import { ConfigService }     from '@nestjs/config';
import { InjectQueue }       from '@nestjs/bull';
import { Queue }             from 'bull';
import * as bcrypt           from 'bcrypt';
import { randomBytes }       from 'crypto';
import { createClient }      from 'redis';

import { Usuario }                from '../database/entities/usuario.entity';
import { Empresa }                from '../database/entities/empresa.entity';
import {
  CredenciaisInvalidasException,
  TokenInvalidoException,
  UsuarioNaoEncontradoException,
} from '../common/filters/http-exception.filter';
import {
  LoginDto, RefreshTokenDto, AlterarSenhaDto,
  SolicitarResetSenhaDto, ConfirmarResetSenhaDto, ValidarTokenSenhaDto,
} from './dto/auth.dto';
import { AcessoEmailService } from '../modules/email/acesso-email.service';

const LINK_INVALIDO = 'Este link não vale mais: já foi usado, passou do prazo ou foi trocado por um mais novo. Peça outro em "Esqueci minha senha".';

const BCRYPT_ROUNDS = 12;

// Limite de tentativas no login do painel: 5 senhas erradas seguidas para o
// mesmo e-mail bloqueiam novas tentativas por 15 minutos. Fica na memória do
// serviço (uma réplica só); um deploy zera a contagem, o que é aceitável.
const MAX_FALHAS_LOGIN = 5;
const BLOQUEIO_LOGIN_MS = 15 * 60_000;
const JANELA_FALHAS_MS = 15 * 60_000;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private redisClient: ReturnType<typeof createClient> | null = null;
  private readonly falhasLogin = new Map<string, { falhas: number; primeira: number; bloqueadoAte: number }>();
  private readonly pedidosReset = new Map<string, { inicioJanela: number; qtd: number; ultimo: number }>();

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly acessoEmail: AcessoEmailService,
  ) {}

  // ── Redis (lazy singleton) ────────────────────────────────
  private async redis() {
    if (!this.redisClient || !this.redisClient.isOpen) {
      this.redisClient = createClient({ url: this.config.get('REDIS_URL') });
      await this.redisClient.connect();
    }
    return this.redisClient;
  }

  // ── Login ─────────────────────────────────────────────────
  async login(dto: LoginDto) {
    const email = dto.email.toLowerCase().trim();
    this._barrarSeBloqueado(email);

    const usuario = await this.db.getRepository(Usuario).findOne({
      where:     { email },
      relations: ['tenant'],
    });
    if (!usuario) {
      this._registrarFalha(email);
      throw new CredenciaisInvalidasException();
    }

    const ok = await bcrypt.compare(dto.senha, usuario.senhaHash);
    if (!ok) {
      this._registrarFalha(email);
      throw new CredenciaisInvalidasException();
    }
    this.falhasLogin.delete(email);

    // Conta inativada: mensagem específica (só após confirmar a senha, para não
    // revelar a existência do e-mail a quem não conhece a credencial).
    if (!usuario.ativo) {
      throw new ForbiddenException('Sua conta foi inativada. Fale com um administrador.');
    }

    await this.db.getRepository(Usuario).update(usuario.id, { ultimoLogin: new Date() });
    const tokens = await this._tokens(usuario);
    this.logger.log(`Login: ${usuario.email}`);

    return {
      ...tokens,
      usuario: {
        id: usuario.id, nome: usuario.nome, email: usuario.email,
        perfil: usuario.perfil, tenantId: usuario.tenantId,
        acessoTotal: usuario.acessoTotal, telas: usuario.telas ?? [],
        precisaTrocarSenha: usuario.precisaTrocarSenha,
        tenant: { id: usuario.tenant?.id, nome: usuario.tenant?.nome },
      },
    };
  }

  // ── Limite de tentativas ──────────────────────────────────
  private _barrarSeBloqueado(email: string) {
    const f = this.falhasLogin.get(email);
    if (!f || f.bloqueadoAte <= Date.now()) return;
    const min = Math.max(1, Math.ceil((f.bloqueadoAte - Date.now()) / 60_000));
    throw new HttpException(
      `Muitas tentativas com este e-mail. Tente de novo em ${min} min.`,
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }

  private _registrarFalha(email: string) {
    const agora = Date.now();
    let f = this.falhasLogin.get(email);
    if (!f || agora - f.primeira > JANELA_FALHAS_MS || (f.bloqueadoAte && f.bloqueadoAte <= agora)) {
      f = { falhas: 0, primeira: agora, bloqueadoAte: 0 };
    }
    f.falhas += 1;
    if (f.falhas >= MAX_FALHAS_LOGIN) {
      f.bloqueadoAte = agora + BLOQUEIO_LOGIN_MS;
      this.logger.warn(`Login bloqueado por 15 min após ${f.falhas} senhas erradas: ${email}`);
    }
    this.falhasLogin.set(email, f);
    // Evita crescer sem limite com e-mails aleatórios.
    if (this.falhasLogin.size > 5000) {
      for (const [k, v] of this.falhasLogin) {
        if (v.bloqueadoAte <= agora && agora - v.primeira > JANELA_FALHAS_MS) this.falhasLogin.delete(k);
      }
    }
  }

  // ── Refresh ───────────────────────────────────────────────
  async refresh(dto: RefreshTokenDto) {
    let payload: any;
    try { payload = await this.jwt.verifyAsync(dto.refreshToken); }
    catch { throw new TokenInvalidoException(); }
    // Token de acesso não serve para renovar a sessão.
    if (payload?.typ === 'access') throw new TokenInvalidoException();

    const r = await this.redis();
    if (await r.get(`refresh:blacklist:${dto.refreshToken}`)) throw new TokenInvalidoException();

    const usuario = await this.db.getRepository(Usuario).findOne({ where: { id: payload.sub, ativo: true } });
    if (!usuario) throw new UnauthorizedException('Usuário inativo');
    return this._tokens(usuario);
  }

  // ── Logout ────────────────────────────────────────────────
  async logout(refreshToken: string) {
    try {
      const payload = await this.jwt.verifyAsync(refreshToken);
      const ttl = (payload.exp ?? 0) - Math.floor(Date.now() / 1000);
      if (ttl > 0) {
        const r = await this.redis();
        await r.setEx(`refresh:blacklist:${refreshToken}`, ttl, '1');
      }
    } catch { /* já expirado */ }
  }

  // ── Alterar Senha ─────────────────────────────────────────
  async alterarSenha(userId: string, dto: AlterarSenhaDto) {
    const u = await this.db.getRepository(Usuario).findOne({ where: { id: userId, ativo: true } });
    if (!u) throw new UsuarioNaoEncontradoException(userId);
    if (!await bcrypt.compare(dto.senhaAtual, u.senhaHash))
      throw new BadRequestException('Senha atual incorreta');
    if (dto.senhaAtual === dto.novaSenha)
      throw new BadRequestException('Nova senha deve ser diferente da atual');
    await this.db.getRepository(Usuario).update(userId, {
      senhaHash: await bcrypt.hash(dto.novaSenha, BCRYPT_ROUNDS),
      precisaTrocarSenha: false,
      pedidoSenhaEm: null,
    });
  }

  // ── Reset de Senha ────────────────────────────────────────
  /**
   * "Esqueci minha senha": manda por e-mail um link de uso único (vale 1 hora)
   * para a pessoa criar uma senha nova. Não muda a senha atual.
   *
   * A resposta é sempre a mesma e sai na hora, exista ou não o e-mail, para não
   * revelar quais endereços estão cadastrados (nem pelo tempo de resposta).
   *
   * Se o envio de e-mail não estiver configurado ou falhar, fica o caminho
   * antigo: o pedido aparece na tela de Usuários (pedido_senha_em) para quem
   * gerencia usuários mandar o link ou definir uma senha provisória.
   *
   * Limite por e-mail: 1 envio a cada 60 s e 5 por hora (evita encher a caixa
   * de alguém de propósito).
   */
  async solicitarResetSenha(dto: SolicitarResetSenhaDto) {
    const email = dto.email.toLowerCase().trim();
    if (!this._podePedirReset(email)) return;
    void this._processarReset(email).catch((e) =>
      this.logger.error(`Falha no pedido de redefinição para ${email}: ${e?.message ?? e}`));
  }

  private async _processarReset(email: string) {
    const u = await this.db.getRepository(Usuario).findOne({ where: { email, ativo: true } });
    if (!u) return;
    const r = await this.acessoEmail.enviarRedefinicao(u, null);
    if (r.enviado) return;
    // Sem e-mail: o pedido aparece na tela de Usuários.
    await this.db.getRepository(Usuario).update(u.id, { pedidoSenhaEm: new Date() });
    this.logger.log(`Pedido de redefinição registrado na tela de Usuários: ${u.email}`);
  }

  private _podePedirReset(email: string) {
    const agora = Date.now();
    let p = this.pedidosReset.get(email);
    if (!p || agora - p.inicioJanela > 60 * 60_000) p = { inicioJanela: agora, qtd: 0, ultimo: 0 };
    if (agora - p.ultimo < 60_000 || p.qtd >= 5) return false;
    p.qtd += 1; p.ultimo = agora;
    this.pedidosReset.set(email, p);
    if (this.pedidosReset.size > 5000) {
      for (const [k, v] of this.pedidosReset) if (agora - v.inicioJanela > 60 * 60_000) this.pedidosReset.delete(k);
    }
    return true;
  }

  /** Confere o link antes de a pessoa digitar a senha (mostra o nome e o tipo). */
  async validarLinkSenha(dto: ValidarTokenSenhaDto) {
    const achado = await this.acessoEmail.buscarLinkValido(dto.token);
    if (!achado) throw new BadRequestException(LINK_INVALIDO);
    return {
      nome: achado.usuario.nome,
      email: achado.usuario.email,
      tipo: achado.token.tipo,
      expiraEm: achado.token.expiraEm,
    };
  }

  /** Cria ou troca a senha com o link do e-mail. O link só funciona uma vez. */
  async confirmarResetSenha(dto: ConfirmarResetSenhaDto) {
    const achado = await this.acessoEmail.buscarLinkValido(dto.token);
    if (!achado) throw new BadRequestException(LINK_INVALIDO);
    const senhaHash = await bcrypt.hash(dto.novaSenha, BCRYPT_ROUNDS);
    if (!await this.acessoEmail.consumirLink(achado.token.id, achado.usuario.id)) {
      throw new BadRequestException(LINK_INVALIDO);
    }
    await this.db.getRepository(Usuario).update(achado.usuario.id, {
      senhaHash, precisaTrocarSenha: false, pedidoSenhaEm: null,
    });
    this.falhasLogin.delete(achado.usuario.email);
    this.logger.log(`Senha ${achado.token.tipo === 'criar' ? 'criada' : 'trocada'} pelo link do e-mail: ${achado.usuario.email}`);
  }

  // ── Me ────────────────────────────────────────────────────
  async me(userId: string) {
    const u = await this.db.getRepository(Usuario).findOne({
      where: { id: userId, ativo: true }, relations: ['tenant'],
    });
    if (!u) throw new UsuarioNaoEncontradoException(userId);
    const { senhaHash, ...rest } = u;
    return rest;
  }

  // ── Helpers ───────────────────────────────────────────────
  async hashSenha(senha: string) { return bcrypt.hash(senha, BCRYPT_ROUNDS); }

  private async _tokens(usuario: Usuario) {
    // Cliente só de multas (empresa sem telemetria): o menu esconde as telas
    // de telemetria. Sem empresa (equipe Infobridge) vale como com telemetria.
    let telemetria = true;
    if (usuario.empresaId) {
      const e = await this.db.getRepository(Empresa).findOne({ where: { id: usuario.empresaId }, select: { id: true, telemetria: true } });
      if (e && e.telemetria === false) telemetria = false;
    }
    const payload = {
      sub: usuario.id, tenantId: usuario.tenantId,
      email: usuario.email, perfil: usuario.perfil, isSuperAdmin: false,
      nome: usuario.nome,
      acessoTotal: usuario.acessoTotal, telas: usuario.telas ?? [],
      empresaId: usuario.empresaId ?? null,
      telemetria,
      precisaTrocarSenha: usuario.precisaTrocarSenha,
    };
    // typ separa os dois: o JwtStrategy recusa o de renovação como login.
    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync({ ...payload, typ: 'access' }, { expiresIn: this.config.get('JWT_EXPIRATION', '8h') }),
      this.jwt.signAsync({ ...payload, typ: 'refresh' }, { expiresIn: this.config.get('JWT_REFRESH_EXPIRATION', '7d') }),
    ]);
    return { accessToken, refreshToken };
  }
}
