# Relatório de Testes e Verificação — API Gerenciador de Jogos

Data da última verificação: `2026-12-31`
Runtime verificado: **Node.js `v26.13.1`** / **NestJS `12.7.6`** / **TypeORM `0.3.31`** / **PostgreSQL 16 (Docker)**

---

## 1. Gate de Qualidade (Estático, Build e Contratos)

| Etapa | Comando | Exit Code | Resultado |
|---|---|---|---|
| Formatação | `npm run format` | `0` | Código formatado com Prettier |
| Typecheck | `npm run typecheck` | `0` | Zero erros TypeScript (`tsc --noEmit`) |
| Lint | `npm run lint:check` | `0` | Zero erros ESLint 10 |
| Build | `npm run build` | `0` | `dist/` compilado (`main.js`, `typeorm.config.js`, `bootstrap-admin.js`, 13 JSONs i18n em cada idioma) |
| Contratos OpenAPI | `npm run contracts:generate` | `0` | **98 paths, 128 operações, 51 schemas, 17 tags** (`docs/openapi.json` → `docs/contracts/api.types.d.ts`), zero rotas admin sem auth |

---

## 2. Testes Unitários e de Segurança (`--maxWorkers=2 --coverage`)

- **Suítes:** `26 passed, 26 total` (incluindo `redirect.util` anti-open-redirect, `app.controller` `/mobile/config`, `ads` AdMob Android/iOS, `notifications` `device_tokens` + Push, `structured-rule.dto`, segurança/XSS/masking, `env.validation` produção, `plans`, `billing`, `tickets`, `tournaments`, `users`)
- **Testes:** `146 passed, 146 total`
- **Exit Code:** `0`

### Cobertura Global (`All files`)
| Métrica | Percentual |
|---|---|
| Statements | `49.71%` |
| Branches | `43.66%` |
| Functions | `41.76%` |
| Lines | `49.99%` |

---

## 3. Banco de Dados & Migrações (`api_jogos_dev`)

Comando executado (`package.json` corrigido para Node 24+/ESM):
```powershell
npm run migration:run
```
- **Resultado:** `Exit Code 0` — **18/18 migrações** aplicadas no PostgreSQL 16 (`api_jogos_postgres_dev`), incluindo:
  - `1765600400000-AddPlanAdFreeAndAdsTable`
  - `1765600500000-CreateBillingTables`
  - `1765600600000-AddInviteCodesAndTicketsTables`
  - `1765600700000-CreateCommentsAndNotificationsTables`
  - `1765600800000-CreatePlaySessionsAndCollectionsTables`
  - `1765600900000-AddUserPublicProfileColumns`
  - `1765601000000-CreatePromoCouponsAuditLogsAndCheckIn`
  - `1765601100000-AddPlanCommercialFieldsEnterpriseInquiriesCancellationAndRules`
  - `1765601200000-AddMobileDeviceTokensAndBillingProviders`

---

## 4. Testes End-to-End (`npm run test:e2e`)

Banco isolado: `api_jogos_test` (container `api_jogos_postgres_test`, porta `5433`, `.env.test` com `NODE_ENV=test`).

- **Execução verificada (`2026-12-31`, 18 migrações aplicadas):** `12 passed, 12 total` suítes, `39 passed, 39 total` testes (`Exit Code 0`).
- **Smoke test Mobile ao vivo (porta `3099` → `api_jogos_dev`):** `MOBILE_SMOKE_ALL_OK` — `GET /mobile/config?platform=android` (`forceUpdate: true`, CORS `capacitor://localhost`), `GET /ads/config?platform=android` (`provider: admob_and_direct`), `POST/GET/DELETE /notifications/devices` (`provider: expo` auto-detectado, sem vazar `token`), `POST /notifications/devices/unregister` (`true`), `POST /billing/checkout` com `returnUrl: 'jogosapp://billing'` retornando deep link `jogosapp://billing/checkout?...`.
- **Smoke test HTTP ao vivo (porta `3099` → `api_jogos_dev`):** `LAUNCH_SMOKE_ALL_OK` — `GET /plans/compare` (`free:Grátis,basic:R$ 24,90/mês,pro:R$ 59,90/mês,enterprise:Sob consulta`), `POST /plans/enterprise-inquiry` (`201`), `GET /games/rule-types` (`4` tipos), `GET /games` (regras estruturadas nos seedados), `PATCH /users/me` (`javascript:` bloqueado com `400`), `POST /games` (`BAD=400`, `OK=201` com 4 tipos), `POST /billing/checkout` (`enterprise=400`, `pro=5990`), `GET /billing/subscription` (`withinRefundWindow=true`), `POST /billing/subscription/cancel` + `/reactivate` (`200`), `POST /tournaments` (`customRules` + `platformFeePercent=5`) + `POST /tournaments/:id/participants/entry-checkout` (`201`).
- **Verificação de Produção (`NODE_ENV=production`, porta `3098`):** `PROD_BOOT_CHECK_OK` — `GET /health` `200`, Helmet + `X-Request-Id` ativos, Swagger `/api` desabilitado (`404`), webhook Mercado Pago sem assinatura rejeitado (`401`), CORS estrito bloqueando origens não autorizadas.
- **Imagem Docker de Produção (`Dockerfile` + `.dockerignore`):** `DOCKER_BUILD=0 DOCKER_VERIFY=0` — contexto `1.22MB` sem `.env`, execução como usuário não-root UID `1000` (`node`), `dist/main.js`, `dist/scripts/bootstrap-admin.js` e arquivos `dist/i18n/` verificados.
- **Auditoria de dependências (`npm audit --omit=dev`):** `0` vulnerabilidades críticas ou altas (`3` moderadas transitivas apenas no `glob`/`minimatch` interno do `typeorm@0.3.31`).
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

