import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule } from '@nestjs/config';
import { Motorista } from '../../database/entities/motorista.entity';
import { AcessoMotorista } from '../../database/entities/acesso-motorista.entity';
import { MotoristaTokenService } from './motorista-token.service';
import { MotoristaGuard } from './motorista.guard';
import { MotoristaAcessoService } from './motorista-acesso.service';
import { MotoristaPainelService } from './motorista-painel.service';
import { MotoristaGestorService } from './motorista-gestor.service';
import { MetasBonusService } from './metas-bonus.service';
import { MotoristaAppController, MotoristaAppGestorController } from './motorista-app.controller';

/** App do motorista (/m): convite, PIN, nota e justificativas. Ver docs/APP_MOTORISTA.md. */
@Module({
  imports: [
    ConfigModule,
    // Sem segredo padrão: o MotoristaTokenService passa o segredo próprio em cada chamada.
    JwtModule.register({}),
    TypeOrmModule.forFeature([Motorista, AcessoMotorista]),
  ],
  controllers: [MotoristaAppController, MotoristaAppGestorController],
  providers: [MotoristaTokenService, MotoristaGuard, MotoristaAcessoService, MotoristaPainelService, MotoristaGestorService, MetasBonusService],
})
export class MotoristaAppModule {}
