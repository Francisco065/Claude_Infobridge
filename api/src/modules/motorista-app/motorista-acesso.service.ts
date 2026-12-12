import {
  BadRequestException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes } from 'crypto';
import { AcessoMotorista } from '../../database/entities/acesso-motorista.entity';
import { Motorista } from '../../database/entities/motorista.entity';
import { MotoristaTokenService } from './motorista-token.service';

const MAX_TENTATIVAS = 5;
const BLOQUEIO_MIN = 15;
const CONVITE_DIAS = 7;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
// Hash fixo para gastar o mesmo tempo quando o CPF não existe (não revela quem tem acesso).
const HASH_FALSO = bcrypt.hashSync('cpf-sem-acesso', 10);
const ERRO_LOGIN = 'CPF ou PIN não conferem';

/** Convites, PIN e entrada do motorista; lista e revogação para o gestor. */
@Injectable()
export class MotoristaAcessoService {
  constructor(
    @InjectRepository(AcessoMotorista) private readonly acessos: Repository<AcessoMotorista>,
    @InjectRepository(Motorista) private readonly motoristas: Repository<Motorista>,
    @InjectDataSource() private readonly db: DataSource,
    private readonly tokens: MotoristaTokenService,
    private readonly config: ConfigService,
  ) {}

  // ── Gestor: convidar ──────────────────────────────────────
  async convidar(tenantId: string, motoristaId: string, gestorId: string, empresaId?: string) {
    const m = await this.motoristaDoGestor(tenantId, motoristaId, empresaId);
    if (!m.ativo) throw new BadRequestException('Este motorista está desativado');
    if (!m.cpf) throw new BadRequestException('Cadastre o CPF do motorista antes de convidar: é com ele que ele entra');

    const token = randomBytes(24).toString('base64url');
    const expira = new Date(Date.now() + CONVITE_DIAS * 86400_000);

    let acesso = await this.acessos.findOne({ where: { motoristaId: m.id } });
    if (!acesso) acesso = this.acessos.create({ tenantId, motoristaId: m.id, versaoToken: 1 });
    else acesso.versaoToken += 1;   // novo convite derruba quem já estava logado
    acesso.conviteHash = sha256(token);
    acesso.conviteExpiraEm = expira;
    acesso.convidadoPor = gestorId ?? null;
    acesso.tentativasFalhas = 0;
    acesso.bloqueadoAte = null;
    acesso.pinHash = null;          // o motorista cria um PIN novo pelo link
    await this.acessos.save(acesso);

    const caminho = `/m?convite=${token}`;
    const base = (this.config.get<string>('APP_MOTORISTA_URL') ?? '').replace(/\/+$/, '');
    const link = base ? `${base}${caminho}` : null;
    const primeiroNome = (m.nome ?? '').trim().split(/\s+/)[0] ?? '';
    const texto = `Oi, ${primeiroNome}! Este é o seu acesso ao app de desempenho da Infobridge. ` +
      `Abra o link, confirme seu CPF e crie um PIN: ${link ?? caminho}`;
    const telefone = (m.telefone ?? '').replace(/\D/g, '');
    const whatsapp = telefone.length >= 10 && link
      ? `https://wa.me/55${telefone}?text=${encodeURIComponent(texto)}`
      : null;

    return { motoristaId: m.id, caminho, link, expiraEm: expira.toISOString(), mensagem: texto, whatsapp };
  }

  // ── Gestor: lista de acessos ──────────────────────────────
  async listar(tenantId: string, empresaId?: string) {
    const linhas: any[] = await this.db.query(
      `SELECT m.id::text AS "motoristaId", m.nome, m.telefone, (m.cpf IS NOT NULL) AS "temCpf",
              a.ativado_em AS "ativadoEm", a.ultimo_acesso AS "ultimoAcesso",
              a.convite_expira_em AS "conviteExpiraEm", a.bloqueado_ate AS "bloqueadoAte",
              (a.pin_hash IS NOT NULL) AS "temPin", (a.convite_hash IS NOT NULL) AS "temConvite"
         FROM motoristas m
         LEFT JOIN acesso_motorista a ON a.motorista_id = m.id
        WHERE m.tenant_id = $1 AND m.ativo = true
          AND ($2::uuid IS NULL OR m.empresa_id = $2::uuid)
        ORDER BY m.nome`,
      [tenantId, empresaId ?? null],
    );
    const agora = Date.now();
    return linhas.map((l) => {
      let situacao: 'sem_convite' | 'convite_enviado' | 'convite_vencido' | 'ativo' | 'bloqueado' = 'sem_convite';
      if (l.temPin) situacao = l.bloqueadoAte && new Date(l.bloqueadoAte).getTime() > agora ? 'bloqueado' : 'ativo';
      else if (l.temConvite) situacao = new Date(l.conviteExpiraEm).getTime() > agora ? 'convite_enviado' : 'convite_vencido';
      return {
        motoristaId: l.motoristaId, nome: l.nome, temCpf: l.temCpf, temTelefone: !!l.telefone,
        situacao, ativadoEm: l.ativadoEm, ultimoAcesso: l.ultimoAcesso, conviteExpiraEm: l.conviteExpiraEm,
      };
    });
  }

