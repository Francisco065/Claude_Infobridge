import { Injectable, Logger, BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CrmConta, CrmMensagemWhatsapp, CrmWhatsappConfig } from '../../database/entities/crm.entity';
import { classificarMensagem } from './crm.util';
import { WhatsappService } from './whatsapp.service';

/**
 * Direct do Instagram na mesma caixa do CRM, pela API do Instagram com login
 * unificado (a Meta não libera mais o "login do Instagram" para apps novos).
 *
 * Ligação: no painel da Meta (Instagram → Configuração da API com login
 * unificado) fica uma configuração com instagram_basic e
 * instagram_manage_messages e o endereço de volta /crm/instagram. O Francisco
 * cola o ID dessa configuração na tela de conexão e clica em "Conectar o
 * Instagram". O login da Meta devolve um código para /crm/instagram, o CRM
 * troca pelo token (usuário do sistema de integração, não vence) com o ID e a
 * chave secreta do app da Meta (os mesmos do WhatsApp, passo 1), lê a conta
 * profissional compartilhada, assina as mensagens dela e liga o webhook do
 * Instagram no app.
 *
 * Regras (as mesmas da Meta): só responde quem escreveu primeiro, dentro de 24h
 * da última mensagem da pessoa; nunca quem está em "Não abordar"; uma mensagem
 * por clique. A Meta não cobra por mensagem no Instagram.
 */
const DIA = 24 * 3600 * 1000;

@Injectable()
export class InstagramService {
  private readonly log = new Logger('Instagram');

  constructor(@InjectDataSource() private readonly db: DataSource, private readonly wa: WhatsappService) {}

  private versao() { return process.env.INSTAGRAM_GRAPH_VERSION?.trim() || this.wa.versaoGraph; }

  // ── Configuração e ligação ────────────────────────────────

  async salvarConfig(tenantId: string, dados: { configId?: string | null }) {
    const c = await this.wa.config(tenantId);
    if (dados.configId !== undefined) await this.wa.repoConfig().update({ id: c.id }, { igConfigId: dados.configId?.trim() || null });
    return this.wa.verConfig(tenantId);
  }

  /** Endereço do login unificado (a tela abre ele). */
  async enderecoAutorizacao(tenantId: string, redirectUri: string, estado: string) {
    const c = await this.wa.config(tenantId);
    if (!c.appId) throw new BadRequestException('Salve o App ID do app da Meta no passo 1 antes de conectar o Instagram.');
    if (!c.igConfigId) throw new BadRequestException('Salve o ID da configuração do Instagram antes de conectar.');
    const q = new URLSearchParams({ client_id: c.appId, config_id: c.igConfigId, redirect_uri: redirectUri, response_type: 'code', state: estado });
    return { url: `https://www.facebook.com/dialog/oauth?${q.toString()}` };
  }

  /** Chamada à Graph API do Facebook (o login unificado usa graph.facebook.com). */
  private async ig(caminho: string, token: string | null, metodo = 'GET', corpo?: unknown) {
    let res: Response;
    try {
      res = await fetch(`https://graph.facebook.com/${this.versao()}/${caminho}`, {
        method: metodo,
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
        body: corpo ? JSON.stringify(corpo) : undefined,
      });
    } catch {
      throw new ServiceUnavailableException('Não consegui falar com a Meta agora. Tente de novo em instantes.');
    }
    const j: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new BadRequestException(`A Meta recusou (${caminho.split('?')[0]}): ${j?.error?.message ?? res.status}`);
    return j;
  }

