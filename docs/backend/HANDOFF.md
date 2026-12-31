# Handoff e Status de Lançamento — API Gerenciador de Jogos

Este documento resume o estado completo do backend NestJS 12 pronto para lançamento em produção (MVP, monetização real, comunidade, auditoria, endurecimento de segurança e runbook de go-live).

---

## 1. Ecossistema de Skills (`.agents/skills/`)

- **Instaladas do Marketplace:** `0` (nenhuma skill específica de NestJS/TypeORM/OpenAPI/Nuxt disponível no catálogo).
- **Skills operacionais no repositório:** `14` (`12` criadas + `2` mantidas/atualizadas):
  - Arquitetura & Banco: `nestjs-architecture`, `nestjs-database-typeorm`, `typeorm-migrations`
  - Contratos & Nuxt: `nestjs-api-contracts`, `nestjs-nuxt-integration`
  - Segurança & Performance: `nestjs-security-owasp`, `nestjs-performance-caching`
  - Domínio Gamer: `gaming-domain-library`, `gaming-external-integrations`
  - Testes, DevOps & Continuidade: `nestjs-testing-suite`, `nestjs-devops-production`, `nestjs-context-recovery`, `nestjs-module-generator`, `api-quality-gate`

---

## 2. Módulos Implementados

| Módulo | Responsabilidade |
|---|---|
| `src/auth/` | JWT access (`15m`) + refresh (`30d`, rotação/revogação), `@Throttle`, `OptionalJwtAuthGuard`, OAuth2 opcional (Google/Facebook/Discord via one-time code), RBAC |
| `src/users/` | CRUD admin, `/users/me` (`UpdateProfileDto`), troca de senha, filtros/ordenação, paginação, soft delete |
| `src/plans/` | Planos SaaS (`free`, `basic`, `pro`, `enterprise`), limites mensais, `adFree`, `customSponsors`, `showAds` em `/plans/my-plan` |
| `src/games/` | Catálogo global de jogos/modalidades (`sport`, `esport`, `board`, `card`, `other`), regras em `jsonb`, seed |
| `src/library/` | Biblioteca pessoal (`user_games`) isolada por `userId` |
| `src/matches/` | Partidas com FK para `games`, formação manual/aleatória em lote, placar/resultado |
| `src/tournaments/` | Campeonatos `league` e `knockout` (bye + avanço automático), `sponsors` (Pro/Enterprise), classificação (`/standings`), `recordMatchResult` retornando `Tournament` completo |
| `src/statistics/` | Estatísticas pessoais (`/statistics/me`) e avançadas (`/statistics/me/advanced`, exige `advancedStats`) |
| `src/ads/` | **Novo:** `GET /ads/config` (AdSense + `adFree`), `GET /ads/serve` (por slot/categoria), tracking atômico de impressão/clique e CRUD + métricas CTR (Admin) |
| `src/billing/` | **Novo:** Assinaturas Mercado Pago (sandbox e produção via REST), `POST /billing/checkout`, `GET /billing/subscription`, `POST /billing/subscription/cancel`, `POST /billing/sandbox/confirm/:subscriptionId`, webhook idempotente com HMAC-SHA256 (`POST /billing/webhooks/mercadopago`) e listagem Admin |
| `src/tickets/` | **Novo:** Lotes e venda de ingressos com reserva atômica de estoque, código único para QR Code (`TKT-...`), checkout Mercado Pago (sandbox/produção), check-in atômico (`409` em duplicidade) e resumo financeiro (`/tournaments/:tournamentId/tickets/summary`) |
| `src/comments/` | **Novo:** Comentários e respostas (1 nível) em `tournament`, `game` e `match` com moderação e soft delete |
| `src/notifications/` | **Novo:** Notificações in-app paginadas com `unreadCount`, disparadas em ingressos confirmados e comentários/respostas |
| `src/collections/` | **Novo:** Coleções/listas personalizadas (privadas e públicas `/collections/public`) de jogos da comunidade |
| `src/rankings/` | **Novo:** Ranking/leaderboard público (`/rankings`) cacheado por jogo e categoria |
| `src/audit/` | **Novo:** Audit log financeiro e administrativo (`audit_logs`, `GET /audit-logs` Admin) |
| `src/common/mail/` | **Novo:** Serviço de e-mail transacional plugável via Resend API (com fallback sandbox seguro) integrado a `forgot-password` |
| `src/config/` | `env.validation.ts`, `cors.config.ts` (porta `3001` do Nuxt garantida em dev), `swagger.config.ts`, `typeorm.config.ts` |
| `src/common/` | `cache.constants.ts`, `pagination-query.dto.ts`, `sort-order.enum.ts`, `RequestIdMiddleware`, `AllExceptionsFilter` |
| `src/openapi/` | Exportador offline (`docs/openapi.json` → `docs/contracts/api.types.d.ts`) |
| `src/i18n/` | Traduções `pt-br`, `en` e `es` (incluindo `library`, `ads` e `billing`) |

