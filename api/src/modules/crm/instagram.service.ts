import { Injectable, Logger, BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CrmConta, CrmMensagemWhatsapp, CrmWhatsappConfig } from '../../database/entities/crm.entity';
import { classificarMensagem } from './crm.util';
import { WhatsappService } from './whatsapp.service';

/**
 * Direct do Instagram na mesma caixa do CRM (API do Instagram com login do
 * Instagram, no mesmo app da Meta usado para o WhatsApp).
 *
 * Ligação: o Francisco cola o ID e a chave secreta do app do Instagram (painel
 * da Meta → Instagram → Login do Instagram) na tela de conexão e clica em
 * "Conectar o Instagram". O Instagram devolve um código para /crm/instagram, o
 * CRM troca pelo token de 60 dias, assina os avisos de mensagem da conta e
 * renova o token sozinho antes de vencer.
 *
 * Regras (as mesmas da Meta): só responde quem escreveu primeiro, dentro de 24h
 * da última mensagem da pessoa; nunca quem está em "Não abordar"; uma mensagem
 * por clique. A Meta não cobra por mensagem no Instagram.
 */
const ESCOPOS = 'instagram_business_basic,instagram_business_manage_messages';
const VERSAO = () => process.env.INSTAGRAM_GRAPH_VERSION?.trim() || 'v24.0';
const DIA = 24 * 3600 * 1000;

@Injectable()
export class InstagramService {
  private readonly log = new Logger('Instagram');

  constructor(@InjectDataSource() private readonly db: DataSource, private readonly wa: WhatsappService) {}

  // ── Configuração e ligação ────────────────────────────────

  async salvarConfig(tenantId: string, dados: { appId?: string | null; appSecret?: string | null }) {
    const c = await this.wa.config(tenantId);
    const mudar: Partial<CrmWhatsappConfig> = {};
    if (dados.appId !== undefined) mudar.igAppId = dados.appId?.trim() || null;
    if (dados.appSecret) mudar.igAppSecretEnc = this.wa.cifrar(dados.appSecret.trim());
    if (Object.keys(mudar).length) await this.wa.repoConfig().update({ id: c.id }, mudar);
    return this.wa.verConfig(tenantId);
  }

  /** Endereço de autorização do Instagram (a tela abre ele). */
  async enderecoAutorizacao(tenantId: string, redirectUri: string, estado: string) {
    const c = await this.wa.config(tenantId);
    if (!c.igAppId) throw new BadRequestException('Salve o ID do app do Instagram antes de conectar.');
    const q = new URLSearchParams({ client_id: c.igAppId, redirect_uri: redirectUri, response_type: 'code', scope: ESCOPOS, state: estado });
    return { url: `https://www.instagram.com/oauth/authorize?${q.toString()}` };
  }

  private async ig(caminho: string, token: string | null, metodo = 'GET', corpo?: unknown) {
    let res: Response;
    try {
      res = await fetch(`https://graph.instagram.com/${caminho}`, {
        method: metodo,
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
        body: corpo ? JSON.stringify(corpo) : undefined,
      });
    } catch {
      throw new ServiceUnavailableException('Não consegui falar com o Instagram agora. Tente de novo em instantes.');
    }
    const j: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new BadRequestException(`O Instagram recusou (${caminho.split('?')[0]}): ${j?.error?.message ?? j?.error_message ?? res.status}`);
    return j;
  }

