/**
 * index.ts — Barrel de entidades TypeORM
 *
 * Importar assim nos módulos:
 *   import { Tenant, Veiculo, Motorista } from '../database/entities';
 *
 * Registrar no TypeOrmModule.forFeature([...entidades]) de cada módulo.
 * A lista completa (ALL_ENTITIES) é usada no app.module.ts global.
 */

export * from './enums';

export { Tenant }                  from './tenant.entity';
export { Usuario }                 from './usuario.entity';
export { Empresa }                 from './empresa.entity';
export { CredencialIntegracao }    from './credencial-integracao.entity';
export { Veiculo }                 from './veiculo.entity';
export { Motorista }               from './motorista.entity';
export { VinculoMotoristaVeiculo } from './vinculo-motorista-veiculo.entity';
export { LeituraTelemetria }       from './leitura-telemetria.entity';
export { AcumuladoDiario }         from './acumulado-diario.entity';
export { IndicadorPeriodo }        from './indicador-periodo.entity';
export { PontuacaoPeriodo }        from './pontuacao-periodo.entity';
export { NotaGerada }              from './nota-gerada.entity';
export { AcessoMotorista }         from './acesso-motorista.entity';
export { JustificativaEvento }     from './justificativa-evento.entity';
export { MetaMotorista }           from './meta-motorista.entity';
export { ConfigAppMotorista }      from './config-app-motorista.entity';
export { GrupoMeta }               from './grupo-meta.entity';
export { GrupoMetaRegra }          from './grupo-meta-regra.entity';
export { GrupoMetaMotorista }      from './grupo-meta-motorista.entity';
export { FechamentoMeta }          from './fechamento-meta.entity';
export { PropostaComercial }       from './proposta-comercial.entity';
export { MargemConfig }            from './margem-config.entity';
export { ContratoCliente }         from './contrato-cliente.entity';
export { CrmConta, CrmContato, CrmAtividade, CrmMensagemWhatsapp, CrmWhatsappConfig } from './crm.entity';
export { TokenSenha }              from './token-senha.entity';

// ── Lista para TypeOrmModule.forFeature() ─────────────────────────
import { Tenant }                  from './tenant.entity';
import { Usuario }                 from './usuario.entity';
import { Empresa }                 from './empresa.entity';
import { CredencialIntegracao }    from './credencial-integracao.entity';
import { Veiculo }                 from './veiculo.entity';
import { Motorista }               from './motorista.entity';
import { VinculoMotoristaVeiculo } from './vinculo-motorista-veiculo.entity';
import { LeituraTelemetria }       from './leitura-telemetria.entity';
import { AcumuladoDiario }         from './acumulado-diario.entity';
import { IndicadorPeriodo }        from './indicador-periodo.entity';
import { PontuacaoPeriodo }        from './pontuacao-periodo.entity';
import { NotaGerada }              from './nota-gerada.entity';
import { AcessoMotorista }         from './acesso-motorista.entity';
import { JustificativaEvento }     from './justificativa-evento.entity';
import { MetaMotorista }           from './meta-motorista.entity';
import { ConfigAppMotorista }      from './config-app-motorista.entity';
import { GrupoMeta }               from './grupo-meta.entity';
import { GrupoMetaRegra }          from './grupo-meta-regra.entity';
import { GrupoMetaMotorista }      from './grupo-meta-motorista.entity';
import { FechamentoMeta }          from './fechamento-meta.entity';
import { PropostaComercial }       from './proposta-comercial.entity';
import { MargemConfig }            from './margem-config.entity';
import { ContratoCliente }         from './contrato-cliente.entity';
import { CrmConta, CrmContato, CrmAtividade, CrmMensagemWhatsapp, CrmWhatsappConfig } from './crm.entity';
import { ServicoConsultaCliente, ConsultaRegistro, Multa } from './consulta-externa.entity';
import { TokenSenha }              from './token-senha.entity';

export const ALL_ENTITIES = [
  Tenant,
  Usuario,
  Empresa,
  CredencialIntegracao,
  Veiculo,
  Motorista,
  VinculoMotoristaVeiculo,
  LeituraTelemetria,
  AcumuladoDiario,
  IndicadorPeriodo,
  PontuacaoPeriodo,
  NotaGerada,
  // App do motorista (/m)
  AcessoMotorista,
  JustificativaEvento,
  MetaMotorista,
  ConfigAppMotorista,
  // Grupos de meta e bônus do app do motorista
  GrupoMeta,
  GrupoMetaRegra,
  GrupoMetaMotorista,
  FechamentoMeta,
  PropostaComercial,
  MargemConfig,
  ContratoCliente,
  // CRM comercial (só admin interno)
  CrmConta,
  CrmContato,
  CrmAtividade,
  CrmMensagemWhatsapp,
  CrmWhatsappConfig,
  // Consultas externas (Direct Data): serviços por cliente, registro e multas
  ServicoConsultaCliente,
  ConsultaRegistro,
  Multa,
  // Links de criar/trocar senha mandados por e-mail
  TokenSenha,
];
