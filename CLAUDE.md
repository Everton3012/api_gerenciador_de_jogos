# CLAUDE.md

Instruções rápidas para Claude Code neste repositório.

A fonte canônica de arquitetura, regras de segurança, banco de dados, cache e convenções está em [AGENTS.md](./AGENTS.md). Leia-o antes de fazer alterações estruturais.

## Comandos Principais

```bash
npm install
npm run start:dev
npm run build
npm run lint:check
npm run test -- --coverage
npm run test:e2e
npm run migration:run
npm run migration:revert
npm run migration:show
```

## Armadilhas Conhecidas

- **`cache-manager` v7 usa TTL em milissegundos** (não segundos). Sempre importe `CACHE_KEYS` e `CACHE_TTL_MS` de `src/common/constants/cache.constants.ts`.
- **Nunca use `CacheInterceptor` padrão** em rotas autenticadas por usuário.
- **Nunca retorne `SELECT u.*` raw** da tabela `users` (vaza hash `password`).
- **i18n case-sensitive em Linux:** pastas são minúsculas (`pt-br`, `en`, `es`) e `nest-cli.json` copia `i18n/**/*` para `dist/`.
- **OAuth2 é opcional:** strategies só são registradas quando `*_CLIENT_ID`, `*_CLIENT_SECRET` e `*_CALLBACK_URL` estão preenchidos.
- **Testes E2E exigem banco isolado** (`api_jogos_test` / porta `5433`). Nunca rode contra o banco de dev.
- **Skills de apoio:** `.agents/skills/typeorm-migrations/SKILL.md` e `.agents/skills/api-quality-gate/SKILL.md`.
