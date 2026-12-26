# Auditoria Completa do Backend (`api_gerenciador_de_jogos`)

Data da auditoria: 2026-12-25.

## 1. Stack e Runtime Verificados
1. **NestJS:** `12.7.6` (`@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`, `@nestjs/testing`; `@nestjs/cli@12.1.0`; `@nestjs/swagger@12.2.0`; `@nestjs/typeorm@12.0.4`; `@nestjs/cache-manager@12.0.6`; `@nestjs/config@12.1.2`; `@nestjs/jwt@12.0.6`; `@nestjs/passport@12.0.3`; `@nestjs/throttler@6.8.0`).
2. **Node.js:** engine `>=24.9.0` (ambiente verificado: `v26.13.1`, `npm 11.20.0`, Docker/CI em Node `24`).
3. **TypeScript / Express / ORM / Banco:** TypeScript `5.9.3`, Express `5.3.0`, TypeORM `0.3.31`, PostgreSQL (`pg@8.23.1`, `synchronize: false`).

## 2. Inventário Arquitetural (Módulos, Controllers, Services, Entidades)
| Módulo | Controller | Service | Entidades / Repos | Principais Responsabilidades |
|---|---|---|---|---|
| `app` | `AppController` | `AppService` | `DataSource` | Metadata (`GET /`) e healthcheck real (`GET /health` com `SELECT 1`) |
| `auth` | `AuthController` | `AuthService` | `UsersModule` | Register, login, JWT access/refresh com rotação/logout, OAuth2 opcional (Google/Facebook/Discord via one-time code), `RolesGuard`, `@Roles`, `@CurrentUser` |
| `users` | `UsersController` | `UsersService` | `User` | Perfil (`/users/me`), troca de senha, administração RBAC, filtros/ordenação, soft delete |
| `plans` | `PlansController` | `PlansService` | `Plan`, `User`, `Match`, `Tournament` | Catálogo SaaS (`free`/`basic`/`pro`/`enterprise`), limites e uso real mensal (`matchesThisMonth`, `tournamentsThisMonth`) |
| `games` | `GamesController` | `GamesService` | `Game` | Catálogo global de jogos/modalidades, regras (`min/maxPlayers`, `min/maxTeams`, `allowDraw`, `rules` JSONB), seed inicial, busca/filtros/ordenação |
| `library` | `LibraryController` | `LibraryService` | `UserGame` | Biblioteca pessoal isolada por `userId` (`wishlist`, `backlog`, `playing`, `completed`, `dropped`, rating, playtime, progresso, notas) |
| `matches` | `MatchesController` | `MatchesService` | `Match`, `Team`, `User` | Criação validando regras de `games` e limite de plano, times manual/aleatório balanceado em transação, `POST /matches/:id/result` |
| `tournaments` | `TournamentsController` | `TournamentsService` | `Tournament`, `TournamentParticipant`, `TournamentMatch` | Pontos corridos (`league` round-robin) e mata-mata (`knockout` com bye e avanço automático), validação `knockoutMode`, `/standings` |
| `statistics` | `StatisticsController` | `StatisticsService` | `UserGame`, `Match`, `Tournament`, `TournamentParticipant` | Resumo pessoal (`/statistics/me`) e estatísticas avançadas por jogo/categoria (`/statistics/me/advanced` exigindo `advancedStats`) |
| `database` | — | — | TypeORM async config | Conexão PostgreSQL com `DATABASE_SSL` e `DATABASE_MIGRATIONS_RUN` via env + 9 migrações versionadas |
| `i18n` | — | `I18nConfigModule` | `pt-br`, `en`, `es` | Resolução via `?lang=`, `Accept-Language` e `x-lang` |

## 3. Pipeline HTTP (Middleware, Guards, Interceptors, Pipes, Filters)
- **Middleware:** `helmet()` (headers de segurança), CORS configurável (`CORS_ORIGIN` + `credentials: true` + `X-Request-Id`), `RequestIdMiddleware` (gera/propaga `X-Request-Id` e loga latência sem expor segredos).
- **Guards:** `ThrottlerGuard` global (`APP_GUARD`, com limites reforçados `@Throttle(10/60s)` em rotas sensíveis de `/auth`), `JwtAuthGuard`, `RolesGuard`, `GoogleAuthGuard`/`FacebookAuthGuard`/`DiscordAuthGuard` (retornam `503` se env vars ausentes).
- **Pipes:** `ValidationPipe` global (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`) e `ParseUUIDPipe` em todos os parâmetros `:id`.
- **Interceptors:** `ClassSerializerInterceptor` global (`@Exclude()` em `User.password`).
- **Exception Filter:** `AllExceptionsFilter` global (`APP_FILTER`) padronizando `HttpException`, erros PostgreSQL (`23505`, `22P02`, `23503`) e erros inesperados com `requestId`.

## 4. Problemas Identificados na Auditoria e Corrigidos nesta Rodada
1. **Ausência de validação de env no boot:** corrigido com `src/config/env.validation.ts` em `ConfigModule.forRoot({ validate: validateEnv })`.
2. **Falta de rastreabilidade de requisições para debug SSR/CSR no Nuxt:** corrigido com `RequestIdMiddleware` (`X-Request-Id` no response e nos erros).
3. **Rate limiting igual para login e leitura:** adicionados limites mais restritos (`10 req/min`) em `/auth/login`, `/auth/register`, `/auth/oauth/exchange` e `20 req/min` em `/auth/refresh`.
4. **Escritas sequenciais N+1 dentro de transações e risco de explosão cartesiana em joins múltiplos:** refatorados para `manager.save(Entity, array)` em lote e `relationLoadStrategy: 'query'` em `MatchesService` e `TournamentsService`.
5. **Falta de filtros/ordenação padronizados em listagens:** adicionados `sortBy`/`sortOrder` (com whitelist), busca e filtros em `GET /games`, `GET /matches` (`gameId`, `status`, `mine`), `GET /tournaments` (`search`) e `GET /users` (`search`, `role`, `plan`).
6. **Separação entre catálogo global e dados pessoais do usuário + uso da flag `advancedStats`:** implementados os módulos `library` (`user_games`) e `statistics` (`/statistics/me` e `/statistics/me/advanced`).
7. **Ausência de contrato OpenAPI exportável e tipos gerados para o Nuxt:** criado exportador offline `src/openapi/export-openapi.ts` (`docs/openapi.json`) e geração automática com `openapi-typescript` (`docs/contracts/api.types.d.ts`).

## 5. Débitos Técnicos e Pendências Conhecidas
- **Pagamentos (`payments`):** ainda não implementado (mudança de plano hoje é administrativa via `PATCH /users/:id/plan`).
- **Testes E2E em ambiente sem PostgreSQL ativo:** suítes E2E existem e estão atualizadas (`test/*.e2e-spec.ts`), mas dependem de `docker compose up -d postgres_test` + `.env.test` para execução.
- **Vulnerabilidades transitivas (`npm audit`):** 19 moderadas estritamente em `glob`/`minimatch` dentro de `jest@30.5.2` (dev) e `typeorm@0.3.31` (mantido por `peerDependencies` de `@nestjs/typeorm@12`).
- **Integrações externas (RAWG/IGDB/Steam):** viabilidade oficial pesquisada e documentada; implementação mantida sob demanda para evitar credenciais/dependências desnecessárias no MVP.
