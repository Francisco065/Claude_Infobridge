import { Controller, Get, Post, Query, Req, Res, HttpCode, Logger } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Public } from '../../common/decorators/decorators';
import { WhatsappService } from './whatsapp.service';
import { InstagramService } from './instagram.service';

/**
 * Endereço que a Meta chama (sem login). A verificação usa o token mostrado na
 * tela de configuração do WhatsApp (ou WHATSAPP_VERIFY_TOKEN), e cada aviso só é
 * aceito com a assinatura X-Hub-Signature-256 feita com a chave secreta do app. Parceiro que repassa sem a assinatura (ex.: 360dialog) usa
 * ?chave=WHATSAPP_WEBHOOK_CHAVE no endereço. Sem nenhuma das duas, nada entra.
 */
@ApiExcludeController()
@Public()
@Controller('whatsapp/webhook')
export class WhatsappWebhookController {
  private readonly log = new Logger('WhatsAppWebhook');
  constructor(private readonly wa: WhatsappService, private readonly ig: InstagramService) {}

  @Get()
  async verificar(@Query() q: Record<string, string>, @Res() res: any) {
    const desafio = await this.wa.verificar(q['hub.mode'], q['hub.verify_token'], q['hub.challenge']);
    if (desafio == null) return res.status(403).send('Forbidden');
    return res.status(200).type('text/plain').send(desafio);
  }

  @Post()
  @HttpCode(200)
  async receber(@Req() req: any, @Query('chave') chave?: string) {
    // Direct do Instagram chega no mesmo endereço, com object = instagram.
    if (req.body?.object === 'instagram') {
      const t = await this.ig.origemDoAviso(req.rawBody, req.headers['x-hub-signature-256'], req.body);
      if (!t) { this.log.warn('Aviso do Instagram sem assinatura válida ou de conta desconhecida: ignorado'); return { ok: false }; }
      void this.ig.receber(t, req.body).catch((e) => this.log.error((e as Error).message));
      return { ok: true };
    }
    const tenantId = await this.wa.origemDoAviso(req.rawBody, req.headers['x-hub-signature-256'], chave, req.body);
    if (!tenantId) {
      this.log.warn('Aviso do WhatsApp sem assinatura válida ou de conta desconhecida: ignorado');
      return { ok: false };
    }
    // Responde logo; o processamento segue sem segurar a Meta.
    void this.wa.receber(tenantId, req.body).catch((e) => this.log.error((e as Error).message));
    return { ok: true };
  }
}