  /** Fim do login: código → token → conta do Instagram → assina as mensagens → webhook do app. */
  async conectar(tenantId: string, codigoBruto: string, redirectUri: string) {
    const c = await this.wa.config(tenantId);
    const segredo = this.wa.decifrar(c.appSecretEnc);
    if (!c.appId || !segredo) throw new BadRequestException('Salve o App ID e a chave secreta do app da Meta no passo 1 antes de conectar.');
    const codigo = codigoBruto.replace(/#_$/, '').trim();

    const q = new URLSearchParams({ client_id: c.appId, client_secret: segredo, redirect_uri: redirectUri, code: codigo });
    const j = await this.ig(`oauth/access_token?${q.toString()}`, null).catch((e: Error) => {
      if (e instanceof BadRequestException) throw new BadRequestException(`A Meta não aceitou o código do login: ${e.message.replace(/^A Meta recusou \([^)]*\): /, '')}`);
      throw e;
    });
    const token: string | undefined = j?.access_token;
    if (!token) throw new BadRequestException('A Meta não devolveu o token. Tente conectar de novo.');
    const expira = Number(j?.expires_in) > 0 ? new Date(Date.now() + Number(j.expires_in) * 1000) : null;

    const contas = await this.ig('me/assigned_instagram_accounts?fields=id,username', token);
    const lista: any[] = Array.isArray(contas?.data) ? contas.data : [];
    if (!lista.length) throw new BadRequestException('Nenhuma conta do Instagram foi compartilhada no login. Conecte de novo e escolha a conta @ da Infobridge.');
    const conta = lista[0];
    const igUserId = String(conta.id);
    await this.ig(`${encodeURIComponent(igUserId)}/subscribed_apps?subscribed_fields=messages`, token, 'POST');

    await this.wa.repoConfig().update({ id: c.id }, {
      igUserId, igUsuario: conta?.username ?? null, igTokenEnc: this.wa.cifrar(token),
      igTokenExpiraEm: expira, igTokenRenovadoEm: new Date(), igConectadoEm: new Date(),
    });
    const aviso = await this.ligarWebhookDoApp(c.appId, segredo, c.verifyToken);
    return { ...(await this.wa.verConfig(tenantId)), ...(aviso ? { aviso } : {}) };
  }

  /**
   * Liga o webhook do objeto Instagram no app da Meta, com o mesmo endereço e o
   * mesmo token de verificação do WhatsApp (a Meta confere chamando o endereço).
   * Devolve um aviso se não der, sem desfazer a ligação.
   */
  private async ligarWebhookDoApp(appId: string, segredo: string, verifyToken: string | null): Promise<string | null> {
    const url = this.wa.urlWebhook();
    if (!url || !verifyToken) return 'Não consegui ligar o webhook do Instagram sozinho: falta o endereço público da API.';
    const corpo = new URLSearchParams({ object: 'instagram', callback_url: url, verify_token: verifyToken, fields: 'messages', access_token: `${appId}|${segredo}` });
    try {
      const res = await fetch(`https://graph.facebook.com/${this.versao()}/${encodeURIComponent(appId)}/subscriptions`, { method: 'POST', body: corpo });
      const j: any = await res.json().catch(() => ({}));
      if (res.ok && j?.success !== false) return null;
      this.log.warn(`Webhook do Instagram no app: ${j?.error?.message ?? res.status}`);
      return `A conta foi conectada, mas a Meta não aceitou ligar o webhook do Instagram (${j?.error?.message ?? res.status}).`;
    } catch {
      return 'A conta foi conectada, mas não consegui falar com a Meta para ligar o webhook do Instagram.';
    }
  }

  async ligarEnvio(tenantId: string, ativo: boolean) {
    const c = await this.wa.config(tenantId);
    if (ativo && !(c.igTokenEnc && c.igUserId)) throw new BadRequestException('Conecte o Instagram antes de ligar a resposta pelo CRM.');
    await this.wa.repoConfig().update({ id: c.id }, { igEnvioAtivo: ativo });
    return this.wa.verConfig(tenantId);
  }

  /** Tira o Instagram do CRM (a conta segue normal no app). */
  async desconectar(tenantId: string) {
    const c = await this.wa.config(tenantId);
    await this.wa.repoConfig().update({ id: c.id }, {
      igTokenEnc: null, igUserId: null, igUsuario: null, igTokenExpiraEm: null, igTokenRenovadoEm: null, igConectadoEm: null, igEnvioAtivo: false,
    });
    return this.wa.verConfig(tenantId);
  }

  /** Token em uso (o do login unificado não vence; se a Meta derrubar, é só conectar de novo). */
  async tokenValido(tenantId: string): Promise<{ token: string; igUserId: string; envioAtivo: boolean } | null> {
    const c = await this.wa.repoConfig().findOne({ where: { tenantId } });
    const token = this.wa.decifrar(c?.igTokenEnc);
    if (!c || !token || !c.igUserId) return null;
    if (c.igTokenExpiraEm && new Date(c.igTokenExpiraEm).getTime() < Date.now()) return null;
    return { token, igUserId: c.igUserId, envioAtivo: c.igEnvioAtivo };
  }

  // ── Webhook ───────────────────────────────────────────────

  /** Acha a ligação pela conta (entry.id) e confere a assinatura com a chave do app da Meta (ou a antiga do app do Instagram). */
  async origemDoAviso(corpo: Buffer | undefined, assinatura: string | undefined, payload: any): Promise<string | null> {
    const ids = Array.from(new Set((payload?.entry ?? []).map((e: any) => (e?.id ? String(e.id) : null)).filter(Boolean))) as string[];
    if (!ids.length) return null;
    const linhas = await this.wa.repoConfig().createQueryBuilder('c').where('c.ig_user_id IN (:...ids)', { ids }).getMany();
    for (const l of linhas) {
      if (this.wa.assinaturaCom(this.wa.decifrar(l.igAppSecretEnc), corpo, assinatura)
        || this.wa.assinaturaCom(this.wa.decifrar(l.appSecretEnc), corpo, assinatura)) return l.tenantId;
    }
    return null;
  }

  async receber(tenantId: string, payload: any) {
    const c = await this.wa.repoConfig().findOne({ where: { tenantId } });
    if (!c?.igUserId) return;
    for (const entry of payload?.entry ?? []) {
      if (String(entry?.id) !== c.igUserId) continue;
      // O aviso pode vir em messaging[] ou em changes[] (campo messages), conforme o login.
      const eventos: any[] = [
        ...(entry?.messaging ?? []),
        ...(entry?.changes ?? []).filter((ch: any) => ch?.field === 'messages' && ch?.value).map((ch: any) => ch.value),
      ];
      for (const ev of eventos) {
        try { await this.gravar(tenantId, c.igUserId, ev); }
        catch (e) { this.log.error(`Falha ao gravar direct: ${(e as Error).message}`); }
      }
    }
  }

  private async gravar(tenantId: string, igUserId: string, ev: any) {
    const msg = ev?.message;
    if (!msg?.mid || msg.is_deleted || msg.is_unsupported) return;
    const repo = this.db.getRepository(CrmMensagemWhatsapp);
    if (await repo.findOne({ where: { waMessageId: msg.mid }, select: { id: true } })) return;
    const eco = !!msg.is_echo || String(ev?.sender?.id) === igUserId;
    const pessoa = String(eco ? ev?.recipient?.id ?? '' : ev?.sender?.id ?? '');
    if (!/^\d{1,20}$/.test(pessoa) || pessoa === igUserId) return;

    const anexos: any[] = Array.isArray(msg.attachments) ? msg.attachments : [];
    const tipo = anexos[0]?.type ? String(anexos[0].type).slice(0, 30) : 'text';
    const texto: string | null = msg.text ?? (anexos.length ? `[${tipo}]` : null);
    const quando = Number(ev?.timestamp) > 0 ? new Date(Number(ev.timestamp)) : new Date();

    // Nome e @ da pessoa: pega uma vez por conversa (a Meta libera para quem escreveu para a conta).
    let nomePerfil: string | null = null;
    const anterior = await repo.findOne({ where: { tenantId, canal: 'instagram', telefone: pessoa }, order: { enviadaEm: 'DESC' } });
    if (anterior?.nomePerfil) nomePerfil = anterior.nomePerfil;
    else {
      const t = await this.tokenValido(tenantId);
      if (t) {
        const p = await this.ig(`${encodeURIComponent(pessoa)}?fields=name,username`, t.token).catch(() => null);
        nomePerfil = p?.username ? `@${p.username}` : p?.name ?? null;
      }
    }
    const conta = anterior?.contaId
      ? await this.db.getRepository(CrmConta).findOne({ where: { id: anterior.contaId, tenantId } })
      : await this.contaPeloUsuario(tenantId, nomePerfil);

    await repo.save(repo.create({
      tenantId, canal: 'instagram', contaId: conta?.id ?? null, telefone: pessoa, nomePerfil,
      direcao: eco ? 'saida' : 'entrada', origem: eco ? 'app' : 'cliente', texto, tipoMidia: tipo, waMessageId: msg.mid,
      status: eco ? 'enviada' : 'recebida', classificacao: eco ? null : classificarMensagem(texto), lida: eco, enviadaEm: quando,
    }));
    this.wa.eventos.emitir(tenantId, { tipo: 'mensagem', canal: 'instagram', telefone: pessoa });
    if (!conta) return;
    if (eco) await this.db.getRepository(CrmConta).update({ id: conta.id, tenantId }, { ultimoContatoEm: new Date() });
    else await this.wa.efeitosNaConta(tenantId, conta, texto, 'instagram');
  }

  /** Acha a empresa pelo @ do Instagram escrito nas redes da conta. */
  async contaPeloUsuario(tenantId: string, nomePerfil: string | null): Promise<CrmConta | null> {
    const usuario = nomePerfil?.startsWith('@') ? nomePerfil.slice(1).toLowerCase() : null;
    if (!usuario || usuario.length < 3) return null;
    const lista = await this.db.getRepository(CrmConta).createQueryBuilder('c')
      .where("c.tenant_id = :t AND lower(c.redes) LIKE :u ESCAPE '\\'", { t: tenantId, u: `%${usuario.replace(/[%_\\]/g, '\\$&')}%` })
      .orderBy('c.atualizado_em', 'DESC').take(10).getMany();
    const re = new RegExp(`(^|[^a-z0-9._])${usuario.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9._])`);
    return lista.find((c) => re.test((c.redes ?? '').toLowerCase())) ?? null;
  }

  // ── Resposta pelo CRM ─────────────────────────────────────

  async enviar(tenantId: string, pessoa: string, texto: string) {
    const t = await this.tokenValido(tenantId);
    if (!t) throw new ServiceUnavailableException('O Instagram ainda não está conectado ao CRM.');
    if (!t.envioAtivo) throw new ServiceUnavailableException('A resposta pelo CRM no Instagram está desligada. Responda pelo app do Instagram por enquanto.');
    if (Buffer.byteLength(texto, 'utf8') > 1000) throw new BadRequestException('O Instagram aceita até 1.000 caracteres por mensagem. Encurte o texto.');

    const repo = this.db.getRepository(CrmMensagemWhatsapp);
    const ultimaEntrada = await repo.findOne({ where: { tenantId, canal: 'instagram', telefone: pessoa, direcao: 'entrada' }, order: { enviadaEm: 'DESC' } });
    if (!ultimaEntrada) throw new BadRequestException('Esta pessoa nunca escreveu para a Infobridge no Instagram. Pelo CRM só dá para responder quem chamou primeiro.');
    if (Date.now() - new Date(ultimaEntrada.enviadaEm).getTime() > DIA) {
      throw new BadRequestException('Passaram mais de 24h da última mensagem da pessoa. O Instagram só libera resposta dentro de 24h; responda pelo app.');
    }
    const conta = ultimaEntrada.contaId ? await this.db.getRepository(CrmConta).findOne({ where: { id: ultimaEntrada.contaId, tenantId } }) : null;
    if (conta?.naoAbordar) throw new BadRequestException('Esta empresa está marcada como "Não abordar".');

    const r = await this.ig(`${encodeURIComponent(t.igUserId)}/messages`, t.token, 'POST', { recipient: { id: pessoa }, message: { text: texto } });
    const salvo = await repo.save(repo.create({
      tenantId, canal: 'instagram', contaId: conta?.id ?? null, telefone: pessoa, nomePerfil: ultimaEntrada.nomePerfil,
      direcao: 'saida', origem: 'crm', texto, tipoMidia: 'text', waMessageId: r?.message_id ?? null, status: 'enviada', lida: true, enviadaEm: new Date(),
    }));
    await repo.update({ tenantId, canal: 'instagram', telefone: pessoa, direcao: 'entrada', lida: false }, { lida: true });
    this.wa.eventos.emitir(tenantId, { tipo: 'mensagem', canal: 'instagram', telefone: pessoa });
    if (conta) await this.db.getRepository(CrmConta).update({ id: conta.id, tenantId }, { ultimoContatoEm: new Date() });
    return salvo;
  }
}
