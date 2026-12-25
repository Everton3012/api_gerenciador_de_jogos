# AGENTS.md

Fonte canônica de regras, arquitetura e convenções da **API Gerenciador de Jogos** para agentes de IA e contribuidores.

## 1. Visão e Escopo do Projeto

API REST SaaS modular para gerenciamento de jogos, partidas e campeonatos multi-modalidades, construída com **NestJS 12**, **TypeScript**, **PostgreSQL**, **TypeORM 0.3**, **Express 5** e **Swagger**.

### Módulos implementados
- `src/auth/` — Autenticação local (JWT access/refresh com rotação e revogação), OAuth2 opcional (Google, Facebook, Discord) via variáveis de ambiente com código temporário de troca (one-time code), `RolesGuard` e `@Roles()`.
- `src/users/` — Gestão de usuários, perfil (`/users/me`), troca de senha, soft delete, paginação e administração de planos/roles.
- `src/plans/` — Catálogo SaaS (`free`, `basic`, `pro`, `enterprise`), limites mensais, feature flags e cálculo real de uso (`matchesThisMonth` e `tournamentsThisMonth`).
- `src/games/` — Catálogo/CRUD de jogos e modalidades (`sport`, `esport`, `board`, `card`, `other`), tipo de pontuação, limites de jogadores/equipes, `allowDraw`, regras customizadas em `jsonb` e seed inicial.
- `src/matches/` — Criação de partidas com FK real para `games`, validação pelas regras do jogo e limite de plano, máquina de estados, ownership (`createdById` ou `admin`), formação de equipes manual/aleatória (transacional e determinística com `seed`) e registro de placar/resultado (`POST /matches/:id/result`).
- `src/tournaments/` — Campeonatos (`league` round-robin e `knockout` com bye e avanço automático), validação de `maxTournamentsPerMonth` e `knockoutMode`, inscrições, registro de placares e classificação em tempo real (`/standings`).
- `src/i18n/` — Traduções em `pt-br`, `en` e `es` (`nestjs-i18n`).
- `src/database/` e `src/migrations/` — Conexão PostgreSQL e migrações versionadas (`synchronize: false`).
- `src/common/` — Constantes de cache, DTO de paginação e filtro global de exceções (`AllExceptionsFilter`).
- `src/app.controller.ts` — Metadata da API (`GET /`) e healthcheck (`GET /health`).

### Roadmap (ainda não implementado)
- `payments/` — Assinaturas e cobrança (Mercado Pago / Stripe) integradas a `plans/`.

## 2. Regras Críticas de Segurança

1. **Nunca logar credenciais ou segredos:** proibido logar DTOs de login, senhas, hashes, JWTs ou `clientSecret`. Use `Logger` do NestJS, nunca `console.log`.
2. **Nunca usar `SELECT u.*` em `users`:** consultas raw retornam objetos simples que ignoram `@Exclude()` do `ClassSerializerInterceptor` e vazam o hash `password`. Sempre use repositórios/QueryBuilder do TypeORM ou projeção explícita sem `password`.
3. **Sem mass assignment:** nunca reutilize DTO administrativo em endpoints de auto-edição. `PATCH /users/me` deve usar exclusivamente `UpdateProfileDto` (`name`, `email`, `avatarUrl`). Campos `role`, `plan`, `emailVerified` e `isActive` são restritos a administradores.
4. **RBAC obrigatório:** toda rota administrativa deve usar `@UseGuards(JwtAuthGuard, RolesGuard)` + `@Roles(UserRole.ADMIN)`.
5. **Verificação de ownership:** operações mutáveis em recursos pertencentes a usuários (ex.: `PATCH/DELETE /matches/:id`, criação de equipes, `GET /users/:id`) devem validar `recurso.ownerId === currentUser.id || currentUser.role === UserRole.ADMIN`.
6. **JWT e OAuth2 seguros:**
   - Access tokens devem ter `type: 'access'` e TTL curto (`15m` padrão).
   - Refresh tokens devem ter `type: 'refresh'`, `jti` único, segredo distinto do access token (`JWT_REFRESH_SECRET`) e revogação/rotação em logout e refresh.
   - Nunca redirecionar tokens JWT em query string (`?access_token=...`). Use código temporário de troca (one-time code, TTL 60s) via `POST /auth/oauth/exchange`.
   - Login/refresh/JWT strategy devem sempre validar `user.isActive === true`.
   - Vinculação automática de conta OAuth por e-mail só pode ocorrer se `emailVerified === true` pelo provedor.
   - Estratégias OAuth2 devem ser opcionais via env (nunca quebrar o boot sem credenciais).

