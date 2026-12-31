# Contratos de API e Geração OpenAPI para o Nuxt

## 1. Fonte Única de Verdade (OpenAPI + `openapi-typescript`)

Para evitar divergência manual de tipos entre NestJS e Nuxt, os contratos são gerados diretamente dos controllers e DTOs reais da API:

```powershell
# Exporta docs/openapi.json (100% offline, sem depender de Postgres)
npm run openapi:export

# Exporta docs/openapi.json e gera docs/contracts/api.types.d.ts via openapi-typescript
npm run contracts:generate
```

- **Especificação OpenAPI:** [docs/openapi.json](../openapi.json) (também servida ao vivo em `GET /api-json` e Swagger UI em `GET /api` quando `SWAGGER_ENABLED=true`).
- **Tipos TypeScript gerados:** [docs/contracts/api.types.d.ts](../contracts/api.types.d.ts) (**98 paths**, **128 operações**, **51 schemas**, **17 tags**).
- **Guias legíveis:** [docs/FRONTEND_LAUNCH_GUIDE.md](../FRONTEND_LAUNCH_GUIDE.md) (Web Nuxt) e [docs/MOBILE_APP_GUIDE.md](../MOBILE_APP_GUIDE.md) (App Mobile Android/iOS).

## 2. Padrões Transversais de Contrato

- **Paginação:** `?page=1&limit=20` (`limit` 1..100) → `{ data: T[], meta: { total, page, limit, totalPages } }`.
- **Ordenação:** `?sortBy=<campo_whitelist>&sortOrder=ASC|DESC`.
- **Rastreamento:** header `X-Request-Id` retornado em todas as respostas e incluído no JSON de erro (`requestId`).
- **Idioma:** `?lang=pt-br|en|es`, `Accept-Language` ou `x-lang`.
- **Validação estrita:** `ValidationPipe` com `whitelist: true` e `forbidNonWhitelisted: true` (campos extras retornam `400`).

## 3. Mapa Completo de Endpoints Reais

### Health & Mobile Config
- `GET /` — Metadata da API
- `GET /health` — Saúde da API e conectividade PostgreSQL (`200` / `503`, `@SkipThrottle()`)
- `GET /mobile/config?platform=android|ios` *(headers `X-App-Version`, `X-App-Platform`)* — Versão mínima semver, `forceUpdate`, `updateAvailable`, manutenção e capabilities (`@SkipThrottle()`)

### Auth (`/auth`)
- `POST /auth/register` *(10 req/min)* — Cadastro público (`name`, `email`, `password`)
- `POST /auth/login` *(10 req/min)* — Login local
- `GET /auth/me` *(JWT)* — Usuário autenticado
- `POST /auth/refresh` *(20 req/min)* — Rotação de refresh token
- `POST /auth/logout` — Revogação de refresh token
- `GET /auth/google`, `GET /auth/facebook`, `GET /auth/discord` (+ `/callback`) — OAuth2 opcional (`302` ou `503`)
- `POST /auth/oauth/exchange` *(10 req/min)* — Troca one-time code (TTL 60s) por JWT

### Users (`/users`)
- `GET /users/me`, `PATCH /users/me` (`UpdateProfileDto`), `POST /users/me/change-password` *(JWT)*
- `GET /users/:id` *(JWT — próprio ou Admin)*
- `GET /users` (`FilterUsersQueryDto`: `role`, `plan`, `search`, `sortBy`, `sortOrder`, `page`, `limit`), `POST /users`, `PATCH /users/:id`, `PATCH /users/:id/plan`, `DELETE /users/:id` *(Admin)*

### Plans (`/plans`)
- `GET /plans`, `GET /plans/compare` (ordenado por `displayOrder` com `priceDisplay`, `pricingModel`, `platformFeePercent`, `contactSales`), `GET /plans/:id` *(Público)*
- `GET /plans/my-plan`, `GET /plans/upgrade-options` *(JWT)*
- `POST /plans/enterprise-inquiry` *(Público ou JWT opcional, 5 req/min — negociação sob demanda)*
- `GET /plans/admin/enterprise-inquiries`, `PATCH /plans/admin/enterprise-inquiries/:id` *(Admin)*