---

## 3. Problemas Diagnosticados e Corrigidos Nesta Rodada

1. **Erro de CORS bloqueando o frontend Nuxt (`http://localhost:3001`)**: `.env` e `.env.example` listavam apenas `3000` e `5173`. Extraído `resolveCorsOrigins()` em `src/config/cors.config.ts`: em desenvolvimento sempre inclui `3000`, `3001` e `5173` (e `127.0.0.1` equivalentes); em produção usa exclusivamente `CORS_ORIGIN` + `FRONTEND_URL` (emitindo warning se ambos vazios).
2. **Normalização de cadastro/login e campos do `user`**: `RegisterDto` e `LoginDto` fazem `trim()`/`toLowerCase()`; `UsersService.findByEmail` agora inclui `createdAt` e `updatedAt` (esperados pelo Nuxt no login).
3. **Banco e migrações desatualizadas**: aplicadas 6 migrações pendentes (total **11/11**) no PostgreSQL de dev (`api_jogos_dev`).
4. **Bug `500` (`23502` NOT NULL) em `POST /tournaments/:id/start` e finalização**: `manager.save(Tournament, tournament)` com relações carregadas e `cascade: true` causava erro de constraint no PostgreSQL. Corrigido para `manager.update(Tournament, { id: tournamentId }, { status: ... })` nos 3 pontos.
5. **Alinhamento de contrato em Torneios**: `POST /tournaments/:id/matches/:matchId/result` agora valida `status === 'in_progress'` (i18n `pt-br`/`en`/`es`) e retorna o objeto `Tournament` completo (igual ao esperado pelo Nuxt).
6. **Isolamento de banco nos testes E2E**: `AppModule` agora usa `.env.test` automaticamente quando `NODE_ENV=test`.

---

## 4. Como Subir o MVP Localmente (com Anúncios e Faturamento Sandbox)

```powershell
# 1. Subir PostgreSQL (dev: 5432, test: 5433)
docker compose up -d postgres postgres_test

# 2. Build + migrações no banco de dev
npm run build
npx typeorm migration:run -d dist/config/typeorm.config.js

# 3. Iniciar a API (se já houver instância antiga na porta 3000, reinicie-a!)
npm run start:dev
```

- **Swagger:** `http://localhost:3000/api`
- **Health:** `http://localhost:3000/health`
- **Frontend Nuxt:** `http://localhost:3001` (já autorizado no CORS).
- **Testando upgrade + remoção de anúncios sem chaves reais:**
  1. `GET /ads/config` (Free) → `{ showAds: true, adFree: false }`
  2. `POST /billing/checkout` `{ "planId": "pro" }` → retorna `subscriptionId` e `checkoutUrl` sandbox
  3. `POST /billing/sandbox/confirm/:subscriptionId` → promove o usuário para `pro` e invalida cache
  4. `GET /ads/config` (Pro) → `{ showAds: false, adFree: true }`

### Virando Mercado Pago e AdSense para Produção
Configure no ambiente de produção:
```env
NODE_ENV=production
DATABASE_SSL=true
CORS_ORIGIN=https://app.seudominio.com.br
FRONTEND_URL=https://app.seudominio.com.br
API_URL=https://api.seudominio.com.br

BILLING_SANDBOX_MODE=false
MERCADO_PAGO_ACCESS_TOKEN=APP_USR-...
MERCADO_PAGO_WEBHOOK_SECRET=...

ADSENSE_CLIENT_ID=ca-pub-...
```
> Em produção, `POST /billing/sandbox/confirm/:subscriptionId` é automaticamente bloqueado (`403`) e webhooks sem assinatura HMAC válida são rejeitados (`401`).

