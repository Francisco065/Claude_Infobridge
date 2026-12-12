// ============================================================
// grupo-meta.entity.ts
// Grupo de meta do app do motorista (ex.: LS, rodotrem, urbano).
// As regras de cada mês ficam em grupo_meta_regra; quem está no
// grupo, em grupo_meta_motorista.
// ============================================================
import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

@Entity('grupo_meta')
@Index(['tenantId', 'empresaId'])
export class GrupoMeta {

  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  /** NULL = grupo do tenant inteiro (gestor sem empresa fixa). */
  @Column({ name: 'empresa_id', type: 'uuid', nullable: true })
  empresaId: string | null;

  @Column({ length: 80 })
  nome: string;

  /**
   * Último mês (AAAA-MM) em que o grupo vale. NULL = em uso.
   * Encerrar um grupo não tira o bônus do mês em andamento.
   */
  @Column({ name: 'ultimo_mes', type: 'char', length: 7, nullable: true })
  ultimoMes: string | null;

  @CreateDateColumn({ name: 'criado_em', type: 'timestamptz' })
  criadoEm: Date;

  @UpdateDateColumn({ name: 'atualizado_em', type: 'timestamptz' })
  atualizadoEm: Date;
}
