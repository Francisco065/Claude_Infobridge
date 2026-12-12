import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString, IsUUID, Matches, Length, IsIn, IsOptional, IsNumber, Min, Max, IsBoolean, MaxLength,
  IsArray, ArrayMinSize, ArrayMaxSize,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { IsCpf } from '../../common/validators/cpf.validator';

const soDigitos = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.replace(/\D/g, '') : value;
const aparar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

// ── Motorista ─────────────────────────────────────────────────

export class LoginMotoristaDto {
  @ApiProperty({ example: '52998224725' })
  @Transform(soDigitos)
  @IsCpf()
  cpf: string;

  @ApiProperty({ example: '4821', description: '4 a 6 números' })
  @Matches(/^\d{4,6}$/, { message: 'O PIN tem de 4 a 6 números' })
  pin: string;
}

export class AtivarConviteDto extends LoginMotoristaDto {
  @ApiProperty({ description: 'Token do link do convite (?convite=...)' })
  @IsString()
  @Length(20, 100)
  @Matches(/^[A-Za-z0-9_-]+$/)
  convite: string;
}

export class JustificarEventoDto {
  @ApiProperty({ maxLength: 200 })
  @Transform(aparar)
  @IsString()
  @Length(2, 200, { message: 'A explicação tem de 2 a 200 caracteres' })
  texto: string;
}

export class MesQueryDto {
  @ApiPropertyOptional({ example: '2026-12' })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  mes?: string;
}

// ── Gestor ────────────────────────────────────────────────────

export class ConvidarMotoristaDto {
  @ApiProperty()
  @IsUUID()
  motoristaId: string;
}

export class ResponderJustificativaDto {
  @ApiProperty({ enum: ['aceita', 'recusada'] })
  @IsIn(['aceita', 'recusada'])
  status: 'aceita' | 'recusada';

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @Transform(aparar)
  @IsString()
  @MaxLength(300)
  resposta?: string;
}

export class FiltroJustificativasDto {
  @ApiPropertyOptional({ enum: ['pendente', 'aceita', 'recusada', 'todas'] })
  @IsOptional()
  @IsIn(['pendente', 'aceita', 'recusada', 'todas'])
  status?: 'pendente' | 'aceita' | 'recusada' | 'todas';
}

export class DefinirMetaDto {
  @ApiProperty()
  @IsUUID()
  motoristaId: string;

  @ApiProperty({ example: '2026-12' })
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  mes: string;

  @ApiProperty({ example: 75, minimum: 1, maximum: 100 })
  @IsNumber()
  @Min(1)
  @Max(100)
  alvo: number;
}

export class ConfigAppDto {
  @ApiProperty({ description: 'No ranking do app, mostrar só "Você" e as posições' })
  @IsBoolean()
  esconderNomes: boolean;
}

// ── Grupos de meta e bônus ────────────────────────────────────

export class RegraGrupoMetaDto {
  @ApiProperty({ example: 8000, description: 'Km no mês para liberar o bônus (0 = sem piso)' })
  @IsNumber()
  @Min(0)
  @Max(100000)
  kmMinimo: number;

  @ApiProperty({ example: 85, description: 'Nota que dá 100% do bônus' })
  @IsNumber()
  @Min(1)
  @Max(100)
  notaAlvo: number;

  @ApiPropertyOptional({ example: 70, nullable: true, description: 'Abaixo do alvo, proporcional a partir desta nota. Vazio = tudo ou nada' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  notaMinima?: number | null;

  @ApiPropertyOptional({ example: 50, description: '% do bônus pago na nota mínima' })
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(99)
  percentualMinimo?: number;

  @ApiProperty({ example: 300, description: 'Bônus individual em R$ ao bater 100%' })
  @IsNumber()
  @Min(0)
  @Max(100000)
  valorBonus: number;
}

export class CriarGrupoMetaDto extends RegraGrupoMetaDto {
  @ApiProperty({ example: 'Rodotrem', maxLength: 80 })
  @Transform(aparar)
  @IsString()
  @Length(1, 80)
  nome: string;
}

export class EditarGrupoMetaDto extends RegraGrupoMetaDto {
  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @Transform(aparar)
  @IsString()
  @Length(1, 80)
  nome?: string;
}

export class MembrosGrupoMetaDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @IsUUID('all', { each: true })
  motoristaIds: string[];

  @ApiPropertyOptional({ nullable: true, description: 'Grupo de destino. Vazio = tirar do grupo' })
  @IsOptional()
  @IsUUID()
  grupoId?: string | null;
}

export class FecharMesDto {
  @ApiProperty({ example: '2026-11' })
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  mes: string;
}
