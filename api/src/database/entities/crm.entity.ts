// ============================================================
// crm.entity.ts — CRM comercial da Infobridge: empresas em
// prospecção ou já clientes (crm_contas), seus contatos, a linha do
// tempo de atividades e follow-ups, e as mensagens do WhatsApp.
// Dado interno da Infobridge: só o admin interno lê e grava, e tudo
// é filtrado por tenant_id.
// ============================================================
import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
  ManyToOne, JoinColumn, Index,
} from 'typeorm';
import { Empresa } from './empresa.entity';

const numeroDecimal = {
  to:   (v: number | null | undefined) => v,
  from: (v: string | null) => (v == null ? null : Number(v)),
};

/** Etapas do funil de vendas, na ordem. */
export const ETAPAS_CRM = [
  'lista_fria', 'primeiro_contato', 'conversa', 'reuniao', 'proposta', 'piloto', 'cliente', 'perdido',
] as const;
export type EtapaCrm = typeof ETAPAS_CRM[number];

/** Fase do pós-venda (só para quem é cliente). */
export const FASES_POS_VENDA = ['implantacao', 'ativo', 'renovacao', 'em_risco', 'cancelado'] as const;
export type FasePosVenda = typeof FASES_POS_VENDA[number];

export const SAUDES_CLIENTE = ['verde', 'amarelo', 'vermelho'] as const;
export type SaudeCliente = typeof SAUDES_CLIENTE[number];

export const PRIORIDADES_CRM = ['A', 'B', 'C', 'D'] as const;

export const TIPOS_ATIVIDADE = [
  'nota', 'ligacao', 'whatsapp', 'email', 'reuniao', 'tarefa', 'etapa', 'proposta', 'sistema',
] as const;
export type TipoAtividade = typeof TIPOS_ATIVIDADE[number];

export const CLASSES_WHATSAPP = [
  'interesse', 'reuniao', 'preco', 'suporte', 'sem_interesse', 'outros',
] as const;
export type ClasseWhatsapp = typeof CLASSES_WHATSAPP[number];

@Entity('crm_contas')
@Index(['tenantId', 'etapa'])
@Index(['tenantId', 'prioridade'])
@Index(['tenantId', 'chaveImportacao'], { unique: true, where: 'chave_importacao IS NOT NULL' })
export class CrmConta {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  // ── Cadastro ───────────────────────────────────────────────
  @Column({ length: 200 })
  nome: string;

  @Column({ name: 'razao_social', length: 300, nullable: true })
  razaoSocial: string | null;

  /** 14 dígitos quando a planilha trouxe um CNPJ limpo. */
  @Column({ length: 14, nullable: true })
  cnpj: string | null;

  @Column({ length: 150, nullable: true })
  tipo: string | null;

  @Column({ length: 250, nullable: true })
  segmento: string | null;

  @Column({ length: 300, nullable: true })
  endereco: string | null;

  @Column({ length: 120, nullable: true })
  bairro: string | null;

  @Column({ length: 120, nullable: true })
  cidade: string | null;

  @Column({ length: 2, nullable: true })
  uf: string | null;

  /** Telefones como vieram (texto livre, podem ser vários). */
  @Column({ length: 300, nullable: true })
  telefones: string | null;

  @Column({ length: 60, nullable: true })
  whatsapp: string | null;

  @Column({ length: 250, nullable: true })
  email: string | null;

  @Column({ length: 250, nullable: true })
  site: string | null;

  @Column({ length: 400, nullable: true })
  redes: string | null;

  @Column({ length: 400, nullable: true })
  porte: string | null;

  @Column({ type: 'varchar', length: 1, nullable: true })
  prioridade: string | null;

  @Column({ type: 'text', nullable: true })
  alertas: string | null;

  /** Leitura da empresa (vinda da lista ou escrita à mão). */
  @Column({ type: 'text', nullable: true })
  notas: string | null;

  @Column({ type: 'text', nullable: true })
  fontes: string | null;

  @Column({ length: 120, nullable: true })
  origem: string | null;

  @Column({ name: 'ja_levantado', type: 'text', nullable: true })
  jaLevantado: string | null;

  /** Relação com a Insígnia (ex.: cliente da Insígnia GR). A decisão de abordar é do Francisco. */
  @Column({ name: 'relacao_insignia', type: 'text', nullable: true })
  relacaoInsignia: string | null;

