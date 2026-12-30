// ============================================================
// proposta-comercial.entity.ts — Proposta comercial emitida pela
// Infobridge para um cliente (cadastrado ou prospect). Os dados do
// cliente e os valores ficam gravados como estavam na emissão.
// Dado interno da Infobridge: só o admin interno lê e grava.
// ============================================================
import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
  ManyToOne, JoinColumn, Index,
} from 'typeorm';
import { Empresa } from './empresa.entity';

/** numeric do Postgres chega como string; converte para number. */
const numeroDecimal = {
  to:   (v: number | null | undefined) => v,
  from: (v: string | null) => (v == null ? null : Number(v)),
};

export const STATUS_PROPOSTA = ['emitida', 'aceita', 'recusada', 'cancelada'] as const;
export type StatusProposta = typeof STATUS_PROPOSTA[number];

export const TIPOS_ITEM_PROPOSTA = ['mensal', 'unico'] as const;
export type TipoItemProposta = typeof TIPOS_ITEM_PROPOSTA[number];

/** Linha de investimento da proposta. Valor unitário já negociado, desconto em %. */
export interface ItemProposta {
  descricao: string;
  tipo: TipoItemProposta;
  quantidade: number;
  valorUnitario: number;
  descontoPerc: number;
}

@Entity('propostas_comerciais')
@Index(['tenantId', 'ano', 'numero'], { unique: true })
@Index(['tenantId', 'criadoEm'])
export class PropostaComercial {

  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  /** Ano da emissão + número sequencial no ano (ex.: 0001/2026). */
  @Column({ type: 'int' })
  ano: number;

  @Column({ type: 'int' })
  numero: number;

  /** Empresa já cadastrada (opcional). Prospect não tem. */
  @Column({ name: 'empresa_id', type: 'uuid', nullable: true })
  empresaId: string | null;

  @ManyToOne(() => Empresa, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'empresa_id' })
  empresa: Empresa | null;

  // ── Cliente (foto do momento da emissão) ───────────────────
  @Column({ name: 'cliente_nome', length: 200 })
  clienteNome: string;

  @Column({ name: 'cliente_cnpj', length: 14, nullable: true })
  clienteCnpj: string | null;

  @Column({ name: 'cliente_contato', length: 200, nullable: true })
  clienteContato: string | null;

  @Column({ name: 'cliente_email', length: 200, nullable: true })
  clienteEmail: string | null;

  @Column({ name: 'cliente_telefone', length: 30, nullable: true })
  clienteTelefone: string | null;

  @Column({ name: 'cliente_cidade', length: 120, nullable: true })
  clienteCidade: string | null;

  @Column({ name: 'cliente_uf', length: 2, nullable: true })
  clienteUf: string | null;

  // ── Escopo e valores ──────────────────────────────────────
  /** Tamanho da frota atendida (aparece no texto da proposta). */
  /** 'completa' = plataforma com rastreador; 'multas' = só consulta de multas. */
  @Column({ type: 'varchar', length: 20, default: 'completa' })
  modalidade: string;

  @Column({ name: 'quantidade_veiculos', type: 'int', default: 1 })
  quantidadeVeiculos: number;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  itens: ItemProposta[];

  /** Totais calculados na gravação (para a lista). */
  @Column({ name: 'total_mensal', type: 'numeric', precision: 12, scale: 2, default: 0, transformer: numeroDecimal })
  totalMensal: number;

  @Column({ name: 'total_unico', type: 'numeric', precision: 12, scale: 2, default: 0, transformer: numeroDecimal })
  totalUnico: number;

  // ── Condições ─────────────────────────────────────────────
  @Column({ name: 'validade_dias', type: 'int', default: 15 })
  validadeDias: number;

  @Column({ name: 'data_emissao', type: 'date' })
  dataEmissao: string;

  @Column({ name: 'forma_pagamento', type: 'text', nullable: true })
  formaPagamento: string | null;

  @Column({ name: 'prazo_implantacao', type: 'text', nullable: true })
  prazoImplantacao: string | null;

  @Column({ type: 'text', nullable: true })
  observacoes: string | null;

  @Column({ type: 'varchar', length: 20, default: 'emitida' })
  status: StatusProposta;

  /** Quem emitiu a proposta (padrão: o usuário logado; pode ser trocado). */
  @Column({ name: 'emitido_por', length: 200, nullable: true })
  emitidoPor: string | null;

  // ── Quem assina (nem sempre é quem emite ou o contato) ─────
  /** Vazio = assina quem emitiu. */
  @Column({ name: 'assina_infobridge_nome', length: 200, nullable: true })
  assinaInfobridgeNome: string | null;

  @Column({ name: 'assina_infobridge_cargo', length: 120, nullable: true })
  assinaInfobridgeCargo: string | null;

  /** Vazio = linha em branco para o cliente preencher. */
  @Column({ name: 'assina_cliente_nome', length: 200, nullable: true })
  assinaClienteNome: string | null;

  @Column({ name: 'assina_cliente_cargo', length: 120, nullable: true })
  assinaClienteCargo: string | null;

  @CreateDateColumn({ name: 'criado_em', type: 'timestamptz' })
  criadoEm: Date;

  @UpdateDateColumn({ name: 'atualizado_em', type: 'timestamptz' })
  atualizadoEm: Date;
}
