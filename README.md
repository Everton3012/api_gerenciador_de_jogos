# 🎮 API Gerenciador de Jogos

API REST SaaS modular pronta para produção para gerenciamento de **jogos, biblioteca pessoal, partidas, campeonatos multi-modalidades, ingressos com QR Code, anúncios, assinaturas e comunidade**, construída com **NestJS 12**, **TypeScript 5.9**, **PostgreSQL 16**, **TypeORM 0.3**, **Express 5** e **OpenAPI/Swagger**.

<p align="center">
  <img src="https://img.shields.io/badge/NestJS-12-E0234E?style=for-the-badge&logo=nestjs&logoColor=white" alt="NestJS 12" />
  <img src="https://img.shields.io/badge/TypeScript-5.9-007ACC?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript 5.9" />
  <img src="https://img.shields.io/badge/PostgreSQL-16-316192?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL 16" />
  <img src="https://img.shields.io/badge/Mercado_Pago-Billing-009EE3?style=for-the-badge&logo=mercadopago&logoColor=white" alt="Mercado Pago" />
  <img src="https://img.shields.io/badge/Swagger-OpenAPI_3-85EA2D?style=for-the-badge&logo=Swagger&logoColor=black" alt="OpenAPI" />
</p>

---

## 📋 Módulos Implementados (17 domínios, 98 rotas OpenAPI)

### Core & Autenticação
- **`health` & `mobile`**: metadata da API (`GET /`), verificação real do PostgreSQL (`GET /health`, `@SkipThrottle()`) e configuração de app mobile (`GET /mobile/config` com semver `forceUpdate`, `updateAvailable`, manutenção e capabilities).
- **`auth`**: cadastro, login local, JWT `access_token` (`15m`) + `refresh_token` (`30d`, rotação e revogação), recuperação de senha one-time (`/auth/forgot-password`, `/auth/reset-password` com token SHA-256 + envio plugável via Resend), **OAuth2 opcional** (Google, Facebook e Discord via código one-time `/auth/oauth/exchange` com **suporte a deep links mobile** validados por whitelist) e RBAC (`RolesGuard` + `@Roles()`).
- **`users`**: perfil autenticado (`/users/me` com `UpdateProfileDto` bloqueando mass assignment e URLs `javascript:` em `avatarUrl`), perfil gamer público (`/users/public/:username` sem dados privados), linha do tempo unificada (`/users/me/activity`), troca de senha, administração de usuários/planos (Admin) e soft delete.
- **`plans`**: catálogo SaaS ordenado comercialmente (`free`, `basic` R$ 24,90, `pro` R$ 59,90, `enterprise` sob consulta), taxas escalonadas (`10%`/`8%`/`5%`/`0%`), fluxo de contato/negociação Enterprise sob demanda (`POST /plans/enterprise-inquiry` + gestão Admin de leads), comparação, limites mensais reais e feature flags (`adFree`, `customSponsors`, `knockoutMode`, `advancedStats`, `teamManagement`, `prioritySupport`).

### Jogos, Biblioteca & Comunidade
- **`games`**: catálogo global/CRUD multi-modalidades (`sport`, `esport`, `board`, `card`, `other`), tipo de pontuação (`points`, `goals`, `rounds`, `sets`, `win_loss`), **regras estruturadas** (`type`: `number`|`text`|`boolean`|`list`, `name`, `rule`, `unit?`, `description?` + `GET /games/rule-types`), busca/filtros/ordenação e 5 jogos seedados.
- **`library`**: biblioteca pessoal (`user_games`) isolada por `userId` + histórico de sessões (`/library/:id/sessions` atualizando `playtimeMinutes` em transação).
- **`collections`**: listas/coleções personalizadas (privadas e públicas `/collections/public`) de jogos da comunidade.
- **`matches`**: criação de partidas com validação de regras e limite de plano, códigos de convite (`MCH-*`, `/matches/join/:inviteCode`), máquina de estados, formação de equipes manual ou aleatória determinística (`seed`) e registro de placar transacional.
- **`tournaments`**: campeonatos `league` (round-robin + desempate por confronto direto) e `knockout` (bye + avanço automático), patrocinadores (`sponsors` Pro/Enterprise), convites (`TRN-*`, `/tournaments/join/:inviteCode`), inscrição paga (`entryFeeCents` + `POST /tournaments/:id/participants/entry-checkout`), check-in pré-torneio (`/participants/check-in`), notificação automática de início, correção segura de placar (`PATCH`) e classificação (`/standings`).
- **`rankings`**: leaderboard público (`/rankings`) cacheado por jogo e categoria.
- **`statistics`**: estatísticas pessoais (`/statistics/me`) e avançadas (`/statistics/me/advanced` exigindo `advancedStats`).
- **`comments`**: comentários e respostas em 1 nível em `tournament`, `game` e `match` com moderação e soft delete.
- **`notifications`**: notificações in-app paginadas com `unreadCount`, registro de dispositivos mobile (`device_tokens` em `/notifications/devices`) e disparo plugável de **Push Notifications** (Expo Push / webhook FCM) com desativação automática de tokens inválidos.

