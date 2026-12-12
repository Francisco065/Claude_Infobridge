import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

/** O lado do gestor: caixa de justificativas, metas e escolhas do app. */
@Injectable()
export class MotoristaGestorService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async justificativas(tenantId: string, status: string = 'pendente', empresaId?: string) {
    return this.db.query(
      `SELECT j.id::text AS id, j.motorista_id::text AS "motoristaId", m.nome AS motorista,
              v.placa, j.evento_tipo AS tipo, j.evento_ts AS quando,
              j.latitude::float AS lat, j.longitude::float AS lng,
              j.texto, j.status, j.resposta_gestor AS resposta, j.respondido_em AS "respondidoEm",
              j.criado_em AS "enviadaEm"
         FROM justificativa_evento j
         JOIN motoristas m ON m.id = j.motorista_id
         LEFT JOIN veiculos v ON v.id = j.veiculo_id
        WHERE j.tenant_id = $1
          AND ($2::text = 'todas' OR j.status = $2::text)
          AND ($3::uuid IS NULL OR m.empresa_id = $3::uuid)
        ORDER BY j.criado_em DESC
        LIMIT 200`,
      [tenantId, status, empresaId ?? null],
    );
  }

  async responder(tenantId: string, id: string, status: 'aceita' | 'recusada', resposta: string | undefined,
                  gestorId: string, empresaId?: string) {
    const linhas = await this.db.query(
      `UPDATE justificativa_evento j
          SET status = $3, resposta_gestor = $4, respondido_por = $5, respondido_em = NOW(), atualizado_em = NOW()
         FROM motoristas m
        WHERE j.id = $2::uuid AND j.tenant_id = $1 AND m.id = j.motorista_id
          AND ($6::uuid IS NULL OR m.empresa_id = $6::uuid)
        RETURNING j.id::text AS id, j.status`,
      [tenantId, id, status, resposta?.trim() || null, gestorId ?? null, empresaId ?? null],
    );
    const linha = Array.isArray(linhas[0]) ? linhas[0][0] : linhas[0];
    if (!linha) throw new NotFoundException('Justificativa não encontrada');
    return linha;
  }

  async definirMeta(tenantId: string, motoristaId: string, mes: string, alvo: number,
                    gestorId: string, empresaId?: string) {
    const [m] = await this.db.query(
      `SELECT id FROM motoristas WHERE id = $1::uuid AND tenant_id = $2 AND ($3::uuid IS NULL OR empresa_id = $3::uuid)`,
      [motoristaId, tenantId, empresaId ?? null],
    );
    if (!m) throw new NotFoundException('Motorista não encontrado');
    const [g] = gestorId
      ? await this.db.query(`SELECT nome FROM usuarios WHERE id = $1::uuid AND tenant_id = $2`, [gestorId, tenantId])
      : [];
    const [linha] = await this.db.query(
      `INSERT INTO meta_motorista (tenant_id, motorista_id, mes, alvo, definida_por, definida_por_nome)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (tenant_id, motorista_id, mes)
       DO UPDATE SET alvo = EXCLUDED.alvo, definida_por = EXCLUDED.definida_por,
                     definida_por_nome = EXCLUDED.definida_por_nome, atualizado_em = NOW()
       RETURNING motorista_id::text AS "motoristaId", mes, alvo::float AS alvo`,
      [tenantId, motoristaId, mes, alvo, gestorId ?? null, g?.nome ?? null],
    );
    return linha;
  }

  async metas(tenantId: string, mes: string, empresaId?: string) {
    return this.db.query(
      `SELECT mm.motorista_id::text AS "motoristaId", m.nome, mm.alvo::float AS alvo, mm.definida_por_nome AS "definidaPor"
         FROM meta_motorista mm JOIN motoristas m ON m.id = mm.motorista_id
        WHERE mm.tenant_id = $1 AND mm.mes = $2 AND ($3::uuid IS NULL OR m.empresa_id = $3::uuid)
        ORDER BY m.nome`,
      [tenantId, mes, empresaId ?? null],
    );
  }

  async config(tenantId: string, empresaId?: string) {
    const [c] = await this.db.query(
      `SELECT esconder_nomes FROM config_app_motorista
        WHERE tenant_id = $1 AND (empresa_id = $2::uuid OR empresa_id IS NULL)
        ORDER BY (empresa_id IS NULL) ASC LIMIT 1`,
      [tenantId, empresaId ?? null],
    );
    return { esconderNomes: c ? c.esconder_nomes !== false : true };
  }

  async salvarConfig(tenantId: string, esconderNomes: boolean, empresaId?: string) {
    const emp = empresaId ?? null;
    const atualizadas = await this.db.query(
      `UPDATE config_app_motorista SET esconder_nomes = $3, atualizado_em = NOW()
        WHERE tenant_id = $1 AND empresa_id IS NOT DISTINCT FROM $2::uuid
        RETURNING id`,
      [tenantId, emp, esconderNomes],
    );
    const n = Array.isArray(atualizadas[0]) ? atualizadas[0].length : atualizadas.length;
    if (!n) {
      await this.db.query(
        `INSERT INTO config_app_motorista (tenant_id, empresa_id, esconder_nomes) VALUES ($1, $2::uuid, $3)`,
        [tenantId, emp, esconderNomes],
      );
    }
    return { esconderNomes };
  }
}
