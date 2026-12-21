# Infobridge API — Mapa de Endpoints (v1.0)
Base: `POST/GET/PATCH/DELETE https://api.infobridge.com.br/api/v1/`

## Autenticação pública (sem JWT)
| Método | Endpoint                         | Descrição                                  |
|--------|----------------------------------|--------------------------------------------|
| POST   | /auth/login                      | Login → access token + refresh token       |
| POST   | /auth/refresh                    | Renovar access token via refresh token     |
| POST   | /auth/solicitar-reset-senha      | Registra pedido de senha nova (aparece na tela Usuários; sempre 204) |
| POST   | /auth/confirmar-reset-senha      | Redefine senha com token do e-mail         |

## Usuário autenticado (qualquer perfil)
| Método | Endpoint                         | Descrição                                  |
|--------|----------------------------------|--------------------------------------------|
| GET    | /auth/me                         | Perfil do usuário logado                   |
| POST   | /auth/logout                     | Invalida refresh token                     |
| POST   | /auth/alterar-senha              | Altera senha (requer senha atual)          |

---

## Tenants (SuperAdmin Infobridge)
Prefixo: `/admin/tenants` — requer flag `isSuperAdmin: true` no JWT

| Método | Endpoint                             | Descrição                                  |
|--------|--------------------------------------|--------------------------------------------|
| GET    | /admin/tenants                       | Lista todos os clientes (paginado)         |
| GET    | /admin/tenants/:id                   | Detalhe do cliente                         |
| POST   | /admin/tenants                       | Onboarding completo (tenant + admin + cred)|
| PATCH  | /admin/tenants/:id                   | Atualiza nome/plano                        |
| PATCH  | /admin/tenants/:id/ativar            | Ativa o cliente                            |
| PATCH  | /admin/tenants/:id/desativar         | Bloqueia acesso do cliente                 |
| POST   | /admin/tenants/:id/credencial-multiportal | Configura credenciais da API Multiportal |

---

## Usuários (perfis: admin, gestor, operador, readonly)
Prefixo: `/usuarios` — escopo do tenant do JWT

| Método | Endpoint                             | Perfil mínimo | Descrição                        |
|--------|--------------------------------------|---------------|----------------------------------|
| GET    | /usuarios                            | tela usuarios | Lista usuários do tenant (com pedidoSenhaEm e precisaTrocarSenha) |
| GET    | /usuarios/:id                        | tela usuarios | Detalhe de usuário               |
| POST   | /usuarios                            | tela usuarios | Cria usuário (sem dar perfil acima do próprio) |
| PATCH  | /usuarios/:id                        | tela usuarios | Atualiza nome, perfil, telas ou status |
| PATCH  | /usuarios/:id/redefinir-senha        | tela usuarios | Senha provisória (troca obrigatória no próximo login; não vale para a própria conta nem para perfil acima) |
| DELETE | /usuarios/:id                        | admin         | Desativa usuário (soft delete)   |

"Tela usuarios" = perfil operador ou acima com a tela Usuários liberada (admin e acesso geral sempre).
Telas liberáveis e a regra de listas antigas: `src/common/permissoes.ts`.

---

## Veículos
Prefixo: `/veiculos` — escopo do tenant do JWT

| Método | Endpoint               | Perfil mínimo | Descrição                                      |
|--------|------------------------|---------------|------------------------------------------------|
| GET    | /veiculos              | operador      | Lista veículos com motorista ativo             |
| GET    | /veiculos/:id          | operador      | Detalhe do veículo com motorista ativo         |
| PATCH  | /veiculos/:id          | gestor        | Atualiza benchmark de consumo e capacidade     |

Parâmetros de filtro em GET /veiculos:
  ?busca=placa_ou_modelo&tipoDispositivo=CAN&pagina=1&limite=20

---

## Motoristas
Prefixo: `/motoristas` — escopo do tenant do JWT

| Método | Endpoint                      | Perfil mínimo | Descrição                                   |
|--------|-------------------------------|---------------|---------------------------------------------|
| GET    | /motoristas                   | operador      | Lista com veículo ativo                     |
| GET    | /motoristas/:id               | operador      | Detalhe com histórico de vínculos           |
| GET    | /motoristas/:id/historico     | operador      | Histórico completo de vínculos              |
| POST   | /motoristas                   | gestor        | Cadastro manual de motorista                |
| PATCH  | /motoristas/:id               | gestor        | Atualiza dados                              |
| POST   | /motoristas/:id/vincular      | gestor        | Vincula ao veículo (fecha vínculo anterior) |
| DELETE | /motoristas/:id/vincular      | gestor        | Remove vínculo ativo com veículo            |
| DELETE | /motoristas/:id               | admin         | Desativa motorista (soft delete)            |

Parâmetros de filtro em GET /motoristas:
  ?busca=nome_ou_cpf&pagina=1&limite=20