  @Column({ name: 'mensagem_whatsapp', type: 'text', nullable: true })
  mensagemWhatsapp: string | null;

  @Column({ name: 'assunto_email', length: 300, nullable: true })
  assuntoEmail: string | null;

  @Column({ name: 'mensagem_email', type: 'text', nullable: true })
  mensagemEmail: string | null;

  /** Chave para não duplicar na reimportação (CNPJ ou nome+endereço normalizados). */
  @Column({ name: 'chave_importacao', length: 300, nullable: true })
  chaveImportacao: string | null;

  // ── Funil ──────────────────────────────────────────────────
  @Column({ type: 'varchar', length: 20, default: 'lista_fria' })
  etapa: EtapaCrm;

  @Column({ name: 'etapa_desde', type: 'timestamptz', default: () => 'now()' })
  etapaDesde: Date;

  @Column({ name: 'motivo_perda', type: 'text', nullable: true })
  motivoPerda: string | null;

  @Column({ name: 'valor_mensal_estimado', type: 'numeric', precision: 12, scale: 2, nullable: true, transformer: numeroDecimal })
  valorMensalEstimado: number | null;

  @Column({ name: 'frota_estimada', type: 'int', nullable: true })
  frotaEstimada: number | null;

  @Column({ length: 200, nullable: true })
  responsavel: string | null;

  @Column({ name: 'ultimo_contato_em', type: 'timestamptz', nullable: true })
  ultimoContatoEm: Date | null;

  /** Não abordar: pediu para não receber contato, conflito, fora do perfil. */
  @Column({ name: 'nao_abordar', default: false })
  naoAbordar: boolean;

  @Column({ name: 'nao_abordar_motivo', type: 'text', nullable: true })
  naoAbordarMotivo: string | null;

  // ── Ligações com o resto do sistema ───────────────────────
  /** Empresa cliente do sistema, quando a conta vira cliente. */
  @Column({ name: 'empresa_id', type: 'uuid', nullable: true })
  empresaId: string | null;

  @ManyToOne(() => Empresa, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'empresa_id' })
  empresa: Empresa | null;

  /** Proposta comercial mais recente emitida para esta conta. */
  @Column({ name: 'proposta_id', type: 'uuid', nullable: true })
  propostaId: string | null;

  // ── Piloto e pós-venda ────────────────────────────────────
  @Column({ name: 'piloto_inicio', type: 'date', nullable: true })
  pilotoInicio: string | null;

  @Column({ name: 'piloto_fim', type: 'date', nullable: true })
  pilotoFim: string | null;

  @Column({ name: 'cliente_desde', type: 'date', nullable: true })
  clienteDesde: string | null;

  @Column({ name: 'pos_venda_fase', type: 'varchar', length: 20, nullable: true })
  posVendaFase: FasePosVenda | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  saude: SaudeCliente | null;

  @Column({ name: 'renovacao_em', type: 'date', nullable: true })
  renovacaoEm: string | null;

  @CreateDateColumn({ name: 'criado_em', type: 'timestamptz' })
  criadoEm: Date;

  @UpdateDateColumn({ name: 'atualizado_em', type: 'timestamptz' })
  atualizadoEm: Date;
}

@Entity('crm_contatos')
@Index(['tenantId', 'contaId'])
export class CrmContato {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  @Column({ name: 'conta_id', type: 'uuid' })
  contaId: string;

  @ManyToOne(() => CrmConta, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'conta_id' })
  conta: CrmConta;

  @Column({ length: 200 })
  nome: string;

  @Column({ length: 120, nullable: true })
  cargo: string | null;

  @Column({ length: 40, nullable: true })
  telefone: string | null;

  @Column({ length: 40, nullable: true })
  whatsapp: string | null;

  @Column({ length: 200, nullable: true })
  email: string | null;

  @Column({ default: false })
  principal: boolean;

  @Column({ type: 'text', nullable: true })
  observacoes: string | null;

  @CreateDateColumn({ name: 'criado_em', type: 'timestamptz' })
  criadoEm: Date;
}

@Entity('crm_atividades')
@Index(['tenantId', 'contaId', 'criadoEm'])
@Index(['tenantId', 'concluidaEm', 'previstaPara'])
export class CrmAtividade {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  @Column({ name: 'conta_id', type: 'uuid' })
  contaId: string;

