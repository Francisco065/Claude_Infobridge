import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';

/**
 * Libera só a administração interna da Infobridge: perfil admin, acesso total
 * e SEM empresa vinculada. Usuário de cliente nunca passa, mesmo com acesso
 * total à própria empresa. Usado em dados internos (margem, custos, contratos).
 * A mesma regra existe no frontend: ehAdminInterno() em lib/api.ts.
 */
export function ehAdminInterno(req: any): boolean {
  const user = req?.user;
  if (!user) return false;
  const empresaId = req?.['empresaId'] ?? user.empresaId ?? null;
  return user.perfil === 'admin' && user.acessoTotal === true && !empresaId;
}

@Injectable()
export class AdminInternoGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    if (ehAdminInterno(context.switchToHttp().getRequest())) return true;
    throw new ForbiddenException('Acesso restrito à administração da Infobridge.');
  }
}
