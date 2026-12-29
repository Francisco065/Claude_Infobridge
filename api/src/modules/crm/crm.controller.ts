import {
  Controller, Get, Post, Patch, Put, Delete, Body, Param, Query, UseGuards, ParseUUIDPipe, Sse, MessageEvent,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { CrmEventosService } from './crm-eventos.service';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard, RolesGuard } from '../../common/guards/guards';
import { AdminInternoGuard }        from '../../common/guards/admin-interno.guard';
import { TenantId, UserId, Roles }  from '../../common/decorators/decorators';
import { UsuarioPerfil }            from '../../database/entities/enums';
import { CrmService }               from './crm.service';
import { WhatsappService }          from './whatsapp.service';
import { InstagramService }         from './instagram.service';
import {
  FiltroContasDto, CriarContaDto, AtualizarContaDto, ContatoDto, AtividadeDto, AtualizarAtividadeDto,
  WhatsappManualDto, ImportarDto, EnviarWhatsappDto, AtualizarMensagemDto, VincularConversaDto,
  ConfigWhatsappDto, ConectarWhatsappDto, EnvioWhatsappDto, CustosConfigDto,
  ConfigInstagramDto, AutorizarInstagramDto, ConectarInstagramDto, Canal, ConectarManualDto, CriarModeloDto,
} from './crm.dto';
import { IsUUID } from 'class-validator';

class LigarPropostaDto { @IsUUID() propostaId: string; }

/**
 * CRM comercial da Infobridge. Dado interno: só admin com acesso total e sem
 * empresa vinculada (AdminInternoGuard), como Propostas e Margem.
 */
@ApiTags('CRM')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard, AdminInternoGuard)
@Roles(UsuarioPerfil.ADMIN)
@Controller('crm')
export class CrmController {
  constructor(private readonly crm: CrmService, private readonly wa: WhatsappService, private readonly ig: InstagramService, private readonly eventos: CrmEventosService) {}

  @Get('painel')
  @ApiOperation({ summary: '[Admin interno] Números do funil, follow-ups e pós-venda' })
  painel(@TenantId() t: string) { return this.crm.painel(t); }

  @Get('agenda')
  @ApiOperation({ summary: '[Admin interno] Follow-ups atrasados, de hoje e dos próximos 7 dias' })
  agenda(@TenantId() t: string) { return this.crm.agenda(t, 7); }

  @Get('pos-venda')
  @ApiOperation({ summary: '[Admin interno] Pilotos e clientes' })
  posVenda(@TenantId() t: string) { return this.crm.posVenda(t); }

  @Get('empresas-sistema')
  @ApiOperation({ summary: '[Admin interno] Empresas do sistema, para ligar uma conta que virou cliente' })
  empresasSistema(@TenantId() t: string) { return this.crm.empresasDoSistema(t); }

  @Get('contas')
  @ApiOperation({ summary: '[Admin interno] Empresas do CRM, com filtros e páginas' })
  listar(@TenantId() t: string, @Query() f: FiltroContasDto) { return this.crm.listar(t, f); }

  @Get('contas/:id')
  @ApiOperation({ summary: '[Admin interno] Ficha completa: contatos, atividades, WhatsApp e propostas' })
  buscar(@TenantId() t: string, @Param('id', ParseUUIDPipe) id: string) { return this.crm.buscar(t, id); }

  @Post('contas')
  @ApiOperation({ summary: '[Admin interno] Cadastra uma empresa no CRM' })
  criar(@TenantId() t: string, @UserId() u: string, @Body() dto: CriarContaDto) { return this.crm.criar(t, u, dto); }

  @Patch('contas/:id')
  @ApiOperation({ summary: '[Admin interno] Altera dados, etapa, pós-venda ou "Não abordar"' })
  atualizar(@TenantId() t: string, @UserId() u: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AtualizarContaDto) {
    return this.crm.atualizar(t, u, id, dto);
  }

  @Delete('contas/:id')
  @ApiOperation({ summary: '[Admin interno] Apaga a empresa do CRM (com contatos e histórico)' })
  remover(@TenantId() t: string, @Param('id', ParseUUIDPipe) id: string) { return this.crm.remover(t, id); }

  @Post('contas/:id/contatos')
  criarContato(@TenantId() t: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ContatoDto) {
    return this.crm.criarContato(t, id, dto);
  }

