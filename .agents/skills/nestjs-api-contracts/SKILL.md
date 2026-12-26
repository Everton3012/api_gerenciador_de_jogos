---
name: nestjs-api-contracts
description: >-
  Use this skill when designing REST endpoints, DTOs, pagination, filtering,
  sorting, Swagger/OpenAPI annotations, or regenerating TypeScript contracts
  for the Nuxt frontend.
---

# REST API Contracts & OpenAPI for Nuxt

Padrão canônico de endpoints REST, DTOs e geração automatizada de contrato OpenAPI + tipos TypeScript.

## Critérios de Ativação
- Adicionar ou alterar rotas, DTOs, query params ou respostas HTTP.
- Sincronizar `docs/openapi.json` e `docs/contracts/api.types.d.ts` com o frontend Nuxt.

## Procedimento Operacional
1. **Validação de entrada:** todos os DTOs usam `class-validator` + `class-transformer` (`@Type(() => Number)` / `@Type(() => Boolean)` em query params). O `ValidationPipe` global aplica `whitelist: true`, `forbidNonWhitelisted: true` e `transform: true`.
2. **Paginação, filtros e ordenação:**
   - Estenda `PaginationQueryDto` (`page`, `limit` 1..100).
   - Retorne sempre `PaginatedResult<T>` via `buildPaginatedResult(data, total, page, limit)`.
   - Whitelist explícito de colunas permitidas em `sortBy` (nunca interpolar string do usuário direto em `ORDER BY`).
3. **Swagger completo:**
   - Todo controller declara `@ApiTags('<modulo>')` em inglês e `@ApiBearerAuth()` nas rotas protegidas.
   - Toda propriedade de DTO possui `@ApiProperty` ou `@ApiPropertyOptional` (incluindo `enum`, `example` e limites).
4. **Contrato verificável (Single Source of Truth):**
   - Após qualquer mudança em controller/DTO, rode:
     - `npm run openapi:export` (gera `docs/openapi.json` offline a partir dos metadados reais do NestJS)
     - `npm run contracts:generate` (gera `docs/contracts/api.types.d.ts` via `openapi-typescript`)
   - Nunca edite `docs/contracts/api.types.d.ts` manualmente.

## Exemplo Prático
```ts
const SORT_MAP: Record<GameSortBy, string> = {
  name: 'game.name',
  createdAt: 'game.createdAt',
  category: 'game.category',
  minPlayers: 'game.minPlayers',
};
qb.orderBy(SORT_MAP[sortBy], sortOrder);
```

## Critérios de Validação
- `npm run contracts:generate` executa com exit code `0` e produz `docs/openapi.json` e `docs/contracts/api.types.d.ts` válidos.
- Zero `sortBy` sem whitelist explícita.
