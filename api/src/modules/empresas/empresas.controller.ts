import {
  Controller, Get, Post, Patch, Delete,
  Body, Param, Query, UseGuards, HttpCode, HttpStatus, ForbiddenException, NotFoundException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard, RolesGuard } from '../../common/guards/guards';
import { TenantId, Roles, EmpresaScope } from '../../common/decorators/decorators';
import { UsuarioPerfil }            from '../../database/entities/enums';
import { EmpresasService }          from './empresas.service';
import { CriarEmpresaDto, AtualizarEmpresaDto } from './empresas.dto';

@ApiTags('Empresas')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UsuarioPerfil.ADMIN)
@Controller('empresas')
export class EmpresasController {
  constructor(private readonly empresasService: EmpresasService) {}

  /** Cadastro de empresas é da equipe Infobridge (sem empresa vinculada). */
  private barrarCliente(empresaScope?: string) {
    if (empresaScope) throw new ForbiddenException('Só a equipe Infobridge altera o cadastro de empresas.');
  }

  @Get()
  @ApiOperation({ summary: '[Admin] Lista empresas (clientes) do tenant' })
  listar(@TenantId() tenantId: string, @Query('busca') busca?: string, @EmpresaScope() empresaScope?: string) {
    return this.empresasService.listar(tenantId, busca, empresaScope);
  }

  @Get(':id')
  @ApiOperation({ summary: '[Admin] Detalhe de uma empresa com veículos vinculados' })
  buscar(@TenantId() tenantId: string, @Param('id') id: string, @EmpresaScope() empresaScope?: string) {
    if (empresaScope && id !== empresaScope) throw new NotFoundException(`Empresa ${id} não encontrada`);
    return this.empresasService.buscarPorId(tenantId, id);
  }

  @Post()
  @ApiOperation({ summary: '[Admin] Cadastra uma nova empresa (cliente)' })
  criar(@TenantId() tenantId: string, @Body() dto: CriarEmpresaDto, @EmpresaScope() empresaScope?: string) {
    this.barrarCliente(empresaScope);
    return this.empresasService.criar(tenantId, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: '[Admin] Atualiza dados da empresa e veículos vinculados' })
  atualizar(@TenantId() tenantId: string, @Param('id') id: string, @Body() dto: AtualizarEmpresaDto, @EmpresaScope() empresaScope?: string) {
    this.barrarCliente(empresaScope);
    return this.empresasService.atualizar(tenantId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: '[Admin] Desativa a empresa (soft delete)' })
  desativar(@TenantId() tenantId: string, @Param('id') id: string, @EmpresaScope() empresaScope?: string) {
    this.barrarCliente(empresaScope);
    return this.empresasService.desativar(tenantId, id);
  }
}
