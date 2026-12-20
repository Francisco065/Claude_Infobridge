import { Module }        from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PropostaComercial } from '../../database/entities/proposta-comercial.entity';
import { PropostasController } from './propostas.controller';
import { PropostasService }    from './propostas.service';

@Module({
  imports:     [TypeOrmModule.forFeature([PropostaComercial])],
  controllers: [PropostasController],
  providers:   [PropostasService],
})
export class PropostasModule {}
