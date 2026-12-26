---
name: nestjs-testing-suite
description: >-
  Use this skill when writing or running Jest unit tests, security tests, or
  Supertest E2E tests in api_gerenciador_de_jogos (NestJS 12 ESM + Node 24.9+).
---

# NestJS Testing Suite (Unit, Security & E2E)

Padrões para manter cobertura confiável em NestJS 12 + Jest 30 + Supertest.

## Critérios de Ativação
- Criar testes unitários (`src/**/*.spec.ts`), testes de segurança ou testes E2E (`test/**/*.e2e-spec.ts`).
- Depurar execução do Jest com pacotes ESM do NestJS 12.

## Procedimento Operacional
1. **Execução com NestJS 12 ESM:** use sempre os scripts npm (`npm run test`, `npm run test:cov`, `npm run test:e2e`), que executam `node --experimental-vm-modules ./node_modules/jest/bin/jest.js` (requer Node `>= 24.9.0`).
2. **Testes unitários independentes de Postgres:**
   - Mocke `Repository`, `DataSource.transaction`, `CACHE_MANAGER`, `I18nService` e services colaboradores.
   - Cubra caminho feliz, erros de domínio (`400`, `403`, `404`, `409`), isolamento de ownership e invalidação de cache.
3. **Testes de segurança (`src/common/security.spec.ts`):**
   - Valide rejeição de mass assignment via `ValidationPipe` (`forbidNonWhitelisted: true`).
   - Valide RBAC (`RolesGuard`) e isolamento entre usuários (`LibraryService`, `MatchesService`).
4. **Testes E2E isolados:**
   - Use `test/helpers/test-app.helper.ts`, que bloqueia limpeza destrutiva fora de banco com `test` no nome ou `NODE_ENV=test`.
   - Suba o Postgres de teste na porta `5433` (`docker compose up -d postgres_test`) com `.env.test`.

## Exemplo Prático
```powershell
npm run test -- --coverage
```

## Critérios de Validação
- `npm run test -- --coverage` sai com código `0` e zero suítes ignoradas ou quebradas.
- Zero `setTimeout` arbitrário ou `expect(true).toBe(true)` em testes.
