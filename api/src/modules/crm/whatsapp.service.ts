import { Injectable, Logger, BadRequestException, ServiceUnavailableException, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { createHmac, timingSafeEqual } from 'crypto';
import { CrmConta, CrmMensagemWhatsapp, CrmAtividade, ClasseWhatsapp } from '../../database/entities/crm.entity';
import {
  classificarMensagem, pediuParaParar, chaveTelefone, normalizarTelefone, telefonesBR, hojeBrasil,
} from './crm.util';

/**
 * Caixa de WhatsApp do CRM, ligada ao número do Infobridge pela API oficial
 * da Meta (WhatsApp Cloud API), com o mesmo número também no app do celular
 * (coexistência).
 *
 * Configuração (variáveis do serviço da API no Railway; nunca no código):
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

  constructor(@InjectDataSource() private readonly db: DataSource) {}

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
      versao: e.WHATSAPP_GRAPH_VERSION?.trim() || 'v21.0',
    };
  }

  /** Situação da ligação, sem expor segredo nenhum. */
  status(tenantId: string) {
    const c = this.cfg;
    const recebe = !!(c.tenantId && ((c.verifyToken && c.appSecret) || c.chaveWebhook));
    return {
      recebimento: recebe ? 'ligado' : 'desligado',
      envio: c.envioAtivo && c.token && (c.provedor === '360dialog' || c.phoneNumberId) ? 'ligado' : 'desligado',
      provedor: c.provedor,
      tenantConfere: c.tenantId ? c.tenantId === tenantId : null,
      seuTenantId: tenantId,
      faltando: [
        !c.tenantId && 'WHATSAPP_TENANT_ID',
        !c.chaveWebhook && !c.verifyToken && 'WHATSAPP_VERIFY_TOKEN',
        !c.chaveWebhook && !c.appSecret && 'WHATSAPP_APP_SECRET',
        !c.token && 'WHATSAPP_TOKEN',
        c.provedor === 'meta' && !c.phoneNumberId && 'WHATSAPP_PHONE_NUMBER_ID',
      ].filter(Boolean),
      caminhoWebhook: '/api/v1/whatsapp/webhook',
    };
  }

  // ── Webhook (público, chamado pela Meta) ──────────────────

  verificar(modo?: string, token?: string, desafio?: string): string | null {
    const c = this.cfg;
    if (modo === 'subscribe' && c.verifyToken && token === c.verifyToken && desafio) return desafio;
    return null;
  }

  assinaturaValida(corpo: Buffer | undefined, assinatura?: string): boolean {
    const segredo = this.cfg.appSecret;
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
  async receber(payload: any) {
    const c = this.cfg;
    if (!c.tenantId) { this.log.warn('Webhook recebido sem WHATSAPP_TENANT_ID: ignorado'); return; }
    for (const entry of payload?.entry ?? []) {
      for (const change of entry?.changes ?? []) {
        const v = change?.value ?? {};
        if (c.phoneNumberId && v?.metadata?.phone_number_id && v.metadata.phone_number_id !== c.phoneNumberId) continue;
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
    if (conta) await this.efeitosNaConta(tenantId, conta, texto);
  }

  /** Cliente respondeu: atualiza último contato, avança a etapa e respeita pedido de parar. */
  private async efeitosNaConta(tenantId: string, conta: CrmConta, texto: string | null) {
    const repo = this.db.getRepository(CrmConta);
    const ativ = this.db.getRepository(CrmAtividade);
    const dados: Partial<CrmConta> = { ultimoContatoEm: new Date() };
    if (pediuParaParar(texto) && !conta.naoAbordar) {
      dados.naoAbordar = true;
      dados.naoAbordarMotivo = `Pediu pelo WhatsApp para não receber mais mensagens (${hojeBrasil().split('-').reverse().join('/')}).`;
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
          titulo: `Respondeu no WhatsApp: ${conta.etapa === 'lista_fria' ? 'Lista fria' : 'Primeiro contato'} → Em conversa`,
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
  }

  private async atualizarStatus(tenantId: string, st: any) {
    if (!st?.id || !st?.status) return;
    await this.db.getRepository(CrmMensagemWhatsapp).update({ tenantId, waMessageId: st.id }, { status: String(st.status).slice(0, 20) });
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
      `SELECT DISTINCT ON (m.telefone)
              m.telefone, m.texto AS "ultimoTexto", m.direcao AS "ultimaDirecao", m.enviada_em AS "ultimaEm",
              m.classificacao AS "ultimaClassificacao", m.conta_id AS "contaId", c.nome AS "contaNome", c.etapa,
              c.nao_abordar AS "naoAbordar",
              (SELECT nome_perfil FROM crm_whatsapp_mensagens x WHERE x.tenant_id = m.tenant_id AND x.telefone = m.telefone AND x.nome_perfil IS NOT NULL ORDER BY enviada_em DESC LIMIT 1) AS "nomePerfil",
              (SELECT COUNT(*)::int FROM crm_whatsapp_mensagens x WHERE x.tenant_id = m.tenant_id AND x.telefone = m.telefone AND x.direcao = 'entrada' AND NOT x.lida) AS "naoLidas",
              (SELECT max(enviada_em) FROM crm_whatsapp_mensagens x WHERE x.tenant_id = m.tenant_id AND x.telefone = m.telefone AND x.direcao = 'entrada') AS "ultimaEntradaEm"
         FROM crm_whatsapp_mensagens m LEFT JOIN crm_contas c ON c.id = m.conta_id AND c.tenant_id = m.tenant_id
        WHERE m.tenant_id = $1
        ORDER BY m.telefone, m.enviada_em DESC`,
      [tenantId],
    ).then((l: any[]) => l.sort((a, b) => new Date(b.ultimaEm).getTime() - new Date(a.ultimaEm).getTime()));
  }

  async conversa(tenantId: string, telefone: string) {
    const msgs = await this.db.getRepository(CrmMensagemWhatsapp).find({
      where: { tenantId, telefone }, order: { enviadaEm: 'DESC' }, take: 300,
    });
    return msgs.reverse();
  }

  async marcarLidas(tenantId: string, telefone: string) {
    await this.db.getRepository(CrmMensagemWhatsapp).update({ tenantId, telefone, direcao: 'entrada', lida: false }, { lida: true });
    return { ok: true };
  }

  async reclassificar(tenantId: string, id: string, classificacao: ClasseWhatsapp | null) {
    const r = await this.db.getRepository(CrmMensagemWhatsapp).update({ id, tenantId }, { classificacao });
    if (!r.affected) throw new NotFoundException('Mensagem não encontrada');
    return { ok: true };
  }

  /** Liga todas as mensagens de um número a uma empresa do CRM. */
  async vincular(tenantId: string, telefone: string, contaId: string) {
    const conta = await this.db.getRepository(CrmConta).findOne({ where: { id: contaId, tenantId } });
    if (!conta) throw new NotFoundException('Empresa não encontrada no CRM');
    await this.db.getRepository(CrmMensagemWhatsapp).update({ tenantId, telefone }, { contaId });
    if (!conta.whatsapp) await this.db.getRepository(CrmConta).update({ id: contaId, tenantId }, { whatsapp: `+${telefone}` });
    return { ok: true };
  }

  /** Resposta pelo CRM. Só com o envio ligado, dentro de 24h e para quem não pediu para parar. */
  async enviar(tenantId: string, telefone: string, texto: string) {
    const c = this.cfg;
    if (!c.envioAtivo) throw new ServiceUnavailableException('O envio pelo CRM está desligado. Responda pelo app do celular por enquanto.');
    if (!c.token || (c.provedor === 'meta' && !c.phoneNumberId)) throw new ServiceUnavailableException('WhatsApp ainda não está configurado no servidor.');
    if (c.tenantId && c.tenantId !== tenantId) throw new BadRequestException('Este login não é o da caixa de WhatsApp configurada.');

    const repo = this.db.getRepository(CrmMensagemWhatsapp);
    const ultimaEntrada = await repo.findOne({ where: { tenantId, telefone, direcao: 'entrada' }, order: { enviadaEm: 'DESC' } });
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
    if (c.provedor === '360dialog') headers['D360-API-KEY'] = c.token; else headers.Authorization = `Bearer ${c.token}`;
    const res = await fetch(url, {
      method: 'POST', headers,
      body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to: telefone, type: 'text', text: { body: texto, preview_url: false } }),
    });
    const corpo: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      this.log.error(`Envio recusado (${res.status}): ${JSON.stringify(corpo?.error ?? corpo).slice(0, 300)}`);
      throw new BadRequestException(`A Meta recusou o envio: ${corpo?.error?.message ?? res.status}`);
    }
    const salvo = await repo.save(repo.create({
      tenantId, contaId: conta?.id ?? null, telefone, direcao: 'saida', origem: 'crm', texto, tipoMidia: 'text',
      waMessageId: corpo?.messages?.[0]?.id ?? null, status: 'enviada', lida: true, enviadaEm: new Date(),
    }));
    await repo.update({ tenantId, telefone, direcao: 'entrada', lida: false }, { lida: true });
    if (conta) await this.db.getRepository(CrmConta).update({ id: conta.id, tenantId }, { ultimoContatoEm: new Date() });
    return salvo;
  }
}
