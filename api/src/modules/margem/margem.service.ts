import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource }       from 'typeorm';
import { MargemConfig }     from '../../database/entities/margem-config.entity';
import { ContratoCliente }  from '../../database/entities/contrato-cliente.entity';
import { Empresa }          from '../../database/entities/empresa.entity';
import { Veiculo }          from '../../database/entities/veiculo.entity';
import { SalvarConfigMargemDto, CriarContratoDto, AtualizarContratoDto } from './margem.dto';

/**
 * Valores de partida enquanto nada foi salvo: custos informados pelo
 * Francisco em 15/12/2026 (chip, faixas e mínimo da Multiportal, servidores)
 * e preços da tabela Multiportal. O aluguel dos aparelhos (comodato com a
 * Multiportal) fica vazio até ele ter os valores. Tudo editável na tela de
 * Custos e equipamentos.
 */
export const CONFIG_PADRAO: Omit<MargemConfig, 'id' | 'tenantId' | 'atualizadoEm'> = {
  custosVariaveis: [
    { nome: 'Chip de dados', valor: 6 },
  ],
  plataformaFaixas: [
    { ate: 500, valor: 6 },
    { ate: 1000, valor: 5.5 },
    { ate: 5000, valor: 5 },
    { ate: 10000, valor: 4.5 },
  ],
  plataformaMinimo: 60,
  custosFixos: [
    { nome: 'Servidor/rede 1', valor: 120 },
    { nome: 'Servidor/rede 2', valor: 54 },
    { nome: 'Servidor/rede 3', valor: 80 },
  ],
  equipamentos: [
    // Compra: planilha de retorno por veículo. Aluguel: tabela "Comparativo - Comodato" da
    // Multiportal (16/12/2026): mensal, por aparelho (confirmado pelo Francisco).
    { codigo: 'RST-PLUS', nome: 'RST-PLUS 4G (rede CAN)', fornecedor: 'Multiportal', preco: 559, aluguelMensal: 34.9 },
    { codigo: 'RST-MINI-4G', nome: 'RST-MINI 4G RF', fornecedor: 'Multiportal', preco: 379, aluguelMensal: 24.9 },
    { codigo: 'RST-MINI', nome: 'RST-MINI', fornecedor: 'Multiportal', preco: null, aluguelMensal: 19.9 },
    { codigo: 'RST-MINI-LC', nome: 'RST-MINI-LC', fornecedor: 'Multiportal', preco: null, aluguelMensal: 14.9 },
    { codigo: 'RST-HIBRIDO', nome: 'RST-HÍBRIDO (rede CAN)', fornecedor: 'Multiportal', preco: null, aluguelMensal: 59.9 },
    { codigo: 'RST-OBD', nome: 'RST-OBD (rede CAN)', fornecedor: 'Multiportal', preco: null, aluguelMensal: 37.9 },
    { codigo: 'RST-LC', nome: 'RST-LC', fornecedor: 'Multiportal', preco: null, aluguelMensal: 14.9 },
    { codigo: 'RST-ONE', nome: 'RST-ONE', fornecedor: 'Multiportal', preco: null, aluguelMensal: 24.9 },
    { codigo: 'RST-MOVEL', nome: 'RST-MÓVEL', fornecedor: 'Multiportal', preco: null, aluguelMensal: 24.9 },
    { codigo: 'RST-ISCA-GPS', nome: 'RST-ISCA GPS', fornecedor: 'Multiportal', preco: null, aluguelMensal: 19.9 },
    { codigo: 'RST-ISCA-LBS', nome: 'RST-ISCA LBS', fornecedor: 'Multiportal', preco: null, aluguelMensal: 16.9 },
    { codigo: 'RST-GLOBALSTAR', nome: 'RST-GLOBALSTAR', fornecedor: 'Multiportal', preco: null, aluguelMensal: 34.99 },
  ],
  custoInstalacao: 0,
  impostosPerc: 0,
  metaPaybackMeses: 12,
};

