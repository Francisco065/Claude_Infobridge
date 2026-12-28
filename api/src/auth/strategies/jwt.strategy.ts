import { Injectable, UnauthorizedException } from '@nestjs/common';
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
    });
  }

  async validate(payload: JwtPayload) {
    // O token de renovação (7 dias) não vale como login.
    if (payload.typ === 'refresh') throw new UnauthorizedException('Token inválido ou ausente');
    if (!payload.typ && payload.exp && payload.iat && payload.exp - payload.iat > VALIDADE_MAX_ACESSO_LEGADO_S) {
      throw new UnauthorizedException('Token inválido ou ausente');
    }
    // Usuário inativado perde o acesso na hora, sem esperar o token vencer.
    const [u] = await this.db.query(`SELECT ativo FROM usuarios WHERE id = $1`, [payload.sub]);
    if (!u?.ativo) throw new UnauthorizedException('Sua sessão terminou. Entre de novo.');

    return {
      userId:       payload.sub,
      tenantId:     payload.tenantId,
      email:        payload.email,
      perfil:       payload.perfil,
      isSuperAdmin: payload.isSuperAdmin ?? false,
      acessoTotal:  payload.acessoTotal ?? false,
      telas:        payload.telas ?? [],
    };
  }
}
