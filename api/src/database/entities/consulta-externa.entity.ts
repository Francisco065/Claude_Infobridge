// ============================================================
// consulta-externa.entity.ts — Consultas a fornecedores externos
// (Direct Data hoje; Serpro/e-Frotas depois) e o que elas trouxeram.
//
//   ServicoConsultaCliente  quais serviços cada empresa (cliente) tem ligados
//                           e de quantos em quantos dias a rotina consulta.
//   ConsultaRegistro        uma linha por consulta feita (rotina ou avulsa):
//                           quem pediu, para quê, quando, o que custou e
//                           como terminou. É o registro de repasse; NÃO guarda
//                           o resultado bruto da consulta.
//   Multa                   infrações normalizadas da frota, vindas da rotina.
//                           Uma linha por auto de infração e fonte.
//
// As tabelas são criadas pelo synchronize da API. O worker só lê/grava nelas
// e, se ainda não existirem, pula a rotina de multas.
// ============================================================
import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index,
} from 'typeorm';
import { numero } from './margem-config.entity';

/** Serviços da Direct Data que o sistema sabe chamar. */
export enum ServicoConsulta {
  MULTAS_RADAR      = 'multas_radar',      // Serpro Radar, por placa (R$ 0,36)
  PRF_INFRACOES     = 'prf_infracoes',     // PRF, placa + RENAVAM (R$ 0,36)
  RENAINF           = 'renainf',           // RENAINF, por placa (R$ 2,10)
  ESTADUAL          = 'estadual',          // Detran do estado, por placa (R$ 1,90)
  CNH_COMPLETA      = 'cnh_completa',      // CNH completa, por CPF (R$ 4,85)
  CNH_PLUS          = 'cnh_plus',          // CNH plus, por CPF (R$ 1,45)
  ANTT_REGULARIDADE = 'antt_regularidade', // ANTT, por CPF/CNPJ/RNTRC (R$ 0,36)
  GRAVAME           = 'gravame',           // R$ 1,80
  RENAJUD           = 'renajud',           // R$ 1,90
  ROUBO_FURTO       = 'roubo_furto',       // R$ 1,45
}

/** Serviços que entram na rotina de multas da frota (os demais só avulsos). */
export const SERVICOS_ROTINA: ServicoConsulta[] = [
  ServicoConsulta.MULTAS_RADAR,
  ServicoConsulta.PRF_INFRACOES,
  ServicoConsulta.RENAINF,
  ServicoConsulta.ESTADUAL,
];

/** Configuração de um serviço dentro de uma empresa. */
export interface ServicoConfig {
  servico: ServicoConsulta;
  ativo: boolean;
  /** De quantos em quantos dias a rotina consulta cada veículo (7 = semanal). */
  intervaloDias: number;
  /** Margem da Infobridge sobre o custo do serviço, em % (100 = cobra o dobro). */
  margemPerc?: number;
}

@Entity('servico_consulta_cliente')
@Index(['tenantId', 'empresaId'], { unique: true })
export class ServicoConsultaCliente {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  @Column({ name: 'empresa_id', type: 'uuid' })
  empresaId: string;

  /** Serviços da rotina de multas, cada um ligado/desligado e com intervalo. */
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  servicos: ServicoConfig[];

  /** Consultas avulsas incluídas por mês (franquia do contrato). */
  @Column({ name: 'franquia_avulsas_mes', type: 'int', default: 20 })
  franquiaAvulsasMes: number;

  /** Margem sobre o custo da consulta avulsa extra, em % (100 = cobra o dobro). */
  @Column({ name: 'margem_avulsa_perc', type: 'numeric', precision: 7, scale: 2, default: 100, transformer: numero })
  margemAvulsaPerc: number;

  /** Preço fixo da consulta avulsa extra (acima da franquia). Null = custo do
   *  pacote padrão com a margem acima. */
  @Column({ name: 'preco_avulsa_extra', type: 'numeric', precision: 10, scale: 2, nullable: true, transformer: numero })
  precoAvulsaExtra: number | null;

  @UpdateDateColumn({ name: 'atualizado_em', type: 'timestamptz' })
  atualizadoEm: Date;
}

@Entity('consulta_registro')
@Index(['tenantId', 'criadoEm'])
@Index(['tenantId', 'servico', 'chave'])
@Index(['codigoVerificacao'])
export class ConsultaRegistro {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  @Column({ name: 'empresa_id', type: 'uuid', nullable: true })
  empresaId: string | null;

  @Column({ length: 30, default: 'directdata' })
  fornecedor: string;

  @Column({ length: 40 })
  servico: string;

  /** 'rotina' (worker) ou 'avulsa' (pedida na tela). */
  @Column({ length: 10 })
  origem: string;

  /** Placa, CPF, CNPJ ou RNTRC consultado, só dígitos/letras. */
  @Column({ length: 20 })
  chave: string;

  @Column({ name: 'veiculo_id', type: 'uuid', nullable: true })
  veiculoId: string | null;

