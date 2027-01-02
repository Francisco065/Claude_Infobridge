import {
  Injectable, Logger, BadRequestException, ServiceUnavailableException, NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomBytes, randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import {
  ConsultaRegistro, Multa, ServicoConsultaCliente, SERVICOS_ROTINA, ServicoConfig,
} from '../../database/entities/consulta-externa.entity';
import { Empresa } from '../../database/entities/empresa.entity';
import { resultadoDemo } from './consultas.demo';
import {
  SERVICOS_DIRECTDATA, consultarDirectData, chaveDaConsulta, faltaParaConsultar, DadosConsulta,
} from './directdata.client';
import { ConsultaAvulsaDto, SalvarServicosClienteDto, AjusteCobrancaDto } from './consultas.dto';

/** Tira do retorno o que identificaria a fonte do dado: campos de origem,
 *  links e comprovantes do fornecedor, e textos que citem fornecedores. O
 *  cliente só vê a informação (regra do Francisco, 30/12/2026). */
const CAMPO_DE_FONTE = /^(fonte|fontes|origem|fornecedor|provedor|base|url.*|link.*|comprovante.*|consulta(uid|nome)?)$/i;
const TEXTO_DE_FORNECEDOR = /direct ?data|directd|infosimples|serpro|radar\.serpro/i;
export function semFornecedor(v: any): any {
  if (Array.isArray(v)) return v.map(semFornecedor);
  if (v && typeof v === 'object') {
    const saida: Record<string, any> = {};
    for (const [k, x] of Object.entries(v)) {
      if (CAMPO_DE_FONTE.test(k)) continue;
      saida[k] = semFornecedor(x);
    }
    return saida;
  }
  if (typeof v === 'string' && TEXTO_DE_FORNECEDOR.test(v)) return null;
  return v;
}

const soDigitosLocal = (v?: string | null) => (v ?? '').replace(/\D/g, '');

/** Número do comprovante: IB-AV-AAAAMMDD-XXXXXXXX (começo do pedido). */
export const numeroComprovante = (pedidoId: string, quando: Date) => {
  const d = quando.toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }).replace(/-/g, '');
  return `IB-AV-${d}-${pedidoId.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
};

/** Código de verificação: 12 caracteres aleatórios em 3 blocos (XXXX-XXXX-XXXX). */
export const novoCodigoVerificacao = () =>
  randomBytes(6).toString('hex').toUpperCase().replace(/(.{4})(.{4})(.{4})/, '$1-$2-$3');

export const mascararCpf = (cpf: string) => (cpf.length === 11 ? `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**` : '');
export const mascararDoc = (v: string) => (v.length > 6 ? `${v.slice(0, 4)}${'*'.repeat(v.length - 6)}${v.slice(-2)}` : v);

/** Pacote padrão da consulta avulsa (o que a tela já deixa marcado): Radar,
 *  Detran do estado e CNH completa. Base do preço da consulta extra. */
export const PACOTE_AVULSO_PADRAO = ['multas_radar', 'estadual', 'cnh_completa'];
export const custoPacoteAvulso = () =>
  Math.round(PACOTE_AVULSO_PADRAO.reduce((a, s) => a + SERVICOS_DIRECTDATA[s].preco, 0) * 100) / 100;

/** Preço da avulsa extra: o fixo, se houver; senão custo do pacote + margem. */
export function precoAvulsaExtra(cfg?: { margemAvulsaPerc?: number | null; precoAvulsaExtra?: number | null } | null) {
  if (cfg?.precoAvulsaExtra != null) return cfg.precoAvulsaExtra;
  const margem = cfg?.margemAvulsaPerc ?? 100;
  return Math.round(custoPacoteAvulso() * (1 + margem / 100) * 100) / 100;
}

/** Padrão de um cliente novo: Radar semanal ligado; o resto desligado. */
export function servicosPadrao(): ServicoConfig[] {
  return SERVICOS_ROTINA.map((servico) => ({
    servico, ativo: servico === 'multas_radar', intervaloDias: 7, margemPerc: 100,
  }));
}

@Injectable()
export class ConsultasService {
  private readonly logger = new Logger(ConsultasService.name);

  constructor(@InjectDataSource() private readonly db: DataSource) {}

  /** Chamadas reais só com DIRECTDATA_CONSULTAS_ATIVAS=true: cada uma desconta do saldo. */
  /** Conta de demonstração (tenant marcado pelo gerador da demo). */
  private async ehDemonstracao(tenantId: string): Promise<boolean> {
    const [t] = await this.db.query(`SELECT demonstracao FROM tenants WHERE id = $1::uuid`, [tenantId]);
    return t?.demonstracao === true;
  }

  private tokenOuBloqueio(): string {
    // O cliente nunca vê o nome do fornecedor: a mensagem é neutra e o motivo fica só no log.
    const indisponivel = 'Consulta avulsa indisponível no momento. Tente de novo mais tarde.';
    if (process.env.DIRECTDATA_CONSULTAS_ATIVAS !== 'true') {
      this.logger.warn('Consulta avulsa recusada: DIRECTDATA_CONSULTAS_ATIVAS desligada');
      throw new ServiceUnavailableException(indisponivel);
    }
    const token = process.env.DIRECTDATA_TOKEN;
    if (!token) {
      this.logger.warn('Consulta avulsa recusada: DIRECTDATA_TOKEN ausente');
      throw new ServiceUnavailableException(indisponivel);
    }
    return token;
  }

  private async empresaDaConsulta(tenantId: string, escopo: string | undefined, pedida?: string) {
    let empresaId = escopo ?? pedida;
    if (!empresaId) {
      // Usuário sem cliente ligado (ex.: conta de demonstração, que tem um
      // cliente só): usa o único cliente ativo do tenant.
      const ativas = await this.db.getRepository(Empresa).find({ where: { tenantId, ativo: true }, select: { id: true } });
      if (ativas.length !== 1) {
        throw new BadRequestException('Seu usuário não está ligado a um cliente. Peça à equipe Infobridge para fazer essa ligação.');
      }
      empresaId = ativas[0].id;
    }
    const existe = await this.db.getRepository(Empresa).findOne({ where: { id: empresaId, tenantId } });
    if (!existe) throw new NotFoundException('Cliente não encontrado.');
    return empresaId;
  }

  /** Consulta avulsa (agregado/terceiro). Não guarda o resultado: devolve na hora
   *  e grava só o registro (quem, para quê, quando, quanto custou). */
  async avulsa(tenantId: string, escopo: string | undefined, usuarioId: string, dto: ConsultaAvulsaDto) {
    const dados: DadosConsulta = {
      placa: dto.placa, renavam: dto.renavam, chassi: dto.chassi,
      cpf: dto.cpf, cnpj: dto.cnpj, rntrc: dto.rntrc,
    };
    const servicos = [...new Set(dto.servicos)];
    const faltas = servicos
      .map((s) => ({ s, falta: faltaParaConsultar(s, dados) }))
      .filter((x) => x.falta);
    if (faltas.length) {
      throw new BadRequestException(faltas.map((x) => `${SERVICOS_DIRECTDATA[x.s]?.nome ?? x.s}: ${x.falta}`).join('; '));
    }
    const empresaId = await this.empresaDaConsulta(tenantId, escopo, dto.empresaId);
    // Conta de demonstração: nunca chama o fornecedor nem gasta saldo.
    const demo = await this.ehDemonstracao(tenantId);
    const token = demo ? '' : this.tokenOuBloqueio();
    const cienteEm = new Date();
    const repo = this.db.getRepository(ConsultaRegistro);
    const pedidoId = randomUUID();
    const codigoVerificacao = novoCodigoVerificacao();
    const [usuario] = usuarioId
      ? await this.db.query(`SELECT nome FROM usuarios WHERE id = $1::uuid AND tenant_id = $2`, [usuarioId, tenantId])
      : [];
    const solicitanteNome: string | null = usuario?.nome ?? null;

    const resultados = await Promise.all(servicos.map(async (servico) => {
      const def = SERVICOS_DIRECTDATA[servico];
      const r = demo
        ? { ...resultadoDemo(servico, dados), statusHttp: 200, consultaUid: null, mensagem: 'Demonstração: resultado fictício, sem consulta ao fornecedor' }
        : await consultarDirectData(servico, dados, token);
      await repo.insert({
        tenantId, empresaId, fornecedor: demo ? 'demonstracao' : 'directdata', servico, origem: 'avulsa',
        chave: chaveDaConsulta(servico, dados), veiculoId: null,
        finalidade: dto.finalidade, solicitadoPor: usuarioId ?? null, cienteEm,
        statusHttp: r.statusHttp, resultado: r.resultado, consultaUid: r.consultaUid,
        // A Direct Data cobra também "não encontrado"; erro de rede não é cobrado.
        // sem_saldo e token recusado são recusas antes da consulta: sem custo.
        custo: demo || r.statusHttp === 0 || r.resultado === 'sem_saldo' || r.resultado === 'nao_autenticado' ? 0 : def.preco,
        mensagem: r.mensagem,
        pedidoId, codigoVerificacao, solicitanteNome,
      });
      // Para o cliente: sem a mensagem crua do fornecedor (fica só no registro) e
      // sem campos que digam de onde o dado veio.
      return { servico, nome: def.nome, resultado: r.resultado, mensagem: null, dados: semFornecedor(r.retorno) };
    }));

    const usadas = await this.avulsasNoMes(tenantId, empresaId);
    const cfg = await this.db.getRepository(ServicoConsultaCliente).findOne({ where: { tenantId, empresaId } });
    const franquia = cfg?.franquiaAvulsasMes ?? 20;
    const empresa = await this.db.getRepository(Empresa).findOne({ where: { id: empresaId, tenantId } });
    const cpf = soDigitosLocal(dto.cpf);
    const docAntt = soDigitosLocal(dto.rntrc || dto.cnpj);
    const comprovante = {
      demonstracao: demo,
      numero: numeroComprovante(pedidoId, cienteEm),
      codigoVerificacao,
      consultadoEm: cienteEm.toISOString(),
      empresa: { nome: empresa?.nomeFantasia || empresa?.nome || '', razaoSocial: empresa?.nome || '', cnpj: empresa?.cnpj ?? null },
      solicitante: solicitanteNome,
      finalidade: dto.finalidade,
      dados: {
        placa: dto.placa ? dto.placa.toUpperCase().replace(/[^A-Z0-9]/g, '') : null,
        renavam: dto.renavam ? mascararDoc(soDigitosLocal(dto.renavam)) : null,
        cpf: cpf ? mascararCpf(cpf) : null,
        documentoAntt: docAntt ? mascararDoc(docAntt) : null,
      },
    };
    return {
      comprovante,
      resultados,
      franquia: { incluidas: franquia, usadasNoMes: usadas, excedeu: usadas > franquia, precoExtra: precoAvulsaExtra(cfg) },
    };
  }

  /** Verificação pública de um comprovante: confirma número, data, cliente e
   *  quem pediu. Não devolve placa, CPF, finalidade nem resultado. */
  async verificar(codigo: string) {
    const c = (codigo ?? '').toUpperCase().replace(/[^0-9A-F]/g, '');
    if (c.length !== 12) return { encontrado: false };
    const formatado = c.replace(/(.{4})(.{4})(.{4})/, '$1-$2-$3');
    const rows = await this.db.query(
      `SELECT r.pedido_id, r.servico, r.criado_em, r.ciente_em, r.solicitante_nome,
              COALESCE(NULLIF(e.nome_fantasia, ''), e.nome) AS empresa
         FROM consulta_registro r
         LEFT JOIN empresas e ON e.id = r.empresa_id
        WHERE r.codigo_verificacao = $1 AND r.origem = 'avulsa'
        ORDER BY r.criado_em`,
      [formatado],
    );
    if (!rows.length) return { encontrado: false };
    const quando = new Date(rows[0].ciente_em ?? rows[0].criado_em);
    return {
      encontrado: true,
      numero: numeroComprovante(rows[0].pedido_id, quando),
      consultadoEm: quando.toISOString(),
      empresa: rows[0].empresa ?? null,
      solicitante: rows[0].solicitante_nome ?? null,
      consultas: rows.map((r: any) => (r.servico === 'multas_radar' ? 'Base nacional de infrações' : SERVICOS_DIRECTDATA[r.servico]?.nome ?? r.servico)),
    };
  }

  /** Consultas avulsas (pedidos, não serviços) feitas no mês corrente. */
  async avulsasNoMes(tenantId: string, empresaId: string): Promise<number> {
    const [{ n }] = await this.db.query(
      `SELECT COUNT(DISTINCT ciente_em)::int AS n FROM consulta_registro
        WHERE tenant_id = $1 AND empresa_id = $2 AND origem = 'avulsa'
          AND criado_em >= date_trunc('month', NOW())`,
      [tenantId, empresaId],
    );
    return n;
  }

  async obterServicos(tenantId: string, empresaId: string) {
    const cfg = await this.db.getRepository(ServicoConsultaCliente).findOne({ where: { tenantId, empresaId } });
    const salvos = new Map((cfg?.servicos ?? []).map((s) => [s.servico, s]));
    return {
      empresaId,
      franquiaAvulsasMes: cfg?.franquiaAvulsasMes ?? 20,
      margemAvulsaPerc: cfg?.margemAvulsaPerc ?? 100,
      precoAvulsaExtraFixo: cfg?.precoAvulsaExtra ?? null,
      custoPacoteAvulso: custoPacoteAvulso(),
      pacoteAvulso: PACOTE_AVULSO_PADRAO.map((sv) => SERVICOS_DIRECTDATA[sv].nome),
      precoAvulsaExtra: precoAvulsaExtra(cfg),
      servicos: servicosPadrao().map((p) => ({
        ...p, ...(salvos.get(p.servico) ?? {}),
        nome: SERVICOS_DIRECTDATA[p.servico].nome,
        preco: SERVICOS_DIRECTDATA[p.servico].preco,
      })),
    };
  }

  async salvarServicos(tenantId: string, empresaId: string, dto: SalvarServicosClienteDto) {
    await this.empresaDaConsulta(tenantId, undefined, empresaId);
    const repo = this.db.getRepository(ServicoConsultaCliente);
    const atual = await repo.findOne({ where: { tenantId, empresaId } });
    const servicos = dto.servicos.map((s) => ({
      servico: s.servico, ativo: s.ativo, intervaloDias: s.intervaloDias, margemPerc: s.margemPerc ?? 100,
    }));
    if (atual) {
      atual.servicos = servicos;
      if (dto.franquiaAvulsasMes != null) atual.franquiaAvulsasMes = dto.franquiaAvulsasMes;
      if (dto.margemAvulsaPerc != null) atual.margemAvulsaPerc = dto.margemAvulsaPerc;
      if (dto.precoAvulsaExtra !== undefined) atual.precoAvulsaExtra = dto.precoAvulsaExtra;
      await repo.save(atual);
    } else {
      await repo.save(repo.create({
        tenantId, empresaId, servicos, franquiaAvulsasMes: dto.franquiaAvulsasMes ?? 20,
        margemAvulsaPerc: dto.margemAvulsaPerc ?? 100, precoAvulsaExtra: dto.precoAvulsaExtra ?? null,
      }));
    }
    return this.obterServicos(tenantId, empresaId);
  }

  /** Registro de consultas (repasse). Equipe Infobridge vê todos os clientes. */
  async registro(tenantId: string, filtros: { empresaId?: string; de?: string; ate?: string }) {
    const data = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
    const uuid = (v?: string) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : null);
    filtros = { empresaId: uuid(filtros.empresaId) ?? undefined, de: data(filtros.de) ?? undefined, ate: data(filtros.ate) ?? undefined };
    return this.db.query(
      `SELECT r.id, r.empresa_id, e.nome AS empresa, r.servico, r.origem, r.chave,
              r.finalidade, r.solicitado_por, r.ciente_em, r.status_http, r.resultado,
              r.consulta_uid, r.custo::float AS custo, r.nao_cobrar_cliente, r.contestada, r.criado_em
         FROM consulta_registro r
         LEFT JOIN empresas e ON e.id = r.empresa_id
        WHERE r.tenant_id = $1
          AND ($2::uuid IS NULL OR r.empresa_id = $2::uuid)
          AND ($3::date IS NULL OR r.criado_em >= $3::date)
          AND ($4::date IS NULL OR r.criado_em <  $4::date + 1)
        ORDER BY r.criado_em DESC
        LIMIT 1000`,
      [tenantId, filtros.empresaId ?? null, filtros.de ?? null, filtros.ate ?? null],
    );
  }

  /**
   * Análise de cobrança dupla (equipe Infobridge). Para cada consulta cobrada,
   * olha a consulta cobrada anterior do mesmo serviço e da mesma placa/CPF no
   * mesmo cliente e diz por que as duas podem ter sido cobradas:
   *   mesmo_pedido          o mesmo serviço saiu duas vezes no mesmo pedido avulso
   *   avulsa_repetida       o cliente repetiu a avulsa em menos de 24 h
   *   avulsa_apos_rotina    avulsa de algo que a rotina consultou há menos de 24 h
   *   rotina_antes_do_prazo a rotina repetiu antes de 6 dias
   *   tentativa_com_erro    a anterior deu erro ou ficou em processamento e foi cobrada
   */
  /** Custo de cada serviço no fornecedor (só equipe interna). */
  precos(): Record<string, number> {
    return Object.fromEntries(Object.entries(SERVICOS_DIRECTDATA).map(([k, d]) => [k, d.preco]));
  }

  async duplicadas(tenantId: string, filtros: { de?: string; ate?: string; empresaId?: string }) {
    const data = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
    const uuid = (v?: string) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : null);
    const de = data(filtros.de) ?? new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    const ate = data(filtros.ate);
    const rows = await this.db.query(
      `WITH cobradas AS (
         SELECT r.*, COALESCE(NULLIF(e.nome_fantasia, ''), e.nome) AS empresa,
                LAG(r.id)          OVER w AS ant_id,
                LAG(r.criado_em)   OVER w AS ant_em,
                LAG(r.origem)      OVER w AS ant_origem,
                LAG(r.resultado)   OVER w AS ant_resultado,
                LAG(r.pedido_id)   OVER w AS ant_pedido,
                LAG(r.consulta_uid) OVER w AS ant_uid
           FROM consulta_registro r
           LEFT JOIN empresas e ON e.id = r.empresa_id
          WHERE r.tenant_id = $1 AND r.custo > 0
            AND r.criado_em >= $2::date - 7
            AND ($3::date IS NULL OR r.criado_em < $3::date + 1)
            AND ($4::uuid IS NULL OR r.empresa_id = $4::uuid)
         WINDOW w AS (PARTITION BY r.empresa_id, r.servico, r.chave ORDER BY r.criado_em)
       )
       SELECT *, CASE
           WHEN pedido_id IS NOT NULL AND pedido_id = ant_pedido THEN 'mesmo_pedido'
           WHEN ant_resultado IN ('erro', 'em_processamento', 'manutencao') AND criado_em - ant_em < interval '7 days' THEN 'tentativa_com_erro'
           WHEN origem = 'avulsa' AND ant_origem = 'avulsa' AND criado_em - ant_em < interval '24 hours' THEN 'avulsa_repetida'
           WHEN origem <> ant_origem AND criado_em - ant_em < interval '24 hours' THEN 'avulsa_apos_rotina'
           WHEN origem = 'rotina' AND ant_origem = 'rotina' AND criado_em - ant_em < interval '6 days' THEN 'rotina_antes_do_prazo'
         END AS motivo
         FROM cobradas
        WHERE ant_id IS NOT NULL AND criado_em >= $2::date
        ORDER BY criado_em DESC`,
      [tenantId, de, ate, uuid(filtros.empresaId)],
    );
    const duplicadas = rows.filter((r: any) => r.motivo).map((r: any) => ({
      id: r.id, criadoEm: r.criado_em, empresaId: r.empresa_id, empresa: r.empresa, servico: r.servico,
      servicoNome: SERVICOS_DIRECTDATA[r.servico]?.nome ?? r.servico,
      chave: /^\d{11}$/.test(r.chave) ? mascararCpf(r.chave) : r.chave,
      origem: r.origem, resultado: r.resultado, custo: Number(r.custo), consultaUid: r.consulta_uid,
      motivo: r.motivo, naoCobrarCliente: r.nao_cobrar_cliente, contestada: r.contestada, ajusteMotivo: r.ajuste_motivo,
      anterior: { id: r.ant_id, criadoEm: r.ant_em, origem: r.ant_origem, resultado: r.ant_resultado, consultaUid: r.ant_uid },
    }));
    const [{ total, valor }] = await this.db.query(
      `SELECT COUNT(*)::int AS total, COALESCE(SUM(custo), 0)::float AS valor FROM consulta_registro
        WHERE tenant_id = $1 AND custo > 0 AND criado_em >= $2::date
          AND ($3::date IS NULL OR criado_em < $3::date + 1)
          AND ($4::uuid IS NULL OR empresa_id = $4::uuid)`,
      [tenantId, de, ate, uuid(filtros.empresaId)],
    );
    return {
      periodo: { de, ate },
      cobradas: { total, valor },
      duplicadas: { total: duplicadas.length, valor: Math.round(duplicadas.reduce((a: number, d: any) => a + d.custo, 0) * 100) / 100 },
      itens: duplicadas,
    };
  }

  /** Ajuste de uma consulta na análise: não cobrar do cliente e/ou contestar com o fornecedor. */
  async ajustarCobranca(tenantId: string, id: string, usuarioId: string, dto: AjusteCobrancaDto) {
    const repo = this.db.getRepository(ConsultaRegistro);
    const r = await repo.findOne({ where: { id, tenantId } });
    if (!r) throw new NotFoundException('Consulta não encontrada.');
    if (dto.naoCobrarCliente != null) r.naoCobrarCliente = dto.naoCobrarCliente;
    if (dto.contestada != null) r.contestada = dto.contestada;
    if (dto.motivo !== undefined) r.ajusteMotivo = dto.motivo || null;
    r.ajustadoPor = usuarioId ?? null;
    r.ajustadoEm = new Date();
    await repo.save(r);
    return { id: r.id, naoCobrarCliente: r.naoCobrarCliente, contestada: r.contestada, ajusteMotivo: r.ajusteMotivo };
  }

  /** Multas da frota, vindas da rotina. Cliente vê só as dele. */
  async multas(tenantId: string, empresaId: string | undefined, placa?: string) {
    const rows: Multa[] = await this.db.getRepository(Multa).find({
      where: {
        tenantId,
        ...(empresaId ? { empresaId } : {}),
        ...(placa ? { placa: placa.toUpperCase().replace(/[^A-Z0-9]/g, '') } : {}),
      },
      order: { vistoEm: 'DESC' },
      take: 2000,
    });
    return rows;
  }
}
