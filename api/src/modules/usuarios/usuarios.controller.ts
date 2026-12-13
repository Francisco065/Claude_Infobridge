import {
  Controller, Get, Post, Patch, Delete,
  Body, Param, Query, UseGuards, HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard, RolesGuard, TelaGuard, RequerTela } from '../../common/guards/guards';
import { TenantId, UserId, Roles, CurrentUser } from '../../common/decorators/decorators';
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
  @ApiOperation({ summary: 'Lista usuários do tenant autenticado' })
  listar(@TenantId() tenantId: string, @Query() paginacao: PaginacaoDto) {
    return this.usuariosService.listar(tenantId, paginacao);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalhe de um usuário' })
  buscar(@TenantId() tenantId: string, @Param('id') id: string) {
    return this.usuariosService.buscarPorId(tenantId, id);
  }

  @Post()
  @ApiOperation({ summary: 'Cria um novo usuário no tenant' })
  criar(@TenantId() tenantId: string, @Body() dto: CriarUsuarioDto, @CurrentUser() user: any) {
    return this.usuariosService.criar(tenantId, dto, user?.perfil);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Atualiza nome, e-mail, perfil, permissões ou status' })
  atualizar(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: AtualizarUsuarioDto,
    @UserId() solicitanteId: string,
    @CurrentUser() user: any,
  ) {
    return this.usuariosService.atualizar(tenantId, id, dto, solicitanteId, user?.perfil);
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
  ) {
    return this.usuariosService.redefinirSenha(tenantId, id, dto, solicitanteId, user?.perfil);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles(UsuarioPerfil.ADMIN)
  @ApiOperation({ summary: '[Admin] Desativa um usuário (soft delete)' })
  desativar(@TenantId() tenantId: string, @Param('id') id: string, @UserId() solicitanteId: string) {
    return this.usuariosService.desativar(tenantId, id, solicitanteId);
  }
}