### Games (`/games`)
- `GET /games/rule-types` *(Público — catálogo dos 4 tipos estruturados: `number`, `text`, `boolean`, `list`)*
- `GET /games` (`FilterGamesQueryDto`: `category`, `scoringType`, `search`, `sortBy`, `sortOrder`, `page`, `limit`) *(Público)*
- `GET /games/:id` *(Público — retorna `rules` como `StructuredRule[]`)*
- `POST /games` *(JWT — `rules?: StructuredRuleDto[]`)*
- `PATCH /games/:id`, `DELETE /games/:id` *(JWT — criador ou Admin)*

### Library (`/library`)
- `GET /library` (`FilterLibraryQueryDto`: `status`, `isFavorite`, `platform`, `search`, `sortBy`, `sortOrder`, `page`, `limit`) *(JWT — isolado por `userId`)*
- `POST /library`, `GET /library/:id`, `PATCH /library/:id`, `DELETE /library/:id` *(JWT — isolado por `userId`)*

### Matches (`/matches`)
- `GET /matches` (`FilterMatchesQueryDto`: `gameId`, `status`, `mine`, `sortBy`, `sortOrder`, `page`, `limit`) *(JWT)*
- `POST /matches`, `GET /matches/:id` *(JWT)*
- `PATCH /matches/:id`, `DELETE /matches/:id`, `POST /matches/:id/teams`, `POST /matches/:id/teams/random`, `POST /matches/:id/result` *(JWT — dono ou Admin)*

### Tournaments (`/tournaments`)
- `GET /tournaments` (`FilterTournamentsQueryDto`: `gameId`, `format`, `status`, `search`, `sortBy`, `sortOrder`, `page`, `limit`) *(Público)*
- `GET /tournaments/:id`, `GET /tournaments/:id/standings` *(Público)*
- `POST /tournaments`, `POST /tournaments/:id/participants` *(JWT)*
- `PATCH /tournaments/:id`, `DELETE /tournaments/:id`, `DELETE /tournaments/:id/participants/:participantId`, `POST /tournaments/:id/start`, `POST /tournaments/:id/matches/:matchId/result` *(JWT — dono ou Admin)*

### Statistics (`/statistics`)
- `GET /statistics/me` *(JWT — resumo de biblioteca, partidas, torneios e uso do plano)*
- `GET /statistics/me/advanced` *(JWT + feature `advancedStats` — detalhamento por categoria e por jogo)*

### Ads (`/ads`)
- `GET /ads/config` *(Público ou JWT opcional — retorna `{ showAds, adFree, adsenseClientId, provider }`)*
- `GET /ads/serve` (`slot`, `category?`, `limit?`) *(Público ou JWT opcional — retorna `{ showAds: false, items: [] }` para usuários `adFree`)*
- `POST /ads/:id/impression` *(60 req/min)*, `POST /ads/:id/click` *(30 req/min)* — Tracking atômico de campanhas ativas
- `POST /ads`, `GET /ads`, `GET /ads/:id`, `GET /ads/:id/metrics`, `PATCH /ads/:id`, `DELETE /ads/:id` *(Admin)*

### Billing (`/billing`)
- `POST /billing/checkout` (`{ planId: 'basic' | 'pro', couponCode? }`) *(JWT — cria sessão Mercado Pago ou sandbox; `enterprise` retorna `400`)*
- `GET /billing/subscription` *(JWT — assinatura atual + histórico + `cancellationOptions` com janela de 7 dias CDC)*
- `POST /billing/subscription/cancel` (`{ mode?: 'end_of_period' | 'immediate', immediate?, reason?, feedback?, requestRefund? }`) *(JWT)*
- `POST /billing/subscription/reactivate` *(JWT — desfaz `cancelAtPeriodEnd` no ciclo vigente)*
- `POST /billing/sandbox/confirm/:subscriptionId` *(JWT — somente fora de produção)*
- `POST /billing/webhooks/mercadopago` *(Público, 60 req/min, idempotente + HMAC-SHA256 em produção)*
- `GET /billing/admin/subscriptions` *(Admin — paginado)*

### Tickets (`/tickets` & `/tournaments/:tournamentId/ticket-batches`)
- `GET /tournaments/:tournamentId/ticket-batches` *(Público — lotes ativos com `quantityAvailable`)*
- `POST /tournaments/:tournamentId/ticket-batches`, `PATCH /tickets/batches/:batchId` *(JWT — dono ou Admin)*
- `POST /tickets/checkout` (`{ batchId, quantity }`) *(JWT, 20 req/min — reserva atômica de estoque; gratuitos saem `valid`, pagos `pending` via Mercado Pago/sandbox)*
- `POST /tickets/sandbox/confirm/:orderReference` *(JWT — somente fora de produção)*
- `GET /tickets/me` *(JWT — carteira com `code` único para QR Code)*
- `POST /tickets/check-in` (`{ code }`) *(JWT — dono ou Admin, atômico, `409` em duplicidade)*
- `GET /tournaments/:tournamentId/tickets/summary` *(JWT — dono ou Admin: vendidos, check-ins, bruto, taxa da plataforma e líquido)*