@Injectable()
export class MargemService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  // ── Custos (config) ─────────────────────────────────────────
  async obterConfig(tenantId: string) {
    const salvo = await this.db.getRepository(MargemConfig).findOne({ where: { tenantId } });
    if (salvo) {
      return {
        ...salvo,
        custosVariaveis: salvo.custosVariaveis ?? [],
        custosFixos: salvo.custosFixos ?? [],
        equipamentos: (salvo.equipamentos ?? []).map((q) => ({
          ...q, fornecedor: q.fornecedor ?? null, aluguelMensal: q.aluguelMensal ?? null,
        })),
        salvo: true,
      };
    }
    return { ...CONFIG_PADRAO, tenantId, salvo: false };
  }

  async salvarConfig(tenantId: string, dto: SalvarConfigMargemDto) {
    const repo = this.db.getRepository(MargemConfig);
    const faixas = [...dto.plataformaFaixas].sort((a, b) => a.ate - b.ate);
    const existente = await repo.findOne({ where: { tenantId } });
    const dados = {
      tenantId,
      custosVariaveis: dto.custosVariaveis,
      plataformaFaixas: faixas,
      plataformaMinimo: dto.plataformaMinimo,
      custosFixos: dto.custosFixos,
      equipamentos: dto.equipamentos.map((q) => ({
        codigo: q.codigo.trim().toUpperCase(),
        nome: q.nome.trim(),
        fornecedor: q.fornecedor?.trim() || null,
        preco: q.preco ?? null,
        aluguelMensal: q.aluguelMensal ?? null,
      })),
      custoInstalacao: dto.custoInstalacao,
      impostosPerc: dto.impostosPerc,
      metaPaybackMeses: dto.metaPaybackMeses,
    };
    if (existente) await repo.update(existente.id, dados);
    else await repo.save(repo.create(dados));
    return this.obterConfig(tenantId);
  }

  // ── Contratos ──────────────────────────────────────────────
  async listarContratos(tenantId: string) {
    const contratos = await this.db.getRepository(ContratoCliente)
      .createQueryBuilder('c')
      .leftJoinAndSelect('c.empresa', 'e')
      .where('c.tenant_id = :tenantId', { tenantId })
      .orderBy('e.nome', 'ASC')
      .addOrderBy('c.criado_em', 'ASC')
      .getMany();

    // Veículos ativos cadastrados em cada empresa, para comparar com o contratado.
    const contagem: { empresa_id: string; total: string }[] = await this.db.getRepository(Veiculo)
      .createQueryBuilder('v')
      .select('v.empresa_id', 'empresa_id')
      .addSelect('COUNT(*)', 'total')
      .where('v.tenant_id = :tenantId AND v.ativo = true AND v.empresa_id IS NOT NULL', { tenantId })
      .groupBy('v.empresa_id')
      .getRawMany();
    const porEmpresa = new Map(contagem.map((r) => [r.empresa_id, Number(r.total)]));

    return contratos.map(({ empresa, ...c }) => ({
      ...c,
      empresa: empresa
        ? { id: empresa.id, nome: empresa.nome, nomeFantasia: empresa.nomeFantasia, ativo: empresa.ativo }
        : null,
      veiculosCadastrados: porEmpresa.get(c.empresaId) ?? 0,
    }));
  }

  private async conferirEmpresa(tenantId: string, empresaId: string) {
    const existe = await this.db.getRepository(Empresa).findOne({ where: { id: empresaId, tenantId } });
    if (!existe) throw new NotFoundException(`Empresa ${empresaId} não encontrada`);
  }

  private async buscarContrato(tenantId: string, id: string) {
    const c = await this.db.getRepository(ContratoCliente).findOne({ where: { id, tenantId } });
    if (!c) throw new NotFoundException(`Contrato ${id} não encontrado`);
    return c;
  }

  async criarContrato(tenantId: string, dto: CriarContratoDto) {
    await this.conferirEmpresa(tenantId, dto.empresaId);
    const repo = this.db.getRepository(ContratoCliente);
    const salvo = await repo.save(repo.create({
      tenantId,
      empresaId: dto.empresaId,
      modelo: dto.modelo,
      aquisicao: dto.modelo === 'comodato' ? dto.aquisicao ?? 'compra' : 'compra',
      equipamentoCodigo: dto.modelo === 'so_plataforma' ? null : dto.equipamentoCodigo ?? null,
      custoEquipamento: dto.modelo === 'so_plataforma' ? 0 : dto.custoEquipamento,
      precoVendaEquipamento: dto.modelo === 'venda' ? dto.precoVendaEquipamento ?? 0 : 0,
      quantidadeVeiculos: dto.quantidadeVeiculos,
      mensalidade: dto.mensalidade,
      fidelidadeMeses: dto.fidelidadeMeses,
      taxaAdesao: dto.taxaAdesao ?? 0,
      custoInstalacao: dto.custoInstalacao ?? 0,
      inicio: dto.inicio ?? null,
      observacao: dto.observacao ?? null,
      ativo: true,
    }));
    return this.buscarContrato(tenantId, salvo.id);
  }

  async atualizarContrato(tenantId: string, id: string, dto: AtualizarContratoDto) {
    const atual = await this.buscarContrato(tenantId, id);
    const modelo = dto.modelo ?? atual.modelo;
    await this.db.getRepository(ContratoCliente).update(id, {
      modelo,
      aquisicao: modelo === 'comodato' ? (dto.aquisicao ?? atual.aquisicao) : 'compra',
      equipamentoCodigo: modelo === 'so_plataforma' ? null
        : (dto.equipamentoCodigo !== undefined ? dto.equipamentoCodigo : atual.equipamentoCodigo),
      custoEquipamento: modelo === 'so_plataforma' ? 0 : (dto.custoEquipamento ?? atual.custoEquipamento),
      precoVendaEquipamento: modelo === 'venda' ? (dto.precoVendaEquipamento ?? atual.precoVendaEquipamento) : 0,
      quantidadeVeiculos: dto.quantidadeVeiculos ?? atual.quantidadeVeiculos,
      mensalidade: dto.mensalidade ?? atual.mensalidade,
      fidelidadeMeses: dto.fidelidadeMeses ?? atual.fidelidadeMeses,
      taxaAdesao: dto.taxaAdesao ?? atual.taxaAdesao,
      custoInstalacao: dto.custoInstalacao ?? atual.custoInstalacao,
      inicio: dto.inicio !== undefined ? dto.inicio : atual.inicio,
      observacao: dto.observacao !== undefined ? dto.observacao : atual.observacao,
      ativo: dto.ativo ?? atual.ativo,
    });
    return this.buscarContrato(tenantId, id);
  }

  async removerContrato(tenantId: string, id: string) {
    await this.buscarContrato(tenantId, id);
    await this.db.getRepository(ContratoCliente).delete({ id, tenantId });
  }
}
