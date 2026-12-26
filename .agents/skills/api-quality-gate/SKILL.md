---
name: api-quality-gate
description: >-
  Use this skill before completing any code change, refactor, or bug fix in
  api_gerenciador_de_jogos to verify security, cache correctness, i18n, OpenAPI
  contracts, typecheck, build, lint, and tests.
---

# API Quality Gate

Execute este checklist completo antes de concluir qualquer entrega no repositório.

## Critérios de Ativação
- Antes de encerrar qualquer implementação, refatoração ou correção de bug.

## 1. Segurança (OWASP)
- [ ] Nenhum `console.log` ou log expondo senha, hash, JWT ou segredo OAuth.
- [ ] Nenhuma query raw `SELECT u.*` ou exposição de `password` na resposta HTTP.
- [ ] Rotas administrativas protegidas com `@UseGuards(JwtAuthGuard, RolesGuard)` + `@Roles(UserRole.ADMIN)`.
- [ ] Endpoints de auto-edição usam DTO restrito (sem `role`, `plan`, `emailVerified`, `isActive`).
- [ ] Operações em recursos de usuários validam ownership ou isolamento estrito por `userId`.
- [ ] Parâmetros UUID usam `ParseUUIDPipe`.
- [ ] Nenhum token JWT em URL/query string.

## 2. Cache, Persistência e Performance
- [ ] TTLs em **milissegundos** centralizados em `src/common/constants/cache.constants.ts`.
- [ ] Nenhum `@CacheTTL` sem interceptor nem `CacheInterceptor` padrão em rotas por usuário.
- [ ] Nenhuma mutação direta em objeto retornado do cache antes de `save()`.
- [ ] Todo `save()`/`remove()`/`transaction()` é aguardado com `await` **antes** da invalidação do cache.
- [ ] Escritas em lote usam `manager.save(Entity, items)` em vez de `await` em loop.

## 3. i18n, Contratos OpenAPI e Documentação
- [ ] Novas chaves de erro existem em `src/i18n/pt-br/`, `src/i18n/en/` e `src/i18n/es/`.
- [ ] `docs/openapi.json` e `docs/contracts/api.types.d.ts` regenerados quando controllers/DTOs mudam.
- [ ] Nenhum arquivo de cobertura (`test/coverage/`) ou `.env` real staged no Git.

## 4. Verificação Automatizada (Obrigatória)
Execute na raiz do projeto:

1. `npm run lint:check` → código `0`
2. `npm run typecheck` → código `0`
3. `npm run build` → código `0` (e validar `dist/i18n/{pt-br,en,es}/*.json`)
4. `npm run test -- --coverage` → todas as suítes unitárias e de segurança passando
5. `npm run contracts:generate` → regenera e valida `docs/openapi.json` + `docs/contracts/api.types.d.ts`
6. Se houver PostgreSQL de teste (`api_jogos_test` / porta `5433`) ativo: `npm run test:e2e`
7. Confira `git status --short`.
