import {
  IsString, IsNotEmpty, Length, IsOptional, IsIn, IsUUID, IsEmail, IsBoolean, IsInt, Min, Max,
  IsNumber, IsArray, ArrayMaxSize, ValidateNested, IsDateString, Matches,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  ETAPAS_CRM, EtapaCrm, FASES_POS_VENDA, FasePosVenda, SAUDES_CLIENTE, SaudeCliente,
  PRIORIDADES_CRM, TIPOS_ATIVIDADE, TipoAtividade, CLASSES_WHATSAPP, ClasseWhatsapp,
} from '../../database/entities/crm.entity';

/** Texto opcional: string vazia vira null. */
const vazioParaNull = () => Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? null : value));
const txt = (max: number) => [IsOptional(), vazioParaNull(), IsString(), Length(0, max)];
function Texto(max: number): PropertyDecorator {
  return (target, key) => { for (const d of txt(max)) d(target, key); ApiPropertyOptional()(target, key); };
}

export class FiltroContasDto {
  @IsOptional() @IsIn(ETAPAS_CRM as unknown as string[]) etapa?: EtapaCrm;
  @IsOptional() @IsIn(PRIORIDADES_CRM as unknown as string[]) prioridade?: string;
  @IsOptional() @IsString() @Length(0, 120) busca?: string;
  /** "sim" = só não abordar; "nao" = esconde; vazio = todas. */
  @IsOptional() @IsIn(['sim', 'nao']) naoAbordar?: 'sim' | 'nao';
  @IsOptional() @IsIn(['sim']) insignia?: 'sim';
  @IsOptional() @IsIn(['sim']) comWhatsapp?: 'sim';
  @IsOptional() @IsIn(['prioridade', 'nome', 'recentes', 'proxima_acao']) ordem?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10000) pagina?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500) porPagina?: number;
}

export class CriarContaDto {
  @ApiProperty() @IsString() @IsNotEmpty() @Length(1, 200) nome: string;
  @Texto(300) razaoSocial?: string | null;
  @ApiPropertyOptional() @IsOptional() @vazioParaNull()
  @Transform(({ value }) => (typeof value === 'string' ? value.replace(/\D/g, '') || null : value))
  @Matches(/^\d{14}$/, { message: 'CNPJ deve ter 14 dígitos' })
  cnpj?: string | null;
  @Texto(150) tipo?: string | null;
  @Texto(250) segmento?: string | null;
  @Texto(300) endereco?: string | null;
  @Texto(120) bairro?: string | null;
  @Texto(120) cidade?: string | null;
  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @Matches(/^[A-Za-z]{2}$/) uf?: string | null;
  @Texto(300) telefones?: string | null;
  @Texto(60) whatsapp?: string | null;
  @Texto(250) email?: string | null;
  @Texto(250) site?: string | null;
  @Texto(400) redes?: string | null;
  @Texto(400) porte?: string | null;
  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @IsIn(PRIORIDADES_CRM as unknown as string[]) prioridade?: string | null;
  @Texto(5000) alertas?: string | null;
  @Texto(10000) notas?: string | null;
  @Texto(120) origem?: string | null;
  @Texto(5000) relacaoInsignia?: string | null;
  @Texto(4000) mensagemWhatsapp?: string | null;
  @Texto(300) assuntoEmail?: string | null;
  @Texto(10000) mensagemEmail?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsIn(ETAPAS_CRM as unknown as string[]) etapa?: EtapaCrm;
  @ApiPropertyOptional() @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100000000) valorMensalEstimado?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(100000) frotaEstimada?: number | null;
  @Texto(200) responsavel?: string | null;
}

export class AtualizarContaDto extends PartialType(CriarContaDto) {
  @Texto(2000) motivoPerda?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() naoAbordar?: boolean;
  @Texto(2000) naoAbordarMotivo?: string | null;
  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @IsUUID() empresaId?: string | null;
  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @IsUUID() propostaId?: string | null;
  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @IsDateString() pilotoInicio?: string | null;
  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @IsDateString() pilotoFim?: string | null;
  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @IsDateString() clienteDesde?: string | null;
  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @IsIn(FASES_POS_VENDA as unknown as string[]) posVendaFase?: FasePosVenda | null;
  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @IsIn(SAUDES_CLIENTE as unknown as string[]) saude?: SaudeCliente | null;
  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @IsDateString() renovacaoEm?: string | null;
  /** Sem follow-up automático nesta mudança de etapa. */
  @ApiPropertyOptional() @IsOptional() @IsBoolean() semFollowUp?: boolean;
}

