---
name: nestjs-database-typeorm
description: >-
  Use this skill when modeling TypeORM entities, relationships, indexes,
  transactions, QueryBuilder filters, or optimizing PostgreSQL queries in
  api_gerenciador_de_jogos.
---

# TypeORM & PostgreSQL Engineering

Regras práticas para modelagem relacional, integridade de dados e consultas eficientes com TypeORM 0.3 + PostgreSQL.

## Critérios de Ativação
- Criar ou alterar entidades `*.entity.ts`.
- Escrever queries com `Repository`, `QueryBuilder` ou `DataSource.transaction`.
- Investigar consultas lentas, N+1 ou explosão cartesiana em joins.

## Procedimento Operacional
1. **ORM único:** utilize exclusivamente TypeORM 0.3 + `pg` (não adicionar Prisma/Drizzle).
2. **Integridade referencial:**
   - Defina `onDelete` explícito em toda FK (`RESTRICT` para referências de catálogo como `gameId`, `CASCADE` para filhos dependentes, `SET NULL` para referências opcionais).
   - Garanta unicidade no banco com `@Unique(...)` / `TableUnique` (ex.: `("userId", "gameId")` em `user_games`, `("tournamentId", "name")` em `tournament_participants`).
3. **Evite N+1 e explosão cartesiana:**
   - Para persistir múltiplos registros em transação, use batch `await manager.save(Entity, items)` em vez de `await manager.save` dentro de `for`.
   - Em consultas com múltiplas relações `OneToMany`/`ManyToMany` (ex.: `matches` com `players` e `teams`), use `relationLoadStrategy: 'query'` para evitar produto cartesiano no PostgreSQL.
   - Nunca use `eager: true` em relações de coleções.
4. **Projeção segura:** nunca execute `SELECT u.*` em `users` (vaza `password`); use repositórios/QueryBuilder padrão que respeitam `select: false` e `@Exclude()`.
5. **Seeding idempotente:** seeds em migrações devem usar `ON CONFLICT (...) DO NOTHING`.

## Exemplo Prático
```ts
const savedTeams = await manager.save(Team, teamsToCreate);
```

## Critérios de Validação
- Toda nova coluna/índice/FK possui migração correspondente (ver skill `typeorm-migrations`).
- Zero loops com `await manager.save(...)` sequencial para lotes homogêneos.
- `npm run test` valida transações e integridade via mocks de `EntityManager`.
