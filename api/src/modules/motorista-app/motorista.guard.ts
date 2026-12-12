import {
  CanActivate, ExecutionContext, Injectable, UnauthorizedException, createParamDecorator,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { MotoristaTokenService } from './motorista-token.service';

export type MotoristaLogado = { motoristaId: string; tenantId: string; empresaId: string | null };

/**
 * Protege as rotas do app do motorista. As rotas são @Public() para o guard
 * global do gestor, e este guard exige o token próprio do motorista.
 * Confere também, a cada chamada, se o acesso continua valendo (motorista
 * ativo e token não revogado pelo gestor).
 */
@Injectable()
export class MotoristaGuard implements CanActivate {
  constructor(
    private readonly tokens: MotoristaTokenService,
    @InjectDataSource() private readonly db: DataSource,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const auth: string | undefined = req.headers?.authorization;
    if (!auth?.startsWith('Bearer ')) throw new UnauthorizedException('Entre de novo com seu CPF e PIN');

    const p = await this.tokens.verificar(auth.slice(7));
    if (!p) throw new UnauthorizedException('Entre de novo com seu CPF e PIN');

    const [ok] = await this.db.query(
      `SELECT 1
         FROM acesso_motorista a
         JOIN motoristas m ON m.id = a.motorista_id
        WHERE a.motorista_id = $1 AND a.tenant_id = $2
          AND a.versao_token = $3 AND a.pin_hash IS NOT NULL
          AND m.ativo = true`,
      [p.sub, p.tenantId, p.v],
    );
    if (!ok) throw new UnauthorizedException('Seu acesso mudou. Entre de novo com seu CPF e PIN');

    req.motorista = { motoristaId: p.sub, tenantId: p.tenantId, empresaId: p.empresaId ?? null } as MotoristaLogado;
    return true;
  }
}

export const MotoristaAtual = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): MotoristaLogado => ctx.switchToHttp().getRequest().motorista,
);