  @Patch('contas/:id/contatos/:contatoId')
  atualizarContato(
    @TenantId() t: string, @Param('id', ParseUUIDPipe) id: string,
    @Param('contatoId', ParseUUIDPipe) contatoId: string, @Body() dto: ContatoDto,
  ) { return this.crm.atualizarContato(t, id, contatoId, dto); }

  @Delete('contas/:id/contatos/:contatoId')
  removerContato(@TenantId() t: string, @Param('id', ParseUUIDPipe) id: string, @Param('contatoId', ParseUUIDPipe) contatoId: string) {
    return this.crm.removerContato(t, id, contatoId);
  }

  @Post('contas/:id/atividades')
  @ApiOperation({ summary: '[Admin interno] Registra atividade ou agenda follow-up' })
  criarAtividade(@TenantId() t: string, @UserId() u: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AtividadeDto) {
    return this.crm.criarAtividade(t, u, id, dto);
  }

  @Patch('atividades/:id')
  atualizarAtividade(@TenantId() t: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AtualizarAtividadeDto) {
    return this.crm.atualizarAtividade(t, id, dto);
  }

  @Delete('atividades/:id')
  removerAtividade(@TenantId() t: string, @Param('id', ParseUUIDPipe) id: string) { return this.crm.removerAtividade(t, id); }

  @Post('contas/:id/whatsapp-manual')
  @ApiOperation({ summary: '[Admin interno] Registra mensagem mandada pelo WhatsApp do celular (link wa.me). Não envia nada.' })
  whatsappManual(@TenantId() t: string, @UserId() u: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: WhatsappManualDto) {
    return this.crm.registrarWhatsappManual(t, u, id, dto);
  }

  @Post('contas/:id/proposta')
  @ApiOperation({ summary: '[Admin interno] Liga uma proposta emitida à empresa e leva para a etapa Proposta' })
  ligarProposta(@TenantId() t: string, @UserId() u: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LigarPropostaDto) {
    return this.crm.ligarProposta(t, u, id, dto.propostaId);
  }

  @Post('importar')
  @ApiOperation({ summary: '[Admin interno] Importa um lote (até 300 linhas) da planilha de prospecção' })
  importar(@TenantId() t: string, @UserId() u: string, @Body() dto: ImportarDto) { return this.crm.importar(t, u, dto); }

  // ── WhatsApp ──────────────────────────────────────────────
  @Get('whatsapp/status')
  async whatsappStatus(@TenantId() t: string) {
    // A caixa consulta a cada 30s: aproveita para renovar o token do Instagram antes de vencer.
    await this.ig.tokenValido(t).catch(() => null);
    return this.wa.status(t);
  }

  @Get('whatsapp/config')
  @ApiOperation({ summary: '[Admin interno] Ligação do WhatsApp pelo app próprio (sem segredos)' })
  verConfig(@TenantId() t: string) { return this.wa.verConfig(t); }

  @Put('whatsapp/config')
  @ApiOperation({ summary: '[Admin interno] Salva App ID, ID da configuração e chave secreta (cifrada)' })
  salvarConfig(@TenantId() t: string, @Body() dto: ConfigWhatsappDto) { return this.wa.salvarConfig(t, dto); }

  @Post('whatsapp/conectar')
  @ApiOperation({ summary: '[Admin interno] Fim do cadastro incorporado: troca o código, assina os avisos e pede a sincronização' })
  conectar(@TenantId() t: string, @Body() dto: ConectarWhatsappDto) { return this.wa.conectar(t, dto.codigo, dto.wabaId, dto.phoneNumberId); }

  @Post('whatsapp/conectar-manual')
  @ApiOperation({ summary: '[Admin interno] Liga um número copiado do painel da Meta (ex.: número de teste), com o token dele' })
  conectarManual(@TenantId() t: string, @Body() dto: ConectarManualDto) { return this.wa.conectarManual(t, dto.wabaId, dto.phoneNumberId, dto.token); }

  @Get('whatsapp/modelos')
  @ApiOperation({ summary: '[Admin interno] Modelos de mensagem da conta do WhatsApp conectada' })
  modelos(@TenantId() t: string) { return this.wa.modelos(t); }

  @Post('whatsapp/modelos')
  @ApiOperation({ summary: '[Admin interno] Cria um modelo de mensagem na Meta (o CRM não dispara modelos)' })
  criarModelo(@TenantId() t: string, @Body() dto: CriarModeloDto) { return this.wa.criarModelo(t, dto); }

