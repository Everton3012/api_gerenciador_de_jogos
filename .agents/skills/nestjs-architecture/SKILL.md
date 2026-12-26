---
name: nestjs-architecture
description: >-
  Use this skill when designing, refactoring, or reviewing NestJS 12 modules,
  controllers, services, providers, dependency injection boundaries, middleware,
  or lifecycle hooks in api_gerenciador_de_jogos.
---

# NestJS Architecture & Module Boundaries

Guia operacional para manter a arquitetura modular limpa, sem dependências circulares e com separação estrita de responsabilidades.

## Critérios de Ativação
- Criar ou refatorar módulos em `src/`.
- Avaliar acoplamento entre módulos (`auth`, `users`, `plans`, `games`, `matches`, `tournaments`, `library`, `statistics`).
- Revisar responsabilidades de controllers, services, guards, interceptors e middleware.

## Procedimento Operacional
1. **Respeite o DAG de dependências entre módulos:**
   - Infra: `ConfigModule` → `I18nConfigModule` / `DatabaseModule` / `CacheModule` / `ThrottlerModule`.
   - Núcleo: `UsersModule` e `GamesModule` (sem depender de `MatchesModule`/`TournamentsModule`).
   - Planos: `PlansModule` usa `TypeOrmModule.forFeature([Plan, User, Match, Tournament])` diretamente, evitando `forwardRef()`.
   - Domínio: `MatchesModule`, `TournamentsModule`, `LibraryModule` e `StatisticsModule` consomem `GamesModule`/`PlansModule`.
2. **Controllers enxutos:** controllers apenas extraem params/body/query/user/lang, aplicam guards/pipes (`ParseUUIDPipe`) e delegam ao service. Nenhuma query TypeORM ou regra de negócio complexa no controller.
3. **Services coesos:** cada service valida invariantes de domínio, ownership/permissões, executa persistência (em transação quando multi-tabela) e invalida cache pós-commit.
4. **Configuração validada na inicialização:** todas as variáveis de ambiente passam por `src/config/env.validation.ts` via `ConfigModule.forRoot({ validate })`.
5. **Logs e shutdown:** use `Logger` do NestJS (nunca `console.log`) e mantenha `app.enableShutdownHooks()` em `src/main.ts`.

## Exemplo Prático
```ts
// Correto: controller delega, valida UUID e injeta usuário e idioma
@Patch(':id')
@UseGuards(JwtAuthGuard)
update(
  @Param('id', ParseUUIDPipe) id: string,
  @Body() dto: UpdateLibraryItemDto,
  @CurrentUser() user: User,
  @I18nLang() lang: string,
) {
  return this.libraryService.update(id, dto, user, lang);
}
```

## Critérios de Validação
- Zero uso de `forwardRef()` desnecessário.
- Zero acesso direto a `Repository` ou `DataSource` dentro de controllers.
- `npm run build` e `npm run lint:check` passam com código `0`.
