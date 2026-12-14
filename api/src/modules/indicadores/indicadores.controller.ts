import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth }     from '@nestjs/swagger';
import { JwtAuthGuard, RolesGuard, TelaGuard, RequerTela } from '../../common/guards/guards';
import { TenantId, EmpresaScope }                   from '../../common/decorators/decorators';
import { IndicadoresService }                       from './indicadores.service';
import { CarbonoService }                           from './carbono.service';
import { FiltroIndicadorDto, RankingFiltroDto, RankingMensalDto } from './indicadores.dto';

@ApiTags('Indicadores')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('indicadores')
export class IndicadoresController {
  constructor(
    private readonly indicadoresService: IndicadoresService,
    private readonly carbonoService: CarbonoService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Lista indicadores de período com filtros' })
  listar(@TenantId() tenantId: string, @Query() filtro: FiltroIndicadorDto, @EmpresaScope() empresaId?: string) {
    return this.indicadoresService.listar(tenantId, filtro, empresaId);
  }

  @Get('ranking')
  @ApiOperation({ summary: 'Ranking de motoristas por nota de desempenho' })
  ranking(@TenantId() tenantId: string, @Query() filtro: RankingFiltroDto, @EmpresaScope() empresaId?: string) {
    return this.indicadoresService.ranking(tenantId, filtro, empresaId);
  }

  @Get('ranking-mensal')
  @UseGuards(TelaGuard)
  @RequerTela('ranking')
  @ApiOperation({ summary: 'Ranking do mês: posição, pontuação, indicadores e feedback de cada motorista' })
  rankingMensal(@TenantId() tenantId: string, @Query() filtro: RankingMensalDto, @EmpresaScope() empresaId?: string) {
    // Usuário restrito a uma empresa sempre vê só a dele; quem enxerga todas pode filtrar.
    return this.indicadoresService.rankingMensal(tenantId, filtro.mes, empresaId ?? filtro.empresaId);
  }

  @Get('carbono')
  @UseGuards(TelaGuard)
  @RequerTela('info-analise')
  @ApiOperation({ summary: 'CO₂ do mês: emitido (litros × fator do diesel), evitado pela melhora do km/L e pela marcha lenta, por veículo, motorista e dia' })
  carbono(@TenantId() tenantId: string, @Query() filtro: RankingMensalDto, @EmpresaScope() empresaId?: string) {
    return this.carbonoService.carbono(tenantId, filtro.mes, empresaId ?? filtro.empresaId);
  }

  @Get('resumo')
  @ApiOperation({ summary: 'Resumo geral da frota no período' })
  resumo(@TenantId() tenantId: string, @Query() filtro: RankingFiltroDto, @EmpresaScope() empresaId?: string) {
    return this.indicadoresService.resumoTenant(tenantId, filtro, empresaId);
  }

  @Get('motorista/:motoristaId')
  @ApiOperation({ summary: 'Histórico de indicadores de um motorista' })
  historicoPorMotorista(
    @TenantId() tenantId: string,
    @Param('motoristaId') motoristaId: string,
    @Query() filtro: FiltroIndicadorDto,
    @EmpresaScope() empresaId?: string,
  ) {
    return this.indicadoresService.historicoPorMotorista(tenantId, motoristaId, filtro, empresaId);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalhe de um indicador de período' })
  buscar(@TenantId() tenantId: string, @Param('id') id: string, @EmpresaScope() empresaId?: string) {
    return this.indicadoresService.buscarPorId(tenantId, id, empresaId);
  }
}
