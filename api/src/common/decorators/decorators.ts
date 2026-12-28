import { SetMetadata, createParamDecorator, ExecutionContext } from '@nestjs/common';
import { UsuarioPerfil } from '../../database/entities/enums';

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const ROLES_KEY = 'roles';

// ── @Roles(...) ───────────────────────────────────────────────
/**
 * Restringe o endpoint a perfis específicos.
 * Combinado com RolesGuard no módulo ou globalmente.
 *
 * @example
 * @Roles(UsuarioPerfil.ADMIN, UsuarioPerfil.GESTOR)
 * @Get()
 * listar() {}
 */
export const Roles = (...roles: UsuarioPerfil[]) =>
  SetMetadata('roles', roles);

// ── @TenantId() ───────────────────────────────────────────────
/**
 * Extrai o tenantId do JWT (populado pelo TenantMiddleware).
 * Usar nos parâmetros dos controllers para evitar acessar req manualmente.
 *
 * @example
 * @Get()
 * listar(@TenantId() tenantId: string) {}
 */
export const TenantId = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): string =>
    ctx.switchToHttp().getRequest()['tenantId'],
);

// ── @CurrentUser() ────────────────────────────────────────────
/**
 * Retorna o payload completo do usuário autenticado.
 * Contém: userId, tenantId, email, perfil, isSuperAdmin.
 */
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext) =>
    ctx.switchToHttp().getRequest()['user'],
);

// ── @UserId() ─────────────────────────────────────────────────
export const UserId = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): string =>
    ctx.switchToHttp().getRequest()['userId'],
);

// ── @EmpresaScope() ───────────────────────────────────────────
/**
 * Empresa (cliente) à qual as consultas devem ser restritas.
 *
 * Retorna `undefined` (= sem restrição, vê todas as empresas do tenant) só
 * quando o usuário não está vinculado a nenhuma empresa (equipe Infobridge).
 *
 * Quem tem empresa vinculada vê só os dados dela, QUALQUER que seja o perfil:
 * admin de cliente também. Antes o admin pulava o filtro, e um admin ligado a
 * um cliente via todas as empresas e podia criar um admin interno.
 * "Acesso total" libera todas as TELAS, mas não as empresas.
 * O empresaId vem do banco a cada chamada (JwtStrategy), não do token.
 */
export function escopoEmpresa(req: any): string | undefined {
  return req?.['empresaId'] || undefined;
}

export const EmpresaScope = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): string | undefined =>
    escopoEmpresa(ctx.switchToHttp().getRequest()),
);

// ── @IsSuperAdmin() ──────────────────────────────────────────
/**
 * Decorator de guarda para rotas exclusivas da Infobridge (plataforma).
 * Combinar com @Roles() não é necessário — superAdmin bypassa tudo.
 */
export const SuperAdminOnly = () => SetMetadata('superAdminOnly', true);
