---
name: gaming-domain-library
description: >-
  Use this skill when evolving gaming domain entities and rules: global games
  catalog, personal user library (backlog/wishlist/playing/completed/ratings/
  playtime), matches scoring, tournaments, or player statistics.
---

# Gaming Domain Architecture (Catalog vs Personal Library)

Regras de modelagem de domínio para separar catálogo global de jogos dos dados pessoais de cada usuário e das competições.

## Critérios de Ativação
- Alterar ou expandir `games`, `library`, `matches`, `tournaments` ou `statistics`.
- Modelar novas entidades gamer (coleções, conquistas, sessões de jogo).

## Procedimento Operacional
1. **Separação obrigatória entre catálogo global e dado pessoal:**
   - **Global (`games`):** metadados compartilhados da modalidade/jogo (`name`, `slug`, `category`, `scoringType`, `min/maxPlayers`, `min/maxTeams`, `allowDraw`, `rules` JSONB).
   - **Pessoal (`user_games` / `/library`):** vínculo exclusivo `(userId, gameId)` com `status` (`wishlist | backlog | playing | completed | dropped`), `platform`, `personalRating` (1..5), `playtimeMinutes`, `progressPercent` (0..100), `isFavorite`, `notes`, `startedAt`, `completedAt`.
   - Nunca armazene dados pessoais do usuário diretamente na tabela `games`.
2. **Privacidade e isolamento:** toda operação em `/library` e `/statistics/me` filtra estritamente por `userId = currentUser.id`.
3. **Coerência de regras competitivas:**
   - `matches` valida `players.length` e `teamCount` contra `games` e respeita `game.allowDraw` em `POST /matches/:id/result`.
   - `tournaments` respeita `maxTournamentsPerMonth`, `knockoutMode` do plano e gera rodadas `league` (round-robin) ou `knockout` (bye + avanço automático).
4. **Monetização SaaS conectada ao domínio:** todas as feature flags de `plans` devem ter uso real (`maxMatchesPerMonth`, `maxTournamentsPerMonth`, `knockoutMode`, `advancedStats`).

## Exemplo Prático
- Ao mudar um item em `PATCH /library/:id` para `status: 'completed'`, preencha automaticamente `completedAt` e `progressPercent = 100` caso não enviados.

## Critérios de Validação
- Restrição `UNIQUE ("userId", "gameId")` garantida no banco e no service (`409 Conflict`).
- Testes unitários cobrem isolamento entre usuários e regras de status/progresso.
