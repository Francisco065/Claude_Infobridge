import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index,
} from 'typeorm';

/**
 * Link de uso único para criar ou trocar a senha, mandado por e-mail.
 *
 * Só o hash (SHA-256) do token fica no banco: quem ler a tabela não consegue
 * montar o link. O token em si só existe no e-mail que a pessoa recebeu.
 *
 * tipo:
 *   - criar:     cadastro novo (a pessoa ainda não tem senha própria)
 *   - redefinir: "Esqueci minha senha" ou link mandado por quem gerencia usuários
 */
@Entity('tokens_senha')
@Index(['usuarioId'])
export class TokenSenha {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'usuario_id', type: 'uuid' })
  usuarioId: string;

  @Column({ length: 20 })
  tipo: 'criar' | 'redefinir';

  @Index({ unique: true })
  @Column({ name: 'token_hash', length: 64 })
  tokenHash: string;

  @Column({ name: 'expira_em', type: 'timestamptz' })
  expiraEm: Date;

  /** Preenchido quando o link é usado ou quando um link mais novo o substitui. */
  @Column({ name: 'usado_em', type: 'timestamptz', nullable: true })
  usadoEm: Date | null;

  /** Quem pediu: id de quem gerencia usuários, ou nulo no "Esqueci minha senha". */
  @Column({ name: 'criado_por', type: 'uuid', nullable: true })
  criadoPor: string | null;

  @CreateDateColumn({ name: 'criado_em', type: 'timestamptz' })
  criadoEm: Date;
}