  /** Fim da autorização: código → token curto → token de 60 dias → conta → assina os avisos. */
  async conectar(tenantId: string, codigoBruto: string, redirectUri: string) {
    const c = await this.wa.config(tenantId);
    const segredo = this.wa.decifrar(c.igAppSecretEnc);
    if (!c.igAppId || !segredo) throw new BadRequestException('Salve o ID e a chave secreta do app do Instagram antes de conectar.');
    const codigo = codigoBruto.replace(/#_$/, '').trim();

    const form = new URLSearchParams({ client_id: c.igAppId, client_secret: segredo, grant_type: 'authorization_code', redirect_uri: redirectUri, code: codigo });
    const r1 = await fetch('https://api.instagram.com/oauth/access_token', { method: 'POST', body: form })
      .catch(() => { throw new ServiceUnavailableException('Não consegui falar com o Instagram agora. Tente de novo em instantes.'); });
    const j1: any = await r1.json().catch(() => ({}));
    if (!r1.ok) throw new BadRequestException(`O Instagram recusou o código: ${j1?.error_message ?? j1?.error?.message ?? r1.status}`);
    const curto: string | undefined = j1?.access_token ?? j1?.data?.[0]?.access_token;
    if (!curto) throw new BadRequestException('O Instagram não devolveu o token. Tente conectar de novo.');

    const longo = await this.ig(
      `access_token?grant_type=ig_exchange_token&client_secret=${encodeURIComponent(segredo)}&access_token=${encodeURIComponent(curto)}`, null,
    );
    const token: string = longo?.access_token;
    if (!token) throw new BadRequestException('O Instagram não devolveu o token de 60 dias.');
    const expira = new Date(Date.now() + (Number(longo?.expires_in) || 60 * 24 * 3600) * 1000);

    const eu = await this.ig(`${VERSAO()}/me?fields=user_id,username`, token);
    const igUserId = eu?.user_id ? String(eu.user_id) : null;
    if (!igUserId) throw new BadRequestException('Não consegui ler a conta do Instagram conectada.');
    await this.ig(`${VERSAO()}/${encodeURIComponent(igUserId)}/subscribed_apps?subscribed_fields=messages`, token, 'POST');

    await this.wa.repoConfig().update({ id: c.id }, {
      igUserId, igUsuario: eu?.username ?? null, igTokenEnc: this.wa.cifrar(token),
      igTokenExpiraEm: expira, igTokenRenovadoEm: new Date(), igConectadoEm: new Date(),
    });
    return this.wa.verConfig(tenantId);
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

  /**
   * Token em uso, renovado se faltar menos de 15 dias para vencer (a Meta só
   * renova token com mais de 24h e ainda válido). Chamado a cada leitura da
   * caixa, envio e aviso recebido.
   */
  async tokenValido(tenantId: string): Promise<{ token: string; igUserId: string; envioAtivo: boolean } | null> {
    const c = await this.wa.repoConfig().findOne({ where: { tenantId } });
    let token = this.wa.decifrar(c?.igTokenEnc);
    if (!c || !token || !c.igUserId) return null;
    const agora = Date.now();
    const expira = c.igTokenExpiraEm ? new Date(c.igTokenExpiraEm).getTime() : 0;
    const renovado = c.igTokenRenovadoEm ? new Date(c.igTokenRenovadoEm).getTime() : 0;
    if (expira > agora && expira - agora < 15 * DIA && agora - renovado > DIA) {
      try {
        const r = await this.ig(`refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`, null);
        if (r?.access_token) {
          token = r.access_token as string;
          await this.wa.repoConfig().update({ id: c.id }, {
            igTokenEnc: this.wa.cifrar(token), igTokenRenovadoEm: new Date(),
            igTokenExpiraEm: new Date(agora + (Number(r.expires_in) || 60 * 24 * 3600) * 1000),
          });
        }
      } catch (e) {
        this.log.warn(`Não consegui renovar o token do Instagram: ${(e as Error).message}`);
      }
    }
    return { token: token!, igUserId: c.igUserId, envioAtivo: c.igEnvioAtivo };
  }

  // ── Webhook ───────────────────────────────────────────────

  /** Acha a ligação pela conta (entry.id) e confere a assinatura com a chave do app do Instagram ou do app da Meta. */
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
      for (const ev of entry?.messaging ?? []) {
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
        const p = await this.ig(`${VERSAO()}/${encodeURIComponent(pessoa)}?fields=name,username`, t.token).catch(() => null);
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

    const r = await this.ig(`${VERSAO()}/${encodeURIComponent(t.igUserId)}/messages`, t.token, 'POST', { recipient: { id: pessoa }, message: { text: texto } });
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
