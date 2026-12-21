// ============================================================
// contrato-cliente.entity.ts — Contrato comercial de uma empresa
// (cliente) com a Infobridge: modelo, equipamento, mensalidade e
// fidelidade. Base da tela de Margem. Dado interno da Infobridge.
// ============================================================
import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
  ManyToOne, JoinColumn, Index,
} from 'typeorm';
import { Empresa } from './empresa.entity';
import { numero }  from './margem-config.entity';

/**
 * comodato      → a Infobridge compra o aparelho e ele continua dela.
 * venda         → o cliente compra o aparelho (preço de venda abate o custo).
 * so_plataforma → o cliente já tem o aparelho; a Infobridge cobra só a plataforma.
 */
export const AQUISICOES = ['compra', 'aluguel'] as const;
export type AquisicaoEquipamento = typeof AQUISICOES[number];

export const MODELOS_CONTRATO = ['comodato', 'venda', 'so_plataforma'] as const;
export type ModeloContrato = typeof MODELOS_CONTRATO[number];

@Entity('contratos_cliente')
@Index(['tenantId', 'empresaId'])
export class ContratoCliente {

  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  @Column({ name: 'empresa_id', type: 'uuid' })
  empresaId: string;

  @ManyToOne(() => Empresa, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'empresa_id' })
  empresa: Empresa;

  @Column({ type: 'varchar', length: 20, default: 'comodato' })
  modelo: ModeloContrato;

  /** Código do equipamento na config de margem (ex.: RST-PLUS). */
  @Column({ name: 'equipamento_codigo', type: 'varchar', length: 40, nullable: true })
  equipamentoCodigo: string | null;

  /** Só no comodato: como a Infobridge tem o aparelho. compra = paga o preço
   *  no começo; aluguel = paga o aluguel mensal do fornecedor (valor vem do
   *  cadastro de equipamentos, para acompanhar o preço quando ele mudar). */
  @Column({ type: 'varchar', length: 10, default: 'compra' })
  aquisicao: AquisicaoEquipamento;

  /** Custo do aparelho para a Infobridge neste contrato (foto do preço na assinatura). */
  @Column({ name: 'custo_equipamento', type: 'numeric', precision: 10, scale: 2, default: 0, transformer: numero })
  custoEquipamento: number;

  /** Só no modelo venda: quanto o cliente paga pelo aparelho. */
  @Column({ name: 'preco_venda_equipamento', type: 'numeric', precision: 10, scale: 2, default: 0, transformer: numero })
  precoVendaEquipamento: number;

  @Column({ name: 'quantidade_veiculos', type: 'int', default: 1 })
  quantidadeVeiculos: number;

  /** Mensalidade por veículo. */
  @Column({ type: 'numeric', precision: 10, scale: 2, default: 0, transformer: numero })
  mensalidade: number;

  @Column({ name: 'fidelidade_meses', type: 'int', default: 12 })
  fidelidadeMeses: number;

  /** Taxa de adesão/instalação cobrada do cliente, por veículo. */
  @Column({ name: 'taxa_adesao', type: 'numeric', precision: 10, scale: 2, default: 0, transformer: numero })
  taxaAdesao: number;

  /** Custo da instalação pago ao instalador, por veículo. */
  @Column({ name: 'custo_instalacao', type: 'numeric', precision: 10, scale: 2, default: 0, transformer: numero })
  custoInstalacao: number;

  @Column({ type: 'date', nullable: true })
  inicio: string | null;

  @Column({ type: 'text', nullable: true })
  observacao: string | null;

  @Column({ default: true })
  ativo: boolean;

  @CreateDateColumn({ name: 'criado_em', type: 'timestamptz' })
  criadoEm: Date;

  @UpdateDateColumn({ name: 'atualizado_em', type: 'timestamptz' })
  atualizadoEm: Date;
}