export class ContatoDto {
  @ApiProperty() @IsString() @IsNotEmpty() @Length(1, 200) nome: string;
  @Texto(120) cargo?: string | null;
  @Texto(40) telefone?: string | null;
  @Texto(40) whatsapp?: string | null;
  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @IsEmail({}, { message: 'E-mail inválido' }) @Length(1, 200) email?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() principal?: boolean;
  @Texto(2000) observacoes?: string | null;
}

export class AtividadeDto {
  @ApiProperty({ enum: TIPOS_ATIVIDADE }) @IsIn(TIPOS_ATIVIDADE as unknown as string[]) tipo: TipoAtividade;
  @ApiProperty() @IsString() @IsNotEmpty() @Length(1, 300) titulo: string;
  @Texto(10000) descricao?: string | null;
  /** Follow-up: data e hora previstas. */
  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @IsDateString() previstaPara?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() concluida?: boolean;
}

export class AtualizarAtividadeDto {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() concluida?: boolean;
  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @IsDateString() previstaPara?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @IsNotEmpty() @Length(1, 300) titulo?: string;
  @Texto(10000) descricao?: string | null;
}

/** Mensagem que o Francisco mandou pelo próprio WhatsApp (link wa.me). */
export class WhatsappManualDto {
  @Texto(4000) texto?: string | null;
  @Texto(60) numero?: string | null;
}

export class LinhaImportacaoDto {
  @IsString() @IsNotEmpty() @Length(1, 200) nome: string;
  @Texto(300) razaoSocial?: string | null;
  /** CNPJ como veio (pode ter texto junto); a API extrai os 14 dígitos. */
  @Texto(300) cnpj?: string | null;
  @Texto(150) tipo?: string | null;
  @Texto(250) segmento?: string | null;
  @Texto(300) endereco?: string | null;
  @Texto(120) bairro?: string | null;
  @Texto(300) telefones?: string | null;
  @Texto(60) whatsapp?: string | null;
  @Texto(250) email?: string | null;
  @Texto(250) site?: string | null;
  @Texto(400) redes?: string | null;
  @Texto(400) porte?: string | null;
  @IsOptional() @vazioParaNull() @IsIn(PRIORIDADES_CRM as unknown as string[]) prioridade?: string | null;
  @Texto(5000) alertas?: string | null;
  @Texto(10000) notas?: string | null;
  @Texto(2000) fontes?: string | null;
  @Texto(2000) jaLevantado?: string | null;
  @Texto(2000) relacaoInsignia?: string | null;
  @Texto(4000) mensagemWhatsapp?: string | null;
  @Texto(300) assuntoEmail?: string | null;
  @Texto(10000) mensagemEmail?: string | null;
}

export class ImportarDto {
  @ApiProperty({ example: 'Lista fria Uberlândia (dez/2026)' })
  @IsString() @IsNotEmpty() @Length(1, 120) origem: string;

  @Texto(120) cidade?: string | null;
  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @Matches(/^[A-Za-z]{2}$/) uf?: string | null;

  @ApiProperty({ type: [LinhaImportacaoDto] })
  @IsArray() @ArrayMaxSize(300) @ValidateNested({ each: true }) @Type(() => LinhaImportacaoDto)
  linhas: LinhaImportacaoDto[];
}

export const CANAIS = ['whatsapp', 'instagram'] as const;
export type Canal = typeof CANAIS[number];

export class EnviarWhatsappDto {
  /** WhatsApp: número com DDI. Instagram: id da pessoa no Instagram. */
  @ApiProperty() @IsString() @Matches(/^\d{6,20}$/) telefone: string;
  @ApiPropertyOptional({ enum: CANAIS }) @IsOptional() @IsIn(CANAIS as unknown as string[]) canal?: Canal;
  @ApiProperty() @IsString() @IsNotEmpty() @Length(1, 4000) texto: string;
}

export class AtualizarMensagemDto {
  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @IsIn(CLASSES_WHATSAPP as unknown as string[]) classificacao?: ClasseWhatsapp | null;
}