  /** Para que a consulta foi feita (ex.: "Rotina semanal de multas da frota"). */
  @Column({ type: 'text' })
  finalidade: string;

  /** Usuário que pediu a consulta avulsa (null na rotina). */
  @Column({ name: 'solicitado_por', type: 'uuid', nullable: true })
  solicitadoPor: string | null;

  /** Momento em que o cliente deu o "ciente" na consulta avulsa. */
  @Column({ name: 'ciente_em', type: 'timestamptz', nullable: true })
  cienteEm: Date | null;

  /** Status HTTP devolvido pela Direct Data (0 = não respondeu). */
  @Column({ name: 'status_http', type: 'int', default: 0 })
  statusHttp: number;

  /** ok | nao_encontrado | em_processamento | sem_saldo | erro | manutencao */
  @Column({ length: 20 })
  resultado: string;

  /** consultaUid devolvido pela Direct Data, para conferir com o extrato. */
  @Column({ name: 'consulta_uid', length: 80, nullable: true })
  consultaUid: string | null;

  /** Preço de tabela da consulta (a Direct Data cobra também não encontrado). */
  @Column({ type: 'numeric', precision: 10, scale: 2, default: 0, transformer: numero })
  custo: number;

  @Column({ type: 'text', nullable: true })
  mensagem: string | null;

  /** Agrupa os serviços de uma mesma consulta avulsa (um comprovante). */
  @Column({ name: 'pedido_id', type: 'uuid', nullable: true })
  pedidoId: string | null;

  /** Código impresso no comprovante; a página pública de verificação busca por ele. */
  @Column({ name: 'codigo_verificacao', length: 20, nullable: true })
  codigoVerificacao: string | null;

  /** Nome de quem pediu, guardado na hora (o comprovante e a verificação mostram). */
  @Column({ name: 'solicitante_nome', length: 200, nullable: true })
  solicitanteNome: string | null;

  /** Ajuste da análise de cobrança dupla: não repassar esta consulta ao cliente. */
  @Column({ name: 'nao_cobrar_cliente', default: false })
  naoCobrarCliente: boolean;

  /** Marcada para pedir estorno ao fornecedor (consultaUid vai na lista exportada). */
  @Column({ default: false })
  contestada: boolean;

  @Column({ name: 'ajuste_motivo', type: 'text', nullable: true })
  ajusteMotivo: string | null;

  @Column({ name: 'ajustado_por', type: 'uuid', nullable: true })
  ajustadoPor: string | null;

  @Column({ name: 'ajustado_em', type: 'timestamptz', nullable: true })
  ajustadoEm: Date | null;

  @CreateDateColumn({ name: 'criado_em', type: 'timestamptz' })
  criadoEm: Date;
}

@Entity('multas')
@Index(['tenantId', 'fonte', 'numeroAuto'], { unique: true })
@Index(['tenantId', 'veiculoId'])
export class Multa {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  @Column({ name: 'empresa_id', type: 'uuid', nullable: true })
  empresaId: string | null;

  @Column({ name: 'veiculo_id', type: 'uuid', nullable: true })
  veiculoId: string | null;

  @Column({ length: 10 })
  placa: string;

  /** Serviço que trouxe a infração (multas_radar, prf_infracoes, renainf...). */
  @Column({ length: 40 })
  fonte: string;

  @Column({ name: 'numero_auto', length: 40 })
  numeroAuto: string;

  @Column({ name: 'orgao_autuador', length: 200, nullable: true })
  orgaoAutuador: string | null;

  @Column({ name: 'codigo_infracao', length: 20, nullable: true })
  codigoInfracao: string | null;

  @Column({ type: 'text', nullable: true })
  descricao: string | null;

  /** Data/hora da infração como veio da fonte (texto; formatos variam). */
  @Column({ name: 'data_infracao', length: 40, nullable: true })
  dataInfracao: string | null;

  @Column({ type: 'text', nullable: true })
  local: string | null;

  @Column({ length: 120, nullable: true })
  municipio: string | null;

  @Column({ length: 2, nullable: true })
  uf: string | null;

  @Column({ type: 'int', nullable: true })
  pontos: number | null;

  @Column({ length: 30, nullable: true })
  gravidade: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true, transformer: numero })
  valor: number | null;

  @Column({ length: 80, nullable: true })
  situacao: string | null;

  @Column({ name: 'limite_defesa', length: 20, nullable: true })
  limiteDefesa: string | null;

  @Column({ name: 'limite_recurso', length: 20, nullable: true })
  limiteRecurso: string | null;

  @CreateDateColumn({ name: 'primeira_vez_em', type: 'timestamptz' })
  primeiraVezEm: Date;

  @Column({ name: 'visto_em', type: 'timestamptz', default: () => 'NOW()' })
  vistoEm: Date;

  @UpdateDateColumn({ name: 'atualizado_em', type: 'timestamptz' })
  atualizadoEm: Date;
}
