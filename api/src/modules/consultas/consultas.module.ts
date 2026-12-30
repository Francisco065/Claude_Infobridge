import { Module }        from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ServicoConsultaCliente, ConsultaRegistro, Multa } from '../../database/entities/consulta-externa.entity';
import { Empresa }       from '../../database/entities/empresa.entity';
import { ConsultasController } from './consultas.controller';
import { ConsultasService }    from './consultas.service';

@Module({
  imports:     [TypeOrmModule.forFeature([ServicoConsultaCliente, ConsultaRegistro, Multa, Empresa])],
  controllers: [ConsultasController],
  providers:   [ConsultasService],
})
export class ConsultasModule {}
