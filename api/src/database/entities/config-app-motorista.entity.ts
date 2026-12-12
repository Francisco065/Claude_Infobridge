// ============================================================
// config-app-motorista.entity.ts
// Escolhas do gestor para o app do motorista (por tenant e,
// opcionalmente, por empresa). Sem linha = padrões mais discretos.
// ============================================================
import { Entity, PrimaryGeneratedColumn, Column, UpdateDateColumn, Index } from 'typeorm';

@Entity('config_app_motorista')
@Index(['tenantId', 'empresaId'], { unique: true })
export class ConfigAppMotorista {

  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  /** NULL = vale para todas as empresas do tenant. */
  @Column({ name: 'empresa_id', type: 'uuid', nullable: true })
  empresaId: string | null;

  /** No ranking do app, mostra só "Você" e posições (padrão: sim). */
  @Column({ name: 'esconder_nomes', default: true })
  esconderNomes: boolean;

  @UpdateDateColumn({ name: 'atualizado_em', type: 'timestamptz' })
  atualizadoEm: Date;
}
