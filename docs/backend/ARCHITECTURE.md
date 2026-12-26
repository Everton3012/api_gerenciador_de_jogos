# Arquitetura do Backend (`api_gerenciador_de_jogos`)

## 1. Visão Arquitetural

Arquitetura **monolítica modular** em **NestJS 12**, projetada para clareza, baixo acoplamento, testabilidade unitária sem banco e integração tipada com o frontend **Nuxt**.

Não utilizamos microsserviços, Redis ou filas (BullMQ) neste estágio por ausência de justificativa de escala multi-instância; o `CACHE_MANAGER` já abstrai o armazenamento para futura troca por Redis sem alterar services.

## 2. Grafo de Dependências entre Módulos (DAG sem ciclos)

```mermaid
flowchart TD
  AppModule --> ConfigModule["ConfigModule (validateEnv)"]
  AppModule --> I18nConfigModule
  AppModule --> DatabaseModule["DatabaseModule (TypeORM + PostgreSQL)"]
  AppModule --> CacheModule["CacheModule (in-memory, ms TTL)"]
  AppModule --> ThrottlerModule["ThrottlerModule (global + auth overrides)"]
  AppModule --> AuthModule
  AppModule --> UsersModule
  AppModule --> PlansModule
  AppModule --> GamesModule
  AppModule --> LibraryModule
  AppModule --> MatchesModule
  AppModule --> TournamentsModule
  AppModule --> StatisticsModule

  AuthModule --> UsersModule
  LibraryModule --> GamesModule
  MatchesModule --> PlansModule
  MatchesModule --> GamesModule
  TournamentsModule --> PlansModule
  TournamentsModule --> GamesModule
  StatisticsModule --> PlansModule
```

## 3. Pipeline de Requisição HTTP

```mermaid
flowchart LR
  Req["Nuxt Client / SSR"] --> Helmet["helmet()"]
  Helmet --> CORS["CORS (CORS_ORIGIN + X-Request-Id)"]
  CORS --> ReqId["RequestIdMiddleware"]
  ReqId --> Throttle["ThrottlerGuard (APP_GUARD)"]
  Throttle --> AuthGuard["JwtAuthGuard / RolesGuard"]
  AuthGuard --> Validation["ValidationPipe (whitelist + forbidNonWhitelisted)"]
  Validation --> Controller["Controller + ParseUUIDPipe"]
  Controller --> Service["Service (regras + transaction + cache)"]
  Service --> Serializer["ClassSerializerInterceptor (@Exclude)"]
  Serializer --> Res["JSON Response + X-Request-Id"]
  Controller -. erro .-> Filter["AllExceptionsFilter (APP_FILTER)"]
```

## 4. Ecossistema de Skills do Projeto (`.agents/skills/`)

| Skill | Escopo |
|---|---|
| `nestjs-architecture` | Fronteiras modulares, DI, controllers/services enxutos e ciclo de vida |
| `nestjs-database-typeorm` | Entidades, relações, índices, batch saves e prevenção de N+1/cartesiano |
| `typeorm-migrations` | Criação, ordenação cronológica e reversibilidade segura de migrações Postgres |
| `nestjs-api-contracts` | Padrão REST, DTOs, paginação/filtros/ordenação, OpenAPI e `openapi-typescript` |
| `nestjs-security-owasp` | OWASP API Top 10, JWT rotation, OAuth one-time code, RBAC, BOLA e segredos |
| `nestjs-performance-caching` | TTL em ms, invalidação pós-commit/cruzada e otimização de consultas |
| `nestjs-testing-suite` | Jest 30 + `--experimental-vm-modules`, mocks unitários, segurança e E2E isolados |
| `nestjs-devops-production` | Docker multi-stage, Compose, CI, `/health`, `RequestIdMiddleware` e `validateEnv` |
| `gaming-domain-library` | Separação catálogo global (`games`) vs dados pessoais (`library`), partidas, torneios e stats |
| `gaming-external-integrations` | Viabilidade oficial de RAWG, IGDB, Steam, GOG, Epic, Xbox e PlayStation |
| `nestjs-nuxt-integration` | Integração Nuxt SSR/CSR, fila de refresh token, OAuth callback e tipos gerados |
| `nestjs-context-recovery` | Runbook rápido para recuperação de contexto em novas sessões |
| `nestjs-module-generator` | Receita completa para criação de novos módulos no padrão do projeto |
| `api-quality-gate` | Checklist obrigatório de segurança, build, typecheck, lint, OpenAPI e testes |
