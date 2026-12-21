import { Module }        from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MargemConfig }    from '../../database/entities/margem-config.entity';
import { ContratoCliente } from '../../database/entities/contrato-cliente.entity';
import { MargemController } from './margem.controller';
import { MargemService }    from './margem.service';

@Module({
  imports:     [TypeOrmModule.forFeature([MargemConfig, ContratoCliente])],
  controllers: [MargemController],
  providers:   [MargemService],
})
export class MargemModule {}
