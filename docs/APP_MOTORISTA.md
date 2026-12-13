# App do motorista (rota `/m`)

App web (PWA) dentro do front Next.js, pensado para celular. O motorista recebe um
convite do gestor pelo WhatsApp, cria um PIN e entra com CPF + PIN.

## O que já está no front (branch `feat/app-motorista`)

| Arquivo | O que faz |
|---|---|
| `infobridge/src/app/m/page.tsx` | Entrada (CPF + PIN, ou criar PIN com `?convite=`) e as 5 telas |
| `infobridge/src/app/m/layout.tsx` | Metadados do app, manifest, cor do tema |
| `infobridge/public/m/manifest.webmanifest` | Instalar na tela inicial |
| `infobridge/src/lib/motoristaApp.ts` | Tipos (contrato com o backend), dados fictícios, sessão do motorista |
| `infobridge/src/components/motorista/Mascote.tsx` | Mascote (gestor parceiro) e balão de fala |
| `infobridge/src/lib/falasMascote.ts` | Todas as falas do mascote, num lugar só |

Telas: **Nota** (nota do mês, evolução de 6 meses, os 5 componentes em linguagem simples),
**Melhorar** (as 2 dicas que mais sobem a nota, vindas da `nota_gerada`), **Eventos**
(frenagem brusca, excesso de velocidade, motor ligado parado, com mapa e justificativa),
**Metas** (meta do gestor e selos) e **Ranking** (só por nota, opção de esconder nomes,
"você contra você").

Por padrão as telas usam o backend de verdade (`/api/backend/motorista-app/*`): o motorista
entra com o CPF e o PIN do convite. O modo demonstração (qualquer CPF válido e PIN de 4 a 6
números, dados fictícios) só liga se o front for compilado com `NEXT_PUBLIC_APP_MOTORISTA_DEMO=true`.
A variável é lida no build: o `infobridge/Dockerfile` declara o `ARG` para o Railway passá-la.

## Mascote: Dado

A arte está em `infobridge/public/mascote/`, nas pastas `padrao` (usada no app), `sobre-vinho`,
`branco`, `uma-cor` e `avatares`, com as 9 expressões (veja o `LEIA-ME.txt` de lá).
`Mascote.tsx` escolhe o arquivo pela expressão; as falas em `falasMascote.ts` dizem qual usar:

| Expressão | Quando aparece |
|---|---|
| comemorando | nota subiu 3+ pontos, meta batida, pódio, nada a melhorar |
| feliz | nota boa, perto da meta, evoluindo no ranking, tudo explicado, convite |
| piscando | boas-vindas, obrigado pela explicação |
| analisando | dicas do que melhorar |
| localizando | eventos sem explicação |
| pensando | nota caiu, folha de explicar evento |
| neutro | sem meta, ranking do meio |
| alerta, preocupado | guardadas; fora dos feedbacks para a nota não soar como bronca |

Regras da arte respeitadas no código: nada esticado (altura segue a proporção 192 x 232) e
nunca menor que 48 px. O cabeçalho usa o avatar redondo; o ícone do app instalado usa o avatar vinho.

Tom das falas: curtas, de parceiro; reconhece antes de sugerir; nunca bronca, desconto
ou punição; nada que peça ação com o veículo andando.

## Backend (módulo `api/src/modules/motorista-app`)

### Rotas do motorista (`/api/v1/motorista-app`)

O token do motorista é assinado com segredo próprio (`MOTORISTA_JWT_SECRET`, ou um derivado do
`JWT_SECRET`), tem `perfil: "motorista"` e não abre nenhuma rota do painel. O `MotoristaGuard`
confere no banco, a cada chamada, se o acesso continua ativo e se o token não foi revogado.

