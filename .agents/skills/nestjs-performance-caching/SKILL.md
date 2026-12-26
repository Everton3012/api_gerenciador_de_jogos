---
name: nestjs-performance-caching
description: >-
  Use this skill when configuring cache TTLs, cache invalidation, query
  optimization, pagination, or evaluating whether Redis/queues are needed in
  api_gerenciador_de_jogos.
---

# NestJS Performance & Caching

Diretrizes para baixa latência, uso seguro de `@nestjs/cache-manager` v12 / `cache-manager` v7 e consultas eficientes sem over-engineering.

## Critérios de Ativação
- Adicionar, ler ou invalidar chaves de cache.
- Otimizar consultas com múltiplas relações ou agregações (`statistics`, `matches`, `tournaments`).
- Avaliar introdução de Redis ou filas (não adicionar sem justificativa de escala multi-instância).

## Procedimento Operacional
1. **TTL sempre em milissegundos:** importe todas as chaves e TTLs de `src/common/constants/cache.constants.ts`.
2. **Sem `CacheInterceptor` padrão em rotas autenticadas:** a chave padrão baseada em URL vaza dados entre usuários.
3. **Sem mutação in-place de cache:** carregue do repositório ou clone o objeto antes de `save()`.
4. **Invalidação pós-commit:** execute `await cacheManager.del(...)` somente **após** o `await save/remove/transaction` concluir. Lembre das chaves cruzadas (`UsersService.changePlan` limpa `USER_PLAN` e `USER_UPGRADE_OPTIONS`).
5. **Consultas e agregações:**
   - Use `relationLoadStrategy: 'query'` em buscas com múltiplas relações to-many.
   - Use `COUNT`/`GROUP BY` no PostgreSQL (em `statistics` e `plans`) em vez de carregar todas as linhas em memória.
   - Mantenha `limit` máximo de `100` em toda listagem paginada.
6. **Evolução futura para Redis:** o `CACHE_MANAGER` já abstrai o store; só troque para Redis quando rodar múltiplas réplicas horizontais em produção.

## Exemplo Prático
```ts
const [matches, total] = await this.matchesRepository.findAndCount({
  relations: MATCH_RELATIONS,
  relationLoadStrategy: 'query',
  order: { createdAt: 'DESC' },
  skip,
  take: limit,
});
```

## Critérios de Validação
- Nenhuma constante de TTL hardcoded fora de `cache.constants.ts`.
- Testes unitários verificam invalidação de cache somente após sucesso de escrita.
