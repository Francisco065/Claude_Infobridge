import {
  Controller, Get, Put, Post, Patch, Delete, Body, Param, UseGuards, HttpCode, HttpStatus,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard, RolesGuard } from '../../common/guards/guards';
import { AdminInternoGuard }        from '../../common/guards/admin-interno.guard';
import { TenantId, Roles }          from '../../common/decorators/decorators';
import { UsuarioPerfil }            from '../../database/entities/enums';
import { MargemService }            from './margem.service';
import { SalvarConfigMargemDto, CriarContratoDto, AtualizarContratoDto } from './margem.dto';

/**
 * Margem por cliente e custos da Infobridge. Dado interno: só admin com
 * acesso total e sem empresa vinculada (AdminInternoGuard). Os cálculos de
 * margem, payback e simulação são feitos no painel (lib/margem.ts), a partir
 * destes custos e contratos.
 */
@ApiTags('Margem')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard, AdminInternoGuard)
@Roles(UsuarioPerfil.ADMIN)
@Controller('margem')
export class MargemController {
  constructor(private readonly margem: MargemService) {}

  @Get('config')
  @ApiOperation({ summary: '[Admin interno] Custos da Infobridge (variáveis, fixos, plataforma, equipamentos)' })
  obterConfig(@TenantId() tenantId: string) {
    return this.margem.obterConfig(tenantId);
  }

  @Put('config')
  @ApiOperation({ summary: '[Admin interno] Salva os custos da Infobridge' })
  salvarConfig(@TenantId() tenantId: string, @Body() dto: SalvarConfigMargemDto) {
    return this.margem.salvarConfig(tenantId, dto);
  }

  @Get('contratos')
  @ApiOperation({ summary: '[Admin interno] Contratos dos clientes, com veículos cadastrados por empresa' })
  listarContratos(@TenantId() tenantId: string) {
    return this.margem.listarContratos(tenantId);
  }

  @Post('contratos')
  @ApiOperation({ summary: '[Admin interno] Cadastra o contrato de um cliente' })
  criarContrato(@TenantId() tenantId: string, @Body() dto: CriarContratoDto) {
    return this.margem.criarContrato(tenantId, dto);
  }

  @Patch('contratos/:id')
  @ApiOperation({ summary: '[Admin interno] Atualiza o contrato de um cliente' })
  atualizarContrato(
    @TenantId() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AtualizarContratoDto,
  ) {
    return this.margem.atualizarContrato(tenantId, id, dto);
  }

  @Delete('contratos/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: '[Admin interno] Remove o contrato de um cliente' })
  removerContrato(@TenantId() tenantId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.margem.removerContrato(tenantId, id);
  }
}