| Rota | O que faz |
|---|---|
| `POST /ativar` | `convite` + `cpf` + `pin`: cria o PIN no primeiro acesso (recusa 1111, 1234 e parecidos) |
| `POST /login` | `cpf` + `pin`; mensagem igual para CPF ou PIN errado; 5 erros bloqueiam por 15 min |
| `GET /resumo?mes=AAAA-MM` | Devolve `ResumoMotorista` (nota, componentes, histórico de 6 meses, dicas, eventos de 15 dias, meta, selos, ranking) |
| `POST /eventos/:chave/justificativa` | Explicação do motorista (até 200 caracteres), uma por evento |
| `PATCH /feedback/lido` | Marca a `nota_gerada` do mês como vista |

### Rotas do gestor (`/api/v1/motorista-app/gestor`, tela App do motorista liberada, perfil operador ou acima, só a própria empresa)

| Rota | O que faz |
|---|---|
| `GET /acessos` | Quem foi convidado, quem entrou, quem está bloqueado |
| `POST /convites` | Gera o link `/m?convite=...` (vale 7 dias) e o texto pronto para o WhatsApp |
| `DELETE /acessos/:motoristaId` | Revoga: derruba o token e apaga o PIN |
| `GET /justificativas`, `PATCH /justificativas/:id` | Caixa de explicações; aceitar ou responder |
| `GET /metas`, `PUT /metas` | Meta do mês por motorista |
| `GET /config`, `PUT /config` | Mostrar ou esconder nomes no ranking (padrão: esconder) |

### Tabelas novas

`acesso_motorista` (PIN em bcrypt, convite só como hash, tentativas, versão do token),
`justificativa_evento`, `meta_motorista` e `config_app_motorista`. Nada muda nas tabelas que já existem.
**Atenção:** a API roda com `synchronize: true`, então essas 4 tabelas são criadas no banco
quando a API nova subir. É só acréscimo, mas é mudança no banco de produção.

### Regras de cálculo

- Nota do mês: mesma regra do ranking mensal (`indicador_periodo`, último registro por motorista e veículo, média).
- Dicas: vêm da `nota_gerada.insights`. Só prometem pontos as dicas ligadas a componentes da nota
  (motor ocioso, acelerador); frenagem e consumo aparecem sem promessa de pontos.
- Eventos: mesmas regras da tela de rota (frenagem por evento 13654 ou desaceleração forte;
  excesso acima de 90 km/h agrupado em trechos), últimos 15 dias.

### Variáveis de ambiente

| Variável | Onde | Para quê |
|---|---|---|
| `MOTORISTA_JWT_SECRET` | API (opcional) | Segredo do token do motorista; sem ela, deriva do `JWT_SECRET` |
| `MOTORISTA_JWT_EXPIRATION` | API (opcional) | Validade do login, padrão `30d` |
| `APP_MOTORISTA_URL` | API | Endereço do front, sem `/m` no fim (ex.: `https://claudeinfobridge-production.up.railway.app`), para montar o link do convite |
| `NEXT_PUBLIC_APP_MOTORISTA_DEMO=true` | Front (build, opcional) | Liga o modo demonstração; sem ela, dados reais |

## Painel do gestor (rota `/app-motorista`)

Item "App do motorista" no menu, só para gestor e administrador. Arquivo: `infobridge/src/app/app-motorista/page.tsx`.

- **Acessos e convites:** lista dos motoristas ativos com a situação de cada um (sem convite, convite enviado,
  vencido, usando o app, bloqueado). "Convidar" gera a mensagem com o link e abre o WhatsApp (com o número do
  cadastro quando o backend tem `APP_MOTORISTA_URL`; senão o gestor escolhe o contato). Botão para tirar o acesso,
  com confirmação. Escolha de mostrar ou esconder nomes no ranking do app.
- **Justificativas:** explicações dos motoristas, com filtro. "Aceitar" (resposta opcional) ou "Responder com
  orientação" (resposta obrigatória). No app, a segunda aparece como "Gestor respondeu", nunca como recusa.
- **Metas do mês:** mês atual ou o próximo; mostra a nota do mês anterior e sugere essa nota mais 3 pontos.

