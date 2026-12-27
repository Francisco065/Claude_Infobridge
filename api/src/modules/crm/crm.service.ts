import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager, In } from 'typeorm';
import {
  CrmConta, CrmContato, CrmAtividade, CrmMensagemWhatsapp, EtapaCrm, ETAPAS_CRM,
} from '../../database/entities/crm.entity';
import { Empresa } from '../../database/entities/empresa.entity';
import { Usuario } from '../../database/entities/usuario.entity';
import { PropostaComercial } from '../../database/entities/proposta-comercial.entity';
import {
  FiltroContasDto, CriarContaDto, AtualizarContaDto, ContatoDto, AtividadeDto,
  AtualizarAtividadeDto, WhatsappManualDto, ImportarDto,
} from './crm.dto';
import {
  hojeBrasil, somarDias, noveDaManha, diaUtil, extrairCnpj, chaveImportacao, semAcento,
} from './crm.util';

export const NOME_ETAPA: Record<EtapaCrm, string> = {
  lista_fria: 'Lista fria',
  primeiro_contato: 'Primeiro contato',
  conversa: 'Em conversa',
  reuniao: 'Reunião / demonstração',
  proposta: 'Proposta',
  piloto: 'Piloto',
  cliente: 'Cliente',
  perdido: 'Perdido',
};

/** Follow-ups que o sistema agenda sozinho quando a conta entra na etapa. */
const FOLLOW_UPS: Partial<Record<EtapaCrm, { dias: number; titulo: string }[]>> = {
  primeiro_contato: [{ dias: 3, titulo: 'Cobrar retorno do primeiro contato' }],
  conversa: [{ dias: 2, titulo: 'Marcar reunião ou demonstração' }],
  reuniao: [{ dias: 1, titulo: 'Mandar a proposta depois da reunião' }],
  proposta: [{ dias: 2, titulo: 'Cobrar retorno da proposta' }],
  piloto: [
    { dias: 7, titulo: 'Piloto: conversa do dia 7 (primeiros resultados)' },
    { dias: 15, titulo: 'Piloto: conversa do dia 15 (meio do piloto)' },
    { dias: 25, titulo: 'Piloto: conversa do dia 25 (fechamento)' },
  ],
  cliente: [
    { dias: 7, titulo: 'Conferir a implantação com o cliente' },
    { dias: 30, titulo: 'Primeira reunião de resultados' },
  ],
};

/** lower() sem acento, sem depender da extensão unaccent. */
const semAcentoSql = (expr: string) =>
  `translate(lower(${expr}), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')`;

const ORDEM_PRIORIDADE = `CASE c.prioridade WHEN 'A' THEN 1 WHEN 'B' THEN 2 WHEN 'C' THEN 3 WHEN 'D' THEN 4 ELSE 5 END`;

const CAMPOS_LISTA: (keyof CrmConta)[] = [
  'id', 'nome', 'cnpj', 'tipo', 'segmento', 'bairro', 'cidade', 'uf', 'telefones', 'whatsapp', 'email',
  'prioridade', 'etapa', 'etapaDesde', 'valorMensalEstimado', 'frotaEstimada', 'responsavel',
  'ultimoContatoEm', 'naoAbordar', 'relacaoInsignia', 'empresaId', 'propostaId', 'pilotoInicio',
  'pilotoFim', 'posVendaFase', 'saude', 'renovacaoEm', 'clienteDesde', 'alertas', 'porte', 'origem',
  'atualizadoEm',
];

/**
 * CRM comercial da Infobridge. Tudo filtrado por tenant_id; empresa e
 * proposta ligadas precisam ser do mesmo tenant.
 */
