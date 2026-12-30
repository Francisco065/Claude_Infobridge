import {
  IsArray, ArrayNotEmpty, ArrayMaxSize, IsIn, IsOptional, IsString, Length, Matches,
  IsBoolean, Equals, IsUUID, IsInt, IsNumber, Min, Max, ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ServicoConsulta, SERVICOS_ROTINA } from '../../database/entities/consulta-externa.entity';

const TODOS = Object.values(ServicoConsulta);

export class ConsultaAvulsaDto {
  @ApiProperty({ enum: TODOS, isArray: true, example: ['multas_radar', 'cnh_completa'] })
  @IsArray() @ArrayNotEmpty() @ArrayMaxSize(TODOS.length) @IsIn(TODOS, { each: true })
  servicos: ServicoConsulta[];

  @ApiPropertyOptional({ example: 'ABC1D23' })
  @IsOptional() @IsString() @Length(7, 8)
  placa?: string;

  @ApiPropertyOptional({ example: '12345678901' })
  @IsOptional() @Matches(/^\d{11}$/, { message: 'RENAVAM deve ter 11 dígitos' })
  renavam?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @Length(17, 17)
  chassi?: string;

  @ApiPropertyOptional({ example: '00000000000' })
  @IsOptional() @IsString() @Length(11, 14)
  cpf?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @Length(14, 18)
  cnpj?: string;

  @ApiPropertyOptional()
  @IsOptional() @Matches(/^\d{9}$/, { message: 'RNTRC deve ter 9 dígitos' })
  rntrc?: string;

  @ApiProperty({ example: 'Contratação de agregado para viagem' })
  @IsString() @Length(3, 300)
  finalidade: string;

  /** "Ciente" do cliente: a Infobridge só opera a consulta e os dados foram
   *  cedidos pelo motorista com autorização prévia. Orientação, não barreira:
   *  basta marcar. */
  @ApiProperty({ example: true })
  @IsBoolean() @Equals(true, { message: 'Confirme o ciente antes de consultar' })
  ciente: boolean;

  /** Só para a equipe Infobridge (sem empresa vinculada): de qual cliente é a consulta. */
  @ApiPropertyOptional()
  @IsOptional() @IsUUID()
  empresaId?: string;
}

export class ServicoConfigDto {
  @ApiProperty({ enum: SERVICOS_ROTINA })
  @IsIn(SERVICOS_ROTINA)
  servico: ServicoConsulta;

  @ApiProperty()
  @IsBoolean()
  ativo: boolean;

  @ApiProperty({ example: 7, description: 'De quantos em quantos dias consulta cada veículo' })
  @IsInt() @Min(1) @Max(90)
  intervaloDias: number;

  @ApiPropertyOptional({ example: 100, description: 'Margem sobre o custo, em %' })
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1000)
  margemPerc?: number;
}

export class SalvarServicosClienteDto {
  @ApiProperty({ type: [ServicoConfigDto] })
  @IsArray() @ArrayMaxSize(SERVICOS_ROTINA.length) @ValidateNested({ each: true }) @Type(() => ServicoConfigDto)
  servicos: ServicoConfigDto[];

  @ApiPropertyOptional({ example: 20 })
  @IsOptional() @IsInt() @Min(0) @Max(10000)
  franquiaAvulsasMes?: number;

  @ApiPropertyOptional({ example: 100, description: 'Margem da consulta avulsa extra, em %' })
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1000)
  margemAvulsaPerc?: number;

  @ApiPropertyOptional({ example: 15, nullable: true, description: 'Preço fixo da avulsa extra; null usa custo + margem' })
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(10000)
  precoAvulsaExtra?: number | null;
}

export class AjusteCobrancaDto {
  @ApiPropertyOptional({ description: 'Não repassar esta consulta ao cliente' })
  @IsOptional() @IsBoolean()
  naoCobrarCliente?: boolean;

  @ApiPropertyOptional({ description: 'Marcar para pedir estorno ao fornecedor' })
  @IsOptional() @IsBoolean()
  contestada?: boolean;

  @ApiPropertyOptional({ example: 'Consulta repetida pelo cliente no mesmo dia' })
  @IsOptional() @IsString() @Length(0, 300)
  motivo?: string;
}
