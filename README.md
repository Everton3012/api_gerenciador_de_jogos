# 🎮 API Gerenciador de Jogos

API REST SaaS modular para gerenciamento de **jogos, partidas e campeonatos multi-modalidades**, construída com **NestJS 12**, **TypeScript**, **PostgreSQL**, **TypeORM**, **autenticação JWT + OAuth2 opcional** e documentação **Swagger**.

<p align="center">
  <img src="https://img.shields.io/badge/NestJS-E0234E?style=for-the-badge&logo=nestjs&logoColor=white" alt="NestJS" />
  <img src="https://img.shields.io/badge/TypeScript-007ACC?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/PostgreSQL-316192?style=for-the-badge&logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/JWT-000000?style=for-the-badge&logo=JSON%20web%20tokens&logoColor=white" alt="JWT" />
  <img src="https://img.shields.io/badge/Swagger-85EA2D?style=for-the-badge&logo=Swagger&logoColor=white" alt="Swagger" />
</p>

---

## 📋 Visão Geral

### Módulos Implementados
- **`auth`**: registro, login local, JWT com `access_token` (15m) + `refresh_token` (30d) com **rotação e revogação**, `logout`, **OAuth2 opcional** (Google, Facebook e Discord via variáveis de ambiente) usando código temporário de troca (one-time code via `POST /auth/oauth/exchange`), e RBAC (`RolesGuard` + `@Roles()`).
- **`users`**: perfil do usuário autenticado (`/users/me` com DTO restrito contra mass assignment), troca de senha, listagem paginada e administração de usuários/planos (exclusivo `admin`) e soft delete.
- **`plans`**: catálogo SaaS (`free`, `basic`, `pro`, `enterprise`), comparação de planos, opções de upgrade, feature flags e cálculo real de uso mensal (`matchesThisMonth` e `tournamentsThisMonth`).
- **`games`**: catálogo global/CRUD de jogos e modalidades (`sport`, `esport`, `board`, `card`, `other`), tipo de pontuação (`points`, `goals`, `rounds`, `sets`, `win_loss`), faixas de jogadores/equipes, `allowDraw`, regras customizadas em `jsonb`, busca/filtros/ordenação e 5 jogos seedados na migração.
- **`library`**: biblioteca pessoal do usuário (`user_games`) separada do catálogo global, com status (`wishlist`, `backlog`, `playing`, `completed`, `dropped`), plataforma, nota (`1..5`), `playtimeMinutes`, `progressPercent`, favoritos, anotações e isolamento estrito por `userId`.
- **`matches`**: criação de partidas com FK real para `games` e validação automática das regras da modalidade + limite mensal do plano, filtros (`gameId`, `status`, `mine`) e ordenação, verificação de ownership (`createdById` ou `admin`), máquina de estados (`pending` → `waiting_teams` → `in_progress` → `finished`), formação de equipes **manual** ou **aleatória balanceada (round-robin + `seed` opcional)** e registro de placar/vencedor/empate (`POST /matches/:id/result`) dentro de transação TypeORM.
- **`tournaments`**: campeonatos por modalidade com validação de `maxTournamentsPerMonth` e `knockoutMode`, inscrições, filtros/busca/ordenação, geração automática de rodadas em **pontos corridos (`league` / round-robin)** e **mata-mata (`knockout` com bye e avanço automático de fases)**, registro de placares e tabela de classificação (`/standings`).
- **`statistics`**: resumo estatístico pessoal (`GET /statistics/me`) e detalhamento avançado por jogo e categoria (`GET /statistics/me/advanced` integrado à feature `advancedStats` do plano).
- **`i18n`**: internacionalização em **Português (`pt-br`)**, **Inglês (`en`)** e **Espanhol (`es`)** via `Accept-Language`, `?lang=` ou `x-lang`.
- **`health`**: metadata da API (`GET /`) e verificação real de conectividade com o banco (`GET /health`).

### Segurança e Qualidade
- `helmet` + CORS configurável via `CORS_ORIGIN` + rate limiting global (`@nestjs/throttler`)
- `ValidationPipe` estrito (`whitelist`, `forbidNonWhitelisted`, `transform`) + `ParseUUIDPipe` em parâmetros UUID
- `AllExceptionsFilter` global mapeando erros do PostgreSQL (`23505`, `22P02`, `23503`)
- Serialização segura com `ClassSerializerInterceptor` (`@Exclude()` em `password`)
- Cache em memória (`@nestjs/cache-manager` v3 / `cache-manager` v7) com TTL em milissegundos e invalidação cruzada pós-commit
- `synchronize: false` com migrações TypeORM versionadas e `docker-compose.yml` com bancos isolados para dev e teste

### Roadmap (próximos módulos)
- **`payments`**: assinaturas e webhooks (Mercado Pago / Stripe) integrados ao módulo `plans`

---

## 🛠️ Pré-requisitos

- **Node.js** >= 24.9 (LTS 24 ou 26)
- **npm** >= 10
- **PostgreSQL** >= 14 (ou Docker Compose)

---

## 🚀 Quickstart

### 1. Instalar dependências
```bash
npm install
```

### 2. Configurar variáveis de ambiente
```bash
cp .env.example .env
cp .env.test.example .env.test
```
> As credenciais OAuth (Google, Facebook, Discord) são **opcionais**: se não forem preenchidas, a aplicação inicia normalmente e as rotas do provedor não configurado respondem `503 Service Unavailable`.

