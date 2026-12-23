---
name: api-quality-gate
description: >-
  Use this skill before completing any code change, refactor, or bug fix in
  api_gerenciador_de_jogos to verify security, cache correctness, i18n, build,
  lint, and tests.
---

# API Quality Gate

Execute este checklist antes de concluir qualquer entrega no repositório.

## 1. Segurança
- [ ] Nenhum `console.log` ou log expondo senha, hash, JWT ou segredo OAuth.
- [ ] Nenhuma query raw `SELECT u.*` ou exposição de `password` na resposta HTTP.
- [ ] Rotas administrativas protegidas com `@UseGuards(JwtAuthGuard, RolesGuard)` + `@Roles(UserRole.ADMIN)`.
- [ ] Endpoints de auto-edição usam DTO restrito (sem `role`, `plan`, `emailVerified`, `isActive`).
- [ ] Operações mutáveis em recursos de usuários checam ownership (`ownerId === user.id || admin`).
- [ ] Parâmetros UUID usam `ParseUUIDPipe`.
- [ ] Nenhum token JWT em URL/query string.

## 2. Cache e Persistência
- [ ] TTLs definidos em **milissegundos** via `src/common/constants/cache.constants.ts`.
- [ ] Nenhum `@CacheTTL` sem interceptor nem `CacheInterceptor` padrão em rotas por usuário.
- [ ] Nenhuma mutação direta em objeto retornado do cache antes de `save()`.
- [ ] Todo `save()`/`remove()` é aguardado com `await` **antes** da invalidação do cache.
- [ ] Chaves cruzadas entre módulos invalidadas (ex.: `UsersService.changePlan` limpa `user-plan:*` e `user-upgrade-options:*`).
- [ ] Operações multi-tabela usam `dataSource.transaction(...)`.

## 3. i18n e Documentação
- [ ] Novas chaves de erro existem em `src/i18n/pt-br/`, `src/i18n/en/` e `src/i18n/es/`.
- [ ] Swagger (`@ApiTags`, `@ApiBearerAuth`, `@ApiOperation`, `@ApiResponse`) condiz com a implementação real.
- [ ] Nenhum arquivo de cobertura (`test/coverage/`) ou `.env` real staged no Git.

## 4. Verificação Automatizada
Execute na raiz do projeto:

1. `npm run lint:check` (deve sair com código `0`)
2. `npm run build` (deve sair com código `0` e gerar `dist/i18n/pt-br/auth.json`, `en/auth.json` e `es/auth.json`)
3. `npm run test -- --coverage` (todos os testes unitários devem passar)
4. Se houver PostgreSQL de teste (`api_jogos_test`) ativo: `npm run test:e2e`
5. Confira `git status` para garantir árvore limpa de artefatos temporários.
