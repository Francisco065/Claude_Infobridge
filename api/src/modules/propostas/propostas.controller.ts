import {
  Controller, Get, Post, Patch, Body, Param, UseGuards, ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard, RolesGuard } from '../../common/guards/guards';
import { AdminInternoGuard }        from '../../common/guards/admin-interno.guard';
import { TenantId, UserId, Roles }  from '../../common/decorators/decorators';
import { UsuarioPerfil }            from '../../database/entities/enums';
import { PropostasService }         from './propostas.service';
import { CriarPropostaDto, AtualizarPropostaDto } from './propostas.dto';

/**
 * Propostas comerciais da Infobridge. Dado interno: só admin com acesso
 * total e sem empresa vinculada (AdminInternoGuard). Usuário de cliente
 * nunca vê, nem as propostas da própria empresa.
 */
@ApiTags('Propostas')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard, AdminInternoGuard)
@Roles(UsuarioPerfil.ADMIN)
@Controller('propostas')
export class PropostasController {
  constructor(private readonly propostas: PropostasService) {}

  @Get()
  @ApiOperation({ summary: '[Admin interno] Lista as propostas comerciais' })
  listar(@TenantId() tenantId: string) {
    return this.propostas.listar(tenantId);
  }

  @Get(':id')
  @ApiOperation({ summary: '[Admin interno] Proposta completa (itens e condições)' })
  buscar(@TenantId() tenantId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.propostas.buscar(tenantId, id);
  }

  @Post()
  @ApiOperation({ summary: '[Admin interno] Emite uma proposta (recebe o próximo número do ano)' })
  criar(@TenantId() tenantId: string, @UserId() userId: string, @Body() dto: CriarPropostaDto) {
    return this.propostas.criar(tenantId, userId, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: '[Admin interno] Altera dados, valores ou status da proposta (o número não muda)' })
  atualizar(
    @TenantId() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AtualizarPropostaDto,
  ) {
    return this.propostas.atualizar(tenantId, id, dto);
  }

  @Post(':id/duplicar')
  @ApiOperation({ summary: '[Admin interno] Nova proposta (número novo) copiando outra' })
  duplicar(@TenantId() tenantId: string, @UserId() userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.propostas.duplicar(tenantId, userId, id);
  }
}
