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

Hoje roda em **modo demonstração** (`MODO_DEMO = true` em `motoristaApp.ts`): qualquer CPF
válido e PIN de 4 a 6 números entram, e os dados são fictícios. Nada chama o backend.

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

## O que falta no backend (módulo `motorista-app`)

1. **Perfil motorista e PIN**: coluna `pin_hash` (bcrypt) e `convite_token`/`convite_expira_em` em `motoristas`
   (ou tabela `acesso_motorista`). Token JWT com `perfil: "motorista"`, `sub = motorista_id`, só lê os próprios dados.
2. `POST /motorista-app/convites` (gestor) → gera link único `/m?convite=...` para enviar no WhatsApp.
3. `POST /motorista-app/ativar` (`convite`, `cpf`, `pin`) e `POST /motorista-app/login` (`cpf`, `pin`), com limite de tentativas.
4. `GET /motorista-app/resumo?mes=AAAA-MM` → devolve `ResumoMotorista` (ver tipos em `motoristaApp.ts`):
   nota e componentes de `indicador_periodo`, histórico, dicas de `nota_gerada.insights`, ranking por nota.
5. `GET /motorista-app/eventos` e `POST /motorista-app/eventos/:id/justificativa` → nova tabela
   `justificativa_evento` (evento, texto, status, resposta do gestor).
6. `PATCH /motorista-app/notas/:id/visualizada` (já previsto no mapa de endpoints).
7. Metas e selos: tabela `meta_motorista` (definida pelo gestor) e regras de selos.
8. No painel do gestor: botão Convidar no cadastro, lista de quem entrou e caixa de justificativas.

Antes de liberar para motoristas reais: aviso de nota parcial quando o veículo não manda
RPM/pedal, ranking só por nota no backend, texto de privacidade revisado (LGPD).
