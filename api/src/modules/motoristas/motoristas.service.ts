import { Injectable, Logger, ConflictException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource }       from 'typeorm';
import { Motorista }        from '../../database/entities/motorista.entity';
import { Veiculo }          from '../../database/entities/veiculo.entity';
import { VinculoMotoristaVeiculo } from '../../database/entities/vinculo-motorista-veiculo.entity';
import { TenantAwareRepository }   from '../../database/tenant-aware.repository';
import {
  MotoristaNaoEncontradoException,
  VeiculoNaoEncontradoException,
} from '../../common/filters/http-exception.filter';
import { RespostaPaginadaDto } from '../../common/dto/paginacao.dto';
import { FonteVinculo }        from '../../database/entities/enums';
import {
  CriarMotoristaDto, AtualizarMotoristaDto,
  VincularVeiculoDto, FiltroMotoristaDto,
} from './motoristas.dto';

@Injectable()
export class MotoristasService {
  private readonly logger = new Logger(MotoristasService.name);

  constructor(
    @InjectDataSource() private readonly db: DataSource,
  ) {}

  private repo(tenantId: string) {
    return new TenantAwareRepository(Motorista, this.db, tenantId);
  }

  async listar(tenantId: string, filtro: FiltroMotoristaDto, empresaId?: string) {
    const pagina = Math.max(1, Math.floor(Number(filtro.pagina)) || 1);
    const limite = Math.min(100, Math.max(1, Math.floor(Number(filtro.limite)) || 20));
    const paginacao = { pagina, limite, skip: (pagina - 1) * limite };
    const qb = this.repo(tenantId)
      .createQueryBuilder('m')
      .leftJoinAndSelect('m.vinculos', 'vmv', 'vmv.fim IS NULL')
      .leftJoinAndSelect('vmv.veiculo', 'v')
      .andWhere('m.ativo = true')
      .orderBy('m.nome', 'ASC');

    if (empresaId) qb.andWhere('m.empresa_id = :empresaId', { empresaId });

    if (filtro.busca) {
      qb.andWhere('(m.nome ILIKE :b OR m.cpf LIKE :b)', { b: `%${filtro.busca}%` });
    }

    const [dados, total] = await qb.skip(paginacao.skip).take(paginacao.limite).getManyAndCount();
    return RespostaPaginadaDto.de(dados, total, paginacao as any);
  }

  async buscarPorId(tenantId: string, id: string, empresaId?: string) {
    const qb = this.repo(tenantId)
      .createQueryBuilder('m')
      .leftJoinAndSelect('m.vinculos', 'vmv')
      .leftJoinAndSelect('vmv.veiculo', 'v')
      .andWhere('m.id = :id', { id })
      .orderBy('vmv.inicio', 'DESC');

    if (empresaId) qb.andWhere('m.empresa_id = :empresaId', { empresaId });

    const motorista = await qb.getOne();
    if (!motorista) throw new MotoristaNaoEncontradoException(id);
    return motorista;
  }

  /** Motorista fora da empresa de quem pede = não encontrado. */
  private async _motoristaNoEscopo(tenantId: string, id: string, empresaId?: string) {
    const motorista = await this.repo(tenantId).findById(id);
    if (!motorista || (empresaId && motorista.empresaId !== empresaId)) {
      throw new MotoristaNaoEncontradoException(id);
    }
    return motorista;
  }

  async criar(tenantId: string, dto: CriarMotoristaDto, empresaId?: string) {
    if (empresaId && dto.empresaId && dto.empresaId !== empresaId) {
      throw new ForbiddenException('Você só pode cadastrar motoristas da sua empresa.');
    }
    if (dto.cpf) {
      const cpfExiste = await this.db
        .getRepository(Motorista)
        .findOne({ where: { cpf: dto.cpf, tenantId } });
      if (cpfExiste) throw new ConflictException(`CPF '${dto.cpf}' já cadastrado no tenant`);
    }

    const motorista = await this.repo(tenantId).save({
      nome:        dto.nome,
      cpf:         dto.cpf,
      telefone:    dto.telefone,
      cnh:         dto.cnh,
      categoriaCnh: dto.categoriaCnh,
      empresaId:   empresaId ?? dto.empresaId ?? null,
      ativo:       true,
    });

    this.logger.log(`Motorista criado: ${motorista.nome} [tenant: ${tenantId}]`);
    return motorista;
  }

  async atualizar(tenantId: string, id: string, dto: AtualizarMotoristaDto, empresaId?: string) {
    await this._motoristaNoEscopo(tenantId, id, empresaId);
    // Whitelist explícita: empresaId NÃO entra aqui (troca de empresa é
    // exclusiva da rota PATCH :id/empresa, restrita a ADMIN). Evita que o
    // PATCH genérico (liberado a GESTOR) sobrescreva empresa/campos arbitrários.
    const patch: Record<string, any> = {};
    if (dto.nome !== undefined)         patch.nome = dto.nome;
    if (dto.cpf !== undefined)          patch.cpf = dto.cpf;
    if (dto.telefone !== undefined)     patch.telefone = dto.telefone;
    if (dto.cnh !== undefined)          patch.cnh = dto.cnh;
    if (dto.categoriaCnh !== undefined) patch.categoriaCnh = dto.categoriaCnh;
    if (dto.ativo !== undefined)        patch.ativo = dto.ativo;
    if (Object.keys(patch).length) await this.repo(tenantId).update(id, patch as any);
    return this.buscarPorId(tenantId, id, empresaId);
  }

