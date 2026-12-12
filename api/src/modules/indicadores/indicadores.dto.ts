import { IsOptional, IsEnum, IsDateString, IsUUID, IsNumber, IsPositive, Matches } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { TipoPeriodo } from '../../database/entities/enums';

export class FiltroIndicadorDto {
  @ApiPropertyOptional({ description: 'UUID do motorista' })
  @IsOptional() @IsUUID()
  motoristaId?: string;

  @ApiPropertyOptional({ description: 'UUID do veículo' })
  @IsOptional() @IsUUID()
  veiculoId?: string;

  @ApiPropertyOptional({ enum: TipoPeriodo })
  @IsOptional() @IsEnum(TipoPeriodo)
  tipoPeriodo?: TipoPeriodo;

  @ApiPropertyOptional({ example: '2025-01-01', description: 'Início do intervalo de busca' })
  @IsOptional() @IsDateString()
  dataInicio?: string;

  @ApiPropertyOptional({ example: '2025-01-31', description: 'Fim do intervalo de busca' })
  @IsOptional() @IsDateString()
  dataFim?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional() @Type(() => Number) @IsNumber() @IsPositive()
  pagina?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional() @Type(() => Number) @IsNumber() @IsPositive()
  limite?: number = 20;

  get skip(): number { return ((this.pagina ?? 1) - 1) * (this.limite ?? 20); }
}

export class RankingFiltroDto {
  @ApiPropertyOptional({ enum: TipoPeriodo, default: TipoPeriodo.MENSAL })
  @IsOptional() @IsEnum(TipoPeriodo)
  tipoPeriodo?: TipoPeriodo = TipoPeriodo.MENSAL;

  @ApiPropertyOptional({ example: '2025-01-01' })
  @IsOptional() @IsDateString()
  dataInicio?: string;

  @ApiPropertyOptional({ example: '2025-01-31' })
  @IsOptional() @IsDateString()
  dataFim?: string;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional() @Type(() => Number) @IsNumber() @IsPositive()
  limite?: number = 10;
}

export class RankingMensalDto {
  @ApiPropertyOptional({ example: '2026-12', description: 'Mês no formato AAAA-MM. Padrão: mês mais recente com nota.' })
  @IsOptional() @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'mes deve estar no formato AAAA-MM' })
  mes?: string;

  @ApiPropertyOptional({ description: 'UUID da empresa (só vale para quem enxerga todas as empresas)' })
  @IsOptional() @IsUUID()
  empresaId?: string;
}