  @ManyToOne(() => CrmConta, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'conta_id' })
  conta: CrmConta;

  @Column({ type: 'varchar', length: 20 })
  tipo: TipoAtividade;

  @Column({ length: 300 })
  titulo: string;

  @Column({ type: 'text', nullable: true })
  descricao: string | null;

  /** Data do follow-up. Vazio = registro do que já aconteceu. */
  @Column({ name: 'prevista_para', type: 'timestamptz', nullable: true })
  previstaPara: Date | null;

  @Column({ name: 'concluida_em', type: 'timestamptz', nullable: true })
  concluidaEm: Date | null;

  @Column({ length: 200, nullable: true })
  autor: string | null;

  /** Criada pelo sistema (mudança de etapa, follow-up automático). */
  @Column({ default: false })
  automatica: boolean;

  @CreateDateColumn({ name: 'criado_em', type: 'timestamptz' })
  criadoEm: Date;
}

@Entity('crm_whatsapp_mensagens')
@Index(['tenantId', 'telefone', 'enviadaEm'])
@Index(['tenantId', 'contaId'])
@Index(['waMessageId'], { unique: true, where: 'wa_message_id IS NOT NULL' })
export class CrmMensagemWhatsapp {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId: string;

  @Column({ name: 'conta_id', type: 'uuid', nullable: true })
  contaId: string | null;

  @ManyToOne(() => CrmConta, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'conta_id' })
  conta: CrmConta | null;

  /**
   * Quem é o cliente na conversa. WhatsApp: número só com dígitos e DDI
   * (ex.: 5534999999999). Instagram: id da pessoa no Instagram (IGSID).
   */
  @Column({ length: 20 })
  telefone: string;

  /** Canal da conversa: WhatsApp ou direct do Instagram. */
  @Column({ type: 'varchar', length: 12, default: 'whatsapp' })
  canal: 'whatsapp' | 'instagram';

  @Column({ name: 'nome_perfil', length: 200, nullable: true })
  nomePerfil: string | null;

  /** entrada = cliente escreveu; saida = Infobridge respondeu. */
  @Column({ type: 'varchar', length: 10 })
  direcao: 'entrada' | 'saida';

  /** De onde saiu a resposta: pelo app do celular ou pelo CRM. */
  @Column({ type: 'varchar', length: 10, default: 'cliente' })
  origem: 'cliente' | 'app' | 'crm';

  @Column({ type: 'text', nullable: true })
  texto: string | null;

  @Column({ name: 'tipo_midia', length: 30, default: 'text' })
  tipoMidia: string;

  @Column({ name: 'wa_message_id', length: 200, nullable: true })
  waMessageId: string | null;

  @Column({ length: 20, nullable: true })
  status: string | null;

  /** Motivo da falha informado pela Meta (código e explicação), quando o status é failed. */
  @Column({ type: 'varchar', length: 400, nullable: true })
  erro: string | null;

  /** Cobrança informada pela Meta no aviso de status (pricing.billable). */
  @Column({ type: 'boolean', nullable: true })
  cobravel: boolean | null;

  /** Categoria de preço da Meta: service, utility, marketing, authentication. */
  @Column({ name: 'categoria_preco', type: 'varchar', length: 30, nullable: true })
  categoriaPreco: string | null;

  /** Tipo de cobrança da Meta: regular, free_customer_service, free_entry_point... */
  @Column({ name: 'tipo_preco', type: 'varchar', length: 40, nullable: true })
  tipoPreco: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  classificacao: ClasseWhatsapp | null;

  @Column({ default: false })
  lida: boolean;

  @Column({ name: 'enviada_em', type: 'timestamptz' })
  enviadaEm: Date;

  @CreateDateColumn({ name: 'criado_em', type: 'timestamptz' })
  criadoEm: Date;
}

/**
 * Ligação do WhatsApp feita pelo próprio CRM (app da Infobridge na Meta,
 * cadastro incorporado com coexistência). Segredos ficam cifrados
 * (AES-256-GCM); a API nunca devolve o segredo nem o token.
 */
