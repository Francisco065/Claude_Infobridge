import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString, IsUUID, Matches, Length, IsIn, IsOptional, IsNumber, Min, Max, IsBoolean, MaxLength,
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
