# Relatório de Testes e Verificação — API Gerenciador de Jogos

Data da última verificação: `2026-12-29`
Runtime verificado: **Node.js `v26.13.1`** / **NestJS `12.7.6`** / **TypeORM `0.3.31`** / **PostgreSQL 16 (Docker)**

---

## 1. Gate de Qualidade (Estático, Build e Contratos)

| Etapa | Comando | Exit Code | Resultado |
|---|---|---|---|
| Formatação | `npm run format` | `0` | Código formatado com Prettier |
| Typecheck | `npm run typecheck` | `0` | Zero erros TypeScript (`tsc --noEmit`) |
| Lint | `npm run lint:check` | `0` | Zero erros ESLint 10 |
| Build | `npm run build` | `0` | `dist/` compilado + i18n (`ads`, `billing`, `tournaments`, etc.) copiados |
| Contratos OpenAPI | `npm run contracts:generate` | `0` | **55 paths**, **30 schemas**, **11 tags** (`docs/openapi.json` → `docs/contracts/api.types.d.ts`) |

---

## 2. Testes Unitários e de Segurança (`npm run test -- --coverage`)

- **Suítes:** `17 passed, 17 total`
- **Testes:** `92 passed, 92 total`
- **Exit Code:** `0`

### Cobertura Global (`All files`)
| Métrica | Percentual |
|---|---|
| Statements | `50.45%` |
| Branches | `41.96%` |
| Functions | `47.58%` |
| Lines | `51.03%` |

*Nota: A cobertura global inclui controllers, módulos, DTOs e arquivos de migração sem teste unitário isolado; serviços críticos (`auth`, `plans`, `games`, `library`, `matches`, `tournaments`, `statistics`, `ads`, `billing`, `env.validation`, `cors.config`, `all-exceptions.filter`, `roles.guard`) possuem suítes dedicadas.*

---

## 3. Banco de Dados & Migrações (`api_jogos_dev`)

Comando executado após `npm run build`:
```powershell
npx typeorm migration:run -d dist/config/typeorm.config.js
```
- **Resultado:** `Exit Code 0` — **11/11 migrações** aplicadas no PostgreSQL 16 (`api_jogos_postgres_dev`), incluindo as 2 novas:
  - `1765600400000-AddPlanAdFreeAndAdsTable` (`adFree`/`customSponsors` em `plans.features`, `tournaments.sponsors`, tabela `ad_campaigns`)
  - `1765600500000-CreateBillingTables` (`subscriptions`, `payment_webhook_events`)

---

## 4. Testes End-to-End (`npm run test:e2e`)

Banco isolado: `api_jogos_test` (container `api_jogos_postgres_test`, porta `5433`, `.env.test` com `NODE_ENV=test`).

- **Suítes:** `12 passed, 12 total`
- **Testes:** `39 passed, 39 total`
- **Exit Code:** `0`
- **Suítes aprovadas:** `tournaments`, `matches`, `auth`, `users`, `auth-strategies`, `oauth-full`, `library`, `user-permissions`, `games`, `plans-validation`, `plans`, `app`.

### Bug real encontrado e corrigido durante o E2E
- **`POST /tournaments/:id/start` retornava `500` (`23502` NOT NULL violation)**: `manager.save(Tournament, tournament)` sobre uma entidade carregada com `relations: ['participants', 'matches']` e `cascade: true` tentava sincronizar as relações em cascata.
- **Correção:** substituídas as 3 ocorrências (`start`, conclusão `league` e conclusão `knockout`) em `src/tournaments/tournaments.service.ts` por `manager.update(Tournament, { id: tournamentId }, { status: ... })`.
- **Re-validação:** `BUILD=0 TYPECHECK=0 LINT=0`, unitários e E2E (`12/12`) passaram após o fix.

---

## 5. Smoke Test Real (Servidor ao Vivo em `http://localhost:3099` → `api_jogos_dev`)

| Verificação | Status HTTP | Resultado |
|---|---|---|
| `GET /health` | `200` | `{"status":"ok","database":"up"}` |
| `OPTIONS /auth/register` (`Origin: http://localhost:3001`) | `204` | `Access-Control-Allow-Origin: http://localhost:3001` |
| `POST /auth/register` (nome com espaços, email maiúsculo) | `201` | `access_token`, `refresh_token`, `user` sem `password`, email normalizado |
| `POST /auth/login` | `200` | `user` inclui `createdAt` e `updatedAt` |
| `GET /auth/me` | `200` | `plan: "free"` |
| `GET /ads/config` (Free) | `200` | `showAds: true, adFree: false` |
| `POST /billing/checkout` (`planId: "pro"`) | `201` | `isSandbox: true, amountCents: 3990` |
| `POST /billing/sandbox/confirm/:subscriptionId` | `200` | `status: "active"` (upgrade automático para `pro`) |
| `GET /ads/config` (Pro) | `200` | `showAds: false, adFree: true` |
| `GET /games` | `200` | 5 jogos seedados disponíveis |
| `POST /tournaments` (com `sponsors`) | `201` | `sponsors: 1` (liberado pelo plano `pro`) |
| `POST /tournaments/:id/start` (3 participantes) | `200` | `status: "in_progress", matches: 3` |
| `POST /tournaments/:id/matches/:matchId/result` | `200` | Retorna objeto `Tournament` completo com confronto finalizado |
| `GET /tournaments/:id/standings` | `200` | Array ordenado de classificação (`Beta: 3pts`) |

---

## 6. Pendências de Teste / Próximos Passos
- Adicionar suítes E2E dedicadas para `/ads` e `/billing` (incluindo webhook HMAC duplicado/inválido).
- Ampliar cobertura unitária/E2E de controllers e branches residuais de `users.service.ts` e `tournaments.service.ts`.
