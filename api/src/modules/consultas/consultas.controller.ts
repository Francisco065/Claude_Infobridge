import {
  Controller, Get, Put, Post, Patch, Body, Param, Query, UseGuards, ParseUUIDPipe, HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard, RolesGuard } from '../../common/guards/guards';
import { AdminInternoGuard }        from '../../common/guards/admin-interno.guard';
import { TenantId, Roles, EmpresaScope, UserId, Public } from '../../common/decorators/decorators';
import { UsuarioPerfil }            from '../../database/entities/enums';
import { ConsultasService }         from './consultas.service';
import { ConsultaAvulsaDto, SalvarServicosClienteDto, AjusteCobrancaDto } from './consultas.dto';

/**
 * Consultas externas (Direct Data): multas da frota, consulta avulsa de
 * agregado e serviços ligados por cliente.
 *
 * Chamadas reais à Direct Data só acontecem com DIRECTDATA_CONSULTAS_ATIVAS=true
 * no serviço, porque cada uma desconta do saldo pré-pago.
 */
@ApiTags('Consultas')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('consultas')
export class ConsultasController {
  constructor(private readonly consultas: ConsultasService) {}

  @Post('avulsa')
  @HttpCode(HttpStatus.OK)
  @Roles(UsuarioPerfil.ADMIN, UsuarioPerfil.GESTOR)
  @ApiOperation({ summary: 'Consulta avulsa de veículo/motorista terceiro (com ciente do cliente)' })
  avulsa(
    @TenantId() tenantId: string,
    @EmpresaScope() empresaScope: string | undefined,
    @UserId() usuarioId: string,
    @Body() dto: ConsultaAvulsaDto,
  ) {
    return this.consultas.avulsa(tenantId, empresaScope, usuarioId, dto);
  }

  @Get('verificar/:codigo')
  @Public()
  @ApiOperation({ summary: 'Verificação pública de comprovante de consulta avulsa (sem dados pessoais)' })
  verificar(@Param('codigo') codigo: string) {
    return this.consultas.verificar(codigo);
  }

  @Get('multas')
  @ApiOperation({ summary: 'Multas da frota encontradas pela rotina' })
  multas(
    @TenantId() tenantId: string,
    @EmpresaScope() empresaScope: string | undefined,
    @Query('placa') placa?: string,
  ) {
    return this.consultas.multas(tenantId, empresaScope, placa);
  }

  @Get('servicos/:empresaId')
  @UseGuards(AdminInternoGuard)
  @Roles(UsuarioPerfil.ADMIN)
  @ApiOperation({ summary: '[Admin interno] Serviços de consulta ligados para um cliente' })
  obterServicos(@TenantId() tenantId: string, @Param('empresaId', ParseUUIDPipe) empresaId: string) {
    return this.consultas.obterServicos(tenantId, empresaId);
  }

  @Put('servicos/:empresaId')
  @UseGuards(AdminInternoGuard)
  @Roles(UsuarioPerfil.ADMIN)
  @ApiOperation({ summary: '[Admin interno] Liga/desliga serviços e intervalo da rotina para um cliente' })
  salvarServicos(
    @TenantId() tenantId: string,
    @Param('empresaId', ParseUUIDPipe) empresaId: string,
    @Body() dto: SalvarServicosClienteDto,
  ) {
    return this.consultas.salvarServicos(tenantId, empresaId, dto);
  }

  @Get('precos')
  @UseGuards(AdminInternoGuard)
  @Roles(UsuarioPerfil.ADMIN)
  @ApiOperation({ summary: '[Admin interno] Custo de cada consulta no fornecedor' })
  precos() {
    return this.consultas.precos();
  }

  @Get('duplicadas')
  @UseGuards(AdminInternoGuard)
  @Roles(UsuarioPerfil.ADMIN)
  @ApiOperation({ summary: '[Admin interno] Cobranças duplicadas no registro de consultas, com o motivo' })
  duplicadas(
    @TenantId() tenantId: string,
    @Query('de') de?: string,
    @Query('ate') ate?: string,
    @Query('empresaId') empresaId?: string,
  ) {
    return this.consultas.duplicadas(tenantId, { de, ate, empresaId });
  }

  @Patch('registro/:id/ajuste')
  @UseGuards(AdminInternoGuard)
  @Roles(UsuarioPerfil.ADMIN)
  @ApiOperation({ summary: '[Admin interno] Não cobrar do cliente e/ou contestar com o fornecedor' })
  ajustarCobranca(
    @TenantId() tenantId: string,
    @UserId() usuarioId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AjusteCobrancaDto,
  ) {
    return this.consultas.ajustarCobranca(tenantId, id, usuarioId, dto);
  }

  @Get('registro')
  @UseGuards(AdminInternoGuard)
  @Roles(UsuarioPerfil.ADMIN)
  @ApiOperation({ summary: '[Admin interno] Registro das consultas feitas (finalidade, data, custo)' })
  registro(
    @TenantId() tenantId: string,
    @Query('empresaId') empresaId?: string,
    @Query('de') de?: string,
    @Query('ate') ate?: string,
  ) {
    return this.consultas.registro(tenantId, { empresaId, de, ate });
  }
}
