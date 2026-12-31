import { Injectable, ConflictException, Logger, ForbiddenException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, In }   from 'typeorm';
import * as bcrypt          from 'bcrypt';
import { randomBytes }      from 'crypto';
import { Usuario }          from '../../database/entities/usuario.entity';
import { Empresa }          from '../../database/entities/empresa.entity';
import { UsuarioPerfil }    from '../../database/entities/enums';
import { TenantAwareRepository } from '../../database/tenant-aware.repository';
import {
  UsuarioNaoEncontradoException,
  EmailJaCadastradoException,
} from '../../common/filters/http-exception.filter';
import { PaginacaoDto, RespostaPaginadaDto } from '../../common/dto/paginacao.dto';
import { CriarUsuarioDto, AtualizarUsuarioDto, RedefinirSenhaAdminDto } from './usuarios.dto';
import { normalizarTelasParaSalvar, telasEfetivas } from '../../common/permissoes';
import { AcessoEmailService } from '../email/acesso-email.service';

const NIVEL: Record<string, number> = { admin: 4, gestor: 3, operador: 2, readonly: 1 };

@Injectable()
export class UsuariosService {
  private readonly logger = new Logger(UsuariosService.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly acessoEmail: AcessoEmailService,
  ) {}

  private repo(tenantId: string) {
    return new TenantAwareRepository(Usuario, this.db, tenantId);
  }

  /**
   * Usuário com empresa vinculada (e que não é admin) só enxerga e mexe em
   * usuários da mesma empresa. `empresaScope` vem de @EmpresaScope().
   */
  private _barrarForaDaEmpresa(alvo: { empresaId?: string | null }, empresaScope?: string) {
    if (empresaScope && alvo.empresaId !== empresaScope) {
      throw new UsuarioNaoEncontradoException((alvo as any).id ?? '');
    }
  }

  async listar(tenantId: string, paginacao: PaginacaoDto, empresaScope?: string): Promise<RespostaPaginadaDto<Omit<Usuario, 'senhaHash'>>> {
    const qb = this.repo(tenantId)
      .createQueryBuilder('u')
      .select(['u.id', 'u.nome', 'u.email', 'u.perfil', 'u.ativo', 'u.ultimoLogin', 'u.criadoEm', 'u.acessoTotal', 'u.telas', 'u.empresaId', 'u.pedidoSenhaEm', 'u.precisaTrocarSenha'])
      .orderBy('u.nome', 'ASC');

    if (empresaScope) {
      qb.andWhere('u.empresa_id = :empresaScope', { empresaScope });
    }

    if (paginacao.busca) {
      qb.andWhere('(u.nome ILIKE :b OR u.email ILIKE :b)', { b: `%${paginacao.busca}%` });
    }

    const [dados, total] = await qb.skip(paginacao.skip).take(paginacao.limite).getManyAndCount();

    // Anexa o nome fantasia da empresa vinculada (apenas visual na listagem).
    const empresaIds = [...new Set(dados.map((u) => u.empresaId).filter(Boolean))] as string[];
    if (empresaIds.length) {
      const empresas = await this.db.getRepository(Empresa).find({
        where: { tenantId, id: In(empresaIds) },
        select: ['id', 'nome', 'nomeFantasia'],
      });
      const mapa = new Map(empresas.map((e) => [e.id, e.nomeFantasia || e.nome]));
      for (const u of dados as any[]) {
        if (u.empresaId) u.empresaNomeFantasia = mapa.get(u.empresaId) ?? null;
      }
    }

    return RespostaPaginadaDto.de(dados, total, paginacao);
  }

  async buscarPorId(tenantId: string, id: string, empresaScope?: string) {
    const usuario = await this.repo(tenantId).findById(id);
    if (!usuario) throw new UsuarioNaoEncontradoException(id);
    this._barrarForaDaEmpresa(usuario, empresaScope);
    const { senhaHash, ...semSenha } = usuario;
    return semSenha;
  }

  /**
   * Impede que um não-ADMIN crie/promova ADMIN, conceda acesso total ou dê um
   * perfil acima do próprio (quem gerencia usuários pode ser gestor ou operador).
   */
  private _barrarEscalonamento(dto: { perfil?: UsuarioPerfil; acessoTotal?: boolean }, solicitantePerfil?: string) {
    if (solicitantePerfil === UsuarioPerfil.ADMIN) return;
    if (dto.perfil === UsuarioPerfil.ADMIN) {
      throw new ForbiddenException('Apenas um administrador pode atribuir o perfil de administrador.');
    }
    if (dto.acessoTotal === true) {
      throw new ForbiddenException('Apenas um administrador pode conceder acesso total.');
    }
    if (dto.perfil && (NIVEL[dto.perfil] ?? 0) > (NIVEL[solicitantePerfil ?? ''] ?? 0)) {
      throw new ForbiddenException('Você não pode dar um perfil acima do seu.');
    }
  }

