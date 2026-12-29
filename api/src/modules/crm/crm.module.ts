import { Module }        from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CrmConta, CrmContato, CrmAtividade, CrmMensagemWhatsapp, CrmWhatsappConfig } from '../../database/entities/crm.entity';
import { CrmSacController } from './crm-sac.controller';
import { CrmController }   from './crm.controller';
import { WhatsappWebhookController } from './whatsapp-webhook.controller';
import { CrmService }      from './crm.service';
import { WhatsappService } from './whatsapp.service';
import { InstagramService } from './instagram.service';
import { CrmEventosService } from './crm-eventos.service';

@Module({
  imports:     [TypeOrmModule.forFeature([CrmConta, CrmContato, CrmAtividade, CrmMensagemWhatsapp, CrmWhatsappConfig])],
  controllers: [CrmController, CrmSacController, WhatsappWebhookController],
  providers:   [CrmService, WhatsappService, InstagramService, CrmEventosService],
})
export class CrmModule {}
