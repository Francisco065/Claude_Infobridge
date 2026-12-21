import {
  IsNumber, IsInt, Min, Max, IsArray, ValidateNested, IsString, IsNotEmpty, Length,
  IsOptional, IsIn, IsUUID, IsBoolean, Matches, ArrayMaxSize,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional, PartialType, OmitType } from '@nestjs/swagger';
import { MODELOS_CONTRATO, ModeloContrato, AQUISICOES, AquisicaoEquipamento } from '../../database/entities/contrato-cliente.entity';

export class FaixaPlataformaDto {
  @ApiProperty({ example: 500, description: 'Até quantas unidades vale este preço' })
  @IsInt() @Min(1)
  ate: number;

  @ApiProperty({ example: 6 })
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  valor: number;
}

export class CustoItemDto {
  @ApiProperty({ example: 'Servidor da API' })
  @IsString() @IsNotEmpty() @Length(1, 80)
  nome: string;

  @ApiProperty({ example: 120 })
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  valor: number;
}

export class EquipamentoDto {
  @ApiProperty({ example: 'RST-PLUS' })
  @IsString() @IsNotEmpty() @Length(1, 40)
  codigo: string;

  @ApiProperty({ example: 'RST-PLUS 4G' })
  @IsString() @IsNotEmpty() @Length(1, 120)
  nome: string;

  @ApiPropertyOptional({ example: 'Multiportal' })
  @IsOptional() @IsString() @Length(0, 80)
  fornecedor?: string | null;

  @ApiPropertyOptional({ example: 559, description: 'Preço de compra. Vazio = sem preço de compra (só alugado, por exemplo).' })
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  preco?: number | null;

  @ApiPropertyOptional({ example: 25, description: 'Aluguel em comodato com o fornecedor, por aparelho/mês. Vazio = ainda sem valor.' })
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  aluguelMensal?: number | null;
}

export class SalvarConfigMargemDto {
  @ApiProperty({ type: [CustoItemDto], description: 'Custos por veículo/mês (chip etc.)' })
  @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => CustoItemDto)
  custosVariaveis: CustoItemDto[];

  @ApiProperty({ type: [FaixaPlataformaDto] })
  @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => FaixaPlataformaDto)
  plataformaFaixas: FaixaPlataformaDto[];

  @ApiProperty({ example: 60 })
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  plataformaMinimo: number;

  @ApiProperty({ type: [CustoItemDto], description: 'Custos por mês (servidores, pessoal etc.), rateados pela frota' })
  @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => CustoItemDto)
  custosFixos: CustoItemDto[];

  @ApiProperty({ type: [EquipamentoDto] })
  @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => EquipamentoDto)
  equipamentos: EquipamentoDto[];

  @ApiProperty({ example: 150 })
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  custoInstalacao: number;

  @ApiProperty({ example: 6, description: '% de impostos sobre a mensalidade' })
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(99)
  impostosPerc: number;

  @ApiProperty({ example: 12 })
  @IsInt() @Min(1) @Max(120)
  metaPaybackMeses: number;
}

export class CriarContratoDto {
  @ApiProperty()
  @IsUUID()
  empresaId: string;

  @ApiProperty({ enum: MODELOS_CONTRATO })
  @IsIn(MODELOS_CONTRATO as unknown as string[])
  modelo: ModeloContrato;

  @ApiPropertyOptional({ enum: AQUISICOES, description: 'Só no comodato: compra ou aluguel do aparelho' })
  @IsOptional() @IsIn(AQUISICOES as unknown as string[])
  aquisicao?: AquisicaoEquipamento;

  @ApiPropertyOptional({ example: 'RST-PLUS' })
  @IsOptional() @IsString() @Length(1, 40)
  equipamentoCodigo?: string | null;

  @ApiProperty({ example: 559 })
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  custoEquipamento: number;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  precoVendaEquipamento?: number;

  @ApiProperty({ example: 20 })
  @IsInt() @Min(1) @Max(100000)
  quantidadeVeiculos: number;

  @ApiProperty({ example: 119 })
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  mensalidade: number;

  @ApiProperty({ example: 36 })
  @IsInt() @Min(1) @Max(120)
  fidelidadeMeses: number;

  @ApiPropertyOptional({ example: 150 })
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  taxaAdesao?: number;

  @ApiPropertyOptional({ example: 150 })
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
  custoInstalacao?: number;

  @ApiPropertyOptional({ example: '2027-01-01' })
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Início deve ser AAAA-MM-DD' })
  inicio?: string | null;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @Length(0, 1000)
  observacao?: string | null;
}

export class AtualizarContratoDto extends PartialType(OmitType(CriarContratoDto, ['empresaId'] as const)) {
  @ApiPropertyOptional()
  @IsOptional() @IsBoolean()
  ativo?: boolean;
}
