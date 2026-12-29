import { Injectable, Logger, BadRequestException, ServiceUnavailableException, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CrmEventosService } from './crm-eventos.service';
import { createHmac, timingSafeEqual, createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';
import { CrmConta, CrmMensagemWhatsapp, CrmAtividade, ClasseWhatsapp, CrmWhatsappConfig } from '../../database/entities/crm.entity';
import {
  classificarMensagem, pediuParaParar, chaveTelefone, normalizarTelefone, telefonesBR, hojeBrasil, explicarErroWhatsapp,
} from './crm.util';

/**
 * Caixa de WhatsApp do CRM, ligada ao número do Infobridge pela API oficial
 * da Meta (WhatsApp Cloud API), com o mesmo número também no app do celular
 * (coexistência).
 *
 * Ligação pelo próprio CRM (caminho escolhido): o Francisco cria o app na Meta,
 * cola App ID, ID da configuração e chave secreta na tela do WhatsApp, e clica em
 * "Conectar WhatsApp" (cadastro incorporado da Meta com coexistência). O CRM
 * troca o código pelo token, assina os avisos da conta e pede a sincronização de
 * contatos e histórico. Fica tudo em crm_whatsapp_config, com segredos cifrados.
 *
 * Alternativa (variáveis do serviço da API no Railway; têm prioridade se existirem):
 *  - WHATSAPP_TENANT_ID       tenant da Infobridge que recebe as mensagens
 *  - WHATSAPP_VERIFY_TOKEN    texto combinado com a Meta na verificação do webhook
 *  - WHATSAPP_APP_SECRET      chave secreta do app Meta (confere a assinatura)
 *  - WHATSAPP_TOKEN           token de acesso permanente (usuário do sistema)
 *  - WHATSAPP_PHONE_NUMBER_ID id do número na Meta
 *  - WHATSAPP_PROVEDOR        "meta" (padrão) ou "360dialog"
 *  - WHATSAPP_WEBHOOK_CHAVE   chave longa no endereço do webhook (?chave=...), para
 *                             parceiros que repassam o aviso sem a assinatura da Meta
 *  - WHATSAPP_ENVIO_ATIVO     "true" libera responder pelo CRM (desligado por padrão)
 *
 * Regras de envio: só responde quem escreveu para a Infobridge nas últimas 24h
 * (janela de atendimento da Meta), nunca quem está em "Não abordar", e nada
 * em massa: uma mensagem por clique.
 */
@Injectable()
export class WhatsappService {
  private readonly log = new Logger('WhatsApp');

  constructor(@InjectDataSource() private readonly db: DataSource, readonly eventos: CrmEventosService) {}

  private get cfg() {
    const e = process.env;
    return {
      tenantId: e.WHATSAPP_TENANT_ID?.trim() || null,
      verifyToken: e.WHATSAPP_VERIFY_TOKEN?.trim() || null,
      chaveWebhook: e.WHATSAPP_WEBHOOK_CHAVE?.trim() || null,
      appSecret: e.WHATSAPP_APP_SECRET?.trim() || null,
      token: e.WHATSAPP_TOKEN?.trim() || null,
      phoneNumberId: e.WHATSAPP_PHONE_NUMBER_ID?.trim() || null,
      provedor: (e.WHATSAPP_PROVEDOR?.trim().toLowerCase() === '360dialog' ? '360dialog' : 'meta') as 'meta' | '360dialog',
      envioAtivo: e.WHATSAPP_ENVIO_ATIVO?.trim().toLowerCase() === 'true',
      versao: e.WHATSAPP_GRAPH_VERSION?.trim() || 'v24.0',
    };
  }


  // ── Segredos cifrados ─────────────────────────────────────
  private chaveCripto() {
    const base = process.env.WHATSAPP_CHAVE_CRIPTO || process.env.JWT_SECRET || '';
    if (!base) throw new ServiceUnavailableException('Servidor sem chave para guardar segredos (JWT_SECRET).');
    return createHash('sha256').update(`${base}:crm-whatsapp`).digest();
  }
  cifrar(texto: string): string {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.chaveCripto(), iv);
    const corpo = Buffer.concat([c.update(texto, 'utf8'), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), corpo]).toString('base64');
  }
  decifrar(enc?: string | null): string | null {
    if (!enc) return null;
    try {
      const b = Buffer.from(enc, 'base64');
      const d = createDecipheriv('aes-256-gcm', this.chaveCripto(), b.subarray(0, 12));
      d.setAuthTag(b.subarray(12, 28));
      return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
    } catch { return null; }
  }

  repoConfig() { return this.db.getRepository(CrmWhatsappConfig); }

  /** Configuração do tenant (cria a linha com um token de verificação novo na primeira vez). */
  async config(tenantId: string): Promise<CrmWhatsappConfig> {
    const atual = await this.repoConfig().findOne({ where: { tenantId } });
    if (atual) return atual;
    return this.repoConfig().save(this.repoConfig().create({ tenantId, verifyToken: `ib-${randomBytes(18).toString('hex')}` }));
  }

  /** Visão da configuração para a tela, sem segredo nenhum. */
  async verConfig(tenantId: string) {
    const c = await this.config(tenantId);
    return {
      appId: c.appId, configId: c.configId, temChaveSecreta: !!c.appSecretEnc, verifyToken: c.verifyToken,
      caminhoWebhook: '/api/v1/whatsapp/webhook',
      // Endereço público da API (o Railway preenche RAILWAY_PUBLIC_DOMAIN sozinho).
      urlWebhook: this.urlWebhook(),
      conectado: !!(c.tokenEnc && c.phoneNumberId),
      wabaId: c.wabaId, phoneNumberId: c.phoneNumberId, numeroExibicao: c.numeroExibicao, nomeVerificado: c.nomeVerificado,
      conectadoEm: c.conectadoEm, envioAtivo: c.envioAtivo, sincronizacao: c.sincronizacao, versaoGraph: this.cfg.versao,
      instagram: {
        configId: c.igConfigId, pronto: !!(c.appId && c.appSecretEnc && c.igConfigId), conectado: !!(c.igTokenEnc && c.igUserId),
        usuario: c.igUsuario, conectadoEm: c.igConectadoEm, envioAtivo: c.igEnvioAtivo, tokenExpiraEm: c.igTokenExpiraEm,
      },
    };
  }

  /** Endereço público do webhook (o Railway preenche RAILWAY_PUBLIC_DOMAIN sozinho). */
  urlWebhook(): string | null {
    return process.env.WHATSAPP_URL_PUBLICA_API
      ? `${process.env.WHATSAPP_URL_PUBLICA_API.replace(/\/$/, '')}/api/v1/whatsapp/webhook`
      : process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}/api/v1/whatsapp/webhook` : null;
  }

  get versaoGraph(): string { return this.cfg.versao; }

  async salvarConfig(tenantId: string, dados: { appId?: string | null; configId?: string | null; appSecret?: string | null }) {
    const c = await this.config(tenantId);
    const mudar: Partial<CrmWhatsappConfig> = {};
    if (dados.appId !== undefined) mudar.appId = dados.appId?.trim() || null;
    if (dados.configId !== undefined) mudar.configId = dados.configId?.trim() || null;
    if (dados.appSecret) mudar.appSecretEnc = this.cifrar(dados.appSecret.trim());
    if (Object.keys(mudar).length) await this.repoConfig().update({ id: c.id }, mudar);
    return this.verConfig(tenantId);
  }

  private async graph(caminho: string, token: string | null, metodo = 'GET', corpo?: unknown) {
    const res = await fetch(`https://graph.facebook.com/${this.cfg.versao}/${caminho}`, {
      method: metodo,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
      body: corpo ? JSON.stringify(corpo) : undefined,
    }).catch(() => { throw new ServiceUnavailableException('Não consegui falar com a Meta agora. Tente de novo em instantes.'); });
    const j: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new BadRequestException(`A Meta recusou (${caminho.split('?')[0]}): ${j?.error?.message ?? res.status}`);
    return j;
  }

  /**
   * Fim do cadastro incorporado: troca o código pelo token da empresa, acha o
   * número, assina os avisos da conta do WhatsApp e pede a sincronização de
   * contatos e histórico (a Meta só deixa nas primeiras 24h, uma vez).
   */
  async conectar(tenantId: string, codigo: string, wabaId: string, phoneNumberId?: string | null) {
    const c = await this.config(tenantId);
    const segredo = this.decifrar(c.appSecretEnc);
    if (!c.appId || !segredo) throw new BadRequestException('Salve o App ID e a chave secreta do app antes de conectar.');
    const troca = await this.graph(
      `oauth/access_token?client_id=${encodeURIComponent(c.appId)}&client_secret=${encodeURIComponent(segredo)}&code=${encodeURIComponent(codigo)}`, null,
    );
    const token: string | undefined = troca?.access_token;
    if (!token) throw new BadRequestException('A Meta não devolveu o token. Tente conectar de novo.');

    let numero = phoneNumberId || null;
    let exibicao: string | null = null; let nome: string | null = null;
    const nums = await this.graph(`${encodeURIComponent(wabaId)}/phone_numbers?fields=id,display_phone_number,verified_name`, token).catch(() => null);
    const lista: any[] = nums?.data ?? [];
    const achado = lista.find((n) => n.id === numero) ?? lista[0];
    if (achado) { numero = achado.id; exibicao = achado.display_phone_number ?? null; nome = achado.verified_name ?? null; }
    if (!numero) throw new BadRequestException('Não achei o número na conta do WhatsApp conectada.');

    await this.graph(`${encodeURIComponent(wabaId)}/subscribed_apps`, token, 'POST');

    const notas: string[] = [];
    for (const tipo of ['smb_app_state_sync', 'history']) {
      try {
        const r = await this.graph(`${encodeURIComponent(numero)}/smb_app_data`, token, 'POST', { messaging_product: 'whatsapp', sync_type: tipo });
        notas.push(`${tipo === 'history' ? 'Histórico' : 'Contatos'}: pedido ${r?.request_id ?? 'aceito'}`);
      } catch (e) { notas.push(`${tipo === 'history' ? 'Histórico' : 'Contatos'}: ${(e as Error).message}`); }
    }

    await this.repoConfig().update({ id: c.id }, {
      wabaId, phoneNumberId: numero, numeroExibicao: exibicao, nomeVerificado: nome,
      tokenEnc: this.cifrar(token), conectadoEm: new Date(), sincronizacao: `${new Date().toISOString()} · ${notas.join(' · ')}`,
    });
    return this.verConfig(tenantId);
  }

  /**
   * Ligação manual com um número e um token copiados do painel da Meta (ex.: o
   * número de teste da Meta em WhatsApp → Configuração da API). Serve para gravar
   * os vídeos da análise do app antes de ter o acesso avançado.
   */
  async conectarManual(tenantId: string, wabaId: string, phoneNumberId: string, token: string) {
    const c = await this.config(tenantId);
    if (!c.appId || !c.appSecretEnc) throw new BadRequestException('Salve o App ID e a chave secreta do app antes de conectar.');
    const num = await this.graph(`${encodeURIComponent(phoneNumberId)}?fields=id,display_phone_number,verified_name`, token);
    await this.graph(`${encodeURIComponent(wabaId)}/subscribed_apps`, token, 'POST');
    await this.repoConfig().update({ id: c.id }, {
      wabaId, phoneNumberId: num?.id ?? phoneNumberId, numeroExibicao: num?.display_phone_number ?? null, nomeVerificado: num?.verified_name ?? null,
      tokenEnc: this.cifrar(token), conectadoEm: new Date(), sincronizacao: `${new Date().toISOString()} · ligação manual (número copiado do painel da Meta)`,
    });
    return this.verConfig(tenantId);
  }

  // ── Modelos de mensagem (só criar e listar; o CRM não dispara modelos) ──

  private async credenciaisWaba(tenantId: string) {
    const c = await this.repoConfig().findOne({ where: { tenantId } });
    const token = this.decifrar(c?.tokenEnc);
    if (!c?.wabaId || !token) throw new BadRequestException('Conecte o número antes de mexer nos modelos de mensagem.');
    return { wabaId: c.wabaId, token };
  }

  async modelos(tenantId: string) {
    const { wabaId, token } = await this.credenciaisWaba(tenantId);
    const r = await this.graph(`${encodeURIComponent(wabaId)}/message_templates?fields=id,name,status,category,language,components&limit=50`, token);
    return (r?.data ?? []).map((m: any) => ({
      id: m.id, nome: m.name, status: m.status, categoria: m.category, idioma: m.language,
      corpo: (m.components ?? []).find((x: any) => x.type === 'BODY')?.text ?? null,
    }));
  }

  async criarModelo(tenantId: string, dados: { nome: string; categoria: 'UTILITY' | 'MARKETING'; corpo: string; exemplos?: string[] }) {
    const { wabaId, token } = await this.credenciaisWaba(tenantId);
    const variaveis = (dados.corpo.match(/\{\{\d+\}\}/g) ?? []).length;
    if (variaveis && (dados.exemplos?.length ?? 0) < variaveis) throw new BadRequestException(`O texto tem ${variaveis} variável(is) {{n}}: informe um exemplo para cada uma.`);
    const body: any = { type: 'BODY', text: dados.corpo };
    if (variaveis) body.example = { body_text: [dados.exemplos!.slice(0, variaveis)] };
    const r = await this.graph(`${encodeURIComponent(wabaId)}/message_templates`, token, 'POST', {
      name: dados.nome, language: 'pt_BR', category: dados.categoria, components: [body],
    });
    return { id: r?.id ?? null, status: r?.status ?? null, categoria: r?.category ?? dados.categoria };
  }

  async ligarEnvio(tenantId: string, ativo: boolean) {
    const c = await this.config(tenantId);
    if (ativo && !(c.tokenEnc && c.phoneNumberId) && !this.cfg.token) throw new BadRequestException('Conecte o número antes de ligar o envio.');
    await this.repoConfig().update({ id: c.id }, { envioAtivo: ativo });
    return this.verConfig(tenantId);
  }

  /** Desliga do CRM (o número segue no app do celular normalmente). */
  async desconectar(tenantId: string) {
    const c = await this.config(tenantId);
    await this.repoConfig().update({ id: c.id }, { tokenEnc: null, phoneNumberId: null, wabaId: null, numeroExibicao: null, nomeVerificado: null, conectadoEm: null, envioAtivo: false });
    return this.verConfig(tenantId);
  }

  /** Credenciais de envio: variáveis do servidor têm prioridade; senão, a ligação feita pela tela. */
  private async credenciaisEnvio(tenantId: string) {
    const e = this.cfg;
    if (e.token) return { token: e.token, phoneNumberId: e.phoneNumberId, provedor: e.provedor, envioAtivo: e.envioAtivo };
    const c = await this.repoConfig().findOne({ where: { tenantId } });
    return { token: this.decifrar(c?.tokenEnc), phoneNumberId: c?.phoneNumberId ?? null, provedor: 'meta' as const, envioAtivo: !!c?.envioAtivo };
  }

  /** Situação da ligação, sem expor segredo nenhum. */
  async status(tenantId: string) {
    const c = this.cfg;
    const db = await this.repoConfig().findOne({ where: { tenantId } });
    const pelaTela = !!(db?.tokenEnc && db?.phoneNumberId && db?.appSecretEnc);
    const pelasVariaveis = !!(c.tenantId === tenantId && ((c.verifyToken && c.appSecret) || c.chaveWebhook));
    const envio = await this.credenciaisEnvio(tenantId);
    return {
      recebimento: pelaTela || pelasVariaveis ? 'ligado' : 'desligado',
      envio: envio.envioAtivo && envio.token && (envio.provedor === '360dialog' || envio.phoneNumberId) ? 'ligado' : 'desligado',
      provedor: c.token ? c.provedor : 'meta',
      tenantConfere: c.tenantId ? c.tenantId === tenantId : null,
      seuTenantId: tenantId,
      faltando: pelaTela || pelasVariaveis ? [] : ['conectar o número na configuração do WhatsApp'],
      caminhoWebhook: '/api/v1/whatsapp/webhook',
      numero: db?.numeroExibicao ?? null,
      instagram: {
        recebimento: db?.igTokenEnc && db?.igUserId ? 'ligado' : 'desligado',
        envio: db?.igTokenEnc && db?.igUserId && db?.igEnvioAtivo ? 'ligado' : 'desligado',
        usuario: db?.igUsuario ?? null,
        tokenExpiraEm: db?.igTokenExpiraEm ?? null,
      },
    };
  }

  // ── Webhook (público, chamado pela Meta) ──────────────────

  async verificar(modo?: string, token?: string, desafio?: string): Promise<string | null> {
    if (modo !== 'subscribe' || !token || !desafio) return null;
    const c = this.cfg;
    if (c.verifyToken && token === c.verifyToken) return desafio;
    const db = await this.repoConfig().findOne({ where: { verifyToken: token } });
    return db ? desafio : null;
  }

  /**
   * Confere de quem é o aviso e se é verdadeiro. Pela tela: acha a ligação pela
   * conta do WhatsApp (entry.id) ou pelo número, e confere a assinatura com a
   * chave secreta daquele app. Pelas variáveis: assinatura ou chave do endereço.
   * Devolve o tenant, ou null se não for confiável.
   */
  async origemDoAviso(corpo: Buffer | undefined, assinatura: string | undefined, chave: string | undefined, payload: any): Promise<string | null> {
    const e = this.cfg;
    if (e.tenantId && (this.assinaturaCom(e.appSecret, corpo, assinatura) || this.chaveValida(chave))) return e.tenantId;
    const ids = new Set<string>();
    for (const entry of payload?.entry ?? []) {
      if (entry?.id) ids.add(String(entry.id));
      for (const ch of entry?.changes ?? []) if (ch?.value?.metadata?.phone_number_id) ids.add(String(ch.value.metadata.phone_number_id));
    }
    if (ids.size === 0) return null;
    const lista = Array.from(ids);
    const linhas = await this.repoConfig().createQueryBuilder('c')
      .where('c.waba_id IN (:...lista) OR c.phone_number_id IN (:...lista)', { lista }).getMany();
    for (const l of linhas) if (this.assinaturaCom(this.decifrar(l.appSecretEnc), corpo, assinatura)) return l.tenantId;
    return null;
  }

  assinaturaCom(segredo: string | null, corpo: Buffer | undefined, assinatura?: string): boolean {
    if (!segredo || !corpo || !assinatura?.startsWith('sha256=')) return false;
    const esperado = createHmac('sha256', segredo).update(corpo).digest('hex');
    const a = Buffer.from(assinatura.slice(7), 'hex');
    const b = Buffer.from(esperado, 'hex');
    return a.length === b.length && timingSafeEqual(a, b);
  }

  /** Parceiro que não assina o aviso: aceita a chave combinada no endereço. */
  chaveValida(chave?: string): boolean {
    const certa = this.cfg.chaveWebhook;
    if (!certa || !chave) return false;
    const a = Buffer.from(chave); const b = Buffer.from(certa);
    return a.length === b.length && timingSafeEqual(a, b);
  }

  /** Processa o aviso da Meta. Erros só vão para o log: a Meta precisa de 200 rápido. */
  async receber(tenantId: string, payload: any) {
    const c = { tenantId };
    for (const entry of payload?.entry ?? []) {
      for (const change of entry?.changes ?? []) {
        const v = change?.value ?? {};
        try {
          if (change.field === 'messages') {
            const nomes = new Map<string, string>();
            for (const ct of v.contacts ?? []) if (ct?.wa_id) nomes.set(ct.wa_id, ct?.profile?.name ?? null);
            for (const msg of v.messages ?? []) await this.gravarEntrada(c.tenantId, msg, nomes.get(msg.from) ?? null);
            for (const st of v.statuses ?? []) await this.atualizarStatus(c.tenantId, st);
          } else if (change.field === 'smb_message_echoes') {
            // Respostas dadas pelo app WhatsApp Business do celular (coexistência).
            for (const msg of v.message_echoes ?? []) await this.gravarEco(c.tenantId, msg);
          } else if (change.field === 'history') {
            // Histórico de até 6 meses que o app compartilha uma vez, na ligação do número.
            await this.gravarHistorico(c.tenantId, v);
          }
        } catch (e) {
          this.log.error(`Falha ao processar ${change.field}: ${(e as Error).message}`);
        }
      }
    }
  }

  private textoDe(msg: any): { texto: string | null; tipo: string } {
    const tipo = msg?.type ?? 'text';
    const texto =
      msg?.text?.body ??
      msg?.button?.text ??
      msg?.interactive?.button_reply?.title ??
      msg?.interactive?.list_reply?.title ??
      msg?.image?.caption ?? msg?.video?.caption ?? msg?.document?.caption ??
      (tipo !== 'text' ? `[${tipo}]` : null);
    return { texto, tipo };
  }

  private quando(ts?: string): Date {
    const n = Number(ts);
    return Number.isFinite(n) && n > 0 ? new Date(n * 1000) : new Date();
  }

  private async jaExiste(waId?: string) {
    if (!waId) return false;
    return !!(await this.db.getRepository(CrmMensagemWhatsapp).findOne({ where: { waMessageId: waId }, select: { id: true } }));
  }

  private async gravarEntrada(tenantId: string, msg: any, nomePerfil: string | null) {
    if (!msg?.from || await this.jaExiste(msg.id)) return;
    const telefone = normalizarTelefone(msg.from);
    const { texto, tipo } = this.textoDe(msg);
    const conta = await this.contaPeloTelefone(tenantId, telefone);
    const classificacao = classificarMensagem(texto);
    await this.db.getRepository(CrmMensagemWhatsapp).save({
      tenantId, contaId: conta?.id ?? null, telefone, nomePerfil, direcao: 'entrada', origem: 'cliente',
      texto, tipoMidia: tipo, waMessageId: msg.id ?? null, status: 'recebida', classificacao,
      lida: false, enviadaEm: this.quando(msg.timestamp),
    });
    this.eventos.emitir(tenantId, { tipo: 'mensagem', canal: 'whatsapp', telefone });
    if (conta) await this.efeitosNaConta(tenantId, conta, texto);
  }

  /** Cliente respondeu: atualiza último contato, avança a etapa e respeita pedido de parar. */
  async efeitosNaConta(tenantId: string, conta: CrmConta, texto: string | null, canal: 'whatsapp' | 'instagram' = 'whatsapp') {
    const nomeCanal = canal === 'instagram' ? 'Instagram' : 'WhatsApp';
    const repo = this.db.getRepository(CrmConta);
    const ativ = this.db.getRepository(CrmAtividade);
    const dados: Partial<CrmConta> = { ultimoContatoEm: new Date() };
    if (pediuParaParar(texto) && !conta.naoAbordar) {
      dados.naoAbordar = true;
      dados.naoAbordarMotivo = `Pediu pelo ${nomeCanal} para não receber mais mensagens (${hojeBrasil().split('-').reverse().join('/')}).`;
      await ativ.save(ativ.create({
        tenantId, contaId: conta.id, tipo: 'sistema', automatica: true, concluidaEm: new Date(),
        titulo: 'Pediu para não receber mensagens: marcada como "Não abordar"', descricao: texto,
      }));
    } else if (conta.etapa === 'lista_fria' || conta.etapa === 'primeiro_contato') {
      dados.etapa = 'conversa';
      dados.etapaDesde = new Date();
      await this.db.query(
        `UPDATE crm_atividades SET concluida_em = now() WHERE tenant_id = $1 AND conta_id = $2 AND automatica AND concluida_em IS NULL AND prevista_para IS NOT NULL`,
        [tenantId, conta.id],
      );
      await ativ.save([
        ativ.create({
          tenantId, contaId: conta.id, tipo: 'etapa', automatica: true, concluidaEm: new Date(),
          titulo: `Respondeu no ${nomeCanal}: ${conta.etapa === 'lista_fria' ? 'Lista fria' : 'Primeiro contato'} → Em conversa`,
        }),
        ativ.create({
          tenantId, contaId: conta.id, tipo: 'tarefa', automatica: true, titulo: 'Responder e marcar reunião ou demonstração',
          previstaPara: new Date(),
        }),
      ]);
    }
    await repo.update({ id: conta.id, tenantId }, dados);
  }

  private async gravarEco(tenantId: string, msg: any) {
    if (!msg?.to || await this.jaExiste(msg.id)) return;
    const telefone = normalizarTelefone(msg.to);
    const { texto, tipo } = this.textoDe(msg);
    const conta = await this.contaPeloTelefone(tenantId, telefone);
    await this.db.getRepository(CrmMensagemWhatsapp).save({
      tenantId, contaId: conta?.id ?? null, telefone, direcao: 'saida', origem: 'app',
      texto, tipoMidia: tipo, waMessageId: msg.id ?? null, status: 'enviada', lida: true,
      enviadaEm: this.quando(msg.timestamp),
    });
    this.eventos.emitir(tenantId, { tipo: 'mensagem', canal: 'whatsapp', telefone });
    if (conta) await this.db.getRepository(CrmConta).update({ id: conta.id, tenantId }, { ultimoContatoEm: new Date() });
  }

  /**
   * Histórico enviado pela Meta na coexistência: cada conversa (thread) é um
   * cliente; mensagens dele entram como recebidas, as da empresa como respostas
   * pelo app. Tudo já lido e sem mexer na etapa (é passado).
   */
  private async gravarHistorico(tenantId: string, v: any) {
    const repo = this.db.getRepository(CrmMensagemWhatsapp);
    for (const lote of v?.history ?? []) {
      for (const thread of lote?.threads ?? []) {
        const cliente = thread?.id ? normalizarTelefone(String(thread.id)) : null;
        if (!cliente) continue;
        const conta = await this.contaPeloTelefone(tenantId, cliente);
        for (const msg of thread?.messages ?? []) {
          if (!msg?.id || await this.jaExiste(msg.id)) continue;
          const doCliente = normalizarTelefone(String(msg.from ?? '')) === cliente;
          const { texto, tipo } = this.textoDe(msg);
          await repo.save(repo.create({
            tenantId, contaId: conta?.id ?? null, telefone: cliente, direcao: doCliente ? 'entrada' : 'saida',
            origem: doCliente ? 'cliente' : 'app', texto, tipoMidia: tipo, waMessageId: msg.id,
            status: 'historico', classificacao: null, lida: true, enviadaEm: this.quando(msg.timestamp),
          }));
        }
      }
    }
    this.eventos.emitir(tenantId, { tipo: 'historico' });
  }

  private async atualizarStatus(tenantId: string, st: any) {
    if (!st?.id || !st?.status) return;
    const dados: Partial<CrmMensagemWhatsapp> = { status: String(st.status).slice(0, 20) };
    // A Meta diz no aviso de entrega se a mensagem é cobrada e em qual categoria.
    const p = st?.pricing;
    if (p) {
      if (typeof p.billable === 'boolean') dados.cobravel = p.billable;
      if (p.category) dados.categoriaPreco = String(p.category).slice(0, 30).toLowerCase();
      if (p.type) dados.tipoPreco = String(p.type).slice(0, 40).toLowerCase();
    }
    // Falha de entrega: a Meta manda o motivo em errors[]; guarda e registra no log.
    if (String(st.status) === 'failed') {
      const e = Array.isArray(st.errors) ? st.errors[0] : null;
      dados.erro = e ? explicarErroWhatsapp(e) : 'A Meta não informou o motivo.';
      this.log.warn(`Mensagem ${st.id} falhou: ${JSON.stringify(st.errors ?? null).slice(0, 500)}`);
    }
    const repo = this.db.getRepository(CrmMensagemWhatsapp);
    await repo.update({ tenantId, waMessageId: st.id }, dados);
    const m = await repo.findOne({ where: { tenantId, waMessageId: st.id }, select: { telefone: true, canal: true } });
    if (m) this.eventos.emitir(tenantId, { tipo: 'status', canal: m.canal, telefone: m.telefone });
  }

  // ── Custos ────────────────────────────────────────────────

  /** Primeiro e último instante de um mês (AAAA-MM) no horário de Brasília. */
  private limitesDoMes(mes: string) {
    const [a, m] = mes.split('-').map(Number);
    const ini = new Date(Date.UTC(a, m - 1, 1, 3));
    const fim = new Date(Date.UTC(a, m, 1, 3));
    return { ini, fim };
  }

  /**
   * Custo do mês, mensagem a mensagem. Usa o que a Meta informou no aviso de
   * entrega (cobrada ou não, e a categoria); sem essa informação, estima:
   * resposta livre é "serviço" e as primeiras da franquia do mês são grátis.
   * Mensagem que falhou não conta (a Meta só cobra o que foi entregue).
   * Valores em R$ pelos preços que o Francisco cadastrou da tabela da Meta.
   */
  async custos(tenantId: string, mes?: string) {
    const hoje = hojeBrasil();
    const ref = mes && /^\d{4}-\d{2}$/.test(mes) ? mes : hoje.slice(0, 7);
    const c = await this.config(tenantId);
    const precos = c.precos ?? {};
    const franquia = c.franquiaServico ?? 1000;
    const { ini, fim } = this.limitesDoMes(ref);
    const msgs = await this.db.getRepository(CrmMensagemWhatsapp).createQueryBuilder('m')
      .select(['m.id', 'm.enviadaEm', 'm.status', 'm.cobravel', 'm.categoriaPreco', 'm.tipoPreco'])
      .where("m.tenant_id = :t AND m.direcao = :d AND m.origem = :o AND m.canal = 'whatsapp' AND m.enviada_em >= :ini AND m.enviada_em < :fim", { t: tenantId, d: 'saida', o: 'crm', ini, fim })
      .orderBy('m.enviada_em', 'ASC').getMany();

    const CATS = ['service', 'utility', 'marketing', 'authentication'];
    const porCat: Record<string, { enviadas: number; falhas: number; gratis: number; cobradas: number; estimadas: number }> = {};
    for (const k of CATS) porCat[k] = { enviadas: 0, falhas: 0, gratis: 0, cobradas: 0, estimadas: 0 };
    const porDia = new Map<string, { enviadas: number; cobradas: number; custo: number }>();
    let servicoUsado = 0;

    for (const m of msgs) {
      const cat = CATS.includes(m.categoriaPreco ?? '') ? m.categoriaPreco! : 'service';
      const linha = porCat[cat];
      linha.enviadas++;
      const dia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(m.enviadaEm));
      const d = porDia.get(dia) ?? { enviadas: 0, cobradas: 0, custo: 0 };
      d.enviadas++;
      if (m.status === 'failed') { linha.falhas++; porDia.set(dia, d); continue; }
      let cobrada: boolean;
      if (m.cobravel === false) cobrada = false;
      else if (m.cobravel === true) cobrada = true;
      else { cobrada = cat === 'service' ? servicoUsado >= franquia : true; linha.estimadas++; }
      if (cat === 'service') servicoUsado++;
      if (cobrada) { linha.cobradas++; d.cobradas++; d.custo += Number(precos[cat] ?? 0); } else linha.gratis++;
      porDia.set(dia, d);
    }

    const categorias = CATS.map((k) => ({
      categoria: k, ...porCat[k], preco: precos[k] ?? null,
      custo: Math.round(porCat[k].cobradas * Number(precos[k] ?? 0) * 100) / 100,
    }));
    const total = Math.round(categorias.reduce((s, x) => s + x.custo, 0) * 100) / 100;
    // Direct do Instagram: a Meta não cobra por mensagem; entra só para acompanhar o volume.
    const [{ n: igEnviadas }] = await this.db.query(
      `SELECT COUNT(*)::int AS n FROM crm_whatsapp_mensagens WHERE tenant_id = $1 AND canal = 'instagram' AND direcao = 'saida' AND origem = 'crm' AND enviada_em >= $2 AND enviada_em < $3`,
      [tenantId, ini, fim],
    );
    const limite = c.limiteMensal ?? null;
    return {
      mes: ref, franquiaServico: franquia, servicoUsado, servicoRestante: Math.max(franquia - servicoUsado, 0),
      categorias, porDia: Array.from(porDia.entries()).map(([dia, v]) => ({ dia, ...v, custo: Math.round(v.custo * 100) / 100 })),
      total, instagram: { enviadas: igEnviadas, custo: 0 }, limiteMensal: limite, acaoLimite: c.acaoLimite ?? 'avisar',
      percentualLimite: limite ? Math.round((total / limite) * 1000) / 10 : null,
      pausadoPorLimite: !!(limite && c.acaoLimite === 'pausar' && total >= limite),
      precosFaltando: CATS.filter((k) => porCat[k].cobradas > 0 && !(Number(precos[k]) > 0)),
      configurado: CATS.some((k) => Number(precos[k]) > 0),
    };
  }

  async salvarCustosConfig(tenantId: string, dados: { precos?: Record<string, number | null>; franquiaServico?: number; limiteMensal?: number | null; acaoLimite?: 'avisar' | 'pausar' }) {
    const c = await this.config(tenantId);
    const mudar: Partial<CrmWhatsappConfig> = {};
    if (dados.precos) {
      const p: Record<string, number> = {};
      for (const k of ['service', 'utility', 'marketing', 'authentication']) {
        const v = dados.precos[k];
        if (v != null && Number.isFinite(Number(v)) && Number(v) >= 0) p[k] = Math.round(Number(v) * 10000) / 10000;
      }
      mudar.precos = p;
    }
    if (dados.franquiaServico !== undefined) mudar.franquiaServico = dados.franquiaServico;
    if (dados.limiteMensal !== undefined) mudar.limiteMensal = dados.limiteMensal;
    if (dados.acaoLimite) mudar.acaoLimite = dados.acaoLimite;
    if (Object.keys(mudar).length) await this.repoConfig().update({ id: c.id }, mudar);
    return this.custos(tenantId);
  }

  /**
   * Acha a empresa pelo número: WhatsApp e telefones da conta e dos contatos.
   * Compara DDD + últimos 8 dígitos (resolve o nono dígito).
   */
  async contaPeloTelefone(tenantId: string, telefone: string): Promise<CrmConta | null> {
    const chave = chaveTelefone(telefone);
    if (!chave) return null;
    const final8 = chave.slice(2);
    const candidatos: { id: string; textos: string }[] = await this.db.query(
      `SELECT c.id, COALESCE(c.whatsapp, '') || ' ' || COALESCE(c.telefones, '') || ' ' ||
              COALESCE(string_agg(COALESCE(k.whatsapp, '') || ' ' || COALESCE(k.telefone, ''), ' '), '') AS textos
         FROM crm_contas c LEFT JOIN crm_contatos k ON k.conta_id = c.id AND k.tenant_id = c.tenant_id
        WHERE c.tenant_id = $1
        GROUP BY c.id
       HAVING regexp_replace(COALESCE(c.whatsapp, '') || COALESCE(c.telefones, '') ||
              COALESCE(string_agg(COALESCE(k.whatsapp, '') || COALESCE(k.telefone, ''), ''), ''), '[^0-9]', '', 'g') LIKE $2
        ORDER BY max(c.atualizado_em) DESC LIMIT 10`,
      [tenantId, `%${final8}%`],
    );
    for (const cand of candidatos) {
      if (telefonesBR(cand.textos).some((t) => chaveTelefone(t) === chave)) {
        return this.db.getRepository(CrmConta).findOne({ where: { id: cand.id, tenantId } });
      }
    }
    return null;
  }

  // ── Caixa de entrada (admin interno) ──────────────────────

  async conversas(tenantId: string) {
    return this.db.query(
      `SELECT DISTINCT ON (m.canal, m.telefone)
              m.canal, m.telefone, m.texto AS "ultimoTexto", m.direcao AS "ultimaDirecao", m.enviada_em AS "ultimaEm",
              m.classificacao AS "ultimaClassificacao", m.conta_id AS "contaId", c.nome AS "contaNome", c.etapa,
              c.nao_abordar AS "naoAbordar",
              (SELECT nome_perfil FROM crm_whatsapp_mensagens x WHERE x.tenant_id = m.tenant_id AND x.canal = m.canal AND x.telefone = m.telefone AND x.nome_perfil IS NOT NULL ORDER BY enviada_em DESC LIMIT 1) AS "nomePerfil",
              (SELECT COUNT(*)::int FROM crm_whatsapp_mensagens x WHERE x.tenant_id = m.tenant_id AND x.canal = m.canal AND x.telefone = m.telefone AND x.direcao = 'entrada' AND NOT x.lida) AS "naoLidas",
              (SELECT max(enviada_em) FROM crm_whatsapp_mensagens x WHERE x.tenant_id = m.tenant_id AND x.canal = m.canal AND x.telefone = m.telefone AND x.direcao = 'entrada') AS "ultimaEntradaEm"
         FROM crm_whatsapp_mensagens m LEFT JOIN crm_contas c ON c.id = m.conta_id AND c.tenant_id = m.tenant_id
        WHERE m.tenant_id = $1
        ORDER BY m.canal, m.telefone, m.enviada_em DESC`,
      [tenantId],
    ).then((l: any[]) => l.sort((a, b) => new Date(b.ultimaEm).getTime() - new Date(a.ultimaEm).getTime()));
  }

  async conversa(tenantId: string, telefone: string, canal: 'whatsapp' | 'instagram' = 'whatsapp') {
    const msgs = await this.db.getRepository(CrmMensagemWhatsapp).find({
      where: { tenantId, telefone, canal }, order: { enviadaEm: 'DESC' }, take: 300,
    });
    return msgs.reverse();
  }

  async marcarLidas(tenantId: string, telefone: string, canal: 'whatsapp' | 'instagram' = 'whatsapp') {
    const r = await this.db.getRepository(CrmMensagemWhatsapp).update({ tenantId, telefone, canal, direcao: 'entrada', lida: false }, { lida: true });
    if (r.affected) this.eventos.emitir(tenantId, { tipo: 'lidas', canal, telefone });
    return { ok: true };
  }

  async reclassificar(tenantId: string, id: string, classificacao: ClasseWhatsapp | null) {
    const r = await this.db.getRepository(CrmMensagemWhatsapp).update({ id, tenantId }, { classificacao });
    if (!r.affected) throw new NotFoundException('Mensagem não encontrada');
    return { ok: true };
  }

  /** Liga todas as mensagens de uma conversa a uma empresa do CRM. */
  async vincular(tenantId: string, telefone: string, contaId: string, canal: 'whatsapp' | 'instagram' = 'whatsapp') {
    const conta = await this.db.getRepository(CrmConta).findOne({ where: { id: contaId, tenantId } });
    if (!conta) throw new NotFoundException('Empresa não encontrada no CRM');
    const repo = this.db.getRepository(CrmMensagemWhatsapp);
    await repo.update({ tenantId, telefone, canal }, { contaId });
    if (canal === 'whatsapp') {
      if (!conta.whatsapp) await this.db.getRepository(CrmConta).update({ id: contaId, tenantId }, { whatsapp: `+${telefone}` });
    } else {
      // Guarda o @ do Instagram nas redes da empresa, para as próximas conversas se ligarem sozinhas.
      const ultima = await repo.findOne({ where: { tenantId, telefone, canal }, order: { enviadaEm: 'DESC' }, select: { nomePerfil: true } });
      const usuario = ultima?.nomePerfil?.startsWith('@') ? ultima.nomePerfil : null;
      if (usuario && !(conta.redes ?? '').toLowerCase().includes(usuario.slice(1).toLowerCase())) {
        const redes = [conta.redes, `Instagram ${usuario}`].filter(Boolean).join(' · ').slice(0, 400);
        await this.db.getRepository(CrmConta).update({ id: contaId, tenantId }, { redes });
      }
    }
    this.eventos.emitir(tenantId, { tipo: 'conversa', canal, telefone });
    return { ok: true };
  }

  /** Resposta pelo CRM. Só com o envio ligado, dentro de 24h e para quem não pediu para parar. */
  async enviar(tenantId: string, telefone: string, texto: string) {
    const c = { ...(await this.credenciaisEnvio(tenantId)), versao: this.cfg.versao };
    if (!c.envioAtivo) throw new ServiceUnavailableException('O envio pelo CRM está desligado. Responda pelo app do celular por enquanto.');
    if (!c.token || (c.provedor === 'meta' && !c.phoneNumberId)) throw new ServiceUnavailableException('O número ainda não está conectado ao CRM.');
    const custo = await this.custos(tenantId);
    if (custo.pausadoPorLimite) {
      throw new BadRequestException(`O gasto estimado do mês chegou ao limite (R$ ${custo.total.toFixed(2).replace('.', ',')}). O envio pelo CRM está pausado; aumente o limite na tela de custo ou responda pelo app.`);
    }

    const repo = this.db.getRepository(CrmMensagemWhatsapp);
    const ultimaEntrada = await repo.findOne({ where: { tenantId, telefone, canal: 'whatsapp', direcao: 'entrada' }, order: { enviadaEm: 'DESC' } });
    if (!ultimaEntrada) throw new BadRequestException('Este número nunca escreveu para a Infobridge. Pelo CRM só dá para responder quem já conversa com vocês.');
    if (Date.now() - new Date(ultimaEntrada.enviadaEm).getTime() > 24 * 3600 * 1000) {
      throw new BadRequestException('Passaram mais de 24h da última mensagem do cliente. A Meta só libera resposta livre dentro de 24h; responda pelo app do celular.');
    }
    const conta = ultimaEntrada.contaId
      ? await this.db.getRepository(CrmConta).findOne({ where: { id: ultimaEntrada.contaId, tenantId } })
      : await this.contaPeloTelefone(tenantId, telefone);
    if (conta?.naoAbordar) throw new BadRequestException('Esta empresa está marcada como "Não abordar".');

    const url = c.provedor === '360dialog'
      ? 'https://waba-v2.360dialog.io/messages'
      : `https://graph.facebook.com/${c.versao}/${c.phoneNumberId}/messages`;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (c.provedor === '360dialog') headers['D360-API-KEY'] = c.token!; else headers.Authorization = `Bearer ${c.token}`;
    const res = await fetch(url, {
      method: 'POST', headers,
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: telefone, type: 'text', text: { body: texto, preview_url: false } }),
    });
    const corpo: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      this.log.error(`Envio recusado (${res.status}): ${JSON.stringify(corpo?.error ?? corpo).slice(0, 300)}`);
      throw new BadRequestException(`A Meta recusou o envio. ${corpo?.error ? explicarErroWhatsapp(corpo.error) : `Erro ${res.status}`}`);
    }
    const salvo = await repo.save(repo.create({
      tenantId, contaId: conta?.id ?? null, telefone, direcao: 'saida', origem: 'crm', texto, tipoMidia: 'text',
      waMessageId: corpo?.messages?.[0]?.id ?? null, status: 'enviada', lida: true, enviadaEm: new Date(),
    }));
    await repo.update({ tenantId, telefone, canal: 'whatsapp', direcao: 'entrada', lida: false }, { lida: true });
    this.eventos.emitir(tenantId, { tipo: 'mensagem', canal: 'whatsapp', telefone });
    if (conta) await this.db.getRepository(CrmConta).update({ id: conta.id, tenantId }, { ultimoContatoEm: new Date() });
    return salvo;
  }
}
