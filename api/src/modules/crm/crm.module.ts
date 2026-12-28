import { Module }        from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CrmConta, CrmContato, CrmAtividade, CrmMensagemWhatsapp, CrmWhatsappConfig } from '../../database/entities/crm.entity';
import { CrmController }   from './crm.controller';
import { WhatsappWebhookController } from './whatsapp-webhook.controller';
import { CrmService }      from './crm.service';
import { WhatsappService } from './whatsapp.service';
import { InstagramService } from './instagram.service';

@Module({
  imports:     [TypeOrmModule.forFeature([CrmConta, CrmContato, CrmAtividade, CrmMensagemWhatsapp, CrmWhatsappConfig])],
  controllers: [CrmController, WhatsappWebhookController],
  providers:   [CrmService, WhatsappService, InstagramService],
})
export class CrmModule {}
