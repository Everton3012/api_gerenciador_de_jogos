# AGENTS.md

Fonte canônica de regras, arquitetura e convenções da **API Gerenciador de Jogos** (backend NestJS 12 para o frontend Nuxt) para agentes de IA e contribuidores.

## 1. Visão e Escopo do Projeto

API REST SaaS modular para gerenciamento de jogos, biblioteca pessoal, partidas, campeonatos e estatísticas multi-modalidades, construída com **NestJS 12**, **TypeScript 5.9**, **PostgreSQL**, **TypeORM 0.3**, **Express 5** e **OpenAPI/Swagger**.

### Módulos implementados
- `src/auth/` — Autenticação local (JWT access/refresh com rotação e revogação), recuperação de senha (`/auth/forgot-password`, `/auth/reset-password` com token SHA-256 one-time), `@Throttle` reforçado, OAuth2 opcional (Google, Facebook, Discord via `passport-oauth2`) com código temporário de troca (one-time code), `RolesGuard`, `@Roles()` e `@CurrentUser()`.
- `src/users/` — Gestão de usuários, perfil (`/users/me` com `UpdateProfileDto` incluindo `username` e `isProfilePublic`), perfil público (`/users/public/:username` sem vazar dados privados), troca de senha, filtros/ordenação, paginação, soft delete e administração de planos/roles.
- `src/plans/` — Catálogo SaaS ordenado comercialmente (`free`, `basic` R$ 24,90, `pro` R$ 59,90, `enterprise` sob consulta), taxas (`10%`/`8%`/`5%`/`0%`), limites mensais, feature flags (`adFree`, `customSponsors`, etc.), cálculo real de uso (`matchesThisMonth` e `tournamentsThisMonth`) e fluxo de negociação Enterprise sob demanda (`POST /plans/enterprise-inquiry`, Admin `/plans/admin/enterprise-inquiries`).
- `src/games/` — Catálogo global de jogos e modalidades (`sport`, `esport`, `board`, `card`, `other`), tipo de pontuação, limites de jogadores/equipes, `allowDraw`, **regras estruturadas** (`StructuredRule`: `type`, `name`, `rule`, `unit?`, `description?` + `GET /games/rule-types`), busca/filtros/ordenação e seed inicial.
- `src/library/` — Biblioteca pessoal do usuário (`user_games`) + histórico de sessões (`/library/:id/sessions` somando/revertendo `playtimeMinutes` em transação), com isolamento estrito por `userId`.
- `src/collections/` — Coleções/listas personalizadas (privadas e públicas `/collections/public`) de jogos da comunidade.
- `src/rankings/` — Ranking/leaderboard público (`/rankings`) cacheado por jogo e categoria.
- `src/matches/` — Criação de partidas com FK real para `games`, validação pelas regras do jogo e limite de plano, filtros (`gameId`, `status`, `mine`) e ordenação, máquina de estados, ownership (`createdById` ou `admin`), formação de equipes manual/aleatória (transacional em lote, determinística com `seed`) e registro de placar/resultado (`POST /matches/:id/result`).
- `src/tournaments/` — Campeonatos (`league` round-robin e `knockout` com bye e avanço automático), patrocinadores (`sponsors` para `pro`/`enterprise`), validação de `maxTournamentsPerMonth`/`knockoutMode`/`customSponsors` e `endDate > startDate`, inscrições (gratuitas e pagas via `POST /tournaments/:id/participants/entry-checkout`), check-in pré-torneio, filtros/busca/ordenação, registro e correção de placar (retornando o `Tournament` completo) e classificação em tempo real (`/standings`).
- `src/statistics/` — Estatísticas pessoais (`/statistics/me`) e avançadas por jogo/categoria (`/statistics/me/advanced` exigindo feature `advancedStats`).
- `src/ads/` — Configuração AdSense (Web) e AdMob (Android/iOS) em `GET /ads/config` respeitando `adFree`, entrega de campanhas diretas (`GET /ads/serve`), tracking atômico de impressão/clique e CRUD + métricas CTR (Admin).
- `src/billing/` — Assinaturas SaaS com Mercado Pago (modo sandbox e produção REST com timeout), cupons promocionais (`/billing/coupons/validate`, CRUD Admin `/billing/admin/coupons`, rollback atômico em erro), `POST /billing/checkout`, `GET /billing/subscription` (com `cancellationOptions` e janela CDC 7 dias), `POST /billing/subscription/cancel` (`end_of_period`/`immediate`, motivo, feedback, reembolso), `POST /billing/subscription/reactivate`, confirmação sandbox (bloqueada em produção), **webhook unificado e idempotente** com validação HMAC-SHA256 (`sub_*`, ingressos `tkt_*` com liberação de estoque e inscrições `entry_*`), reconciliação periódica + `POST /billing/admin/reconcile` (Admin) e listagem Admin.
- `src/tickets/` — Lotes e venda de ingressos para campeonatos com reserva atômica de estoque, código único para QR Code, checkout Mercado Pago (sandbox/produção), check-in atômico (`POST /tickets/check-in`) e resumo financeiro (`/tournaments/:tournamentId/tickets/summary`).
- `src/comments/` — Comentários e respostas em 1 nível em `tournament`, `game` e `match` com moderação (autor, dono do recurso ou Admin) e soft delete.
- `src/notifications/` — Notificações in-app paginadas com `unreadCount`, registro de dispositivos mobile (`device_tokens` em `/notifications/devices`) e Push Notifications plugável (Expo Push / webhook FCM), disparadas em ingressos confirmados, inscrições pagas, início de torneio e comentários/respostas.
- `src/audit/` — Audit log financeiro e administrativo (`audit_logs`, `GET /audit-logs` Admin).
- `src/i18n/` — Traduções em `pt-br`, `en` e `es` (`nestjs-i18n`).
- `src/database/` e `src/migrations/` — Conexão PostgreSQL (com resolução automática de SSL para Supabase/pooler em `database-ssl.util.ts`) e 19 migrações versionadas (`synchronize: false`, incluindo Migração 19 de blindagem RLS + revogação Data API `anon`/`authenticated` em `public`).
- `src/config/` — Validação de env no boot (`env.validation.ts`), `cors.config.ts`, `swagger.config.ts` e `typeorm.config.ts`.
- `src/common/` — Constantes de cache, paginação/ordenação, utilitários DRY (`ownership.util.ts`, `string.util.ts`, `transform.util.ts`), `MailModule`/`MailService` (Resend API + sandbox), `RequestIdMiddleware` (`X-Request-Id`) e `AllExceptionsFilter`.
- `src/openapi/` — Exportador offline da especificação OpenAPI (`docs/openapi.json` → `docs/contracts/api.types.d.ts` via `openapi-typescript`).
- `src/scripts/bootstrap-admin.ts` — Script CLI seguro (`npm run admin:bootstrap`) para criar ou promover o primeiro administrador em produção via `ADMIN_EMAIL`/`ADMIN_PASSWORD`.
- `src/app.controller.ts` — Metadata da API (`GET /`), healthcheck (`GET /health`, `@SkipThrottle()`) e configuração mobile (`GET /mobile/config`, `@SkipThrottle()`).

