// ============================================================
// meta-motorista.entity.ts
// Meta de nota do mês, definida pelo gestor para cada motorista.
// ============================================================
import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
  ManyToOne, JoinColumn, Unique,
} from 'typeorm';
import { Motorista } from './motorista.entity';

@Entity('meta_motorista')
@Unique(['tenantId', 'motoristaId', 'mes'])
export class MetaMotorista {

  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  @Column({ name: 'motorista_id', type: 'uuid' })
  motoristaId: string;

  /** AAAA-MM */
  @Column({ type: 'char', length: 7 })
  mes: string;

  /** Nota alvo (0 a 100). */
  @Column({ type: 'numeric', precision: 5, scale: 2 })
  alvo: number;

  @Column({ name: 'definida_por', type: 'uuid', nullable: true })
  definidaPor: string | null;

  @Column({ name: 'definida_por_nome', type: 'varchar', length: 200, nullable: true })
  definidaPorNome: string | null;

  @CreateDateColumn({ name: 'criado_em', type: 'timestamptz' })
  criadoEm: Date;

  @UpdateDateColumn({ name: 'atualizado_em', type: 'timestamptz' })
  atualizadoEm: Date;

  @ManyToOne(() => Motorista, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'motorista_id' })
  motorista: Motorista;
}
