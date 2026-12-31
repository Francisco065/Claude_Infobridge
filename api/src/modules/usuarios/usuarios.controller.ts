import {
  Controller, Get, Post, Patch, Delete,
  Body, Param, Query, UseGuards, HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard, RolesGuard, TelaGuard, RequerTela } from '../../common/guards/guards';
import { TenantId, UserId, Roles, CurrentUser, EmpresaScope } from '../../common/decorators/decorators';
import { UsuarioPerfil }           from '../../database/entities/enums';
import { PaginacaoDto }            from '../../common/dto/paginacao.dto';
import { UsuariosService }         from './usuarios.service';
import { CriarUsuarioDto, AtualizarUsuarioDto, RedefinirSenhaAdminDto } from './usuarios.dto';

@ApiTags('Usuários')
@ApiBearerAuth()
// Gerenciar usuários = ter a tela "Usuários" liberada (admin e acesso geral
// sempre têm; gestor com lista antiga também). Somente leitura fica de fora.
@UseGuards(JwtAuthGuard, RolesGuard, TelaGuard)
@RequerTela('usuarios')
@Roles(UsuarioPerfil.OPERADOR)
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuariosService: UsuariosService) {}

  @Get()
  @ApiOperation({ summary: 'Lista usuários do tenant (só os da empresa vinculada, quando houver)' })
  listar(@TenantId() tenantId: string, @Query() paginacao: PaginacaoDto, @EmpresaScope() empresaId?: string) {
    return this.usuariosService.listar(tenantId, paginacao, empresaId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalhe de um usuário' })
  buscar(@TenantId() tenantId: string, @Param('id') id: string, @EmpresaScope() empresaId?: string) {
    return this.usuariosService.buscarPorId(tenantId, id, empresaId);
  }

  @Post()
  @ApiOperation({ summary: 'Cria um novo usuário no tenant' })
  criar(@TenantId() tenantId: string, @Body() dto: CriarUsuarioDto, @CurrentUser() user: any, @UserId() solicitanteId: string, @EmpresaScope() empresaId?: string) {
    return this.usuariosService.criar(tenantId, dto, user?.perfil, empresaId, solicitanteId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Atualiza nome, e-mail, perfil, permissões ou status' })
  atualizar(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: AtualizarUsuarioDto,
    @UserId() solicitanteId: string,
    @CurrentUser() user: any,
    @EmpresaScope() empresaId?: string,
  ) {
    return this.usuariosService.atualizar(tenantId, id, dto, solicitanteId, user?.perfil, empresaId);
  }

  @Patch(':id/redefinir-senha')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Define uma senha provisória para outro usuário (troca obrigatória no próximo login)' })
  redefinirSenha(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: RedefinirSenhaAdminDto,
    @UserId() solicitanteId: string,
    @CurrentUser() user: any,
    @EmpresaScope() empresaId?: string,
  ) {
    return this.usuariosService.redefinirSenha(tenantId, id, dto, solicitanteId, user?.perfil, empresaId);
  }

  @Post(':id/enviar-link-senha')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Manda por e-mail um link de uso único para a pessoa criar uma senha nova' })
  enviarLinkSenha(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @UserId() solicitanteId: string,
    @CurrentUser() user: any,
    @EmpresaScope() empresaId?: string,
  ) {
    return this.usuariosService.enviarLinkSenha(tenantId, id, solicitanteId, user?.perfil, empresaId);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles(UsuarioPerfil.ADMIN)
  @ApiOperation({ summary: '[Admin] Desativa um usuário (soft delete)' })
  desativar(@TenantId() tenantId: string, @Param('id') id: string, @UserId() solicitanteId: string, @EmpresaScope() empresaId?: string) {
    return this.usuariosService.desativar(tenantId, id, solicitanteId, empresaId);
  }
}