### Smoke Test Fase A & B (porta `3099` → `api_jogos_dev`)
| Verificação | Status HTTP | Resultado |
|---|---|---|
| `POST /tournaments` (`entryFeeCents: 2000`) | `201` | `inviteCode` (`TRN-4046DB`), `platformFeePercent: 10` |
| `POST /tournaments/join/:inviteCode` | `201` | `paymentStatus: "pending_payment"` |
| `POST /tournaments/:id/participants/:pid/confirm-payment` | `200` | `paymentStatus: "confirmed"` |
| `POST /tournaments/:id/ticket-batches` (`priceCents: 1500, qty: 5`) | `201` | Lote criado |
| `POST /tickets/checkout` (`quantity: 2`) | `201` | `status: "pending", isSandbox: true, tickets: 2` |
| `POST /tickets/sandbox/confirm/:orderReference` | `200` | `status: "valid"`, código QR `TKT-...` gerado |
| `GET /tickets/me` | `200` | `COUNT=2` |
| `POST /tickets/check-in` (1ª vez / duplicado) | `200` / `409` | `checked_in` e bloqueio de reuso duplicado |
| `GET /tournaments/:id/tickets/summary` | `200` | `sold: 2, checkedIn: 1, gross: 3000, fee: 300, net: 2700` |
| `POST /comments` (raiz + resposta) & `GET /comments` | `201` / `200` | `TOTAL=2` |
| `GET /notifications` (organizador e comprador) | `200` | `unreadCount: 1` (org) e `2` (comprador) |
| `POST /matches` | `201` | `inviteCode` (`MCH-B77802`) gerado |

### Smoke Test Fase C & D (porta `3099` → `api_jogos_dev`)
| Verificação | Status HTTP | Resultado |
|---|---|---|
| `PATCH /users/me` (`username`, `isProfilePublic: true`) | `200` | Perfil público habilitado |
| `GET /users/public/:username` | `200` | `NO_EMAIL=true, NO_PASSWORD=true` |
| `POST /auth/forgot-password` | `200` | `sandboxResetToken` gerado fora de produção |
| `POST /auth/reset-password` (1ª vez / reuso) | `200` / `400` | Token one-time consumido e login com nova senha (`200`) |
| `POST /library/:id/sessions` (`45m`) & `GET /sessions` | `201` / `200` | `playtimeMinutes: 45, COUNT=1` |
| `POST /collections` + `/items` & `GET /collections/public` | `201` / `200` | `PUBLIC_TOTAL=1` |
| `GET /rankings?limit=10` | `200` | Array ordenado retornado |

### Smoke Test Novas Features & Refatorações (porta `3099` → `api_jogos_dev`)
| Verificação | Status HTTP | Resultado |
|---|---|---|
| `GET /audit-logs` (não-admin) | `403` | RBAC Admin validado |
| `POST /billing/webhooks/mercadopago` (`entry_*`) | `200` | Confirma `TournamentParticipant` + notificação automática |
| `POST /tournaments/:id/participants/check-in` | `200` | `checkedInAt` gravado após pagamento confirmado |
| `POST /tournaments/:id/start` | `200` | Dispara notificação `tournament_started` para inscritos |
| `POST /billing/webhooks/mercadopago` (`tkt_*`) | `200` | Ativa ingresso (`pending` → `valid`) + notificação `ticket_confirmed` |
| `GET /notifications` (jogador) | `200` | `UNREAD=3` (`ticket_confirmed`, `tournament_started`, `system`) |
| `GET /users/me/activity?limit=10` | `200` | Feed cronológico retornado |
| `GET /billing/coupons/validate?code=NOPE99&planId=pro` | `404` | Validação de cupom inexistente OK |

---

## 6. Pendências de Teste / Próximos Passos
- Adicionar suítes E2E dedicadas para `/ads` e `/billing` (incluindo webhook HMAC duplicado/inválido).
- Ampliar cobertura unitária/E2E de controllers e branches residuais de `users.service.ts` e `tournaments.service.ts`.
