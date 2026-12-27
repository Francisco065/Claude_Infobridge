import { Module }        from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CrmConta, CrmContato, CrmAtividade, CrmMensagemWhatsapp } from '../../database/entities/crm.entity';
import { CrmController }   from './crm.controller';
import { WhatsappWebhookController } from './whatsapp-webhook.controller';
import { CrmService }      from './crm.service';
import { WhatsappService } from './whatsapp.service';

@Module({
  imports:     [TypeOrmModule.forFeature([CrmConta, CrmContato, CrmAtividade, CrmMensagemWhatsapp])],
  controllers: [CrmController, WhatsappWebhookController],
  providers:   [CrmService, WhatsappService],
})
export class CrmModule {}