export class VincularConversaDto {
  @ApiProperty() @IsString() @Matches(/^\d{6,20}$/) telefone: string;
  @ApiPropertyOptional({ enum: CANAIS }) @IsOptional() @IsIn(CANAIS as unknown as string[]) canal?: Canal;
  @ApiProperty() @IsUUID() contaId: string;
}

export class ConfigWhatsappDto {
  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @Matches(/^\d{5,30}$/, { message: 'App ID tem só números' }) appId?: string | null;
  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @Matches(/^\d{5,30}$/, { message: 'ID da configuração tem só números' }) configId?: string | null;
  /** Chave secreta do app (só gravação; nunca volta na resposta). */
  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @Matches(/^[A-Za-z0-9]{16,64}$/, { message: 'Chave secreta inválida' }) appSecret?: string | null;
}

export class ConectarWhatsappDto {
  @ApiProperty() @IsString() @IsNotEmpty() @Length(10, 2000) codigo: string;
  @ApiProperty() @Matches(/^\d{5,30}$/) wabaId: string;
  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @Matches(/^\d{5,30}$/) phoneNumberId?: string | null;
}

export class EnvioWhatsappDto {
  @ApiProperty() @IsBoolean() ativo: boolean;
}

export class PrecosWhatsappDto {
  @IsOptional() @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(100) service?: number | null;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(100) utility?: number | null;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(100) marketing?: number | null;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(100) authentication?: number | null;
}

export class CustosConfigDto {
  @ApiPropertyOptional() @IsOptional() @ValidateNested() @Type(() => PrecosWhatsappDto) precos?: PrecosWhatsappDto;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(1000000) franquiaServico?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(10000000) limiteMensal?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsIn(['avisar', 'pausar']) acaoLimite?: 'avisar' | 'pausar';
}

export class ConfigInstagramDto {
  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @Matches(/^\d{5,30}$/, { message: 'O ID do app do Instagram tem só números' }) appId?: string | null;
  /** Chave secreta do app do Instagram (só gravação; nunca volta na resposta). */
  @ApiPropertyOptional() @IsOptional() @vazioParaNull() @Matches(/^[A-Za-z0-9]{16,64}$/, { message: 'Chave secreta do Instagram inválida' }) appSecret?: string | null;
}

/** Endereço de volta do login do Instagram: só a própria tela do CRM. */
const RE_RETORNO_IG = /^https:\/\/[a-z0-9.-]+(:\d+)?\/crm\/instagram$|^http:\/\/localhost(:\d+)?\/crm\/instagram$/;

export class AutorizarInstagramDto {
  @ApiProperty() @IsString() @Matches(RE_RETORNO_IG, { message: 'Endereço de volta inválido' }) redirectUri: string;
  @ApiProperty() @IsString() @Matches(/^[A-Za-z0-9_-]{16,80}$/) estado: string;
}

export class ConectarInstagramDto {
  @ApiProperty() @IsString() @IsNotEmpty() @Length(10, 2000) codigo: string;
  @ApiProperty() @IsString() @Matches(RE_RETORNO_IG, { message: 'Endereço de volta inválido' }) redirectUri: string;
}

export class ConectarManualDto {
  @ApiProperty() @IsString() @Matches(/^\d{5,30}$/, { message: 'O ID da conta do WhatsApp tem só números' }) wabaId: string;
  @ApiProperty() @IsString() @Matches(/^\d{5,30}$/, { message: 'O ID do número tem só números' }) phoneNumberId: string;
  /** Token copiado do painel da Meta (só gravação; nunca volta na resposta). */
  @ApiProperty() @IsString() @Matches(/^[A-Za-z0-9_-]{20,1000}$/, { message: 'Token inválido' }) token: string;
}

export class CriarModeloDto {
  @ApiProperty() @IsString() @Matches(/^[a-z0-9_]{1,512}$/, { message: 'Nome do modelo: só letras minúsculas, números e _' }) nome: string;
  @ApiProperty() @IsIn(['UTILITY', 'MARKETING']) categoria: 'UTILITY' | 'MARKETING';
  @ApiProperty() @IsString() @IsNotEmpty() @Length(1, 1024) corpo: string;
  @ApiPropertyOptional() @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @Length(1, 200, { each: true }) exemplos?: string[];
}
