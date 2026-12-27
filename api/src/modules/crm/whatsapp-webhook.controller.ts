import { Controller, Get, Post, Query, Req, Res, HttpCode, Logger } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '../../common/decorators/decorators';
import { WhatsappService } from './whatsapp.service';

/**
 * Endereço que a Meta chama (sem login). A verificação usa WHATSAPP_VERIFY_TOKEN
 * e cada aviso só é aceito com a assinatura X-Hub-Signature-256 feita com
 * WHATSAPP_APP_SECRET. Parceiro que repassa sem a assinatura (ex.: 360dialog) usa
 * ?chave=WHATSAPP_WEBHOOK_CHAVE no endereço. Sem nenhuma das duas, nada entra.
 */
@ApiExcludeController()
@Public()
@Controller('whatsapp/webhook')
export class WhatsappWebhookController {
  private readonly log = new Logger('WhatsAppWebhook');
  constructor(private readonly wa: WhatsappService) {}

  @Get()
  verificar(@Query() q: Record<string, string>, @Res() res: any) {
    const desafio = this.wa.verificar(q['hub.mode'], q['hub.verify_token'], q['hub.challenge']);
    if (desafio == null) return res.status(403).send('Forbidden');
    return res.status(200).type('text/plain').send(desafio);
  }

  @Post()
  @HttpCode(200)
  async receber(@Req() req: any, @Query('chave') chave?: string) {
    const ok = this.wa.assinaturaValida(req.rawBody, req.headers['x-hub-signature-256']) || this.wa.chaveValida(chave);
    if (!ok) {
      this.log.warn('Aviso do WhatsApp com assinatura inválida: ignorado');
      return { ok: false };
    }
    // Responde logo; o processamento segue sem segurar a Meta.
    void this.wa.receber(req.body).catch((e) => this.log.error((e as Error).message));
    return { ok: true };
  }
}