  /** Ninguém mexe na conta de quem tem perfil acima do seu (admin só por admin). */
  private _barrarAlvoAcima(alvo: Usuario, solicitantePerfil?: string) {
    if (solicitantePerfil === UsuarioPerfil.ADMIN) return;
    if (alvo.perfil === UsuarioPerfil.ADMIN) {
      throw new ForbiddenException('Apenas um administrador pode alterar a conta de outro administrador.');
    }
    if ((NIVEL[alvo.perfil] ?? 0) > (NIVEL[solicitantePerfil ?? ''] ?? 0)) {
      throw new ForbiddenException('Você não pode alterar a conta de quem tem perfil acima do seu.');
    }
  }

  async criar(tenantId: string, dto: CriarUsuarioDto, solicitantePerfil?: string, empresaScope?: string, solicitanteId?: string) {
    this._barrarEscalonamento(dto, solicitantePerfil);
    if (empresaScope && dto.empresaId && dto.empresaId !== empresaScope) {
      throw new ForbiddenException('Você só pode criar usuários da sua empresa.');
    }
    const emailExiste = await this.db.getRepository(Usuario).findOne({ where: { email: dto.email.toLowerCase() } });
    if (emailExiste) throw new EmailJaCadastradoException(dto.email);

    // Sem senha: grava uma aleatória que ninguém conhece; a pessoa cria a
    // própria pelo link do e-mail.
    const comSenha = !!dto.senha;
    const senhaHash = await bcrypt.hash(dto.senha || randomBytes(32).toString('base64url'), 12);
    const usuario = await this.repo(tenantId).save({
      nome: dto.nome, email: dto.email.toLowerCase(), senhaHash,
      perfil: dto.perfil ?? UsuarioPerfil.OPERADOR, ativo: true,
      acessoTotal: dto.acessoTotal ?? false,
      telas: dto.acessoTotal ? [] : normalizarTelasParaSalvar(dto.telas),
      // Quem tem empresa vinculada cria sempre na própria empresa.
      empresaId: empresaScope ?? dto.empresaId ?? null,
    });

    this.logger.log(`Usuário criado: ${usuario.email} [tenant: ${tenantId}]`);
    const { senhaHash: _, ...semSenha } = usuario;

    // E-mail de acesso. Uma falha no envio não desfaz o cadastro: a tela avisa
    // e quem gerencia pode reenviar pelo botão de chave.
    let emailAcesso: { enviado: boolean; motivo?: string } | null = null;
    if (!comSenha || dto.enviarEmail !== false) {
      emailAcesso = comSenha
        ? await this.acessoEmail.enviarBoasVindas(usuario)
        : await this.acessoEmail.enviarConvite(usuario, solicitanteId ?? null);
    }
    return { ...semSenha, emailAcesso };
  }

