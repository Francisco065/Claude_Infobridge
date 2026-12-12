// ============================================================
// justificativa-evento.entity.ts
// O motorista explica um evento (frenagem brusca, velocidade)
// e o gestor responde. Não muda a nota: é conversa, não punição.
// ============================================================
import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
  ManyToOne, JoinColumn, Index, Unique,
} from 'typeorm';
import { Motorista } from './motorista.entity';

export type StatusJustificativa = 'pendente' | 'aceita' | 'recusada';

@Entity('justificativa_evento')
@Unique(['tenantId', 'motoristaId', 'eventoChave'])
@Index(['tenantId', 'status'])
export class JustificativaEvento {

  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  @Column({ name: 'motorista_id', type: 'uuid' })
  motoristaId: string;

  @Column({ name: 'veiculo_id', type: 'uuid' })
  veiculoId: string;

  /** Identificador estável do evento: tipo + veículo + instante. */
  @Column({ name: 'evento_chave', type: 'varchar', length: 120 })
  eventoChave: string;

  @Column({ name: 'evento_tipo', type: 'varchar', length: 30 })
  eventoTipo: string;

  @Column({ name: 'evento_ts', type: 'timestamptz' })
  eventoTs: Date;

  @Column({ type: 'numeric', precision: 10, scale: 7, nullable: true })
  latitude: number | null;

  @Column({ type: 'numeric', precision: 10, scale: 7, nullable: true })
  longitude: number | null;

  @Column({ type: 'varchar', length: 200 })
  texto: string;

  @Column({ type: 'varchar', length: 12, default: 'pendente' })
  status: StatusJustificativa;

  @Column({ name: 'resposta_gestor', type: 'varchar', length: 300, nullable: true })
  respostaGestor: string | null;

  @Column({ name: 'respondido_por', type: 'uuid', nullable: true })
  respondidoPor: string | null;

  @Column({ name: 'respondido_em', type: 'timestamptz', nullable: true })
  respondidoEm: Date | null;

  @CreateDateColumn({ name: 'criado_em', type: 'timestamptz' })
  criadoEm: Date;

  @UpdateDateColumn({ name: 'atualizado_em', type: 'timestamptz' })
  atualizadoEm: Date;

  @ManyToOne(() => Motorista, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'motorista_id' })
  motorista: Motorista;
}