  // ── Gestor: revogar ───────────────────────────────────────
  async revogar(tenantId: string, motoristaId: string, empresaId?: string) {
    await this.motoristaDoGestor(tenantId, motoristaId, empresaId);
    const acesso = await this.acessos.findOne({ where: { motoristaId, tenantId } });
    if (!acesso) return { motoristaId, revogado: false };
    acesso.versaoToken += 1;
    acesso.pinHash = null;
    acesso.conviteHash = null;
    acesso.conviteExpiraEm = null;
    await this.acessos.save(acesso);
    return { motoristaId, revogado: true };
  }

  // ── Motorista: ativar pelo convite ────────────────────────
  async ativar(convite: string, cpf: string, pin: string) {
    const acesso = await this.acessos.findOne({
      where: { conviteHash: sha256(convite) },
      relations: ['motorista'],
    });
    if (!acesso || !acesso.conviteExpiraEm || acesso.conviteExpiraEm.getTime() < Date.now()) {
      throw new BadRequestException('Este convite venceu ou já foi usado. Peça um novo ao seu gestor.');
    }
    if (this.bloqueado(acesso)) throw new ForbiddenException(this.msgBloqueio(acesso));

    const m = acesso.motorista;
    if (!m?.ativo || m.cpf !== cpf) {
      await this.registrarFalha(acesso);
      throw new UnauthorizedException('Esse CPF não é o do convite. Confira e tente de novo.');
    }
    if (/^(\d)\1+$/.test(pin) || '0123456789'.includes(pin) || '9876543210'.includes(pin)) {
      throw new BadRequestException('Escolha um PIN menos óbvio (sem números repetidos ou em sequência).');
    }

    await this.acessos.update(acesso.id, {
      pinHash: await bcrypt.hash(pin, 10),
      conviteHash: null,
      conviteExpiraEm: null,
      tentativasFalhas: 0,
      bloqueadoAte: null,
      ativadoEm: new Date(),
      ultimoAcesso: new Date(),
    });
    return this.sessao(m, acesso.versaoToken);
  }

  // ── Motorista: entrar com CPF + PIN ───────────────────────
  async entrar(cpf: string, pin: string) {
    const m = await this.motoristas.findOne({ where: { cpf, ativo: true } });
    const acesso = m
      ? await this.acessos.createQueryBuilder('a').addSelect('a.pinHash')
          .where('a.motorista_id = :id AND a.tenant_id = :t', { id: m.id, t: m.tenantId }).getOne()
      : null;

    if (!acesso?.pinHash) {
      await bcrypt.compare(pin, HASH_FALSO);
      throw new UnauthorizedException(ERRO_LOGIN);
    }
    if (this.bloqueado(acesso)) throw new ForbiddenException(this.msgBloqueio(acesso));

    if (!(await bcrypt.compare(pin, acesso.pinHash))) {
      const bloqueou = await this.registrarFalha(acesso);
      throw bloqueou ? new ForbiddenException(this.msgBloqueio(acesso)) : new UnauthorizedException(ERRO_LOGIN);
    }
    await this.acessos.update(acesso.id, { tentativasFalhas: 0, bloqueadoAte: null, ultimoAcesso: new Date() });
    return this.sessao(m!, acesso.versaoToken);
  }

  // ── Auxiliares ────────────────────────────────────────────
  private sessao(m: Motorista, versao: number) {
    const token = this.tokens.assinar({ sub: m.id, tenantId: m.tenantId, empresaId: m.empresaId ?? null, v: versao });
    return { token, primeiroNome: (m.nome ?? '').trim().split(/\s+/)[0] ?? '' };
  }

  private bloqueado(a: AcessoMotorista) {
    return !!a.bloqueadoAte && a.bloqueadoAte.getTime() > Date.now();
  }

  private msgBloqueio(a: AcessoMotorista) {
    const min = Math.max(1, Math.ceil(((a.bloqueadoAte?.getTime() ?? 0) - Date.now()) / 60000));
    return `Muitas tentativas. Tente de novo em ${min} min ou peça um novo convite ao seu gestor.`;
  }

  /** Conta a falha; na 5ª, bloqueia por 15 min. Devolve true se bloqueou agora. */
  private async registrarFalha(a: AcessoMotorista): Promise<boolean> {
    a.tentativasFalhas = (a.tentativasFalhas ?? 0) + 1;
    let bloqueou = false;
    if (a.tentativasFalhas >= MAX_TENTATIVAS) {
      a.bloqueadoAte = new Date(Date.now() + BLOQUEIO_MIN * 60000);
      a.tentativasFalhas = 0;
      bloqueou = true;
    }
    await this.acessos.update(a.id, { tentativasFalhas: a.tentativasFalhas, bloqueadoAte: a.bloqueadoAte });
    return bloqueou;
  }

  private async motoristaDoGestor(tenantId: string, motoristaId: string, empresaId?: string) {
    const m = await this.motoristas.findOne({ where: { id: motoristaId, tenantId } });
    if (!m || (empresaId && m.empresaId !== empresaId)) throw new NotFoundException('Motorista não encontrado');
    return m;
  }
}
