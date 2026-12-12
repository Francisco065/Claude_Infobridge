// ============================================================
// grupo-meta-regra.entity.ts
// Regras de um grupo de meta a partir de um mês. A regra que vale
// num mês é a de maior mes_inicio <= esse mês. Mudanças valem a
// partir do mês seguinte, para ninguém ter a regra trocada no meio.
// ============================================================
import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
  ManyToOne, JoinColumn, Unique,
} from 'typeorm';
import { GrupoMeta } from './grupo-meta.entity';

@Entity('grupo_meta_regra')
@Unique(['grupoId', 'mesInicio'])
export class GrupoMetaRegra {

  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  @Column({ name: 'grupo_id', type: 'uuid' })
  grupoId: string;

  /** AAAA-MM */
  @Column({ name: 'mes_inicio', type: 'char', length: 7 })
  mesInicio: string;

  /** Km rodados no mês para liberar o bônus (piso). */
  @Column({ name: 'km_minimo', type: 'numeric', precision: 10, scale: 1, default: 0 })
  kmMinimo: number;

  /** Nota que dá 100% do bônus. */
  @Column({ name: 'nota_alvo', type: 'numeric', precision: 5, scale: 2 })
  notaAlvo: number;

  /** Abaixo do alvo, o bônus é proporcional a partir desta nota. NULL = tudo ou nada. */
  @Column({ name: 'nota_minima', type: 'numeric', precision: 5, scale: 2, nullable: true })
  notaMinima: number | null;

  /** Percentual do bônus pago na nota mínima (sobe em linha reta até 100% no alvo). */
  @Column({ name: 'percentual_minimo', type: 'numeric', precision: 5, scale: 2, default: 50 })
  percentualMinimo: number;

  /** Bônus individual em R$ ao bater 100%. */
  @Column({ name: 'valor_bonus', type: 'numeric', precision: 10, scale: 2 })
  valorBonus: number;

  @Column({ name: 'definida_por', type: 'uuid', nullable: true })
  definidaPor: string | null;

  @Column({ name: 'definida_por_nome', type: 'varchar', length: 200, nullable: true })
  definidaPorNome: string | null;

  @CreateDateColumn({ name: 'criado_em', type: 'timestamptz' })
  criadoEm: Date;

  @UpdateDateColumn({ name: 'atualizado_em', type: 'timestamptz' })
  atualizadoEm: Date;

  @ManyToOne(() => GrupoMeta, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'grupo_id' })
  grupo: GrupoMeta;
}
