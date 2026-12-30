import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { PropostaComercial, ItemProposta } from '../../database/entities/proposta-comercial.entity';
import { Empresa }  from '../../database/entities/empresa.entity';
import { Usuario }  from '../../database/entities/usuario.entity';
import { CriarPropostaDto, AtualizarPropostaDto } from './propostas.dto';

const arred = (v: number) => Math.round(v * 100) / 100;

/** Total de um item: quantidade × valor, menos o desconto. */
export function totalItem(i: ItemProposta): number {
  return arred((Number(i.quantidade) || 0) * (Number(i.valorUnitario) || 0) * (1 - (Number(i.descontoPerc) || 0) / 100));
}

export function totais(itens: ItemProposta[]) {
  let mensal = 0; let unico = 0;
  for (const i of itens) {
    if (i.tipo === 'mensal') mensal += totalItem(i);
    else unico += totalItem(i);
  }
  return { totalMensal: arred(mensal), totalUnico: arred(unico) };
}

/** Data de hoje no fuso de Brasília (AAAA-MM-DD). */
function hojeBrasil(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

function limparItens(itens: ItemProposta[]): ItemProposta[] {
  return itens.map((i) => ({
    descricao: i.descricao.trim(),
    tipo: i.tipo,
    quantidade: Number(i.quantidade),
    valorUnitario: Number(i.valorUnitario),
    descontoPerc: Number(i.descontoPerc) || 0,
  }));
}

/**
 * Propostas comerciais da Infobridge. Tudo filtrado por tenant_id, e a
 * empresa vinculada precisa ser do mesmo tenant. O número é sequencial por
 * ano dentro do tenant e nunca é reaproveitado (proposta não se apaga,
 * só se cancela).
 */
@Injectable()
export class PropostasService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  private repo(m?: EntityManager) {
    return (m ?? this.db.manager).getRepository(PropostaComercial);
  }

  async listar(tenantId: string) {
    return this.repo().find({
      where: { tenantId },
      order: { ano: 'DESC', numero: 'DESC' },
      select: {
        id: true, ano: true, numero: true, empresaId: true, clienteNome: true, clienteCnpj: true,
        quantidadeVeiculos: true, totalMensal: true, totalUnico: true,
        validadeDias: true, dataEmissao: true, status: true, emitidoPor: true, criadoEm: true,
      },
    });
  }

  async buscar(tenantId: string, id: string) {
    const p = await this.repo().findOne({ where: { id, tenantId } });
    if (!p) throw new NotFoundException('Proposta não encontrada');
    return p;
  }

  private async conferirEmpresa(tenantId: string, empresaId?: string | null) {
    if (!empresaId) return;
    const existe = await this.db.getRepository(Empresa).findOne({ where: { id: empresaId, tenantId } });
    if (!existe) throw new NotFoundException('Empresa não encontrada');
  }

  private async nomeDoUsuario(tenantId: string, userId?: string) {
    if (!userId) return null;
    const u = await this.db.getRepository(Usuario).findOne({ where: { id: userId, tenantId } });
    return u?.nome ?? null;
  }

  async criar(tenantId: string, userId: string | undefined, dto: CriarPropostaDto) {
    await this.conferirEmpresa(tenantId, dto.empresaId);
    const itens = limparItens(dto.itens);
    const emitidoPor = dto.emitidoPor?.trim() || await this.nomeDoUsuario(tenantId, userId);
    const dataEmissao = hojeBrasil();
    const ano = Number(dataEmissao.slice(0, 4));

    const id = await this.db.transaction(async (m) => {
      // Trava por tenant+ano para dois cliques simultâneos não pegarem o mesmo número.
      await m.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`proposta:${tenantId}:${ano}`]);
      const [{ max }] = await m.query(
        'SELECT COALESCE(MAX(numero), 0) AS max FROM propostas_comerciais WHERE tenant_id = $1 AND ano = $2',
        [tenantId, ano],
      );
      const nova = this.repo(m).create({
        tenantId, ano, numero: Number(max) + 1,
        empresaId: dto.empresaId ?? null,
        clienteNome: dto.clienteNome.trim(),
        clienteCnpj: dto.clienteCnpj ?? null,
        clienteContato: dto.clienteContato ?? null,
        clienteEmail: dto.clienteEmail ?? null,
        clienteTelefone: dto.clienteTelefone ?? null,
        clienteCidade: dto.clienteCidade ?? null,
        clienteUf: dto.clienteUf ?? null,
        quantidadeVeiculos: dto.quantidadeVeiculos,
        modalidade: dto.modalidade ?? 'completa',
        itens, ...totais(itens),
        validadeDias: dto.validadeDias,
        dataEmissao,
        formaPagamento: dto.formaPagamento ?? null,
        prazoImplantacao: dto.prazoImplantacao ?? null,
        observacoes: dto.observacoes ?? null,
        status: 'emitida',
        emitidoPor,
        assinaInfobridgeNome: dto.assinaInfobridgeNome ?? null,
        assinaInfobridgeCargo: dto.assinaInfobridgeCargo ?? null,
        assinaClienteNome: dto.assinaClienteNome ?? null,
        assinaClienteCargo: dto.assinaClienteCargo ?? null,
      });
      const salvo = await this.repo(m).save(nova);
      return salvo.id;
    });
    return this.buscar(tenantId, id);
  }

  async atualizar(tenantId: string, id: string, dto: AtualizarPropostaDto) {
    const atual = await this.buscar(tenantId, id);
    if (dto.empresaId !== undefined) await this.conferirEmpresa(tenantId, dto.empresaId);
    const itens = dto.itens ? limparItens(dto.itens) : atual.itens;
    const pega = <K extends keyof AtualizarPropostaDto>(k: K, padrao: any) => (dto[k] !== undefined ? dto[k] : padrao);
    await this.repo().update({ id, tenantId }, {
      empresaId: pega('empresaId', atual.empresaId) ?? null,
      clienteNome: dto.clienteNome?.trim() ?? atual.clienteNome,
      clienteCnpj: pega('clienteCnpj', atual.clienteCnpj),
      clienteContato: pega('clienteContato', atual.clienteContato),
      clienteEmail: pega('clienteEmail', atual.clienteEmail),
      clienteTelefone: pega('clienteTelefone', atual.clienteTelefone),
      clienteCidade: pega('clienteCidade', atual.clienteCidade),
      clienteUf: pega('clienteUf', atual.clienteUf),
      quantidadeVeiculos: dto.quantidadeVeiculos ?? atual.quantidadeVeiculos,
      modalidade: dto.modalidade ?? atual.modalidade,
      itens, ...totais(itens),
      validadeDias: dto.validadeDias ?? atual.validadeDias,
      formaPagamento: pega('formaPagamento', atual.formaPagamento),
      prazoImplantacao: pega('prazoImplantacao', atual.prazoImplantacao),
      observacoes: pega('observacoes', atual.observacoes),
      status: dto.status ?? atual.status,
      emitidoPor: dto.emitidoPor !== undefined ? (dto.emitidoPor?.trim() || null) : atual.emitidoPor,
      assinaInfobridgeNome: pega('assinaInfobridgeNome', atual.assinaInfobridgeNome),
      assinaInfobridgeCargo: pega('assinaInfobridgeCargo', atual.assinaInfobridgeCargo),
      assinaClienteNome: pega('assinaClienteNome', atual.assinaClienteNome),
      assinaClienteCargo: pega('assinaClienteCargo', atual.assinaClienteCargo),
    });
    return this.buscar(tenantId, id);
  }

  /** Cria uma proposta nova (número novo, data de hoje) a partir de outra, para renegociar. */
  async duplicar(tenantId: string, userId: string | undefined, id: string) {
    const o = await this.buscar(tenantId, id);
    if (o.empresaId) {
      const existe = await this.db.getRepository(Empresa).findOne({ where: { id: o.empresaId, tenantId } });
      if (!existe) throw new ConflictException('A empresa desta proposta não existe mais');
    }
    return this.criar(tenantId, userId, {
      empresaId: o.empresaId, clienteNome: o.clienteNome, clienteCnpj: o.clienteCnpj,
      clienteContato: o.clienteContato, clienteEmail: o.clienteEmail, clienteTelefone: o.clienteTelefone,
      clienteCidade: o.clienteCidade, clienteUf: o.clienteUf, quantidadeVeiculos: o.quantidadeVeiculos,
      modalidade: o.modalidade as 'completa' | 'multas',
      itens: o.itens, validadeDias: o.validadeDias,
      formaPagamento: o.formaPagamento, prazoImplantacao: o.prazoImplantacao, observacoes: o.observacoes,
      assinaInfobridgeNome: o.assinaInfobridgeNome, assinaInfobridgeCargo: o.assinaInfobridgeCargo,
      assinaClienteNome: o.assinaClienteNome, assinaClienteCargo: o.assinaClienteCargo,
    });
  }
}
