# Integração Direct Data (multas, CNH, ANTT)

Branch `directdata-multas`. Nada chama a Direct Data até as chaves abaixo serem ligadas:
cada consulta real desconta do saldo pré-pago.

## Variáveis

| Variável | Serviço | Para quê |
|---|---|---|
| `DIRECTDATA_TOKEN` | worker e API | Token da plataforma. Vai no header `Authorization: Bearer`, nunca na URL. Nunca no front. |
| `DIRECTDATA_CONSULTAS_ATIVAS=true` | API | Libera `POST /consultas/avulsa`. |
| `DIRECTDATA_ROTINA_ATIVA=true` | worker | Liga a rotina de multas (olha de hora em hora). |
| `DIRECTDATA_LIMITE_POR_CICLO` | worker | Teto de consultas por ciclo (padrão 200). |
| `DIRECTDATA_PRF_TIPO` | worker e API | Valor do parâmetro `TIPO` da PRF (a confirmar). |

## Tabelas (criadas pelo synchronize da API)

- `servico_consulta_cliente`: serviços da rotina ligados por cliente e de quantos em quantos dias (padrão: Radar semanal ligado, o resto desligado) e franquia de avulsas.
- `consulta_registro`: uma linha por consulta, rotina ou avulsa: cliente, serviço, placa/CPF, finalidade, quem pediu, ciente, status, custo de tabela, `consultaUid`. Não guarda o resultado bruto.
- `multas`: infrações normalizadas da frota (Radar, PRF, RENAINF), uma por auto e fonte.
- `veiculos.renavam`: coluna nova; a PRF exige placa + RENAVAM.

## Endpoints da API

- `POST /consultas/avulsa` (admin/gestor): consulta de agregado. Exige `ciente: true` e `finalidade`. Devolve o resultado na hora e grava só o registro.
- `GET /consultas/multas?placa=` : multas da frota (cliente vê só as dele).
- `GET|PUT /consultas/servicos/:empresaId` (admin interno): serviços por cliente.
- `GET /consultas/registro?empresaId=&de=&ate=` (admin interno): registro de repasse.

## Worker

- Loop `_loop_multas` (de hora em hora, com `DIRECTDATA_ROTINA_ATIVA=true`).
- `POST /jobs/multas?dry=true` (com `x-worker-token`): conta quantas consultas faria e o custo, sem chamar a Direct Data.
- Para no primeiro "sem saldo" (403) ou token inválido (401). Não repete o mesmo veículo e serviço em menos de 20 h.

## Testes

`cd worker && python -m pytest tests -q` (respostas simuladas, nenhuma chamada real).

## A confirmar com a Direct Data

1. Valores aceitos no parâmetro `TIPO` da PRF.
2. Como buscar o resultado quando a resposta vem 201/202 (assíncrona): hoje fica registrado como `em_processamento` e a rotina tenta de novo no dia seguinte.
3. Parâmetros de Gravame, Renajud e Roubo e Furto (usamos `PLACA`).
4. Se consulta com erro (500) ou em processamento é cobrada.

## Telas do painel (menu Multas)

- `/multas`: multas da frota com busca, fonte e "só em aberto"; aba Painel com veículos que mais recebem multa, infrações que se repetem, cidades, órgãos, gravidade e meses. Gestor e admin (cliente vê só as dele).
- `/multas/consulta-avulsa`: escolha das consultas por grupo (veículo, motorista, transportador), dados, finalidade e o ciente do cliente (orientação, sem barreira). Mostra o resultado na hora e a franquia usada no mês. Custo só aparece para a equipe Infobridge.
- `/multas/servicos` (admin interno): por cliente, liga/desliga cada serviço da rotina, frequência, margem em %, custo e valor a cobrar por veículo e no mês, franquia de avulsas e a linha pronta para a proposta.

Ainda não feitas: indicação de condutor (depende do e-Frotas/Serpro) e foto/digitais (Serpro).