### Comments (`/comments`)
- `GET /comments?targetType=tournament|game|match&targetId=<uuid>&page&limit` *(Público)*
- `POST /comments` (`{ targetType, targetId, content, parentId? }`) *(JWT, 20 req/min — máximo 1 nível de resposta)*
- `PATCH /comments/:id` *(JWT — autor)*
- `DELETE /comments/:id` *(JWT — autor, dono do recurso ou Admin; soft delete)*

### Notifications (`/notifications` & `/notifications/devices`)
- `GET /notifications?page&limit` *(JWT — retorna `{ data, meta, unreadCount }`)*
- `PATCH /notifications/:id/read`, `PATCH /notifications/read-all` *(JWT)*
- `GET /notifications/devices`, `POST /notifications/devices`, `POST /notifications/devices/unregister`, `DELETE /notifications/devices/:id` *(JWT — tokens Push FCM/Expo/APNs)*

### Convites e Inscrições Pagas
- `POST /tournaments/join/:inviteCode` *(JWT — body opcional `{ name? }`)*
- `POST /tournaments/:id/participants/entry-checkout` *(JWT, 20 req/min — gera sessão Mercado Pago para taxa de inscrição `pending_payment`)*
- `POST /tournaments/:id/participants/:participantId/confirm-payment` *(JWT — dono ou Admin; confirma e notifica inscrito)*
- `PATCH /tournaments/:id/matches/:matchId/result` *(JWT — dono ou Admin; corrige placar de confronto finalizado)*
- `POST /matches/join/:inviteCode` *(JWT)*

### Recuperação de Senha, Sessões, Coleções, Perfil Público & Rankings
- `POST /auth/forgot-password` (`{ email }`) *(5 req/min; envia e-mail via Resend ou retorna `sandboxResetToken` fora de produção)*
- `POST /auth/reset-password` (`{ token, newPassword }`) *(5 req/min; token SHA-256 one-time, TTL 15m)*
- `POST /library/:id/sessions`, `GET /library/:id/sessions`, `DELETE /library/:id/sessions/:sessionId` *(JWT — atualiza `playtimeMinutes` em transação)*
- `GET /collections/public` *(Público)*, `GET /collections`, `POST /collections`, `GET /collections/:id` *(JWT opcional para públicas)*, `PATCH /collections/:id`, `DELETE /collections/:id`, `POST /collections/:id/items`, `DELETE /collections/:id/items/:gameId`
- `GET /users/public/:username` *(Público — sem `email`/`password`/`role`/`plan`)*
- `GET /users/me/activity?limit=` *(JWT — feed cronológico unificado)*
- `GET /rankings?gameId=&category=&limit=` *(Público, cacheado 2 min)*
- `POST /tournaments/:id/participants/check-in` *(JWT — check-in pré-torneio do inscrito)*
- `GET /billing/coupons/validate?code=&planId=` *(Público, 20 req/min — prévia de desconto)*
- `POST/GET/PATCH/DELETE /billing/admin/coupons` *(Admin)*
- `POST /billing/admin/reconcile` *(Admin — expira assinaturas canceladas e libera ingressos pendentes > 30 min)*
- `GET /audit-logs?action=&resourceType=&actorId=&page=&limit=` *(Admin)*

> **Observações:**
> - `POST /tournaments/:id/matches/:matchId/result` exige `status === 'in_progress'` e retorna o objeto **`Tournament` completo** atualizado.
> - `POST /tournaments` e `PATCH /tournaments/:id` aceitam `sponsors` (planos `pro`/`enterprise`) e `entryFeeCents` (`platformFeePercent`: `10%` Free/Basic, `5%` Pro, `0%` Enterprise) e validam `endDate > startDate`.
> - `GET /plans/my-plan` inclui `showAds: boolean` derivado de `!features.adFree`.
> - `PATCH /users/me` exige `http://` ou `https://` em `avatarUrl` (bloqueia URLs `javascript:`/`data:`).
