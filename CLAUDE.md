# CLAUDE.md

Instruções rápidas para Claude Code neste repositório (**Backend NestJS 12** para o frontend **Nuxt**).

A fonte canônica de regras e arquitetura está em [AGENTS.md](./AGENTS.md) e o resumo operacional atual em [docs/backend/HANDOFF.md](./docs/backend/HANDOFF.md).

## Comandos Principais

```bash
npm install
npm run start:dev
npm run typecheck
npm run lint:check
npm run build
npm run test -- --coverage
npm run contracts:generate
npm run test:e2e
npm run migration:run
npm run migration:revert
npm run migration:show
```

## Armadilhas Conhecidas

- **NestJS 12 é ESM:** Node `>= 24.9.0` obrigatório; use os scripts `npm run test*` (já incluem `--experimental-vm-modules`).
- **`cache-manager` v7 usa TTL em milissegundos:** centralizado em `src/common/constants/cache.constants.ts`.
- **Nunca use `CacheInterceptor` padrão** em rotas autenticadas por usuário nem `SELECT u.*` em `users`.
- **Separação catálogo vs biblioteca pessoal:** `games` é global; `library` (`user_games`) é estritamente isolada por `userId`.
- **Contratos Nuxt:** após alterar DTOs/controllers, rode `npm run contracts:generate` para sincronizar `docs/openapi.json` e `docs/contracts/api.types.d.ts`.
- **Skills de apoio:** 14 skills operacionais em `.agents/skills/`.