### Monetização, Auditoria & E-mail
- **`ads`**: configuração Google AdSense (Web) e **Google AdMob (`android`/`ios`)** em `GET /ads/config` respeitando `adFree`, entrega de banners diretos por slot/categoria (`GET /ads/serve`), tracking atômico de impressão/clique e CRUD + CTR (Admin).
- **`billing`**: assinaturas Mercado Pago (sandbox e produção REST com timeout `10s`), cupons promocionais (`/billing/coupons/validate`, CRUD Admin `/billing/admin/coupons`, rollback atômico em falha), **cancelamento com modos `end_of_period`/`immediate`, motivos, janela de reembolso 7 dias (CDC) e reativação (`POST /billing/subscription/reactivate`)**, **webhook unificado e idempotente** com HMAC-SHA256 (`sub_*`, `tkt_*` com liberação de estoque e proteção de `checked_in`, `entry_*`), reconciliação periódica + endpoint Admin `POST /billing/admin/reconcile`.
- **`tickets`**: lotes e venda de ingressos para campeonatos com reserva atômica de estoque, checkout fora de lock de banco com compensação automática em erro, código único para QR Code (`TKT-*`), check-in atômico (`409` em duplicidade) e resumo financeiro (`/tournaments/:tournamentId/tickets/summary`).
- **`audit`**: trilha de auditoria financeira e administrativa (`audit_logs`, `GET /audit-logs` Admin).
- **`common/mail`**: envio transacional plugável via Resend API (com fallback seguro em sandbox).
- **`i18n`**: traduções completas em **`pt-br`**, **`en`** e **`es`**.

---

## 🔒 Segurança & Prontidão para Produção

- `helmet`, limite de payload (`1mb`), `TRUST_PROXY` configurável para proxy reverso (Cloudflare/Nginx/Render/Railway), CORS estrito em produção e `SWAGGER_ENABLED` desligado por padrão em produção.
- Validação rigorosa de variáveis de ambiente no boot (`src/config/env.validation.ts`): bloqueia placeholders `change-me`, exige segredos JWT distintos >= 32 chars, proíbe `BILLING_SANDBOX_MODE=true` em produção e exige `MERCADO_PAGO_WEBHOOK_SECRET` quando o token live está configurado.
- `ValidationPipe` estrito (`whitelist`, `forbidNonWhitelisted`, `transform`), `ParseUUIDPipe`, `@IsUrl({ protocols: ['http', 'https'] })` contra XSS em URLs de avatar/banners/patrocinadores.
- Mascaramento automático de query params sensíveis (`token`, `code`, `password`, `secret`) em logs HTTP e respostas de erro, `X-Request-Id` em toda requisição e `AllExceptionsFilter` mapeando códigos PostgreSQL (`23505`, `22P02`, `23503`, `22001`, `23514`).
- `synchronize: false` em todos os ambientes, 18 migrações versionadas, pool PostgreSQL configurável (`DATABASE_POOL_MAX`, TLS opcional `DATABASE_SSL_REJECT_UNAUTHORIZED`) e `Dockerfile` multi-stage não-root com `.dockerignore` e `HEALTHCHECK`.

---

## 🛠️ Pré-requisitos

- **Node.js** `>= 24.9.0` (LTS 24 ou 26)
- **npm** `>= 10`
- **PostgreSQL** `>= 14` (ou Docker Compose)

---

## 🚀 Quickstart Local

### 1. Instalar dependências e variáveis de ambiente
```bash
npm install
cp .env.example .env
cp .env.test.example .env.test
```

### 2. Subir PostgreSQL (dev: `5432`, teste isolado: `5433`)
```bash
docker compose up -d
```

### 3. Compilar e executar migrações
```bash
npm run migration:run
```

### 4. (Opcional) Criar ou promover o primeiro Administrador
```powershell
$env:ADMIN_EMAIL='admin@seudominio.com'
$env:ADMIN_PASSWORD='SuaSenhaForte123!'
$env:ADMIN_NAME='Admin'
npm run admin:bootstrap
```

### 5. Iniciar a API
```bash
npm run start:dev
```
- **API:** `http://localhost:3000`
- **Swagger (dev):** `http://localhost:3000/api` (`GET /api-json`)
- **Healthcheck:** `http://localhost:3000/health`

---

## 🧪 Testes, Build e Contratos

```bash
# Formatação, Typecheck e Lint
npm run format
npm run typecheck
npm run lint:check

# Build e geração de contratos OpenAPI + TypeScript para o Nuxt
npm run build
npm run contracts:generate

# Testes unitários e de segurança (sem depender de Postgres)
npm run test -- --maxWorkers=2 --coverage

# Testes E2E (requer PostgreSQL de teste em api_jogos_test / porta 5433)
# PowerShell:
$env:NODE_ENV='test'; npm run test:e2e
```

---

## 📚 Documentação Essencial

- **Guia completo para o Frontend Nuxt:** [docs/FRONTEND_LAUNCH_GUIDE.md](./docs/FRONTEND_LAUNCH_GUIDE.md)
- **Guia de Integração App Mobile (Android/iOS):** [docs/MOBILE_APP_GUIDE.md](./docs/MOBILE_APP_GUIDE.md)
- **Contratos OpenAPI & Tipos TypeScript:** [docs/openapi.json](./docs/openapi.json) e [docs/contracts/api.types.d.ts](./docs/contracts/api.types.d.ts)
- **Checklist de Lançamento em Produção (Go-Live):** [docs/backend/LAUNCH_CHECKLIST.md](./docs/backend/LAUNCH_CHECKLIST.md)
- **Arquitetura, Segurança, Banco e Contratos:** [docs/backend/HANDOFF.md](./docs/backend/HANDOFF.md), [docs/backend/API_CONTRACTS.md](./docs/backend/API_CONTRACTS.md), [docs/backend/SECURITY.md](./docs/backend/SECURITY.md) e [docs/backend/TEST_REPORT.md](./docs/backend/TEST_REPORT.md)
- **Convenções para Contribuidores e Agentes:** [AGENTS.md](./AGENTS.md), [GEMINI.md](./GEMINI.md) e [CLAUDE.md](./CLAUDE.md)

---

## 📄 Licença

`UNLICENSED` — Uso proprietário / SaaS.
