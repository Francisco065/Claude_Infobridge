import {
  Controller, Get, Post, Patch, Body, Param, Query, UseGuards, ParseUUIDPipe, Sse, MessageEvent, Req,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/guards';
import { SacGuard } from '../../common/guards/sac.guard';
import { ehAdminInterno } from '../../common/guards/admin-interno.guard';
import { TenantId } from '../../common/decorators/decorators';
import { CrmEventosService } from './crm-eventos.service';
import { WhatsappService } from './whatsapp.service';
import { InstagramService } from './instagram.service';
import { EnviarWhatsappDto, AtualizarMensagemDto, Canal } from './crm.dto';

/**
 * Caixa de mensagens (SAC): WhatsApp e direct do Instagram.
 * Entra o admin interno ou o usuário só do SAC (SacGuard). O usuário só do SAC
 * não vê a empresa do CRM ligada à conversa nem a etapa do funil.
 */
@ApiTags('CRM · SAC')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SacGuard)
@Controller('crm/whatsapp')
export class CrmSacController {
  constructor(private readonly wa: WhatsappService, private readonly ig: InstagramService, private readonly eventos: CrmEventosService) {}

  @Get('status')
  @ApiOperation({ summary: '[SAC] Situação do número e do Instagram na caixa' })
  async status(@TenantId() t: string) {
    // A caixa consulta a cada 30s: aproveita para renovar o token do Instagram antes de vencer.
    await this.ig.tokenValido(t).catch(() => null);
    return this.wa.status(t);
  }

  @Sse('eventos')
  @ApiOperation({ summary: '[SAC] Avisos em tempo real da caixa de mensagens (SSE): nova mensagem, status, lidas' })
  eventosCaixa(@TenantId() t: string): Observable<MessageEvent> { return this.eventos.fluxo(t); }

  @Get('conversas')
  @ApiOperation({ summary: '[SAC] Conversas da caixa, da mais recente para a mais antiga' })
  async conversas(@TenantId() t: string, @Req() req: any) {
    const lista = await this.wa.conversas(t);
    if (ehAdminInterno(req)) return lista;
    return lista.map(({ contaId, contaNome, etapa, ...resto }: any) => resto);
  }

  @Get('conversas/:telefone')
  conversa(@TenantId() t: string, @Param('telefone') tel: string, @Query('canal') canal?: string) {
    return this.wa.conversa(t, tel.replace(/\D/g, ''), this.canal(canal));
  }

  @Post('conversas/:telefone/lidas')
  lidas(@TenantId() t: string, @Param('telefone') tel: string, @Query('canal') canal?: string) {
    return this.wa.marcarLidas(t, tel.replace(/\D/g, ''), this.canal(canal));
  }

  @Patch('mensagens/:id')
  reclassificar(@TenantId() t: string, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AtualizarMensagemDto) {
    return this.wa.reclassificar(t, id, dto.classificacao ?? null);
  }

  @Post('enviar')
  @ApiOperation({ summary: '[SAC] Responde uma conversa pela API (só dentro de 24h, envio precisa estar ligado)' })
  enviar(@TenantId() t: string, @Body() dto: EnviarWhatsappDto) {
    return dto.canal === 'instagram' ? this.ig.enviar(t, dto.telefone, dto.texto) : this.wa.enviar(t, dto.telefone, dto.texto);
  }

  private canal(c?: string): Canal { return c === 'instagram' ? 'instagram' : 'whatsapp'; }
}
