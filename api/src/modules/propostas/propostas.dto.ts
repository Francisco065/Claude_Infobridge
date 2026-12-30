import {
  IsNumber, IsInt, Min, Max, IsArray, ValidateNested, IsString, IsNotEmpty, Length,
  IsOptional, IsIn, IsUUID, IsEmail, Matches, ArrayMaxSize, ArrayMinSize,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  STATUS_PROPOSTA, StatusProposta, TIPOS_ITEM_PROPOSTA, TipoItemProposta,
} from '../../database/entities/proposta-comercial.entity';

/** Texto opcional: string vazia vira null. */
const vazioParaNull = () => Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? null : value));

export class ItemPropostaDto {
  @ApiProperty({ example: 'Plataforma Infobridge (painel de gestão + app do motorista), por veículo' })
  @IsString() @IsNotEmpty() @Length(1, 300)
  descricao: string;

  @ApiProperty({ enum: TIPOS_ITEM_PROPOSTA })
  @IsIn(TIPOS_ITEM_PROPOSTA as unknown as string[])
  tipo: TipoItemProposta;

  @ApiProperty({ example: 20 })
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(1000000)
  quantidade: number;

  @ApiProperty({ example: 89.9 })
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(10000000)
  valorUnitario: number;

  @ApiProperty({ example: 0, description: 'Desconto em % sobre o item' })
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100)
  descontoPerc: number;
}

export class CriarPropostaDto {
  @ApiPropertyOptional({ description: 'Empresa já cadastrada (deixe vazio para prospect)' })
  @IsOptional() @vazioParaNull() @IsUUID()
  empresaId?: string | null;

  @ApiProperty({ example: 'Transportadora Exemplo Ltda' })
  @IsString() @IsNotEmpty() @Length(1, 200)
  clienteNome: string;

  @ApiPropertyOptional({ example: '12345678000190' })
  @IsOptional() @vazioParaNull()
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/\D/g, '') || null : value))
  @Matches(/^\d{14}$/, { message: 'CNPJ deve ter 14 dígitos' })
  clienteCnpj?: string | null;

  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @IsString() @Length(1, 200)
  clienteContato?: string | null;

  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @IsEmail({}, { message: 'E-mail do cliente inválido' }) @Length(1, 200)
  clienteEmail?: string | null;

  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @IsString() @Length(1, 30)
  clienteTelefone?: string | null;

  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @IsString() @Length(1, 120)
  clienteCidade?: string | null;

  @ApiPropertyOptional() @IsOptional() @vazioParaNull()
  @Transform(({ value }) => (typeof value === 'string' ? value.toUpperCase() : value))
  @Matches(/^[A-Z]{2}$/, { message: 'UF deve ter 2 letras' })
  clienteUf?: string | null;

  @ApiProperty({ example: 20 })
  @IsInt() @Min(1) @Max(100000)
  quantidadeVeiculos: number;

  @ApiProperty({ type: [ItemPropostaDto] })
  @IsArray() @ArrayMinSize(1, { message: 'Inclua pelo menos um item' }) @ArrayMaxSize(30)
  @ValidateNested({ each: true }) @Type(() => ItemPropostaDto)
  itens: ItemPropostaDto[];

  @ApiProperty({ example: 15 })
  @IsInt() @Min(1) @Max(365)
  validadeDias: number;

  @ApiPropertyOptional({ enum: ['completa', 'multas'], default: 'completa' })
  @IsOptional() @IsIn(['completa', 'multas'])
  modalidade?: 'completa' | 'multas';

  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @IsString() @Length(1, 1000)
  formaPagamento?: string | null;

  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @IsString() @Length(1, 1000)
  prazoImplantacao?: string | null;

  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @IsString() @Length(1, 4000)
  observacoes?: string | null;

  @ApiPropertyOptional({ description: 'Quem emite (vazio na criação = usuário logado)' })
  @IsOptional() @vazioParaNull() @IsString() @Length(1, 200)
  emitidoPor?: string | null;

  @ApiPropertyOptional({ description: 'Quem assina pela Infobridge (vazio = quem emitiu)' })
  @IsOptional() @vazioParaNull() @IsString() @Length(1, 200)
  assinaInfobridgeNome?: string | null;

  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @IsString() @Length(1, 120)
  assinaInfobridgeCargo?: string | null;

  @ApiPropertyOptional({ description: 'Quem assina pelo cliente (vazio = linha em branco)' })
  @IsOptional() @vazioParaNull() @IsString() @Length(1, 200)
  assinaClienteNome?: string | null;

  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @IsString() @Length(1, 120)
  assinaClienteCargo?: string | null;
}

export class AtualizarPropostaDto extends PartialType(CriarPropostaDto) {
  @ApiPropertyOptional({ enum: STATUS_PROPOSTA })
  @IsOptional() @IsIn(STATUS_PROPOSTA as unknown as string[])
  status?: StatusProposta;
}