  @Post('whatsapp/envio')
  @ApiOperation({ summary: '[Admin interno] Liga ou desliga responder pelo CRM' })
  envio(@TenantId() t: string, @Body() dto: EnvioWhatsappDto) { return this.wa.ligarEnvio(t, dto.ativo); }

  @Post('whatsapp/desconectar')
  @ApiOperation({ summary: '[Admin interno] Desliga o número do CRM (o app do celular continua igual)' })
  desconectar(@TenantId() t: string) { return this.wa.desconectar(t); }

  @Get('whatsapp/custos')
  @ApiOperation({ summary: '[Admin interno] Custo estimado da API do WhatsApp no mês (AAAA-MM)' })
  custos(@TenantId() t: string, @Query('mes') mes?: string) { return this.wa.custos(t, mes); }

  @Put('whatsapp/custos/config')
  @ApiOperation({ summary: '[Admin interno] Preços por categoria (R$), franquia de serviço, limite mensal e ação no limite' })
  custosConfig(@TenantId() t: string, @Body() dto: CustosConfigDto) { return this.wa.salvarCustosConfig(t, dto as any); }

  @Sse('whatsapp/eventos')
  @ApiOperation({ summary: '[Admin interno] Avisos em tempo real da caixa de mensagens (SSE): nova mensagem, status, lidas' })
  eventosCaixa(@TenantId() t: string): Observable<MessageEvent> { return this.eventos.fluxo(t); }

  @Get('whatsapp/conversas')
  conversas(@TenantId() t: string) { return this.wa.conversas(t); }

  @Get('whatsapp/conversas/:telefone')
  conversa(@TenantId() t: string, @Param('telefone') tel: string, @Query('canal') canal?: string) {
    return this.wa.conversa(t, tel.replace(/\D/g, ''), this.canal(canal));
  }

  @Post('whatsapp/conversas/:telefone/lidas')
  lidas(@TenantId() t: string, @Param('telefone') tel: string, @Query('canal') canal?: string) {
    return this.wa.marcarLidas(t, tel.replace(/\D/g, ''), this.canal(canal));
  }

  @Post('whatsapp/vincular')
  vincular(@TenantId() t: string, @Body() dto: VincularConversaDto) { return this.wa.vincular(t, dto.telefone, dto.contaId, dto.canal ?? 'whatsapp'); }

  @Patch('whatsapp/mensagens/:id')
  reclassificar(@TenantId() t: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AtualizarMensagemDto) {
    return this.wa.reclassificar(t, id, dto.classificacao ?? null);
  }

  @Post('whatsapp/enviar')
  @ApiOperation({ summary: '[Admin interno] Responde uma conversa pela API (só dentro de 24h, envio precisa estar ligado)' })
  enviar(@TenantId() t: string, @Body() dto: EnviarWhatsappDto) {
    return dto.canal === 'instagram' ? this.ig.enviar(t, dto.telefone, dto.texto) : this.wa.enviar(t, dto.telefone, dto.texto);
  }

  private canal(c?: string): Canal { return c === 'instagram' ? 'instagram' : 'whatsapp'; }

  // ── Instagram (direct na mesma caixa) ──

  @Put('instagram/config')
  @ApiOperation({ summary: '[Admin interno] Salva o ID e a chave secreta do app do Instagram (a chave nunca volta)' })
  configInstagram(@TenantId() t: string, @Body() dto: ConfigInstagramDto) { return this.ig.salvarConfig(t, dto); }

  @Post('instagram/autorizar')
  @ApiOperation({ summary: '[Admin interno] Endereço do login do Instagram para conectar a conta' })
  autorizarInstagram(@TenantId() t: string, @Body() dto: AutorizarInstagramDto) { return this.ig.enderecoAutorizacao(t, dto.redirectUri, dto.estado); }

  @Post('instagram/conectar')
  @ApiOperation({ summary: '[Admin interno] Fim do login do Instagram: troca o código pelo token e assina as mensagens' })
  conectarInstagram(@TenantId() t: string, @Body() dto: ConectarInstagramDto) { return this.ig.conectar(t, dto.codigo, dto.redirectUri); }

  @Post('instagram/envio')
  envioInstagram(@TenantId() t: string, @Body() dto: EnvioWhatsappDto) { return this.ig.ligarEnvio(t, dto.ativo); }

  @Post('instagram/desconectar')
  desconectarInstagram(@TenantId() t: string) { return this.ig.desconectar(t); }
}
