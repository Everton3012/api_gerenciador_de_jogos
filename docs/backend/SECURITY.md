# Segurança da API (Auditoria OWASP API Top 10)

## 1. Controles Implementados

| Risco OWASP | Controle Implementado no Código |
|---|---|
| **API1 — BOLA (Broken Object Level Authorization)** | `LibraryService` filtra **todas** as queries por `{ id, userId: currentUser.id }`; `MatchesService` e `TournamentsService` validam `createdById === currentUser.id \|\| ADMIN`; `UsersController.findOne` restringe a próprio usuário ou `ADMIN`; jogos seedados do sistema (`createdById: null`) só podem ser alterados por `ADMIN`. |
| **API2 — Broken Authentication** | `bcrypt` (cost 10); access token curto (`15m`, `type: 'access'`) e refresh token (`30d`, `type: 'refresh'`, `jti`, segredo distinto `JWT_REFRESH_SECRET`) com rotação em `/auth/refresh` e revogação em `/auth/logout`; validação de `user.isActive === true` em login, refresh, JWT strategy e OAuth; vinculação OAuth por e-mail exige `emailVerified === true`. |
| **API3 — Broken Object Property Level Authorization (Mass Assignment / Vazamento)** | `ValidationPipe` global com `whitelist: true` e `forbidNonWhitelisted: true`; `PATCH /users/me` usa `UpdateProfileDto` restrito (`name`, `email`, `avatarUrl`); `User.password` tem `select: false` + `@Exclude()` + `ClassSerializerInterceptor` global; proibida query raw `SELECT u.*`. |
| **API4 — Unrestricted Resource Consumption** | `ThrottlerGuard` global (`100 req/60s`) + `@Throttle` reforçado (`10 req/60s` em `login`, `register`, `oauth/exchange`; `20 req/60s` em `refresh`); paginação obrigatória limitada a `limit <= 100`. |
| **API5 — BFLA (Broken Function Level Authorization)** | `@UseGuards(JwtAuthGuard, RolesGuard)` + `@Roles(UserRole.ADMIN)` em todas as rotas administrativas (`GET/POST /users`, `PATCH/DELETE /users/:id`, `PATCH /users/:id/plan`). |
| **API8 — Security Misconfiguration** | `helmet()` habilitado; CORS restrito por `CORS_ORIGIN`; validação de variáveis de ambiente no boot (`src/config/env.validation.ts`, exigindo segredos >= 32 chars e distintos em produção); `AllExceptionsFilter` oculta stack traces em produção; `X-Request-Id` sem logar headers/body sensíveis. |

## 2. Segurança no Fluxo OAuth2

- Estratégias OAuth2 (Google, Facebook, Discord via `passport-oauth2`) são **opcionais via env** (nunca quebram o boot sem credenciais e respondem `503` quando desabilitadas).
- Nenhum token JWT é trafegado na query string de redirect: o callback gera um código opaco de uso único (`UUID`, TTL `60s` no `CACHE_MANAGER`) trocado via `POST /auth/oauth/exchange`.

## 3. Validação Automatizada de Segurança

- [roles.guard.spec.ts](../../src/auth/guards/roles.guard.spec.ts): valida bloqueio RBAC (`403`) para usuários comuns e sem usuário.
- [auth.service.spec.ts](../../src/auth/auth.service.spec.ts): valida rejeição de conta desativada, separação access/refresh, revogação de refresh token no logout/rotação, bloqueio de vinculação OAuth sem `emailVerified` e uso único do código OAuth.
- [library.service.spec.ts](../../src/library/library.service.spec.ts): valida isolamento estrito por `userId` (Usuário B recebe `404` ao tentar ler/editar/excluir item do Usuário A).
- [security.spec.ts](../../src/common/security.spec.ts): valida bloqueio de mass assignment (`role`, `plan`, `isActive`) no `ValidationPipe` e propagação segura de `X-Request-Id`.
- [env.validation.spec.ts](../../src/config/env.validation.spec.ts): valida recusa de boot com segredos ausentes, curtos ou iguais em produção.
- [supabase-rls-hardening.spec.ts](../../src/database/supabase-rls-hardening.spec.ts): garante que todas as tabelas do schema `public` (entidades TypeORM, tabelas de junção e `migrations`) estão cobertas pela migração de RLS + revogação de privilégios.

## 4. Blindagem do PostgreSQL no Supabase (RLS + Data API)

Como o banco gerenciado roda no **Supabase PostgreSQL** enquanto toda a autenticação e autorização são controladas pela API NestJS (JWT + OAuth2 + RBAC), a migração `1765601300000-HardenPublicSchemaRlsAndSupabaseDataApi` aplica defesa em profundidade em duas camadas no schema `public`:

1. **Row Level Security (RLS) default-deny:** habilita `ENABLE ROW LEVEL SECURITY` em todas as 26 tabelas de `public` (23 entidades + `match_players` + `team_players` + `migrations`), **sem** políticas permissivas para `anon`/`authenticated` e **sem** `FORCE ROW LEVEL SECURITY` (preservando acesso integral da role dona das tabelas / `postgres` usada pelo backend NestJS).
2. **Revogação de privilégios Data API (PostgREST):** revoga `ALL` em tabelas e sequências de `PUBLIC`, `anon` e `authenticated` (quando essas roles existem no cluster) e executa `ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES / SEQUENCES / FUNCTIONS` para novas migrações.
3. **Hardening adicional no Supabase Dashboard (recomendado):** em **Integrations → Data API → Overview**, desative **Enable Data API** (ou desative **Automatically expose new tables** em *Settings*) caso nenhum cliente use `supabase-js` diretamente. No **Security Advisor**, o aviso informativo `rls_enabled_no_policy` é esperado e confirma bloqueio total via Data API.
