// ============================================================
// grupo-meta-motorista.entity.ts
// Em qual grupo de meta o motorista está, a partir de um mês.
// O grupo que vale num mês é o da linha de maior mes_inicio <= mês.
// grupo_id NULL = saiu de grupo a partir daquele mês.
// ============================================================
import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
  ManyToOne, JoinColumn, Unique, Index,
} from 'typeorm';
import { Motorista } from './motorista.entity';
import { GrupoMeta } from './grupo-meta.entity';

@Entity('grupo_meta_motorista')
@Unique(['tenantId', 'motoristaId', 'mesInicio'])
@Index(['grupoId'])
export class GrupoMetaMotorista {

  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  @Column({ name: 'motorista_id', type: 'uuid' })
  motoristaId: string;

  @Column({ name: 'grupo_id', type: 'uuid', nullable: true })
  grupoId: string | null;

  /** AAAA-MM */
  @Column({ name: 'mes_inicio', type: 'char', length: 7 })
  mesInicio: string;

  @Column({ name: 'definido_por', type: 'uuid', nullable: true })
  definidoPor: string | null;

  @CreateDateColumn({ name: 'criado_em', type: 'timestamptz' })
  criadoEm: Date;

  @ManyToOne(() => Motorista, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'motorista_id' })
  motorista: Motorista;

  @ManyToOne(() => GrupoMeta, { onDelete: 'CASCADE', nullable: true })
  @JoinColumn({ name: 'grupo_id' })
  grupo: GrupoMeta | null;
}
