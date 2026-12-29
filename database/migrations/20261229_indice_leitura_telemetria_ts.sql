-- Índice por tempo em leitura_telemetria
--
-- Por quê: o recálculo horário do worker (worker/main.py: _atualizar_km_rodado
-- e _recalcular_mes) filtra a tabela só por ts (sem tenant_id). Os índices
-- atuais começam todos por tenant_id, então essas consultas leem a tabela
-- inteira a cada hora.
--
-- Como aplicar: rodar UMA vez, fora de transação (CONCURRENTLY não roda dentro
-- de BEGIN/COMMIT). Não trava gravações nem leituras enquanto cria.
-- Estimativa em 29/12/2026 (349 mil linhas, tabela de 326 MB): menos de
-- 1 minuto e uns 8 a 10 MB de disco.
--
-- A entidade da API declara este índice com synchronize: false, então o
-- TypeORM não cria nem apaga ele no deploy.

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_leitura_telemetria_ts
    ON leitura_telemetria (ts);

-- Conferir que ficou válido (deve voltar true):
-- SELECT indisvalid FROM pg_index WHERE indexrelid = 'idx_leitura_telemetria_ts'::regclass;
--
-- Se a criação for interrompida, o índice fica inválido: apagar e rodar de novo.
-- Para desfazer:
-- DROP INDEX CONCURRENTLY IF EXISTS idx_leitura_telemetria_ts;
