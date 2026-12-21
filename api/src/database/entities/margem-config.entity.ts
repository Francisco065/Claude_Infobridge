// ============================================================
// margem-config.entity.ts — Custos da Infobridge usados nas telas
// de Margem e Simulador (uma linha por tenant). Dado interno da
// Infobridge: só o admin interno (sem empresa vinculada) lê e grava.
// ============================================================
import { Entity, PrimaryGeneratedColumn, Column, UpdateDateColumn, Index } from 'typeorm';

/** numeric do Postgres chega como string; converte para number. */
export const numero = {
  to:   (v: number | null | undefined) => v,
  from: (v: string | null) => (v == null ? null : Number(v)),
};

/** Faixa de preço da plataforma (por unidade/mês), valendo para a frota inteira. */
export interface FaixaPlataforma { ate: number; valor: number }

/** Item de custo com nome livre. Fixo: valor por mês, rateado pela frota
 *  (servidores, pessoal...). Variável: valor por veículo/mês (chip...). */
export interface CustoItem { nome: string; valor: number }
/** @deprecated nome antigo de CustoItem */
export type CustoFixo = CustoItem;

/** Equipamento que pode entrar num contrato. preco = compra; aluguelMensal =
 *  comodato com o fornecedor (por aparelho/mês), null enquanto não houver valor. */
export interface EquipamentoMargem { codigo: string; nome: string; fornecedor?: string | null; preco: number | null; aluguelMensal: number | null }

@Entity('margem_config')
@Index(['tenantId'], { unique: true })
export class MargemConfig {

  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  /** Custos variáveis por veículo/mês, com nome livre (chip, etc.). */
  @Column({ name: 'custos_variaveis', type: 'jsonb', default: () => "'[]'::jsonb" })
  custosVariaveis: CustoItem[];

  /** Faixas da plataforma em ordem crescente de "ate" (unidades). */
  @Column({ name: 'plataforma_faixas', type: 'jsonb', default: () => "'[]'::jsonb" })
  plataformaFaixas: FaixaPlataforma[];

  /** Cobrança mínima mensal da plataforma. */
  @Column({ name: 'plataforma_minimo', type: 'numeric', precision: 10, scale: 2, default: 0, transformer: numero })
  plataformaMinimo: number;

  /** Custos fixos por mês, com nome livre (servidores, pessoal, etc.), rateados pela frota. */
  @Column({ name: 'custos_fixos', type: 'jsonb', default: () => "'[]'::jsonb" })
  custosFixos: CustoItem[];

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  equipamentos: EquipamentoMargem[];

  /** Valor pago ao instalador por veículo (padrão dos contratos novos). */
  @Column({ name: 'custo_instalacao', type: 'numeric', precision: 10, scale: 2, default: 0, transformer: numero })
  custoInstalacao: number;

  /** Impostos sobre a mensalidade, em % (ex.: 6 = 6%). */
  @Column({ name: 'impostos_perc', type: 'numeric', precision: 5, scale: 2, default: 0, transformer: numero })
  impostosPerc: number;

  /** Meta de payback em meses, usada para a mensalidade mínima. */
  @Column({ name: 'meta_payback_meses', type: 'int', default: 12 })
  metaPaybackMeses: number;

  @UpdateDateColumn({ name: 'atualizado_em', type: 'timestamptz' })
  atualizadoEm: Date;
}