  async vincularEmpresa(tenantId: string, id: string, empresaId: string | null) {
    const motorista = await this.repo(tenantId).findById(id);
    if (!motorista) throw new MotoristaNaoEncontradoException(id);
    await this.repo(tenantId).update(id, { empresaId: empresaId || null } as any);
    this.logger.log(`Motorista ${motorista.nome} ${empresaId ? `vinculado à empresa ${empresaId}` : 'desvinculado de empresa'} [tenant: ${tenantId}]`);
    return this.buscarPorId(tenantId, id);
  }

  async vincularVeiculo(tenantId: string, motoristaId: string, dto: VincularVeiculoDto, empresaId?: string) {
    const motorista = await this._motoristaNoEscopo(tenantId, motoristaId, empresaId);

    const veiculoRepo = new TenantAwareRepository(Veiculo, this.db, tenantId);
    const veiculo = await veiculoRepo.findById(dto.veiculoId);
    if (!veiculo || (empresaId && veiculo.empresaId !== empresaId)) throw new VeiculoNaoEncontradoException(dto.veiculoId);

    const inicio = dto.inicio ? new Date(dto.inicio) : new Date();

    return this.db.transaction(async (manager) => {
      await manager.createQueryBuilder()
        .update(VinculoMotoristaVeiculo)
        .set({ fim: inicio })
        .where('tenant_id = :tenantId AND motorista_id = :motoristaId AND fim IS NULL', { tenantId, motoristaId })
        .execute();

      await manager.createQueryBuilder()
        .update(VinculoMotoristaVeiculo)
        .set({ fim: inicio })
        .where('tenant_id = :tenantId AND veiculo_id = :veiculoId AND fim IS NULL', { tenantId, veiculoId: dto.veiculoId })
        .execute();

      const vinculo = manager.create(VinculoMotoristaVeiculo, {
        tenantId, motoristaId, veiculoId: dto.veiculoId, inicio, fim: null, fonte: FonteVinculo.MANUAL,
      });
      await manager.save(vinculo);

      // Re-atribuição retroativa: aplica o motorista correto às leituras já
      // gravadas do veículo a partir do início do vínculo. Assim a telemetria
      // coletada "órfã" (motorista nulo) ou de um vínculo anterior passa a ser
      // do motorista certo, e o recálculo gera a nota correta — sem perda de dados.
      // fn_motorista_em já enxerga o vínculo recém-criado (mesma transação).
      await manager.query(
        `UPDATE leitura_telemetria
            SET motorista_id = fn_motorista_em(tenant_id, veiculo_id, ts)
          WHERE tenant_id = $1::uuid AND veiculo_id = $2::uuid AND ts >= $3`,
        [tenantId, dto.veiculoId, inicio],
      );

      this.logger.log(
        `Vínculo ${motorista.nome} ↔ ${veiculo.placa ?? dto.veiculoId} desde ${inicio.toISOString()} ` +
        `(re-atribuição de telemetria aplicada)`,
      );

      return vinculo;
    });
  }

  async desvincularVeiculo(tenantId: string, motoristaId: string, empresaId?: string) {
    await this._motoristaNoEscopo(tenantId, motoristaId, empresaId);

    const agora = new Date();
    const resultado = await this.db.createQueryBuilder()
      .update(VinculoMotoristaVeiculo)
      .set({ fim: agora })
      .where('tenant_id = :tenantId AND motorista_id = :motoristaId AND fim IS NULL', { tenantId, motoristaId })
      .execute();

    if (resultado.affected === 0) {
      throw new BadRequestException('Motorista não possui vínculo ativo com nenhum veículo');
    }
  }

  async historico(tenantId: string, motoristaId: string, empresaId?: string) {
    await this._motoristaNoEscopo(tenantId, motoristaId, empresaId);

    return this.db.getRepository(VinculoMotoristaVeiculo)
      .createQueryBuilder('vmv')
      .leftJoinAndSelect('vmv.veiculo', 'v')
      .where('vmv.tenant_id = :tenantId AND vmv.motorista_id = :motoristaId', { tenantId, motoristaId })
      .orderBy('vmv.inicio', 'DESC')
      .getMany();
  }

  async sincronizarDaMultiportal(tenantId: string, motoristasMultiportal: any[]) {
    let novos = 0, atualizados = 0;
    const repo = this.db.getRepository(Motorista);

    for (const m of motoristasMultiportal) {
      const existente = await repo.findOne({ where: { tenantId, idMultiportal: m.id } });
      const dados = { tenantId, idMultiportal: m.id, nome: m.nome ?? m.name ?? 'Sem nome', cpf: m.cpf ?? undefined, ativo: true };
      if (existente) { await repo.update(existente.id, dados); atualizados++; }
      else { await repo.save(repo.create(dados)); novos++; }
    }

    return { novos, atualizados };
  }
}
