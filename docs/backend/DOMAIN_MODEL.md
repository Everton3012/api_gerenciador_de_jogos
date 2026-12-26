# Modelo de Dados Gamer e Integrações Externas

## 1. Separação Fundamental: Catálogo Global vs Dados Pessoais

O modelo separa estritamente:
- **Catálogo Global (`games`, `plans`):** dados compartilhados entre todos os usuários (modalidades, regras, faixas de jogadores/equipes, planos SaaS).
- **Dados Pessoais do Usuário (`user_games` / `/library`):** status na biblioteca (`wishlist`, `backlog`, `playing`, `completed`, `dropped`), nota pessoal (`1..5`), tempo de jogo (`playtimeMinutes`), progresso (`0..100`), favorito e anotações — isolados por `userId`.
- **Competições (`matches`, `teams`, `tournaments`, `tournament_participants`, `tournament_matches`):** eventos jogados sobre o catálogo `games`, com controle de ownership (`createdById`) e limites SaaS.

## 2. Diagrama Entidade-Relacionamento

```mermaid
erDiagram
  users ||--o{ games : "creates (nullable)"
  users ||--o{ user_games : "owns"
  games ||--o{ user_games : "catalog item"
  users ||--o{ matches : "creates"
  games ||--o{ matches : "rules for"
  matches ||--o{ teams : "has"
  matches }o--o{ users : "match_players"
  teams }o--o{ users : "team_players"
  users ||--o{ tournaments : "creates"
  games ||--o{ tournaments : "game of"
  tournaments ||--o{ tournament_participants : "has"
  users ||--o{ tournament_participants : "optional link"
  tournaments ||--o{ tournament_matches : "schedules"
```

## 3. Resumo das Entidades e Regras de Integridade

| Entidade (`tabela`) | Chave / Unicidade | Relações e `onDelete` | Índices Principais |
|---|---|---|---|
| `User` (`users`) | PK `uuid`, UNIQUE `email` | — | `(provider, providerId)`, `isActive`, `plan` |
| `Plan` (`plans`) | PK `varchar(20)` (`free`..`enterprise`) | — | PK |
| `Game` (`games`) | PK `uuid`, UNIQUE `slug` | `createdById -> users` (`SET NULL`) | `category`, `isActive`, `createdById` |
| `UserGame` (`user_games`) | PK `uuid`, UNIQUE `(userId, gameId)` | `userId -> users` (`CASCADE`), `gameId -> games` (`RESTRICT`) | `(userId, status)`, `(userId, isFavorite)`, `gameId` |
| `Match` (`matches`) | PK `uuid` | `gameId -> games` (`RESTRICT`), `createdById -> users` (`CASCADE`), `winnerTeamId -> teams` (`SET NULL`) | `gameId`, `createdById`, `status` |
| `Team` (`teams`) | PK `uuid` | `matchId -> matches` (`CASCADE`) | `matchId` |
| `Tournament` (`tournaments`) | PK `uuid` | `gameId -> games` (`RESTRICT`), `createdById -> users` (`CASCADE`) | `gameId`, `status`, `createdById` |
| `TournamentParticipant` (`tournament_participants`) | PK `uuid`, UNIQUE `(tournamentId, name)` | `tournamentId -> tournaments` (`CASCADE`), `userId -> users` (`SET NULL`) | `tournamentId` |
| `TournamentMatch` (`tournament_matches`) | PK `uuid` | `tournamentId` (`CASCADE`), `participantA/B/winner` (`SET NULL`) | `tournamentId`, `(tournamentId, round)` |

## 4. Pesquisa Oficial de Viabilidade — Integrações Externas Gamer (Fase 5)

| Plataforma | API Oficial Pública? | Autenticação | Limites / Licença | Dados Disponíveis | Decisão para o Projeto |
|---|---|---|---|---|---|
| **RAWG** (`api.rawg.io/api`) | Sim | API Key (`?key=...`) | Grátis até 100k MAU / 500k page views/mês; **exige atribuição com link** | 500k+ jogos, capas, plataformas, gêneros, notas | **Viável** como enriquecimento opcional do catálogo global (`games`) com cache de 24h |
| **IGDB** (`api.igdb.com/v4`) | Sim (Twitch) | Twitch OAuth2 Client Credentials (`Client-ID` + Bearer) | **4 req/s**, 8 concorrentes (`429`); grátis **apenas uso não comercial** (comercial exige contrato `partner@igdb.com`) | Metadados ricos via Apicalypse | **Viável sob licença** (não comercial ou acordo comercial) com rate limiter e cache |
| **Steam Web API** (`IPlayerService/GetOwnedGames/v1`) | Sim (perfis públicos) | `STEAM_API_KEY` + 64-bit `steamid` | ~100k req/dia, 1 `steamid` por chamada; **perfil/jogo privado retorna HTTP 200 `{}`** | Jogos possuídos e tempo de jogo **somente se públicos** | **Viável com opt-in** + checagem de `communityvisibilitystate === 3` em `GetPlayerSummaries` |
| **GOG** | Não para biblioteca de terceiros | GOG Galaxy SDK (publishers) | Sem API REST pública oficial de biblioteca do consumidor | Apenas endpoints reversos não oficiais | **Não implementar** (evitar APIs não oficiais) |
| **Epic Games** | Não para biblioteca pessoal | Portal / EOS (publishers) | Sem endpoint oficial para listar jogos comprados por usuário | Apenas serviços de jogos publicados | **Não implementar** |
| **Xbox** | Restrita (Partner / GDK) | Microsoft Entra ID / aprovação de parceiro | Exige aprovação formal no programa Xbox/GDK | Perfis/conquistas sob credencial aprovada | **Não implementar no MVP** |
| **PlayStation (PSN)** | Fechada (NDA / Partner) | Portal PlayStation Partner | Sem API pública; wrappers comunitários exigem cookie `npsso` (não autorizado) | Inacessível oficialmente sem acordo Sony | **Proibido** usar `npsso`/scraping |

**Estratégia recomendada para futuras integrações (`RAWG` / `Steam`):**
- Isolar em `src/integrations/` como providers opcionais ativados via env (`RAWG_API_KEY`, `STEAM_API_KEY`), nunca quebrando o boot sem credenciais.
- Sempre usar `AbortSignal.timeout(5000)`, cache longo no `CACHE_MANAGER`, degradação graciosa em caso de `429`/`5xx` e nunca enviar chaves externas ao frontend Nuxt.
