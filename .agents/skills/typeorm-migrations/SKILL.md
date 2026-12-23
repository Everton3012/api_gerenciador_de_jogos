---
name: typeorm-migrations
description: >-
  Use this skill when creating, modifying, ordering, or reviewing TypeORM
  database migrations for PostgreSQL in api_gerenciador_de_jogos.
---

# TypeORM Migrations (PostgreSQL)

Checklist e procedimento seguro para evoluir o schema do banco sem quebrar bancos limpos ou produção.

## Regras Obrigatórias

1. **Nunca habilite `synchronize: true`.**
2. **Ordem cronológica de timestamps:** toda nova migração deve ter timestamp maior que a última em `src/migrations/` e executar somente após suas dependências existirem.
3. **Extensões PostgreSQL:** a criação inicial exige `CREATE EXTENSION IF NOT EXISTS "uuid-ossp";` antes de usar `uuid_generate_v4()`.
4. **Chaves primárias e índices:**
   - Tabelas de junção N:N devem declarar PK composta (`isPrimary: true` nas duas colunas FK).
   - Adicione índices nas colunas de FK e nas colunas frequentemente filtradas (`status`, `createdById`, `matchId`).
   - Evite criar `@Index()` duplicado em colunas já marcadas com `unique: true`.
5. **`ALTER TYPE ... ADD VALUE` no PostgreSQL:**
   - Não pode rodar dentro de uma transação ativa.
   - Proteja com `if (queryRunner.isTransactionActive) { await queryRunner.commitTransaction(); }` antes do `ALTER TYPE`, e `await queryRunner.startTransaction();` depois (apenas se estava ativa antes).
6. **Reversibilidade:** implemente `down()` sempre que possível. Para enums do PostgreSQL (irreversíveis), documente explicitamente em comentário no `down()`.

## Fluxo de Trabalho

1. Crie ou gere a migração:
   - `npm run migration:create` (ou `npm run migration:generate`)
2. Revise o SQL/métodos `Table` gerados garantindo:
   - Tipos, defaults e constraints compatíveis com as entidades TypeORM.
   - Nenhuma perda destrutiva acidental de dados.
3. Compile antes de executar (pois `typeorm.config.ts` aponta para `dist/`):
   - `npm run build`
4. Verifique e aplique em um banco local/descartável:
   - `npm run migration:show`
   - `npm run migration:run`
   - `npm run migration:revert`
   - `npm run migration:run`
5. Rode `npm run lint:check` e os testes pertinentes.
