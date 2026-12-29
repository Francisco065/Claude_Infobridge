import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { ehAdminInterno } from './admin-interno.guard';
import { ehSomenteSac } from '../permissoes';

/**
 * Caixa de mensagens (SAC): admin interno ou usuário só do SAC (equipe interna,
 * sem empresa vinculada, com a tela "sac"). Usuário de cliente nunca passa.
 */
export function podeUsarSac(req: any): boolean {
  if (ehAdminInterno(req)) return true;
  const user = req?.user;
  return ehSomenteSac({ ...user, empresaId: req?.['empresaId'] ?? user?.empresaId ?? null });
}

@Injectable()
export class SacGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    if (podeUsarSac(context.switchToHttp().getRequest())) return true;
    throw new ForbiddenException('Acesso restrito ao SAC da Infobridge.');
  }
}