### Roadmap (ainda não implementado)
- Upload de mídia (avatares, banners, criativos) via Cloudflare R2 / S3 (hoje aceita URLs externas).
- `integrations/` (opcional) — Enriquecimento de catálogo via RAWG/IGDB ou importação pública Steam (opt-in), conforme análise em `docs/backend/DOMAIN_MODEL.md`.

## 2. Regras Críticas de Segurança

1. **Nunca logar credenciais ou segredos:** proibido logar DTOs de login, senhas, hashes, JWTs ou `clientSecret`. Use `Logger` do NestJS, nunca `console.log`.
2. **Nunca usar `SELECT u.*` em `users`:** sempre use repositórios/QueryBuilder do TypeORM respeitando `select: false` + `@Exclude()`.
3. **Sem mass assignment:** `PATCH /users/me` usa exclusivamente `UpdateProfileDto` (`name`, `email`, `avatarUrl`). Campos `role`, `plan`, `emailVerified` e `isActive` são restritos a administradores.
4. **RBAC obrigatório:** toda rota administrativa usa `@UseGuards(JwtAuthGuard, RolesGuard)` + `@Roles(UserRole.ADMIN)`.
5. **Isolamento e ownership:** `/library` e `/statistics/me*` isolam estritamente por `userId === currentUser.id`; recursos mutáveis em `games`, `matches` e `tournaments` validam `createdById === currentUser.id || admin`.
6. **JWT, OAuth2 e Validação de Env:**
   - Access tokens (`type: 'access'`, `15m`) e refresh tokens (`type: 'refresh'`, `jti`, segredo distinto `JWT_REFRESH_SECRET`, rotação e revogação em logout).
   - OAuth2 usa one-time exchange code (TTL 60s) via `POST /auth/oauth/exchange` — jamais JWT em query string.
   - Variáveis de ambiente são validadas no boot por `src/config/env.validation.ts`.

## 3. Banco de Dados, Migrações e Performance

- `synchronize: false` em todos os ambientes; use exclusivamente TypeORM 0.3 + PostgreSQL.
- Timestamps em `src/migrations/` devem respeitar ordem cronológica e nunca executar migrações destrutivas.
- Escritas multi-registro em transação devem usar batch `manager.save(Entity, array)` e consultas multi-relação usam `relationLoadStrategy: 'query'`.
- **Cache (`cache-manager` v7):** TTL sempre em **milissegundos** centralizado em `src/common/constants/cache.constants.ts`; nunca use `CacheInterceptor` padrão em rotas autenticadas por usuário; invalide sempre **após** o commit (incluindo chaves cruzadas `UsersService` ↔ `PlansService`).

## 4. Contratos para o Frontend Nuxt e Convenções

- `ValidationPipe` global (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`), `ParseUUIDPipe` em todo `:id`, `PaginationQueryDto` + whitelist explícito em `sortBy`.
- Tags Swagger em inglês: `health`, `auth`, `users`, `plans`, `games`, `library`, `matches`, `tournaments`, `statistics`, `ads`, `billing`, `tickets`, `comments`, `notifications`, `collections`, `rankings`, `audit`.
- Sempre que alterar controllers ou DTOs, regenere `docs/openapi.json` e `docs/contracts/api.types.d.ts` com `npm run contracts:generate`.
- Documentação completa da arquitetura, domínio, banco, segurança, contratos e integração Nuxt está em `docs/backend/`.

## 5. Ecossistema de Skills (`.agents/skills/`)

- `nestjs-architecture` | `nestjs-database-typeorm` | `typeorm-migrations` | `nestjs-api-contracts`
- `nestjs-security-owasp` | `nestjs-performance-caching` | `nestjs-testing-suite` | `nestjs-devops-production`
- `gaming-domain-library` | `gaming-external-integrations` | `nestjs-nuxt-integration`
- `nestjs-context-recovery` | `nestjs-module-generator` | `api-quality-gate`

## 6. Testes e Verificação Obrigatória

- **Nunca execute testes E2E contra o banco de dev ou produção.** Use `.env.test` apontando para `api_jogos_test` (porta `5433`).
- Antes de concluir qualquer mudança, execute:
  - `npm run lint:check`
  - `npm run typecheck`
  - `npm run build`
  - `npm run test -- --coverage`
  - `npm run contracts:generate` (quando houver mudança de contrato)