### 3. Subir PostgreSQL (dev e teste isolado)
```bash
docker compose up -d
```
- Banco de desenvolvimento: `localhost:5432` (`api_jogos_dev`)
- Banco de testes E2E: `localhost:5433` (`api_jogos_test`)

### 4. Compilar e executar migrações
```bash
npm run build
npm run migration:run
```

### 5. Iniciar a API
```bash
npm run start:dev
```
- API: `http://localhost:3000`
- Swagger: `http://localhost:3000/api` (`GET /api-json` para OpenAPI JSON)
- Healthcheck: `http://localhost:3000/health`
- Guia de integração para o Frontend: [docs/FRONTEND_API_GUIDE.md](./docs/FRONTEND_API_GUIDE.md)
- Documentação técnica completa e integração Nuxt: [docs/backend/HANDOFF.md](./docs/backend/HANDOFF.md) e [docs/backend/NUXT_INTEGRATION.md](./docs/backend/NUXT_INTEGRATION.md)
- Contratos gerados: [docs/openapi.json](./docs/openapi.json) e [docs/contracts/api.types.d.ts](./docs/contracts/api.types.d.ts)

---

## 🧭 Principais Endpoints

| Módulo | Método | Rota | Acesso |
|---|---|---|---|
| Health | `GET` | `/`, `/health` | Público |
| Auth | `POST` | `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/oauth/exchange` | Público |
| Auth | `GET` | `/auth/me` | Autenticado |
| Auth | `GET` | `/auth/google`, `/auth/facebook`, `/auth/discord` (+ `/callback`) | Opcional (env) |
| Users | `GET`, `PATCH` | `/users/me` | Autenticado |
| Users | `POST` | `/users/me/change-password` | Autenticado |
| Users | `GET` | `/users/:id` | Admin ou próprio usuário |
| Users | `GET`, `POST`, `PATCH`, `DELETE` | `/users`, `/users/:id`, `/users/:id/plan` | Admin |
| Plans | `GET` | `/plans`, `/plans/compare`, `/plans/:id` | Público |
| Plans | `GET` | `/plans/my-plan`, `/plans/upgrade-options` | Autenticado |
| Games | `GET` | `/games`, `/games/:id` | Público |
| Games | `POST`, `PATCH`, `DELETE` | `/games`, `/games/:id` | Autenticado (criador/Admin para editar/excluir) |
| Library | `GET`, `POST`, `PATCH`, `DELETE` | `/library`, `/library/:id` | Autenticado (isolado por usuário) |
| Matches | `GET`, `POST` | `/matches`, `/matches/:id` | Autenticado |
| Matches | `PATCH`, `DELETE`, `POST` | `/matches/:id`, `/matches/:id/teams`, `/matches/:id/teams/random`, `/matches/:id/result` | Dono ou Admin |
| Tournaments | `GET` | `/tournaments`, `/tournaments/:id`, `/tournaments/:id/standings` | Público |
| Tournaments | `POST` | `/tournaments`, `/tournaments/:id/participants` | Autenticado |
| Tournaments | `PATCH`, `DELETE`, `POST` | `/tournaments/:id`, `/tournaments/:id/participants/:participantId`, `/tournaments/:id/start`, `/tournaments/:id/matches/:matchId/result` | Dono ou Admin |
| Statistics | `GET` | `/statistics/me`, `/statistics/me/advanced` | Autenticado (`advancedStats` para `/advanced`) |

---

## 🧪 Testes e Qualidade

```bash
# Typecheck e Lint
npm run typecheck
npm run lint:check
npm run lint

# Build e geração de contratos OpenAPI + TypeScript para o Nuxt
npm run build
npm run contracts:generate

# Testes unitários (não requerem PostgreSQL)
npm run test
npm run test:cov

# Testes E2E (requerem PostgreSQL de teste em api_jogos_test / porta 5433)
npm run test:e2e
```

---

## 📁 Estrutura do Projeto

```text
src/
├── auth/            # JWT (access/refresh), OAuth2 opcional, RolesGuard, @Roles, @CurrentUser
├── common/          # Constantes de cache, PaginationQueryDto, AllExceptionsFilter
├── config/          # DataSource CLI do TypeORM
├── database/        # Módulo TypeORM/PostgreSQL
├── games/           # Catálogo e regras de jogos e modalidades
├── i18n/            # Módulo e traduções (pt-br, en, es)
├── matches/         # Partidas, equipes, placares, máquina de estados e sorteio balanceado
├── migrations/      # Migrações versionadas do PostgreSQL
├── plans/           # Planos SaaS, limites e contagem real de uso
├── tournaments/     # Campeonatos (league e knockout), inscrições e classificação
├── users/           # Usuários, perfil, troca de senha e RBAC
├── app.controller.ts
├── app.module.ts
├── app.service.ts
└── main.ts
```

---

## 📜 Convenções para Contribuidores e Agentes

Consulte [AGENTS.md](./AGENTS.md), [GEMINI.md](./GEMINI.md), [CLAUDE.md](./CLAUDE.md) e as skills em `.agents/skills/`.

---

## 📄 Licença

Projeto desenvolvido para fins educacionais, SaaS e de portfólio (`UNLICENSED`).
