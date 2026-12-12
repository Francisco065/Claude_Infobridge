import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query, UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public, Roles, TenantId, UserId, EmpresaScope } from '../../common/decorators/decorators';
import { UsuarioPerfil } from '../../database/entities/enums';
import { MotoristaGuard, MotoristaAtual, MotoristaLogado } from './motorista.guard';
import { MotoristaAcessoService } from './motorista-acesso.service';
import { MotoristaPainelService } from './motorista-painel.service';
import { MotoristaGestorService } from './motorista-gestor.service';
import {
  AtivarConviteDto, LoginMotoristaDto, JustificarEventoDto, MesQueryDto,
  ConvidarMotoristaDto, ResponderJustificativaDto, FiltroJustificativasDto, DefinirMetaDto, ConfigAppDto,
} from './motorista-app.dto';

/**
 * Rotas do app do motorista (/m). Ficam fora do login do gestor (@Public)
 * e usam o token próprio do motorista (MotoristaGuard). Tudo o que devolvem
 * é do próprio motorista do token.
 */
@ApiTags('App do motorista')
@Public()
@Controller('motorista-app')
export class MotoristaAppController {
  constructor(
    private readonly acesso: MotoristaAcessoService,
    private readonly painel: MotoristaPainelService,
  ) {}

  @Post('ativar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Motorista abre o convite, confirma o CPF e cria o PIN' })
  ativar(@Body() dto: AtivarConviteDto) {
    return this.acesso.ativar(dto.convite, dto.cpf, dto.pin);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Motorista entra com CPF + PIN' })
  login(@Body() dto: LoginMotoristaDto) {
    return this.acesso.entrar(dto.cpf, dto.pin);
  }

  @Get('resumo')
  @UseGuards(MotoristaGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Nota, dicas, eventos, meta, selos e ranking do motorista' })
  resumo(@MotoristaAtual() eu: MotoristaLogado, @Query() q: MesQueryDto) {
    return this.painel.resumo(eu, q.mes);
  }

  @Post('eventos/:chave/justificativa')
  @UseGuards(MotoristaGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Motorista explica um evento (não muda a nota)' })
  justificar(@MotoristaAtual() eu: MotoristaLogado, @Param('chave') chave: string, @Body() dto: JustificarEventoDto) {
    return this.painel.justificar(eu, chave, dto.texto);
  }

  @Patch('feedback/lido')
  @UseGuards(MotoristaGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Marca o feedback do mês como lido' })
  lido(@MotoristaAtual() eu: MotoristaLogado, @Query() q: MesQueryDto) {
    return this.painel.marcarLido(eu, q.mes);
  }
}

/** O que o gestor faz para o app do motorista (login normal do gestor). */
@ApiTags('App do motorista: gestor')
@ApiBearerAuth()
@Roles(UsuarioPerfil.ADMIN, UsuarioPerfil.GESTOR)
@Controller('motorista-app/gestor')
export class MotoristaAppGestorController {
  constructor(
    private readonly acesso: MotoristaAcessoService,
    private readonly gestor: MotoristaGestorService,
  ) {}

  @Get('acessos')
  @ApiOperation({ summary: 'Quem já tem acesso ao app, quem tem convite pendente' })
  acessos(@TenantId() t: string, @EmpresaScope() empresaId?: string) {
    return this.acesso.listar(t, empresaId);
  }

  @Post('convites')
  @ApiOperation({ summary: 'Gera o link de convite (vale 7 dias) e o texto para o WhatsApp' })
  convidar(@TenantId() t: string, @UserId() u: string, @Body() dto: ConvidarMotoristaDto, @EmpresaScope() empresaId?: string) {
    return this.acesso.convidar(t, dto.motoristaId, u, empresaId);
  }

  @Delete('acessos/:motoristaId')
  @ApiOperation({ summary: 'Tira o acesso do motorista ao app (derruba o login dele)' })
  revogar(@TenantId() t: string, @Param('motoristaId', ParseUUIDPipe) id: string, @EmpresaScope() empresaId?: string) {
    return this.acesso.revogar(t, id, empresaId);
  }

  @Get('justificativas')
  @ApiOperation({ summary: 'Caixa de justificativas dos motoristas' })
  justificativas(@TenantId() t: string, @Query() f: FiltroJustificativasDto, @EmpresaScope() empresaId?: string) {
    return this.gestor.justificativas(t, f.status ?? 'pendente', empresaId);
  }

  @Patch('justificativas/:id')
  @ApiOperation({ summary: 'Aceita ou recusa uma justificativa, com resposta opcional' })
  responder(@TenantId() t: string, @UserId() u: string, @Param('id', ParseUUIDPipe) id: string,
            @Body() dto: ResponderJustificativaDto, @EmpresaScope() empresaId?: string) {
    return this.gestor.responder(t, id, dto.status, dto.resposta, u, empresaId);
  }

  @Get('metas')
  @ApiOperation({ summary: 'Metas do mês' })
  metas(@TenantId() t: string, @Query() q: MesQueryDto, @EmpresaScope() empresaId?: string) {
    const mes = q.mes ?? new Date().toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 7);
    return this.gestor.metas(t, mes, empresaId);
  }

  @Put('metas')
  @ApiOperation({ summary: 'Define (ou troca) a meta de nota do mês de um motorista' })
  definirMeta(@TenantId() t: string, @UserId() u: string, @Body() dto: DefinirMetaDto, @EmpresaScope() empresaId?: string) {
    return this.gestor.definirMeta(t, dto.motoristaId, dto.mes, dto.alvo, u, empresaId);
  }

  @Get('config')
  @ApiOperation({ summary: 'Escolhas do app (ex.: esconder nomes no ranking)' })
  config(@TenantId() t: string, @EmpresaScope() empresaId?: string) {
    return this.gestor.config(t, empresaId);
  }

  @Put('config')
  @ApiOperation({ summary: 'Salva as escolhas do app' })
  salvarConfig(@TenantId() t: string, @Body() dto: ConfigAppDto, @EmpresaScope() empresaId?: string) {
    return this.gestor.salvarConfig(t, dto.esconderNomes, empresaId);
  }
}
