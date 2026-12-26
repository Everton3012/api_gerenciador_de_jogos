---
name: nestjs-module-generator
description: >-
  Use this skill when scaffolding a new domain module in api_gerenciador_de_jogos
  with entity, TypeORM migration, DTOs, service, controller, Swagger, i18n,
  cache constants, and unit/E2E tests.
---

# NestJS Domain Module Generator

Receita padronizada para adicionar um novo módulo de domínio respeitando todas as convenções deste repositório.

## Critérios de Ativação
- Criar um novo módulo funcional em `src/<dominio>/`.

## Procedimento Operacional
1. **Estrutura de diretórios:**
   - `src/<dominio>/enums/` (se houver enums)
   - `src/<dominio>/entities/<entidade>.entity.ts`
   - `src/<dominio>/dto/` (`create-*.dto.ts`, `update-*.dto.ts`, `filter-*-query.dto.ts`)
   - `src/<dominio>/<dominio>.service.ts` + `<dominio>.service.spec.ts`
   - `src/<dominio>/<dominio>.controller.ts`
   - `src/<dominio>/<dominio>.module.ts`
2. **Banco e Migração:** siga a skill `typeorm-migrations` — crie migração com timestamp posterior à última em `src/migrations/`, FKs com `onDelete` explícito, constraints de unicidade e índices nas colunas de filtro.
3. **Cache e i18n:**
   - Adicione chaves e TTLs em **milissegundos** em `src/common/constants/cache.constants.ts`.
   - Crie `src/i18n/{pt-br,en,es}/<dominio>.json` com todas as mensagens de erro nos 3 idiomas.
4. **Registro e Swagger:**
   - Registre o módulo em `src/app.module.ts`.
   - Adicione `.addTag('<dominio>', '...')` em `src/config/swagger.config.ts`.
   - Atualize `scripts/generate-openapi.ts` (se necessário) e regenere `docs/openapi.json` + `docs/contracts/api.types.d.ts`.
5. **Testes e Docs:** crie `*.service.spec.ts` (independente de Postgres) e `test/<dominio>.e2e-spec.ts`, e atualize `AGENTS.md` e `docs/backend/`.

## Critérios de Validação
- `npm run lint:check`, `npm run typecheck`, `npm run build`, `npm run test -- --coverage` e `npm run contracts:generate` passam com exit code `0`.