## 3. Banco de Dados e Migrações (TypeORM + PostgreSQL)

- `synchronize: false` em todos os ambientes (nunca alterar).
- `migrationsRun` e `ssl` são controlados por variáveis de ambiente (`DATABASE_MIGRATIONS_RUN`, `DATABASE_SSL`).
- Timestamps das migrações devem respeitar estritamente a ordem de dependência.
- A primeira migração deve garantir `CREATE EXTENSION IF NOT EXISTS "uuid-ossp";`.
- Tabelas de junção N:N devem declarar chave primária composta (`isPrimary: true`).
- `ALTER TYPE ... ADD VALUE` no PostgreSQL deve rodar fora de transação (checar `queryRunner.isTransactionActive`).
- Operações que alteram múltiplas tabelas (ex.: criação de equipes + mudança de status da partida) devem usar `dataSource.transaction(...)`.
- Consulte a skill [typeorm-migrations](./.agents/skills/typeorm-migrations/SKILL.md) antes de criar ou alterar migrações.

## 4. Cache (`@nestjs/cache-manager` v3 / `cache-manager` v7)

- **TTL é sempre em milissegundos** — nunca passe segundos. Centralize chaves e TTLs em `src/common/constants/cache.constants.ts`.
- **Nunca use `CacheInterceptor` global ou padrão** em rotas autenticadas com dados por usuário (`/users/me`, `/plans/my-plan`, etc.), pois a chave padrão baseada apenas na URL vaza dados entre usuários.
- **Nunca mute um objeto vindo do cache antes de `save()`** (crie cópia ou carregue nova instância).
- **Invalide o cache sempre APÓS o commit no banco**, nunca antes.
- Ao alterar `user.plan` em `UsersService`, invalide também `user-plan:<id>` e `user-upgrade-options:<id>` do `PlansService`.

## 5. Convenções NestJS e DX

- `ValidationPipe` global com `whitelist: true`, `forbidNonWhitelisted: true` e `transform: true`.
- Todos os parâmetros de rota UUID devem usar `ParseUUIDPipe`.
- Listagens devem usar `PaginationQueryDto` e retornar `PaginatedResult<T>`.
- Erros de domínio devem usar mensagens traduzidas via `I18nService` e `@I18nLang() lang: string`.
- Pastas de tradução são minúsculas (`src/i18n/pt-br`, `en`, `es`) e `fallbackLanguage` é `'pt-br'`.
- `nest-cli.json` deve manter `assets` copiando `i18n/**/*` para `dist/`.
- Tags e `@ApiBearerAuth()` do Swagger devem ser em inglês (`auth`, `users`, `plans`, `games`, `matches`, `tournaments`, `health`).
- Regras de planos e limites têm **fonte única de verdade** em `PlansService` (não duplicar hardcoded em `UsersService`).
- Erros de banco (`23505`, `22P02`, `23503`) são tratados pelo `AllExceptionsFilter` global.

## 6. Testes e Verificação

- **Nunca execute testes E2E contra o banco de desenvolvimento ou produção.** Use `.env.test` apontando para um banco cujo nome contenha `test` (ex.: `api_jogos_test` na porta `5433` via `docker-compose.yml`).
- Novos services e guards devem vir acompanhados de testes unitários independentes de Postgres.
- Antes de concluir qualquer mudança, siga a skill [api-quality-gate](./.agents/skills/api-quality-gate/SKILL.md) e execute:
  - `npm run lint:check`
  - `npm run build`
  - `npm run test -- --coverage`