@Injectable()
export class CrmService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  private contas(m?: EntityManager) { return (m ?? this.db.manager).getRepository(CrmConta); }
  private atividades(m?: EntityManager) { return (m ?? this.db.manager).getRepository(CrmAtividade); }

  async nomeDoUsuario(tenantId: string, userId?: string): Promise<string | null> {
    if (!userId) return null;
    const u = await this.db.getRepository(Usuario).findOne({ where: { id: userId, tenantId } });
    return u?.nome ?? null;
  }

  // ── Leitura ───────────────────────────────────────────────

  async listar(tenantId: string, f: FiltroContasDto) {
    const porPagina = f.porPagina ?? 50;
    const pagina = f.pagina ?? 1;
    const qb = this.contas().createQueryBuilder('c')
      .select(CAMPOS_LISTA.map((k) => `c.${k}`))
      .where('c.tenant_id = :tenantId', { tenantId });
    if (f.etapa) qb.andWhere('c.etapa = :etapa', { etapa: f.etapa });
    if (f.prioridade) qb.andWhere('c.prioridade = :prioridade', { prioridade: f.prioridade });
    if (f.naoAbordar === 'sim') qb.andWhere('c.nao_abordar = true');
    if (f.naoAbordar === 'nao') qb.andWhere('c.nao_abordar = false');
    if (f.insignia === 'sim') qb.andWhere("COALESCE(c.relacao_insignia, '') <> ''");
    if (f.comWhatsapp === 'sim') qb.andWhere("COALESCE(c.whatsapp, '') <> ''");
    const b = f.busca?.trim();
    if (b) {
      const dig = b.replace(/\D/g, '');
      const campos = ['c.nome', "COALESCE(c.razao_social, '')", "COALESCE(c.bairro, '')", "COALESCE(c.segmento, '')"];
      const porTexto = campos.map((c) => `${semAcentoSql(c)} LIKE :b`);
      if (dig.length >= 4) {
        porTexto.push("COALESCE(c.cnpj, '') LIKE :dig");
        porTexto.push("regexp_replace(COALESCE(c.telefones, '') || ' ' || COALESCE(c.whatsapp, ''), '[^0-9]', '', 'g') LIKE :dig");
      }
      qb.andWhere(`(${porTexto.join(' OR ')})`, { b: `%${semAcento(b)}%`, dig: `%${dig}%` });
    }
    switch (f.ordem) {
      case 'nome': qb.orderBy('c.nome', 'ASC'); break;
      case 'recentes': qb.orderBy('c.atualizado_em', 'DESC'); break;
      default: qb.orderBy(ORDEM_PRIORIDADE, 'ASC').addOrderBy('c.nome', 'ASC');
    }
    const [itens, total] = await qb.skip((pagina - 1) * porPagina).take(porPagina).getManyAndCount();
    const proximas = await this.proximasAcoes(tenantId, itens.map((i) => i.id));
    return {
      total, pagina, porPagina,
      itens: itens.map((i) => ({ ...i, proximaAcao: proximas.get(i.id) ?? null })),
    };
  }

  /** Próximo follow-up em aberto de cada conta. */
  private async proximasAcoes(tenantId: string, ids: string[]) {
    const mapa = new Map<string, { titulo: string; previstaPara: Date }>();
    if (ids.length === 0) return mapa;
    const linhas: { conta_id: string; titulo: string; prevista_para: Date }[] = await this.db.query(
      `SELECT DISTINCT ON (conta_id) conta_id, titulo, prevista_para
         FROM crm_atividades
        WHERE tenant_id = $1 AND conta_id = ANY($2) AND concluida_em IS NULL AND prevista_para IS NOT NULL
        ORDER BY conta_id, prevista_para ASC`,
      [tenantId, ids],
    );
    for (const l of linhas) mapa.set(l.conta_id, { titulo: l.titulo, previstaPara: l.prevista_para });
    return mapa;
  }

  /** Números do painel: funil, follow-ups, lista fria e pós-venda. */
  async painel(tenantId: string) {
    const amanha = noveDaManha(somarDias(hojeBrasil(), 1));
    const [porEtapa, porPrioridade, follow, saude, pilotos, naoLidas, totais] = await Promise.all([
      this.db.query(
        `SELECT etapa, COUNT(*)::int AS quantidade, COALESCE(SUM(valor_mensal_estimado), 0)::float AS valor,
                COUNT(*) FILTER (WHERE nao_abordar)::int AS nao_abordar
           FROM crm_contas WHERE tenant_id = $1 GROUP BY etapa`, [tenantId]),
      this.db.query(
        `SELECT COALESCE(prioridade, '-') AS prioridade, COUNT(*)::int AS quantidade
           FROM crm_contas WHERE tenant_id = $1 AND etapa = 'lista_fria' AND NOT nao_abordar GROUP BY 1 ORDER BY 1`, [tenantId]),
      this.db.query(
        `SELECT COUNT(*) FILTER (WHERE prevista_para < date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')::int AS atrasados,
                COUNT(*) FILTER (WHERE prevista_para < $2)::int AS ate_hoje,
                COUNT(*)::int AS abertos
           FROM crm_atividades WHERE tenant_id = $1 AND concluida_em IS NULL AND prevista_para IS NOT NULL`, [tenantId, amanha]),
      this.db.query(
        `SELECT COALESCE(saude, 'sem') AS saude, COUNT(*)::int AS quantidade
           FROM crm_contas WHERE tenant_id = $1 AND etapa = 'cliente' GROUP BY 1`, [tenantId]),
      this.db.query(
        `SELECT id, nome, piloto_inicio, piloto_fim FROM crm_contas
          WHERE tenant_id = $1 AND etapa = 'piloto' ORDER BY piloto_fim NULLS LAST LIMIT 20`, [tenantId]),
      this.db.query(
        `SELECT COUNT(*)::int AS n FROM crm_whatsapp_mensagens WHERE tenant_id = $1 AND direcao = 'entrada' AND NOT lida`, [tenantId]),
      this.db.query(
        `SELECT COUNT(*)::int AS total,
                COUNT(*) FILTER (WHERE etapa NOT IN ('lista_fria'))::int AS trabalhadas,
                COUNT(*) FILTER (WHERE etapa = 'cliente')::int AS clientes,
                COUNT(*) FILTER (WHERE etapa = 'perdido')::int AS perdidas,
                COUNT(*) FILTER (WHERE COALESCE(relacao_insignia, '') <> '')::int AS insignia,
                COUNT(*) FILTER (WHERE ultimo_contato_em >= now() - interval '7 days')::int AS contatadas_7d
           FROM crm_contas WHERE tenant_id = $1`, [tenantId]),
    ]);
    const etapas = ETAPAS_CRM.map((e) => {
      const l = porEtapa.find((x: any) => x.etapa === e);
      return { etapa: e, nome: NOME_ETAPA[e], quantidade: l?.quantidade ?? 0, valor: l?.valor ?? 0, naoAbordar: l?.nao_abordar ?? 0 };
    });
    const t = totais[0] ?? {};
    const fechadas = (t.clientes ?? 0) + (t.perdidas ?? 0);
    return {
      etapas,
      listaFriaPorPrioridade: porPrioridade,
      followUps: follow[0] ?? { atrasados: 0, ate_hoje: 0, abertos: 0 },
      saudeClientes: saude,
      pilotos,
      whatsappNaoLidas: naoLidas[0]?.n ?? 0,
      totais: {
        total: t.total ?? 0,
        trabalhadas: t.trabalhadas ?? 0,
        clientes: t.clientes ?? 0,
        perdidas: t.perdidas ?? 0,
        insignia: t.insignia ?? 0,
        contatadas7d: t.contatadas_7d ?? 0,
        taxaGanho: fechadas > 0 ? Math.round(((t.clientes ?? 0) / fechadas) * 1000) / 10 : null,
      },
    };
  }

  /** Follow-ups em aberto até daqui a N dias (inclui atrasados). */
  async agenda(tenantId: string, dias = 7) {
    const limite = noveDaManha(somarDias(hojeBrasil(), dias + 1));
    return this.db.query(
      `SELECT a.id, a.conta_id AS "contaId", a.tipo, a.titulo, a.descricao, a.prevista_para AS "previstaPara",
              a.automatica, c.nome AS "contaNome", c.etapa, c.prioridade, c.whatsapp, c.telefones, c.nao_abordar AS "naoAbordar"
         FROM crm_atividades a JOIN crm_contas c ON c.id = a.conta_id AND c.tenant_id = a.tenant_id
        WHERE a.tenant_id = $1 AND a.concluida_em IS NULL AND a.prevista_para IS NOT NULL AND a.prevista_para < $2
        ORDER BY a.prevista_para ASC LIMIT 500`,
      [tenantId, limite],
    );
  }

  async buscar(tenantId: string, id: string) {
    const conta = await this.contas().findOne({ where: { id, tenantId } });
    if (!conta) throw new NotFoundException('Empresa não encontrada no CRM');
    const [contatos, atividades, mensagens, propostas, empresa] = await Promise.all([
      this.db.getRepository(CrmContato).find({ where: { tenantId, contaId: id }, order: { principal: 'DESC', nome: 'ASC' } }),
      this.atividades().find({ where: { tenantId, contaId: id }, order: { criadoEm: 'DESC' }, take: 300 }),
      this.db.getRepository(CrmMensagemWhatsapp).find({ where: { tenantId, contaId: id }, order: { enviadaEm: 'DESC' }, take: 200 }),
      this.propostasDaConta(tenantId, conta),
      conta.empresaId ? this.db.getRepository(Empresa).findOne({ where: { id: conta.empresaId, tenantId }, select: { id: true, nome: true, cnpj: true } }) : null,
    ]);
    return { ...conta, contatos, atividades, mensagens: mensagens.reverse(), propostas, empresa };
  }

  private async propostasDaConta(tenantId: string, c: CrmConta) {
    const conds: string[] = [];
    const params: unknown[] = [tenantId];
    if (c.propostaId) { params.push(c.propostaId); conds.push(`id = $${params.length}`); }
    if (c.empresaId) { params.push(c.empresaId); conds.push(`empresa_id = $${params.length}`); }
    if (c.cnpj) { params.push(c.cnpj); conds.push(`cliente_cnpj = $${params.length}`); }
    if (conds.length === 0) return [];
    return this.db.query(
      `SELECT id, ano, numero, status, total_mensal::float AS "totalMensal", total_unico::float AS "totalUnico",
              quantidade_veiculos AS "quantidadeVeiculos", data_emissao AS "dataEmissao", cliente_nome AS "clienteNome"
         FROM propostas_comerciais WHERE tenant_id = $1 AND (${conds.join(' OR ')})
        ORDER BY ano DESC, numero DESC LIMIT 20`,
      params,
    );
  }

  // ── Escrita ───────────────────────────────────────────────

  private async conferirEmpresa(tenantId: string, empresaId?: string | null) {
    if (!empresaId) return;
    const existe = await this.db.getRepository(Empresa).findOne({ where: { id: empresaId, tenantId } });
    if (!existe) throw new NotFoundException('Empresa do sistema não encontrada');
  }

  private async conferirProposta(tenantId: string, propostaId?: string | null) {
    if (!propostaId) return null;
    const p = await this.db.getRepository(PropostaComercial).findOne({ where: { id: propostaId, tenantId } });
    if (!p) throw new NotFoundException('Proposta não encontrada');
    return p;
  }

  async criar(tenantId: string, userId: string | undefined, dto: CriarContaDto) {
    const autor = await this.nomeDoUsuario(tenantId, userId);
    const etapa = dto.etapa ?? 'lista_fria';
    const id = await this.db.transaction(async (m) => {
      const dados = this.limpar(dto);
      const nova = this.contas(m).create({
        ...dados,
        ...this.efeitosDaEtapa({} as CrmConta, etapa, dados),
        tenantId, etapa, etapaDesde: new Date(),
        responsavel: dto.responsavel ?? autor,
        origem: dto.origem ?? 'Cadastro manual',
      });
      const salva = await this.contas(m).save(nova);
      await this.atividades(m).save(this.atividades(m).create({
        tenantId, contaId: salva.id, tipo: 'sistema', titulo: `Empresa cadastrada no CRM (${NOME_ETAPA[etapa]})`,
        autor, automatica: true, concluidaEm: new Date(),
      }));
      await this.agendarFollowUps(m, tenantId, salva, etapa, autor);
      return salva.id;
    });
    return this.buscar(tenantId, id);
  }

  /** Tira campos que não são colunas e normaliza vazios. */
  private limpar(dto: Partial<AtualizarContaDto>): Partial<CrmConta> {
    const { semFollowUp, ...resto } = dto as AtualizarContaDto;
    void semFollowUp;
    const saida: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(resto)) if (v !== undefined) saida[k] = typeof v === 'string' ? v.trim() : v;
    if (typeof saida.uf === 'string') saida.uf = (saida.uf as string).toUpperCase();
    if (typeof saida.prioridade === 'string') saida.prioridade = (saida.prioridade as string).toUpperCase();
    return saida as Partial<CrmConta>;
  }

  async atualizar(tenantId: string, userId: string | undefined, id: string, dto: AtualizarContaDto) {
    const atual = await this.contas().findOne({ where: { id, tenantId } });
    if (!atual) throw new NotFoundException('Empresa não encontrada no CRM');
    if (dto.empresaId !== undefined) await this.conferirEmpresa(tenantId, dto.empresaId);
    if (dto.propostaId !== undefined) await this.conferirProposta(tenantId, dto.propostaId);
    const autor = await this.nomeDoUsuario(tenantId, userId);
    const novaEtapa = dto.etapa && dto.etapa !== atual.etapa ? dto.etapa : null;

    await this.db.transaction(async (m) => {
      const dados = this.limpar(dto);
      if (novaEtapa) {
        Object.assign(dados, this.efeitosDaEtapa(atual, novaEtapa, dados));
      }
      if (dto.naoAbordar === true && !atual.naoAbordar) {
        await this.atividades(m).save(this.atividades(m).create({
          tenantId, contaId: id, tipo: 'sistema', autor, automatica: true, concluidaEm: new Date(),
          titulo: 'Marcada como "Não abordar"', descricao: dto.naoAbordarMotivo ?? null,
        }));
      }
      if (dto.naoAbordar === false && atual.naoAbordar) {
        dados.naoAbordarMotivo = null;
        await this.atividades(m).save(this.atividades(m).create({
          tenantId, contaId: id, tipo: 'sistema', autor, automatica: true, concluidaEm: new Date(),
          titulo: 'Liberada para abordagem de novo',
        }));
      }
      if (Object.keys(dados).length) await this.contas(m).update({ id, tenantId }, dados);
      if (novaEtapa) {
        await this.registrarMudancaEtapa(m, tenantId, atual, novaEtapa, autor, dto.motivoPerda ?? null);
        if (!dto.semFollowUp) await this.agendarFollowUps(m, tenantId, { ...atual, ...dados } as CrmConta, novaEtapa, autor);
      }
    });
    return this.buscar(tenantId, id);
  }

  /** Campos que mudam junto com a etapa (datas de piloto, pós-venda). */
  private efeitosDaEtapa(atual: CrmConta, etapa: EtapaCrm, dados: Partial<CrmConta>): Partial<CrmConta> {
    const hoje = hojeBrasil();
    const ef: Partial<CrmConta> = { etapa, etapaDesde: new Date() };
    if (etapa === 'piloto') {
      const inicio = dados.pilotoInicio ?? atual.pilotoInicio ?? hoje;
      ef.pilotoInicio = inicio;
      ef.pilotoFim = dados.pilotoFim ?? atual.pilotoFim ?? somarDias(inicio, 30);
    }
    if (etapa === 'cliente') {
      ef.clienteDesde = dados.clienteDesde ?? atual.clienteDesde ?? hoje;
      ef.posVendaFase = dados.posVendaFase ?? atual.posVendaFase ?? 'implantacao';
      ef.saude = dados.saude ?? atual.saude ?? 'verde';
      ef.renovacaoEm = dados.renovacaoEm ?? atual.renovacaoEm ?? somarDias(ef.clienteDesde, 365);
    }
    return ef;
  }

  private async registrarMudancaEtapa(
    m: EntityManager, tenantId: string, atual: CrmConta, etapa: EtapaCrm, autor: string | null, motivo: string | null,
  ) {
    // Follow-ups automáticos da etapa anterior perdem o sentido: fecha.
    await m.query(
      `UPDATE crm_atividades SET concluida_em = now(), descricao = COALESCE(descricao || E'\\n', '') || 'Fechado automaticamente na mudança de etapa.'
        WHERE tenant_id = $1 AND conta_id = $2 AND automatica AND concluida_em IS NULL AND prevista_para IS NOT NULL`,
      [tenantId, atual.id],
    );
    await this.atividades(m).save(this.atividades(m).create({
      tenantId, contaId: atual.id, tipo: 'etapa', autor, automatica: true, concluidaEm: new Date(),
      titulo: `Etapa: ${NOME_ETAPA[atual.etapa]} → ${NOME_ETAPA[etapa]}`,
      descricao: etapa === 'perdido' && motivo ? `Motivo: ${motivo}` : null,
    }));
  }

  private async agendarFollowUps(m: EntityManager, tenantId: string, conta: CrmConta, etapa: EtapaCrm, autor: string | null) {
    const regras = FOLLOW_UPS[etapa];
    if (!regras) return;
    const base = etapa === 'piloto' ? (conta.pilotoInicio ?? hojeBrasil()) : hojeBrasil();
    const novas = regras.map((r) => this.atividades(m).create({
      tenantId, contaId: conta.id, tipo: 'tarefa', titulo: r.titulo, autor, automatica: true,
      previstaPara: noveDaManha(diaUtil(somarDias(base, r.dias))),
    }));
    await this.atividades(m).save(novas);
  }

  async remover(tenantId: string, id: string) {
    const r = await this.contas().delete({ id, tenantId });
    if (!r.affected) throw new NotFoundException('Empresa não encontrada no CRM');
    return { ok: true };
  }

  // ── Contatos ──────────────────────────────────────────────

  private async conferirConta(tenantId: string, contaId: string) {
    const c = await this.contas().findOne({ where: { id: contaId, tenantId } });
    if (!c) throw new NotFoundException('Empresa não encontrada no CRM');
    return c;
  }

  async criarContato(tenantId: string, contaId: string, dto: ContatoDto) {
    await this.conferirConta(tenantId, contaId);
    const repo = this.db.getRepository(CrmContato);
    if (dto.principal) await repo.update({ tenantId, contaId }, { principal: false });
    return repo.save(repo.create({ ...this.limparContato(dto), tenantId, contaId }));
  }

  async atualizarContato(tenantId: string, contaId: string, id: string, dto: ContatoDto) {
    const repo = this.db.getRepository(CrmContato);
    const c = await repo.findOne({ where: { id, contaId, tenantId } });
    if (!c) throw new NotFoundException('Contato não encontrado');
    if (dto.principal) await repo.update({ tenantId, contaId }, { principal: false });
    await repo.update({ id, tenantId }, this.limparContato(dto));
    return repo.findOne({ where: { id, tenantId } });
  }

  async removerContato(tenantId: string, contaId: string, id: string) {
    const r = await this.db.getRepository(CrmContato).delete({ id, contaId, tenantId });
    if (!r.affected) throw new NotFoundException('Contato não encontrado');
    return { ok: true };
  }

  private limparContato(dto: ContatoDto): Partial<CrmContato> {
    const t = (v?: string | null) => (v == null ? null : v.trim() || null);
    return {
      nome: dto.nome.trim(), cargo: t(dto.cargo), telefone: t(dto.telefone), whatsapp: t(dto.whatsapp),
      email: t(dto.email), principal: !!dto.principal, observacoes: t(dto.observacoes),
    };
  }

  // ── Atividades e follow-ups ───────────────────────────────

  async criarAtividade(tenantId: string, userId: string | undefined, contaId: string, dto: AtividadeDto) {
    await this.conferirConta(tenantId, contaId);
    const autor = await this.nomeDoUsuario(tenantId, userId);
    const ehFollowUp = !!dto.previstaPara && !dto.concluida;
    const a = await this.atividades().save(this.atividades().create({
      tenantId, contaId, tipo: dto.tipo, titulo: dto.titulo.trim(), descricao: dto.descricao?.trim() || null,
      previstaPara: dto.previstaPara ? new Date(dto.previstaPara) : null,
      concluidaEm: ehFollowUp ? null : new Date(), autor,
    }));
    // Registro de contato feito (ligação, WhatsApp, e-mail, reunião) atualiza o "último contato".
    if (!ehFollowUp && ['ligacao', 'whatsapp', 'email', 'reuniao'].includes(dto.tipo)) {
      await this.contas().update({ id: contaId, tenantId }, { ultimoContatoEm: new Date() });
    }
    return a;
  }

  async atualizarAtividade(tenantId: string, id: string, dto: AtualizarAtividadeDto) {
    const a = await this.atividades().findOne({ where: { id, tenantId } });
    if (!a) throw new NotFoundException('Atividade não encontrada');
    const dados: Partial<CrmAtividade> = {};
    if (dto.concluida !== undefined) dados.concluidaEm = dto.concluida ? new Date() : null;
    if (dto.previstaPara !== undefined) dados.previstaPara = dto.previstaPara ? new Date(dto.previstaPara) : null;
    if (dto.titulo !== undefined) dados.titulo = dto.titulo.trim();
    if (dto.descricao !== undefined) dados.descricao = dto.descricao?.trim() || null;
    if (Object.keys(dados).length) await this.atividades().update({ id, tenantId }, dados);
    return this.atividades().findOne({ where: { id, tenantId } });
  }

  async removerAtividade(tenantId: string, id: string) {
    const r = await this.atividades().delete({ id, tenantId, automatica: false });
    if (!r.affected) throw new BadRequestException('Só dá para apagar atividades lançadas à mão.');
    return { ok: true };
  }

  /**
   * O Francisco mandou a mensagem pelo próprio WhatsApp (link wa.me). Registra
   * na linha do tempo e, se a conta estava na lista fria, passa para
   * "Primeiro contato" (com follow-up em 3 dias úteis). Nada é enviado daqui.
   */
  async registrarWhatsappManual(tenantId: string, userId: string | undefined, contaId: string, dto: WhatsappManualDto) {
    const conta = await this.conferirConta(tenantId, contaId);
    if (conta.naoAbordar) throw new BadRequestException('Esta empresa está marcada como "Não abordar".');
    const autor = await this.nomeDoUsuario(tenantId, userId);
    await this.db.transaction(async (m) => {
      await this.atividades(m).save(this.atividades(m).create({
        tenantId, contaId, tipo: 'whatsapp', autor, concluidaEm: new Date(),
        titulo: `Mensagem enviada pelo seu WhatsApp${dto.numero ? ` para ${dto.numero}` : ''}`,
        descricao: dto.texto ?? null,
      }));
      await this.contas(m).update({ id: contaId, tenantId }, { ultimoContatoEm: new Date() });
      if (conta.etapa === 'lista_fria') {
        await this.contas(m).update({ id: contaId, tenantId }, { etapa: 'primeiro_contato', etapaDesde: new Date() });
        await this.registrarMudancaEtapa(m, tenantId, conta, 'primeiro_contato', autor, null);
        await this.agendarFollowUps(m, tenantId, conta, 'primeiro_contato', autor);
      }
    });
    return this.buscar(tenantId, contaId);
  }

  /** Liga uma proposta emitida à conta e leva a conta para a etapa Proposta. */
  async ligarProposta(tenantId: string, userId: string | undefined, contaId: string, propostaId: string) {
    const conta = await this.conferirConta(tenantId, contaId);
    const p = await this.conferirProposta(tenantId, propostaId);
    const autor = await this.nomeDoUsuario(tenantId, userId);
    const antesDaProposta = ETAPAS_CRM.indexOf(conta.etapa) < ETAPAS_CRM.indexOf('proposta');
    await this.db.transaction(async (m) => {
      const dados: Partial<CrmConta> = { propostaId };
      if (p && !conta.valorMensalEstimado && p.totalMensal) dados.valorMensalEstimado = p.totalMensal;
      if (antesDaProposta) Object.assign(dados, { etapa: 'proposta', etapaDesde: new Date() });
      await this.contas(m).update({ id: contaId, tenantId }, dados);
      await this.atividades(m).save(this.atividades(m).create({
        tenantId, contaId, tipo: 'proposta', autor, automatica: true, concluidaEm: new Date(),
        titulo: `Proposta ${String(p!.numero).padStart(4, '0')}/${p!.ano} emitida`,
      }));
      if (antesDaProposta) {
        await this.registrarMudancaEtapa(m, tenantId, conta, 'proposta', autor, null);
        await this.agendarFollowUps(m, tenantId, conta, 'proposta', autor);
      }
    });
    return this.buscar(tenantId, contaId);
  }

  // ── Importação da lista fria ──────────────────────────────

  /**
   * Importa linhas da planilha (em lotes de até 300). Empresa já existente
   * (mesmo CNPJ, ou mesmo nome e endereço) não é duplicada: só ganha os campos
   * que ainda estavam vazios. Etapa, notas e histórico nunca são sobrescritos.
   */
  async importar(tenantId: string, userId: string | undefined, dto: ImportarDto) {
    const autor = await this.nomeDoUsuario(tenantId, userId);
    const preparadas = dto.linhas.map((l) => {
      const cnpj = extrairCnpj(l.cnpj);
      return {
        chave: chaveImportacao(l.nome, l.endereco, cnpj),
        dados: {
          nome: l.nome.trim().slice(0, 200),
          razaoSocial: l.razaoSocial ?? null,
          cnpj,
          tipo: l.tipo ?? null,
          segmento: l.segmento ?? null,
          endereco: l.endereco ?? null,
          bairro: l.bairro ?? null,
          cidade: dto.cidade ?? null,
          uf: dto.uf ? dto.uf.toUpperCase() : null,
          telefones: l.telefones ?? null,
          whatsapp: l.whatsapp ?? null,
          email: l.email ?? null,
          site: l.site ?? null,
          redes: l.redes ?? null,
          porte: l.porte ?? null,
          prioridade: l.prioridade ? l.prioridade.toUpperCase() : null,
          alertas: [l.alertas, cnpj ? null : (l.cnpj ? `CNPJ na planilha: ${l.cnpj}` : null)].filter(Boolean).join('\n') || null,
          notas: l.notas ?? null,
          fontes: l.fontes ?? null,
          jaLevantado: l.jaLevantado ?? null,
          relacaoInsignia: l.relacaoInsignia ?? null,
          mensagemWhatsapp: l.mensagemWhatsapp ?? null,
          assuntoEmail: l.assuntoEmail ?? null,
          mensagemEmail: l.mensagemEmail ?? null,
        } as Partial<CrmConta>,
      };
    });
    // Linhas repetidas dentro do mesmo lote: fica a primeira.
    const unicas = new Map<string, (typeof preparadas)[number]>();
    for (const p of preparadas) if (!unicas.has(p.chave)) unicas.set(p.chave, p);

    let criadas = 0; let atualizadas = 0; let iguais = 0;
    await this.db.transaction(async (m) => {
      const existentes = await this.contas(m).find({
        where: { tenantId, chaveImportacao: In(Array.from(unicas.keys())) },
      });
      const porChave = new Map(existentes.map((e) => [e.chaveImportacao!, e]));
      const novas: CrmConta[] = [];
      for (const [chave, p] of unicas) {
        const e = porChave.get(chave);
        if (!e) {
          novas.push(this.contas(m).create({
            ...p.dados, tenantId, chaveImportacao: chave, origem: dto.origem, etapa: 'lista_fria', etapaDesde: new Date(),
          }));
          continue;
        }
        const completar: Partial<CrmConta> = {};
        for (const [k, v] of Object.entries(p.dados)) {
          const atual = (e as any)[k];
          if (v != null && v !== '' && (atual == null || atual === '')) (completar as any)[k] = v;
        }
        if (Object.keys(completar).length) {
          await this.contas(m).update({ id: e.id, tenantId }, completar);
          atualizadas++;
        } else iguais++;
      }
      if (novas.length) {
        const salvas = await this.contas(m).save(novas, { chunk: 100 });
        criadas = salvas.length;
        await this.atividades(m).save(salvas.map((s) => this.atividades(m).create({
          tenantId, contaId: s.id, tipo: 'sistema', autor, automatica: true, concluidaEm: new Date(),
          titulo: `Importada da planilha: ${dto.origem}`,
        })), { chunk: 200 });
      }
    });
    return { recebidas: dto.linhas.length, criadas, atualizadas, iguais, repetidasNoLote: dto.linhas.length - unicas.size };
  }

  /** Empresas do sistema (para ligar uma conta que virou cliente). */
  async empresasDoSistema(tenantId: string) {
    return this.db.getRepository(Empresa).find({
      where: { tenantId }, select: { id: true, nome: true, cnpj: true }, order: { nome: 'ASC' },
    });
  }

  /** Clientes e pilotos, para a aba de pós-venda. */
  async posVenda(tenantId: string) {
    const contas = await this.contas().find({
      where: { tenantId, etapa: In(['piloto', 'cliente']) },
      select: CAMPOS_LISTA as any,
      order: { nome: 'ASC' },
    });
    const proximas = await this.proximasAcoes(tenantId, contas.map((c) => c.id));
    return contas.map((c) => ({ ...c, proximaAcao: proximas.get(c.id) ?? null }));
  }

  /** Contas com o mesmo CNPJ de uma empresa do sistema e ainda sem ligação (ajuda a ligar). */
  async sugestoesDeLigacao(tenantId: string) {
    return this.db.query(
      `SELECT c.id AS "contaId", c.nome AS "contaNome", e.id AS "empresaId", e.nome AS "empresaNome"
         FROM crm_contas c JOIN empresas e ON e.tenant_id = c.tenant_id AND e.cnpj = c.cnpj
        WHERE c.tenant_id = $1 AND c.empresa_id IS NULL AND c.cnpj IS NOT NULL LIMIT 50`,
      [tenantId],
    );
  }
}
