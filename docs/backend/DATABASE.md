# Banco de Dados e Migrações (PostgreSQL + TypeORM)

## 1. Configuração e Isolamento

- **Engine:** PostgreSQL 16 (`docker-compose.yml`).
- **ORM:** TypeORM `0.3.31` com **`synchronize: false`** em todos os ambientes.
- **Variáveis:** `DATABASE_URL`, `DATABASE_SSL` (`true`/`false`), `DATABASE_MIGRATIONS_RUN` (`false` recomendado em produção).
- **Ambientes isolados no `docker-compose.yml`:**
  - `postgres` (dev): porta `5432`, banco `api_jogos_dev`, volume persistente `pg_dev_data`.
  - `postgres_test` (E2E): porta `5433`, banco `api_jogos_test`, `tmpfs` em memória.

## 2. Ordem Cronológica das 9 Migrações (`src/migrations/`)

| # | Timestamp | Migração | Ação |
|---|---|---|---|
| 1 | `1765225200000` | `CreateUsersTable` | Extensão `uuid-ossp`, enums de usuário, tabela `users` e índices |
| 2 | `1765225300000` | `AddDiscordToProviderEnum` | `ALTER TYPE users_provider_enum ADD VALUE IF NOT EXISTS 'discord'` fora de transação |
| 3 | `1765327845719` | `CreatePlansTable` | Tabela `plans` + seed de `free`, `basic`, `pro`, `enterprise` |
| 4 | `1765328472150` | `UpdateUserPlanEnum` | Adiciona `basic`, `pro`, `enterprise` fora de transação e migra `premium -> pro` |
| 5 | `1765555094496` | `CreateMatchesAndTeamsTables` | `matches`, `teams`, tabelas de junção `match_players` e `team_players` com PK composta e índices |
| 6 | `1765600000000` | `CreateGamesTableAndLinkMatches` | Tabela `games`, seed de 5 modalidades padrão e FK `matches.gameId -> games.id` |
| 7 | `1765600100000` | `AddMatchScoringColumns` | `teams.score`, `matches.winnerTeamId`, `matches.isDraw`, `matches.finishedAt` |
| 8 | `1765600200000` | `CreateTournamentsTables` | `tournaments`, `tournament_participants`, `tournament_matches` + FKs, unique e índices |
| 9 | `1765600300000` | `CreateUserLibraryTable` | Enum `library_status_enum`, tabela `user_games`, `UNIQUE(userId, gameId)` e índices compostos |

## 3. Transações e Otimização de Consultas

- **Transações atômicas (`dataSource.transaction`):** obrigatórias em `createTeamsManual`, `createTeamsRandom`, `recordResult`, `tournaments.start` e `tournaments.recordMatchResult`.
- **Escritas em lote:** uso de `manager.save(Entity, array)` eliminando loops N+1 de `INSERT`/`UPDATE`.
- **Prevenção de produto cartesiano:** `relationLoadStrategy: 'query'` em `MatchesService.findAll/findOne` e `TournamentsService.findOne`.

## 4. Estratégia de Seeding e Backup

- **Seeding:** seeds essenciais (`plans` e 5 jogos base em `games`) rodam de forma idempotente (`ON CONFLICT DO NOTHING`) nas próprias migrações.
- **Backup em produção:** utilize `pg_dump --format=custom` agendado (ou snapshots automatizados do provedor gerenciado como Neon/RDS/Supabase), com teste periódico de restauração em ambiente isolado e retenção mínima de 7–30 dias.
