import { Global, Module } from '@nestjs/common';
import { TypeOrmModule }  from '@nestjs/typeorm';
import { TokenSenha }     from '../../database/entities/token-senha.entity';
import { Usuario }        from '../../database/entities/usuario.entity';
import { AcessoEmailService } from './acesso-email.service';

/** E-mails de acesso (SMTP da caixa do domínio). Global: Auth e Usuários usam. */
@Global()
@Module({
  imports:   [TypeOrmModule.forFeature([TokenSenha, Usuario])],
  providers: [AcessoEmailService],
  exports:   [AcessoEmailService],
})
export class EmailModule {}
