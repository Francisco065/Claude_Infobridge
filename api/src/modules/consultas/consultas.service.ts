import {
  Injectable, Logger, BadRequestException, ServiceUnavailableException, NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  ConsultaRegistro, Multa, ServicoConsultaCliente, SERVICOS_ROTINA, ServicoConfig,
} from '../../database/entities/consulta-externa.entity';
import { Empresa } from '../../database/entities/empresa.entity';
import {
  SERVICOS_DIRECTDATA, consultarDirectData, chaveDaConsulta, faltaParaConsultar, DadosConsulta,
} from './directdata.client';
import { ConsultaAvulsaDto, SalvarServicosClienteDto } from './consultas.dto';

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
  private tokenOuBloqueio(): string {
    if (process.env.DIRECTDATA_CONSULTAS_ATIVAS !== 'true') {
      throw new ServiceUnavailableException(
        'Consultas à Direct Data desligadas neste ambiente (DIRECTDATA_CONSULTAS_ATIVAS).');
    }
    const token = process.env.DIRECTDATA_TOKEN;
    if (!token) throw new ServiceUnavailableException('DIRECTDATA_TOKEN não configurado.');
    return token;
  }

  private async empresaDaConsulta(tenantId: string, escopo: string | undefined, pedida?: string) {
    const empresaId = escopo ?? pedida;
    if (!empresaId) throw new BadRequestException('Informe de qual cliente é a consulta.');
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
    const token = this.tokenOuBloqueio();
    const cienteEm = new Date();
    const repo = this.db.getRepository(ConsultaRegistro);

    const resultados = await Promise.all(servicos.map(async (servico) => {
      const def = SERVICOS_DIRECTDATA[servico];
      const r = await consultarDirectData(servico, dados, token);
      await repo.insert({
        tenantId, empresaId, fornecedor: 'directdata', servico, origem: 'avulsa',
        chave: chaveDaConsulta(servico, dados), veiculoId: null,
        finalidade: dto.finalidade, solicitadoPor: usuarioId ?? null, cienteEm,
        statusHttp: r.statusHttp, resultado: r.resultado, consultaUid: r.consultaUid,
        // A Direct Data cobra também "não encontrado"; erro de rede não é cobrado.
        custo: r.statusHttp === 0 ? 0 : def.preco,
        mensagem: r.mensagem,
      });
      return { servico, nome: def.nome, resultado: r.resultado, mensagem: r.mensagem, dados: r.retorno };
    }));

    const usadas = await this.avulsasNoMes(tenantId, empresaId);
    const cfg = await this.db.getRepository(ServicoConsultaCliente).findOne({ where: { tenantId, empresaId } });
    const franquia = cfg?.franquiaAvulsasMes ?? 20;
    return {
      resultados,
      franquia: { incluidas: franquia, usadasNoMes: usadas, excedeu: usadas > franquia, precoExtra: precoAvulsaExtra(cfg) },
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
              r.consulta_uid, r.custo::float AS custo, r.criado_em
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
