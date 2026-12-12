// ============================================================
// acesso-motorista.entity.ts
// Acesso do motorista ao app (/m): convite do gestor e PIN.
// Tabela nova e separada de "motoristas", para não mexer no cadastro.
// ============================================================
import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
  ManyToOne, JoinColumn, Index, Unique,
} from 'typeorm';
import { Motorista } from './motorista.entity';

@Entity('acesso_motorista')
@Unique(['motoristaId'])
@Index(['tenantId'])
export class AcessoMotorista {

  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  @Column({ name: 'motorista_id', type: 'uuid' })
  motoristaId: string;

  /** bcrypt do PIN (4 a 6 números). NULL = ainda não ativou. */
  @Column({ name: 'pin_hash', type: 'varchar', length: 100, nullable: true, select: false })
  pinHash: string | null;

  /** SHA-256 do token do convite. O token em si só existe no link enviado. */
  @Column({ name: 'convite_hash', type: 'varchar', length: 64, nullable: true })
  @Index()
  conviteHash: string | null;

  @Column({ name: 'convite_expira_em', type: 'timestamptz', nullable: true })
  conviteExpiraEm: Date | null;

  @Column({ name: 'convidado_por', type: 'uuid', nullable: true })
  convidadoPor: string | null;

  @Column({ name: 'tentativas_falhas', type: 'integer', default: 0 })
  tentativasFalhas: number;

  @Column({ name: 'bloqueado_ate', type: 'timestamptz', nullable: true })
  bloqueadoAte: Date | null;

  /** Sobe a cada novo convite ou revogação: derruba os tokens antigos. */
  @Column({ name: 'versao_token', type: 'integer', default: 1 })
  versaoToken: number;

  @Column({ name: 'ativado_em', type: 'timestamptz', nullable: true })
  ativadoEm: Date | null;

  @Column({ name: 'ultimo_acesso', type: 'timestamptz', nullable: true })
  ultimoAcesso: Date | null;

  @CreateDateColumn({ name: 'criado_em', type: 'timestamptz' })
  criadoEm: Date;

  @UpdateDateColumn({ name: 'atualizado_em', type: 'timestamptz' })
  atualizadoEm: Date;

  @ManyToOne(() => Motorista, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'motorista_id' })
  motorista: Motorista;
}