---

## 5. Prontidão para Lançamento & Melhorias Pós-Launch

### Concluído na revisão pré-lançamento (`2026-12-31`)
- **Regras Estruturadas (`StructuredRule`):** substituído o JSON cru por lista tipada `{ type: 'number' | 'text' | 'boolean' | 'list', name, rule, unit?, description? }` com validação por tipo, normalização retrocompatível de legados, catálogo `GET /games/rule-types` e suporte tanto em `games.rules` quanto em `tournaments.customRules` (Migração 17 converte os 5 jogos seedados).
- **Planos Comerciais & Enterprise sob Demanda:** ordenação por `displayOrder` (`free` Grátis 10% → `basic` R$ 24,90 / 60 partidas / 6 torneios / 8% → `pro` R$ 59,90 / ilimitado / 5% → `enterprise` Sob consulta / a partir de 0%), formulário `POST /plans/enterprise-inquiry` (com e-mail para `SALES_EMAIL`) e painel Admin `GET/PATCH /plans/admin/enterprise-inquiries`.
- **Cancelamento & Reativação:** `GET /billing/subscription` entrega `cancellationOptions` (janela legal de 7 dias CDC, modos e motivos); `POST /billing/subscription/cancel` suporta `end_of_period` e `immediate` com motivo, feedback e `requestRefund` (dentro de 7 dias); `POST /billing/subscription/reactivate` desfaz cancelamento agendado no ciclo vigente.
- **Segurança e HTTP:** `TRUST_PROXY`, limite de body (`1mb`), `SWAGGER_ENABLED` desligado por padrão em produção, `@SkipThrottle()` em `/health`, mascaramento de query params sensíveis (`token`/`code`/`secret`) em logs e `AllExceptionsFilter`, validação `@IsUrl({ protocols: ['http', 'https'] })` em `avatarUrl`, validação rigorosa em `env.validation.ts` (bloqueio de placeholders `change-me`, `BILLING_SANDBOX_MODE=true` e Mercado Pago sem webhook secret em produção) e pool/TLS configurável no PostgreSQL.
- **Pagamentos & Ingressos:** timeouts `AbortSignal.timeout` em Mercado Pago (`10s`) e Resend (`8s`), `itemTitle` correto no checkout (assinaturas vs ingressos vs inscrições), rollback atômico de cupom em falha, chamada externa de ingressos fora da transação SQL com compensação de estoque em erro, liberação atômica de estoque em webhook `tkt_*` cancelado/reembolsado (protegendo `CHECKED_IN`), reconciliação periódica + `POST /billing/admin/reconcile` (expira assinaturas canceladas e libera ingressos pendentes abandonados > 30 min) e checkout de taxa de inscrição paga (`POST /tournaments/:id/participants/entry-checkout`).
- **Consistência & Operação:** `POST /auth/login` alinhado com `username`/`isProfilePublic`, `actorId` gravado em `users.plan_changed`, correção de `/matches/:id` no `/users/me/activity`, validação `endDate > startDate` em torneios, CLI `npm run admin:bootstrap`, `.dockerignore`, `Dockerfile` com `HEALTHCHECK`, CI com `typecheck` + job `e2e` em PostgreSQL 16 e runbook [LAUNCH_CHECKLIST.md](./LAUNCH_CHECKLIST.md).

### Backlog pós-lançamento (opcional)
- Upload de mídia próprio (avatares, banners, criativos) via Cloudflare R2 / S3 (atualmente aceita URLs `http`/`https`).
- Integração opt-in de enriquecimento de catálogo via RAWG/IGDB ou importação pública Steam (`docs/backend/DOMAIN_MODEL.md`).
- Monitoramento externo de erros (Sentry / OpenTelemetry) e expansão de suítes E2E dedicadas para `/ads`, `/billing` e `/tickets`.

*Relatório completo de testes e métricas verificadas em [TEST_REPORT.md](./TEST_REPORT.md) e runbook de go-live em [LAUNCH_CHECKLIST.md](./LAUNCH_CHECKLIST.md).*