@Entity('crm_whatsapp_config')
export class CrmWhatsappConfig {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'tenant_id', type: 'uuid', unique: true })
  tenantId: string;

  /** Id do app na Meta (público). */
  @Column({ name: 'app_id', length: 40, nullable: true })
  appId: string | null;

  /** Id da configuração do cadastro incorporado (público). */
  @Column({ name: 'config_id', length: 40, nullable: true })
  configId: string | null;

  @Column({ name: 'app_secret_enc', type: 'text', nullable: true })
  appSecretEnc: string | null;

  /** Texto combinado com a Meta na verificação do webhook (gerado aqui). */
  @Column({ name: 'verify_token', length: 80 })
  verifyToken: string;

  @Column({ name: 'waba_id', length: 40, nullable: true })
  wabaId: string | null;

  @Column({ name: 'phone_number_id', length: 40, nullable: true })
  phoneNumberId: string | null;

  @Column({ name: 'numero_exibicao', length: 40, nullable: true })
  numeroExibicao: string | null;

  @Column({ name: 'nome_verificado', length: 200, nullable: true })
  nomeVerificado: string | null;

  @Column({ name: 'token_enc', type: 'text', nullable: true })
  tokenEnc: string | null;

  @Column({ name: 'conectado_em', type: 'timestamptz', nullable: true })
  conectadoEm: Date | null;

  /** Responder pelo CRM. Só o Francisco liga, na tela do WhatsApp. */
  @Column({ name: 'envio_ativo', default: false })
  envioAtivo: boolean;

  /** Preço por mensagem em R$, por categoria (copiado da tabela da Meta pelo Francisco). */
  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  precos: Record<string, number>;

  /** Respostas de serviço grátis por número por mês (Meta: 1.000 desde 1/10/2026). */
  @Column({ name: 'franquia_servico', type: 'int', default: 1000 })
  franquiaServico: number;

  // ── Instagram (API do Instagram com login unificado, no mesmo app da Meta) ──

  /** ID da configuração do login unificado do Instagram (config_id no painel da Meta). */
  @Column({ name: 'ig_config_id', type: 'varchar', length: 40, nullable: true })
  igConfigId: string | null;

  /** Antigo: id do app do Instagram (login do Instagram, que a Meta não libera para apps novos). */
  @Column({ name: 'ig_app_id', type: 'varchar', length: 40, nullable: true })
  igAppId: string | null;

  @Column({ name: 'ig_app_secret_enc', type: 'text', nullable: true })
  igAppSecretEnc: string | null;

  /** Id da conta profissional do Instagram (vem em entry.id nos avisos). */
  @Column({ name: 'ig_user_id', type: 'varchar', length: 40, nullable: true })
  igUserId: string | null;

  @Column({ name: 'ig_usuario', type: 'varchar', length: 100, nullable: true })
  igUsuario: string | null;

  @Column({ name: 'ig_token_enc', type: 'text', nullable: true })
  igTokenEnc: string | null;

  /** Validade do token (o do login unificado é de usuário do sistema e não vence; fica vazio). */
  @Column({ name: 'ig_token_expira_em', type: 'timestamptz', nullable: true })
  igTokenExpiraEm: Date | null;

  @Column({ name: 'ig_token_renovado_em', type: 'timestamptz', nullable: true })
  igTokenRenovadoEm: Date | null;

  @Column({ name: 'ig_conectado_em', type: 'timestamptz', nullable: true })
  igConectadoEm: Date | null;

  /** Responder a direct pelo CRM. Começa desligado. */
  @Column({ name: 'ig_envio_ativo', default: false })
  igEnvioAtivo: boolean;

  /** Teto de gasto estimado no mês, em R$. Vazio = sem teto. */
  @Column({ name: 'limite_mensal', type: 'numeric', precision: 12, scale: 2, nullable: true, transformer: numeroDecimal })
  limiteMensal: number | null;

  /** O que fazer ao chegar no teto: só avisar, ou pausar o envio pelo CRM. */
  @Column({ name: 'acao_limite', type: 'varchar', length: 10, default: 'avisar' })
  acaoLimite: 'avisar' | 'pausar';

  /** Resultado dos pedidos de sincronização (contatos e histórico). */
  @Column({ type: 'text', nullable: true })
  sincronizacao: string | null;

  @UpdateDateColumn({ name: 'atualizado_em', type: 'timestamptz' })
  atualizadoEm: Date;
}
