import { Injectable, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { ehSomenteSac, rotaPermitidaSac } from '../../common/permissoes';
import { InjectDataSource }  from '@nestjs/typeorm';
import { DataSource }        from 'typeorm';
import { PassportStrategy }  from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService }     from '@nestjs/config';

export interface JwtPayload {
  sub:          string;   // userId
  tenantId:     string;
  email:        string;
  perfil:       string;
  isSuperAdmin: boolean;
  acessoTotal?: boolean;
  telas?:       string[];
  typ?:         'access' | 'refresh';
  iat?:         number;
  exp?:         number;
}

/** Tokens antigos (sem typ) com validade acima disto eram de renovação (7 dias). */
const VALIDADE_MAX_ACESSO_LEGADO_S = 12 * 3600;

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService, @InjectDataSource() private readonly db: DataSource) {
    super({
      jwtFromRequest:   ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey:      config.getOrThrow<string>('JWT_SECRET'),
      passReqToCallback: true,
    });
  }

  async validate(req: any, payload: JwtPayload) {
    // O token de renovação (7 dias) não vale como login.
    if (payload.typ === 'refresh') throw new UnauthorizedException('Token inválido ou ausente');
    if (!payload.typ && payload.exp && payload.iat && payload.exp - payload.iat > VALIDADE_MAX_ACESSO_LEGADO_S) {
      throw new UnauthorizedException('Token inválido ou ausente');
    }
    // Usuário inativado perde o acesso na hora, sem esperar o token vencer.
    // Perfil, acesso total e empresa também valem como estão no banco agora:
    // mudar a empresa ou o perfil de alguém vale na próxima chamada.
    const [u] = await this.db.query(
      `SELECT ativo, perfil::text AS perfil, acesso_total AS "acessoTotal", empresa_id AS "empresaId", telas
         FROM usuarios WHERE id = $1 AND tenant_id = $2`,
      [payload.sub, payload.tenantId],
    );
    if (!u?.ativo) throw new UnauthorizedException('Sua sessão terminou. Entre de novo.');

    // O TenantMiddleware preencheu estes campos a partir do token; os decorators
    // (@EmpresaScope) e guards leem daqui, então ficam com o valor do banco.
    req['perfil']      = u.perfil;
    req['acessoTotal'] = !!u.acessoTotal;
    req['empresaId']   = u.empresaId ?? null;

    // Usuário só do SAC: fora da caixa de mensagens e da troca de senha, nada.
    // As telas vêm do banco, então tirar o SAC de alguém vale na próxima chamada.
    const telas: string[] = Array.isArray(u.telas) ? u.telas : (payload.telas ?? []);
    if (ehSomenteSac({ perfil: u.perfil, acessoTotal: !!u.acessoTotal, empresaId: u.empresaId, telas })
        && !rotaPermitidaSac(req.originalUrl ?? req.url)) {
      throw new ForbiddenException('Este usuário só tem acesso ao SAC.');
    }

    return {
      userId:       payload.sub,
      tenantId:     payload.tenantId,
      email:        payload.email,
      perfil:       u.perfil,
      isSuperAdmin: payload.isSuperAdmin ?? false,
      acessoTotal:  !!u.acessoTotal,
      empresaId:    u.empresaId ?? null,
      telas,
    };
  }
}
