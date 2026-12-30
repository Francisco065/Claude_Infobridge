import { IsOptional, IsNumber, IsPositive, IsString, Length, IsEnum, Matches, IsUUID, IsInt, Min, Max } from 'class-validator';
import { Type }             from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TipoDispositivo }  from '../../database/entities/enums';

export class AtualizarVeiculoDto {
  @ApiPropertyOptional()
  @IsOptional() @IsString() @Length(7, 10)
  placa?: string;

  /** RENAVAM (11 dígitos), usado na consulta de multas da PRF. */
  @ApiPropertyOptional({ example: '12345678901' })
  @IsOptional() @Matches(/^\d{11}$/, { message: 'RENAVAM deve ter 11 dígitos' })
  renavam?: string;

  @ApiPropertyOptional()
  @IsOptional() @Type(() => Number) @IsNumber() @IsPositive()
  consumoReferenciaKml?: number;

  @ApiPropertyOptional()
  @IsOptional() @Type(() => Number) @IsNumber() @IsPositive()
  capacidadeTanqueL?: number;

  @ApiPropertyOptional({ enum: TipoDispositivo })
  @IsOptional() @IsEnum(TipoDispositivo)
  tipoDispositivo?: TipoDispositivo;
}

export class FiltroVeiculoDto {
  @ApiPropertyOptional()
  @IsOptional() @IsString()
  busca?: string;

  @ApiPropertyOptional({ enum: TipoDispositivo })
  @IsOptional() @IsEnum(TipoDispositivo)
  tipoDispositivo?: TipoDispositivo;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional() @Type(() => Number) @IsNumber() @IsPositive()
  pagina?: number = 1;

  @ApiPropertyOptional({ default: 20 })
  @IsOptional() @Type(() => Number) @IsNumber() @IsPositive()
  limite?: number = 20;

  get skip(): number { return ((this.pagina ?? 1) - 1) * (this.limite ?? 20); }
}

/** Cadastro direto no Infobridge, sem equipamento (cliente só de multas).
 *  Se depois o veículo aparecer na Multiportal, o vínculo é feito pela placa. */
export class CriarVeiculoDto {
  @ApiProperty({ example: 'ABC1D23' })
  @IsString() @Matches(/^[A-Za-z]{3}-?\d[A-Za-z0-9]\d{2}$/, { message: 'Placa inválida (use AAA0A00 ou AAA-0000)' })
  placa: string;

  @ApiPropertyOptional({ example: '12345678901' })
  @IsOptional() @Matches(/^\d{11}$/, { message: 'RENAVAM deve ter 11 dígitos' })
  renavam?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @Length(1, 100)
  marca?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() @Length(1, 200)
  modelo?: string;

  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(1950) @Max(2100)
  anoFabricacao?: number;

  @ApiPropertyOptional() @IsOptional() @IsString() @Length(1, 100)
  frota?: string;

  /** Obrigatório para a equipe Infobridge; o cliente cadastra sempre na própria empresa. */
  @ApiPropertyOptional() @IsOptional() @IsUUID()
  empresaId?: string;
}