## Grupos de meta e bônus

Cada grupo (ex.: LS e rodotrem, urbanos) tem a própria meta e o próprio bônus em dinheiro. O motorista entra no grupo (não o veículo); no painel dá para filtrar por frota e mover vários de uma vez.

**Regras de um grupo**

| Campo | O que faz |
|---|---|
| Km mínimo | Piso do mês. Abaixo dele, sem bônus. |
| Nota alvo | Nota que dá 100% do bônus. |
| Nota mínima (opcional) | Abaixo do alvo, o bônus é proporcional a partir dela. Vazio = tudo ou nada. |
| % na nota mínima | Quanto do bônus vale na nota mínima (padrão 50%), subindo em linha até 100% no alvo. |
| Bônus individual (R$) | Valor cheio que cada motorista do grupo pode ganhar no mês. |

Exemplo: alvo 85, mínima 70 (50%), bônus R$ 300. Nota 75 → 67% = R$ 201. Nota 65 → sem bônus.

- Nota e km do mês seguem a regra do Ranking: último registro de `indicador_periodo` de cada veículo dirigido no mês; nota = média, km = soma.
- A meta individual (aba "Ajuste individual", tabela `meta_motorista`) troca só a nota alvo daquele motorista naquele mês.
- Mudança de regra ou de grupo vale a partir do mês seguinte. Exceções: grupo criado no mês corrente ainda pode ser ajustado no mês, e motorista sem grupo entra já no mês corrente. Encerrar um grupo vale até o fim do mês corrente.
- O sistema calcula; não paga. O gestor aprova o fechamento de um mês que já terminou, os valores ficam guardados (`fechamento_meta.itens`) e ele exporta a planilha (CSV com `;`, vírgula decimal) para o RH/financeiro. Só ADMIN reabre um mês fechado.
- No app, o motorista vê só o próprio bônus (estimativa durante o mês, valor final depois do fechamento). O valor nunca aparece no ranking. O Dado fala do que falta ("faltam X pontos pro bônus cheio"), nunca do que "perdeu".

**Tabelas novas** (criadas pelo `synchronize` no boot): `grupo_meta`, `grupo_meta_regra` (uma linha por grupo e mês de início), `grupo_meta_motorista` (uma linha por motorista e mês de início; `grupo_id` nulo = saiu do grupo), `fechamento_meta`.

**Rotas do gestor** (`/api/v1/motorista-app/gestor`)

| Rota | O que faz |
|---|---|
| `GET grupos-meta` | Grupos em uso, regra do mês, regra já agendada e total de motoristas |
| `POST grupos-meta` | Cria um grupo (vale já no mês corrente) |
| `PUT grupos-meta/:id` | Renomeia na hora; regra nova a partir do mês seguinte |
| `DELETE grupos-meta/:id` | Encerra no fim do mês corrente |
| `GET grupos-meta/motoristas` | Motoristas com placa, frota, grupo atual e troca agendada |
| `PUT grupos-meta/membros` | `{ motoristaIds, grupoId }` (grupoId nulo tira do grupo) |
| `GET fechamento?mes=AAAA-MM` | Valores aprovados, ou calculados na hora se o mês está aberto |
| `POST fechamento` | `{ mes }`: aprova um mês que já terminou |
| `DELETE fechamento/:mes` | Reabre (só ADMIN) |

O resumo do motorista (`GET /motorista-app/resumo`) ganhou o campo `bonus` (tipo `Bonus` em `infobridge/src/lib/motoristaApp.ts`).

## Ainda falta

1. Aviso de nota parcial quando o veículo não manda RPM ou pedal.
2. Limite de requisições global no login (hoje há bloqueio por CPF; `@nestjs/throttler` seria uma dependência nova).
3. Texto de privacidade (LGPD) revisado antes de liberar para motoristas reais.
4. Testes automatizados no projeto (`jest`) e build completo, que dependem de instalar as dependências.