  async atualizar(tenantId: string, id: string, dto: AtualizarUsuarioDto, solicitanteId: string, solicitantePerfil?: string, empresaScope?: string) {
    const usuario = await this.repo(tenantId).findById(id);
    if (!usuario) throw new UsuarioNaoEncontradoException(id);
    this._barrarForaDaEmpresa(usuario, empresaScope);
    if (empresaScope && dto.empresaId !== undefined && dto.empresaId !== empresaScope) {
      throw new ForbiddenException('Você não pode mudar a empresa de um usuário.');
    }
    // Só barra o que MUDA: o formulário reenvia perfil e acesso geral mesmo sem alteração.
    this._barrarEscalonamento({
      perfil: dto.perfil !== usuario.perfil ? dto.perfil : undefined,
      acessoTotal: dto.acessoTotal === true && !usuario.acessoTotal ? true : undefined,
    }, solicitantePerfil);
    this._barrarAlvoAcima(usuario, solicitantePerfil);
    if (id === solicitanteId && dto.ativo === false) {
      throw new ForbiddenException('Você não pode desativar sua própria conta');
    }
    // Ninguém pode alterar o PRÓPRIO perfil ou acesso total (evita auto-promoção).
    // Telas próprias só mudam se a lista for a mesma (o formulário reenvia o que já tem).
    const mudaPropriasTelas = id === solicitanteId && dto.telas !== undefined && solicitantePerfil !== UsuarioPerfil.ADMIN
      && !usuario.acessoTotal
      && JSON.stringify(telasEfetivas(usuario.perfil, normalizarTelasParaSalvar(dto.telas)).sort())
        !== JSON.stringify(telasEfetivas(usuario.perfil, usuario.telas).sort());
    if (id === solicitanteId && (
      (dto.perfil !== undefined && dto.perfil !== usuario.perfil) ||
      (dto.acessoTotal !== undefined && dto.acessoTotal !== usuario.acessoTotal) ||
      mudaPropriasTelas
    )) {
      throw new ForbiddenException('Você não pode alterar o próprio perfil ou nível de acesso.');
    }

    // E-mail novo não pode colidir com outro usuário
    if (dto.email && dto.email.toLowerCase() !== usuario.email) {
      const existe = await this.db.getRepository(Usuario)
        .findOne({ where: { email: dto.email.toLowerCase() } });
      if (existe && existe.id !== id) throw new EmailJaCadastradoException(dto.email);
    }

    const acessoTotal = dto.acessoTotal ?? usuario.acessoTotal;
    await this.repo(tenantId).update(id, {
      nome: dto.nome ?? usuario.nome,
      email: dto.email ? dto.email.toLowerCase() : usuario.email,
      perfil: dto.perfil ?? usuario.perfil,
      ativo: dto.ativo ?? usuario.ativo,
      acessoTotal,
      // Lista nova (vinda da tela de Usuários) ganha a marca da versão atual;
      // sem lista no pedido, mantém a gravada como está (antiga continua antiga).
      telas: acessoTotal ? [] : (dto.telas !== undefined ? normalizarTelasParaSalvar(dto.telas) : (usuario.telas ?? [])),
      empresaId: empresaScope ? usuario.empresaId : (dto.empresaId !== undefined ? dto.empresaId : usuario.empresaId),
    });
    return this.buscarPorId(tenantId, id, empresaScope);
  }

  /**
   * Senha provisória definida por quem gerencia usuários. O usuário é obrigado a
   * trocar no próximo login, e o pedido de "Esqueci minha senha" é dado por atendido.
   */
  async redefinirSenha(tenantId: string, id: string, dto: RedefinirSenhaAdminDto, solicitanteId: string, solicitantePerfil?: string, empresaScope?: string) {
    if (id === solicitanteId) {
      throw new ForbiddenException('Para trocar a sua própria senha, use o botão de chave no topo da tela.');
    }
    const usuario = await this.repo(tenantId).findById(id);
    if (!usuario) throw new UsuarioNaoEncontradoException(id);
    this._barrarForaDaEmpresa(usuario, empresaScope);
    this._barrarAlvoAcima(usuario, solicitantePerfil);
    const senhaHash = await bcrypt.hash(dto.novaSenha, 12);
    await this.repo(tenantId).update(id, { senhaHash, precisaTrocarSenha: true, pedidoSenhaEm: null } as any);
    this.logger.log(`Senha provisória definida para ${usuario.email} por ${solicitanteId} [tenant: ${tenantId}]`);
  }

  /**
   * Manda para a pessoa um link de uso único (24 horas) para criar uma senha
   * nova. A senha atual continua valendo até ela criar a nova. Quem ainda não
   * entrou nenhuma vez recebe o e-mail de cadastro de novo.
   */
  async enviarLinkSenha(tenantId: string, id: string, solicitanteId: string, solicitantePerfil?: string, empresaScope?: string) {
    if (id === solicitanteId) {
      throw new ForbiddenException('Para trocar a sua própria senha, use o botão de chave no topo da tela.');
    }
    const usuario = await this.repo(tenantId).findById(id);
    if (!usuario) throw new UsuarioNaoEncontradoException(id);
    this._barrarForaDaEmpresa(usuario, empresaScope);
    this._barrarAlvoAcima(usuario, solicitantePerfil);
    if (!usuario.ativo) throw new ForbiddenException('Usuário inativo: ative a conta antes de mandar o link.');
    const r = await this.acessoEmail.enviarRedefinicao(usuario, solicitanteId);
    if (r.enviado) {
      await this.repo(tenantId).update(id, { pedidoSenhaEm: null } as any);
      this.logger.log(`Link de senha enviado para ${usuario.email} por ${solicitanteId} [tenant: ${tenantId}]`);
    }
    return r;
  }

  async desativar(tenantId: string, id: string, solicitanteId: string, empresaScope?: string) {
    // Rota restrita a ADMIN no controller.
    if (id === solicitanteId) throw new ForbiddenException('Você não pode desativar sua própria conta');
    const usuario = await this.repo(tenantId).findById(id);
    if (!usuario) throw new UsuarioNaoEncontradoException(id);
    this._barrarForaDaEmpresa(usuario, empresaScope);
    await this.repo(tenantId).update(id, { ativo: false } as any);
  }
}
