// ============================================================
// fechamento-meta.entity.ts
// Fechamento do bônus do mês, aprovado pelo gestor. Guarda a foto
// do cálculo (itens) para o valor não mudar depois de aprovado.
// O sistema só calcula: o pagamento é feito fora (RH/financeiro).
// ============================================================
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index } from 'typeorm';

@Entity('fechamento_meta')
@Index(['tenantId', 'empresaId', 'mes'], { unique: true })
export class FechamentoMeta {

  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  /** NULL = fechamento do tenant inteiro. */
  @Column({ name: 'empresa_id', type: 'uuid', nullable: true })
  empresaId: string | null;

  /** AAAA-MM */
  @Column({ type: 'char', length: 7 })
  mes: string;

  @Column({ name: 'aprovado_por', type: 'uuid', nullable: true })
  aprovadoPor: string | null;

  @Column({ name: 'aprovado_por_nome', type: 'varchar', length: 200, nullable: true })
  aprovadoPorNome: string | null;

  @CreateDateColumn({ name: 'aprovado_em', type: 'timestamptz' })
  aprovadoEm: Date;

  @Column({ name: 'valor_total', type: 'numeric', precision: 12, scale: 2, default: 0 })
  valorTotal: number;

  /** Linhas do cálculo no momento da aprovação. */
  @Column({ type: 'jsonb' })
  itens: unknown;
}