---

## Propostas comerciais (administração interna Infobridge)
Prefixo: `/propostas` — só admin com acesso total e sem empresa vinculada (AdminInternoGuard).
Usuário de cliente nunca acessa. Tudo filtrado por tenant; empresa vinculada precisa ser do mesmo tenant.
Número sequencial por ano dentro do tenant (0001/2026), nunca reaproveitado: proposta não se apaga, só se cancela.
O PDF é a página `/propostas/imprimir?id=...` do painel (Baixar PDF → impressão do navegador).

| Método | Endpoint                   | Perfil mínimo | Descrição |
|--------|----------------------------|---------------|-----------|
| GET    | /propostas                 | admin interno | Lista (sem os itens), mais nova primeiro |
| GET    | /propostas/:id             | admin interno | Proposta completa |
| POST   | /propostas                 | admin interno | Emite (cliente cadastrado ou prospect, itens mensal/único com desconto %, condições; só valores mensais e únicos, sem fidelidade nem total anual) |
| PATCH  | /propostas/:id             | admin interno | Altera dados, valores ou status (emitida, aceita, recusada, cancelada) |
| POST   | /propostas/:id/duplicar    | admin interno | Nova proposta, número novo, copiando outra |

## Margem (administração interna Infobridge)
Prefixo: `/margem` — só admin com acesso total e sem empresa vinculada (AdminInternoGuard).
Usuário de cliente nunca acessa, mesmo com acesso total à própria empresa.
Os cálculos (margem, payback, lucro, simulação) ficam no painel: `infobridge/src/lib/margem.ts`.

| Método | Endpoint                | Perfil mínimo  | Descrição                                                  |
|--------|-------------------------|----------------|------------------------------------------------------------|
| GET    | /margem/config          | admin interno  | Custos: variáveis por veículo (chip...), fixos por mês (servidores, pessoal...), faixas e mínimo da plataforma, equipamentos (compra e aluguel), impostos, meta de payback |
| PUT    | /margem/config          | admin interno  | Salva os custos (tabela margem_config, uma linha por tenant) |
| GET    | /margem/contratos       | admin interno  | Contratos dos clientes + veículos ativos cadastrados por empresa |
| POST   | /margem/contratos       | admin interno  | Cadastra contrato (modelo comodato, venda ou so_plataforma; no comodato, aparelho comprado ou alugado) |
| PATCH  | /margem/contratos/:id   | admin interno  | Atualiza contrato                                          |
| DELETE | /margem/contratos/:id   | admin interno  | Remove contrato                                            |

---

## (Próximos módulos a implementar)

### Telemetria
| GET | /telemetria/:veiculoId?de=&ate= | Leituras de um veículo no período |
| GET | /telemetria/:veiculoId/ultima   | Última posição                    |

### Indicadores
| GET | /indicadores?motorista=&periodo=2026-05 | Indicadores do período |
| GET | /indicadores/:id/scores                 | Scores detalhados      |

### Pontuação / Ranking
| GET | /pontuacao?periodo=2026-05 | Ranking do tenant no período |
| GET | /indicadores/ranking-mensal?mes=2026-12[&empresaId=] | Ranking do mês para a tela Ranking: posição, pontuação (oficial se o mês fechou, parcial senão), indicadores e último feedback de cada motorista |
| GET | /indicadores/carbono?mes=2026-12[&empresaId=] | Tela Carbono: CO₂ emitido (litros × fator do diesel B), comparação de km/L com o mês anterior, marcha lenta (L/h medido pelo contador do motor), por veículo, motorista e dia |
| GET | /pontuacao/:motoristaId    | Histórico de pontuação       |

### Notas ao Condutor
| GET  | /notas?motorista=&periodo= | Lista notas geradas          |
| GET  | /notas/:id                 | Texto completo da nota       |
| POST | /notas/:id/lida            | Marca nota como visualizada  |

---

## Padrão de Respostas

### Sucesso (lista paginada)
```json
{
  "dados": [...],
  "meta": {
    "pagina": 1,
    "limite": 20,
    "total": 54,
    "totalPaginas": 3,
    "temProxima": true,
    "temAnterior": false
  }
}
```

### Erro (todos os endpoints)
```json
{
  "statusCode": 422,
  "mensagem": "CPF '12345678901' já cadastrado no tenant",
  "erros": ["nome não deve ser vazio"],
  "timestamp": "2026-06-13T10:00:00.000Z",
  "path": "/api/v1/motoristas"
}
```

## Hierarquia de Permissões
```
isSuperAdmin  → acesso total (Infobridge)
  └── admin   → gerencia o tenant inteiro
      ├── gestor   → CRUD de veículos/motoristas, sem criar usuários
      │    └── operador   → leitura + visualização própria
      │         └── readonly  → somente leitura
```
