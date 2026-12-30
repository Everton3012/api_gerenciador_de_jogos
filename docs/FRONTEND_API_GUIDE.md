# Guia de Integração Frontend — API Gerenciador de Jogos

Documentação prática para integração do frontend com a **API Gerenciador de Jogos** (NestJS 12 + PostgreSQL + TypeORM + Swagger).

---

## 1. Configuração Inicial

| Item | Valor padrão (dev) |
|---|---|
| Base URL | `http://localhost:3000` |
| Swagger (OpenAPI UI) | `http://localhost:3000/api` (`GET /api-json` / `docs/openapi.json` / `docs/contracts/api.types.d.ts`) |
| Healthcheck | `GET /health` |
| CORS | Liberado para `CORS_ORIGIN` (padrão inclui `localhost:3000`, `localhost:3001`, `localhost:5173`) com `credentials: true` |
| Rate Limit | `100` requisições por `60s` por IP (`429 Too Many Requests` se exceder) |

### Headers padrão

```http
Content-Type: application/json
Authorization: Bearer <access_token>
Accept-Language: pt-br
```

### Idioma das mensagens (i18n)

A API traduz mensagens de erro e feedback em **`pt-br`** (padrão), **`en`** e **`es`**, aceitando (por ordem de prioridade):
1. Query param: `?lang=en`
2. Header padrão: `Accept-Language: es`
3. Header customizado: `x-lang: pt-br`

---

## 2. Convenções Globais

### Validação estrita
Todos os endpoints rejeitam campos desconhecidos no body (`forbidNonWhitelisted: true`), retornando `400 Bad Request`. Envie apenas os campos documentados em cada payload.

### Paginação (`PaginatedResult<T>`)
Listagens (`GET /users`, `GET /games`, `GET /matches`, `GET /tournaments`) aceitam `?page=1&limit=20` (`limit` máximo: `100`) e retornam:

```json
{
  "data": [],
  "meta": {
    "total": 42,
    "page": 1,
    "limit": 20,
    "totalPages": 3
  }
}
```

### Formato padrão de erro

```json
{
  "statusCode": 400,
  "error": "Bad Request",
  "message": "Mensagem traduzida no idioma solicitado",
  "path": "/matches",
  "requestId": "9f1c2d3e-...",
  "timestamp": "2026-12-25T23:30:00.000Z"
}
```

| Status | Significado comum |
|---|---|
| `400` | Dados inválidos, UUID malformado, transição de status inválida, empate não permitido ou regra do jogo violada |
| `401` | Sem token, `access_token` expirado, `refresh_token` inválido/revogado ou conta desativada |
| `403` | Falta de permissão (RBAC `admin`), recurso de outro usuário (ownership) ou limite/feature do plano atingido |
| `404` | Recurso não encontrado |
| `409` | Conflito de unicidade (ex.: email já cadastrado, `slug` de jogo já em uso, participante duplicado) |
| `429` | Limite de requisições por minuto excedido |
| `503` | Provedor OAuth não configurado no ambiente ou banco indisponível (`/health`) |

---

## 3. Health

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `GET` | `/` | Público | `{ "name": "API Gerenciador de Jogos", "status": "ok", "docs": "/api" }` |
| `GET` | `/health` | Público | `{ "status": "ok", "database": "up", "timestamp": "...", "uptime": 123 }` |

---

## 4. Autenticação (`/auth`)

- **`access_token`**: TTL curto (`15m` por padrão).
- **`refresh_token`**: TTL longo (`30d` por padrão), com **rotação** a cada renovação e **revogação** no logout.

### Endpoints

| Método | Rota | Acesso | Status |
|---|---|---|---|
| `POST` | `/auth/register` | Público | `201` / `409` |
| `POST` | `/auth/login` | Público | `200` / `401` |
| `GET` | `/auth/me` | Autenticado | `200` / `401` |
| `POST` | `/auth/refresh` | Público (com refresh token) | `200` / `401` |
| `POST` | `/auth/logout` | Público (com refresh token) | `200` |
| `GET` | `/auth/google` | Opcional via env | `302` / `503` |
| `GET` | `/auth/facebook` | Opcional via env | `302` / `503` |
| `GET` | `/auth/discord` | Opcional via env | `302` / `503` |
| `POST` | `/auth/oauth/exchange` | Público (com one-time code) | `200` / `401` |

### `POST /auth/register`
```json
{
  "name": "João Silva",
  "email": "joao@example.com",
  "password": "SenhaSegura123!"
}
```
Resposta (`201`):
```json
{
  "access_token": "eyJ...",
  "refresh_token": "eyJ...",
  "user": {
    "id": "uuid",
    "name": "João Silva",
    "email": "joao@example.com",
    "provider": "local",
    "providerId": null,
    "avatarUrl": null,
    "emailVerified": false,
    "isActive": true,
    "role": "user",
    "plan": "free",
    "createdAt": "2026-12-25T23:30:00.000Z",
    "updatedAt": "2026-12-25T23:30:00.000Z"
  }
}
```

### `POST /auth/login`
```json
{
  "email": "joao@example.com",
  "password": "SenhaSegura123!"
}
```
Resposta (`200`): mesmo formato de `/auth/register`.

### `POST /auth/refresh` e `POST /auth/logout`
```json
{
  "refresh_token": "eyJ..."
}
```
- `/auth/refresh` retorna um novo par `{ access_token, refresh_token }` e **invalida o refresh token antigo**.
- `/auth/logout` revoga o refresh token e retorna `{ "message": "Logout realizado com sucesso" }`.

> **Importante no frontend (rotação de refresh token):** evite disparar várias chamadas simultâneas para `/auth/refresh` ao receber múltiplos `401` em paralelo. Use uma fila/promise única de refresh; caso contrário a segunda chamada usará o token já invalidado e deslogará o usuário.

### Fluxo OAuth2 (Google, Facebook, Discord) — One-Time Code
A API **não** envia tokens JWT na query string. O fluxo é:

1. O frontend redireciona o navegador para:
   - `GET http://localhost:3000/auth/google`
   - `GET http://localhost:3000/auth/facebook`
   - `GET http://localhost:3000/auth/discord`
2. Após autenticar no provedor, a API redireciona para o frontend (`FRONTEND_URL`):
   - Sucesso: `${FRONTEND_URL}/auth/callback?code=<one-time-code>`
   - Erro: `${FRONTEND_URL}/auth/error?message=<mensagem>`
3. Na página `/auth/callback`, o frontend lê `code` da URL e chama **imediatamente** (expira em **60s** e só funciona uma vez):
   ```http
   POST /auth/oauth/exchange
   Content-Type: application/json

   { "code": "<one-time-code>" }
   ```
4. Resposta (`200`): `{ access_token, refresh_token, user }`.

> Se um provedor OAuth não estiver configurado no `.env` do backend, a rota inicial responde `503 Service Unavailable`.

---

## 5. Usuários (`/users`)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `GET` | `/users/me` | Autenticado | Perfil do usuário logado |
| `PATCH` | `/users/me` | Autenticado | Atualiza apenas `name`, `email` (somente contas `local`) e `avatarUrl` |
| `POST` | `/users/me/change-password` | Autenticado | Troca a senha (somente contas `local`) |
| `GET` | `/users/:id` | Admin ou próprio usuário | Busca usuário por UUID |
| `GET` | `/users?page=1&limit=20` | Admin | Lista paginada de usuários ativos |
| `POST` | `/users` | Admin | Cria usuário (aceita `role`, `plan`, etc.) |
| `PATCH` | `/users/:id` | Admin | Atualiza usuário (aceita `role`, `plan`, `emailVerified`, `isActive`) |
| `PATCH` | `/users/:id/plan` | Admin | Altera o plano do usuário (`free`, `basic`, `pro`, `enterprise`) |
| `DELETE` | `/users/:id` | Admin | Soft delete (`204 No Content`) |

### `PATCH /users/me`
> **Não envie** `role`, `plan`, `emailVerified` ou `isActive` neste endpoint — a API retorna `400 Bad Request`.
```json
{
  "name": "João Atualizado",
  "avatarUrl": "https://cdn.exemplo.com/avatar.png"
}
```

### `POST /users/me/change-password`
```json
{
  "oldPassword": "SenhaSegura123!",
  "newPassword": "NovaSenha456!"
}
```

### `PATCH /users/:id/plan` (Admin)
```json
{
  "plan": "pro"
}
```

---

## 6. Planos SaaS (`/plans`)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `GET` | `/plans` | Público | Lista todos os planos ativos ordenados por preço (`price` em centavos) |
| `GET` | `/plans/compare` | Público | Comparativo dos planos (inclui `recommended: true` no `pro`) |
| `GET` | `/plans/:id` | Público | Detalhes de um plano (`free`, `basic`, `pro`, `enterprise`) |
| `GET` | `/plans/my-plan` | Autenticado | Plano atual, limites, features e **uso real no mês UTC** |
| `GET` | `/plans/upgrade-options` | Autenticado | Lista planos superiores ao atual |

### `GET /plans/my-plan` (resposta `200`)
```json
{
  "plan": "Free",
  "price": 0,
  "features": {
    "maxMatchesPerMonth": 10,
    "maxTournamentsPerMonth": 1,
    "advancedStats": false,
    "knockoutMode": false,
    "teamManagement": false,
    "prioritySupport": false
  },
  "usage": {
    "matchesThisMonth": 3,
    "tournamentsThisMonth": 1
  }
}
```
> Valores `null` em `maxMatchesPerMonth` / `maxTournamentsPerMonth` significam **ilimitado**.

---

## 7. Jogos e Modalidades (`/games`)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `GET` | `/games` | Público | Lista paginada com filtros `category`, `scoringType`, `search`, `page`, `limit` |
| `GET` | `/games/:id` | Público | Detalhes de um jogo |
| `POST` | `/games` | Autenticado | Cadastra novo jogo/modalidade |
| `PATCH` | `/games/:id` | Criador ou Admin | Atualiza jogo (jogos padrão do sistema só podem ser editados por Admin) |
| `DELETE` | `/games/:id` | Criador ou Admin | Soft delete (`204 No Content`) |

### Jogos já seedados na migração
- **Futebol Society** (`sport` / `goals`, `6–20` jogadores, `2` equipes, empate permitido)
- **Valorant** (`esport` / `rounds`, `2–10` jogadores, `2` equipes, sem empate)
- **Xadrez** (`board` / `win_loss`, `2` jogadores, `2` equipes, empate permitido)
- **Truco** (`card` / `points`, `2–4` jogadores, `2` equipes, sem empate)
- **Basquete 3x3** (`sport` / `points`, `2–8` jogadores, `2` equipes, sem empate)

### `POST /games`
```json
{
  "name": "Beach Tennis",
  "slug": "beach-tennis",
  "description": "Partidas em duplas na areia",
  "category": "sport",
  "scoringType": "sets",
  "minPlayers": 2,
  "maxPlayers": 4,
  "minTeams": 2,
  "maxTeams": 2,
  "allowDraw": false,
  "rules": {
    "setsToWin": 2,
    "tieBreakAt": 6
  }
}
```
- `slug` é opcional (gerado automaticamente a partir de `name` se omitido).
- `category`: `sport` | `esport` | `board` | `card` | `other`.
- `scoringType`: `points` | `goals` | `rounds` | `sets` | `win_loss`.
- `rules` é um objeto JSON livre para metadados específicos da modalidade.

### Exemplo de busca com filtros
```http
GET /games?category=esport&scoringType=rounds&search=valorant&page=1&limit=10
```

---

## 8. Partidas e Equipes (`/matches`)

Todas as rotas exigem `Authorization: Bearer <access_token>`.

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `POST` | `/matches` | Autenticado | Cria partida validando regras do jogo e limite mensal do plano |
| `GET` | `/matches?page=1&limit=20` | Autenticado | Lista paginada de partidas |
| `GET` | `/matches/:id` | Autenticado | Detalhes (inclui `game`, `createdBy`, `players`, `teams`, `winnerTeam`) |
| `PATCH` | `/matches/:id` | Dono ou Admin | Atualiza `status` (respeita máquina de estados) |
| `DELETE` | `/matches/:id` | Dono ou Admin | Remove partida (`204 No Content`) |
| `POST` | `/matches/:id/teams` | Dono ou Admin | Formação manual de equipes (`teamFormationMode: "manual"`) |
| `POST` | `/matches/:id/teams/random` | Dono ou Admin | Sorteio balanceado round-robin (`teamFormationMode: "random"`) |
| `POST` | `/matches/:id/result` | Dono ou Admin | Registra placar final, define vencedor/empate e encerra a partida |

### Fluxo completo de uma partida

#### 1. Criar partida — `POST /matches`
```json
{
  "gameId": "<uuid-do-jogo>",
  "teamFormationMode": "manual",
  "teamCount": 2,
  "players": ["<uuid-u1>", "<uuid-u2>", "<uuid-u3>", "<uuid-u4>"]
}
```
Validações automáticas:
- `teamCount` entre `[game.minTeams, game.maxTeams]`
- `players.length` entre `[game.minPlayers, game.maxPlayers]` e `>= teamCount`
- Todos os `players` devem existir e estar ativos (`isActive: true`)
- Respeita `maxMatchesPerMonth` do plano do criador (retorna `403` se atingido)

Status inicial retornado: `waiting_teams`.

#### 2A. Formar equipes manualmente — `POST /matches/:id/teams`
```json
{
  "teams": [
    { "name": "Time A", "players": ["<uuid-u1>", "<uuid-u2>"] },
    { "name": "Time B", "players": ["<uuid-u3>", "<uuid-u4>"] }
  ]
}
```
Todos os jogadores da partida devem ser alocados uma única vez. Ao concluir, o status muda para `in_progress`.

#### 2B. Formar equipes aleatoriamente — `POST /matches/:id/teams/random`
```json
{
  "seed": "opcional-para-sorteio-reproduzivel"
}
```
(Pode enviar `{}` caso não queira `seed` fixa.) Distribui em **round-robin** (ex.: 5 jogadores em 3 times → `2, 2, 1`). Ao concluir, o status muda para `in_progress`.

#### 3. Registrar placar — `POST /matches/:id/result`
```json
{
  "scores": [
    { "teamId": "<uuid-team-a>", "score": 3 },
    { "teamId": "<uuid-team-b>", "score": 1 }
  ]
}
```
- Deve informar o placar de **todas** as equipes da partida, sem duplicidade.
- Se houver empate no 1º lugar e `game.allowDraw === false`, retorna `400`.
- Define `winnerTeamId` (ou `null` quando `isDraw: true`), `finishedAt` e altera `status` para `finished`.

### Máquina de estados (`MatchStatus`)
```text
pending        → waiting_teams | in_progress | finished
waiting_teams  → in_progress | finished
in_progress    → finished
finished       → (terminal)
```

---

## 9. Campeonatos (`/tournaments`)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `GET` | `/tournaments` | Público | Lista paginada (filtros: `gameId`, `format`, `status`, `page`, `limit`) |
| `GET` | `/tournaments/:id` | Público | Detalhes completos (`game`, `participants`, `matches`) |
| `GET` | `/tournaments/:id/standings` | Público | Tabela de classificação atualizada |
| `POST` | `/tournaments` | Autenticado | Cria campeonato (valida `maxTournamentsPerMonth` e `knockoutMode`) |
| `PATCH` | `/tournaments/:id` | Dono ou Admin | Atualiza metadados ou status |
| `DELETE` | `/tournaments/:id` | Dono ou Admin | Remove campeonato (`204 No Content`) |
| `POST` | `/tournaments/:id/participants` | Autenticado | Inscreve participante (dono/Admin pode informar `userId`/`seed`; usuário comum se auto-inscreve) |
| `DELETE` | `/tournaments/:id/participants/:participantId` | Dono ou Admin | Remove participante antes do início |
| `POST` | `/tournaments/:id/start` | Dono ou Admin | Inicia campeonato e gera confrontos |
| `POST` | `/tournaments/:id/matches/:matchId/result` | Dono ou Admin | Registra placar e retorna o `Tournament` completo atualizado |

### Fluxo completo de um campeonato

#### 1. Criar campeonato — `POST /tournaments`
```json
{
  "name": "Copa Society Verão 2027",
  "description": "Campeonato de pontos corridos",
  "gameId": "<uuid-do-jogo>",
  "format": "league",
  "maxParticipants": 16,
  "pointsForWin": 3,
  "pointsForDraw": 1,
  "pointsForLoss": 0,
  "startDate": "2027-01-10T18:00:00.000Z",
  "endDate": "2027-01-20T22:00:00.000Z"
}
```
> Para `format: "knockout"`, o plano do usuário precisa ter `features.knockoutMode === true` (disponível a partir de `basic`), senão retorna `403`.

#### 2. Inscrever participantes — `POST /tournaments/:id/participants`
```json
{
  "name": "Time Relâmpago",
  "userId": "<uuid-opcional-para-dono-ou-admin>",
  "seed": 1
}
```
Somente aceito enquanto `status === "registration_open"` e abaixo de `maxParticipants`.

#### 3. Iniciar — `POST /tournaments/:id/start`
Requer `status === "registration_open"` e pelo menos **2 participantes**.
- **`league`**: gera toda a tabela round-robin (método do círculo).
- **`knockout`**: ordena por `seed` (se houver), gera a Rodada 1 e cria **bye automático** caso o número de participantes seja ímpar (`participantBId: null`, `status: "finished"`, `winnerId: participantAId`).

#### 4. Registrar placar de confronto — `POST /tournaments/:id/matches/:matchId/result`
```json
{
  "scoreA": 2,
  "scoreB": 1
}
```
- Exige que o campeonato esteja com `status: "in_progress"` (`400` caso contrário) e retorna o objeto **`Tournament` completo** atualizado (com `matches` e `participants`).
- Em `knockout`: empates são proibidos (`400`). Quando todos os confrontos da rodada finalizam, a API **gera automaticamente a próxima rodada** — e quando resta 1 vencedor, encerra o campeonato (`status: "finished"`).
- Em `league`: empates respeitam `game.allowDraw`. Quando o último confronto finaliza, o campeonato passa para `status: "finished"`.
- **Patrocinadores:** `POST /tournaments` e `PATCH /tournaments/:id` aceitam `sponsors?: [{ name, logoUrl?, websiteUrl? }]` (até 5 itens; exige plano `pro` ou `enterprise`).

#### 5. Classificação — `GET /tournaments/:id/standings`
```json
[
  {
    "participantId": "uuid",
    "name": "Alpha",
    "played": 2,
    "wins": 2,
    "draws": 0,
    "losses": 0,
    "scoreFor": 5,
    "scoreAgainst": 1,
    "scoreDiff": 4,
    "points": 6
  }
]
```
Critério de desempate: `points` → `wins` → `scoreDiff` → `scoreFor` → `name`.

### Máquina de estados (`TournamentStatus`)
```text
draft              → registration_open | cancelled
registration_open  → in_progress | cancelled
in_progress        → finished | cancelled
finished           → (terminal)
cancelled          → (terminal)
```

---

## 10. Biblioteca Pessoal (`/library`) e Estatísticas (`/statistics`)

> Todos os endpoints abaixo exigem `Authorization: Bearer <access_token>` e isolam estritamente os dados por `userId` do usuário logado.

### Biblioteca Pessoal (`/library`)
| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/library` | Lista paginada com filtros `status` (`wishlist`, `backlog`, `playing`, `completed`, `dropped`), `isFavorite`, `platform`, `search`, `sortBy`, `sortOrder` |
| `POST` | `/library` | Adiciona um jogo de `/games` à biblioteca pessoal (`gameId`, `status?`, `platform?`, `personalRating?` 1..5, `playtimeMinutes?`, `progressPercent?` 0..100, `isFavorite?`, `notes?`) |
| `GET` | `/library/:id` | Detalhes do item na biblioteca pessoal |
| `PATCH` | `/library/:id` | Atualiza status, progresso, nota, tempo de jogo, favorito ou notas |
| `DELETE` | `/library/:id` | Remove o jogo da biblioteca pessoal (`204 No Content`) |

### Estatísticas (`/statistics`)
| Método | Rota | Descrição |
|---|---|---|
| `GET` | `/statistics/me` | Resumo geral: biblioteca (total, favoritos, tempo total, média de notas, contagem por status), partidas (criadas, participadas, finalizadas, vitórias, empates, derrotas, winRate), torneios e uso mensal do plano |
| `GET` | `/statistics/me/advanced` | Quebra detalhada por categoria e por jogo (**requer feature `advancedStats` — planos Pro/Enterprise**, retorna `403` nos demais) |

> Para tipos TypeScript sempre sincronizados com o backend no Nuxt, importe diretamente `docs/contracts/api.types.d.ts` (gerado via `npm run contracts:generate`) e consulte [docs/backend/NUXT_INTEGRATION.md](./backend/NUXT_INTEGRATION.md).

---

## 11. Tipos TypeScript (Prontos para o Frontend)

```ts
export type UserRole = 'user' | 'admin';
export type UserPlan = 'free' | 'basic' | 'pro' | 'enterprise';
export type UserProvider = 'local' | 'google' | 'facebook' | 'discord';

export type GameCategory = 'sport' | 'esport' | 'board' | 'card' | 'other';
export type ScoringType = 'points' | 'goals' | 'rounds' | 'sets' | 'win_loss';

export type MatchStatus =
  | 'pending'
  | 'waiting_teams'
  | 'in_progress'
  | 'finished';
export type TeamFormationMode = 'manual' | 'random';

export type TournamentFormat = 'league' | 'knockout';
export type TournamentStatus =
  | 'draft'
  | 'registration_open'
  | 'in_progress'
  | 'finished'
  | 'cancelled';
export type TournamentMatchStatus = 'pending' | 'finished';

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PaginatedResult<T> {
  data: T[];
  meta: PaginationMeta;
}

export interface ApiErrorResponse {
  statusCode: number;
  error: string;
  message: string | string[];
  path: string;
  timestamp: string;
}

export interface AuthResponse {
  access_token: string;
  refresh_token: string;
  user: User;
}

export interface User {
  id: string;
  name: string;
  email: string;
  provider: UserProvider;
  providerId: string | null;
  avatarUrl: string | null;
  emailVerified: boolean;
  isActive: boolean;
  role: UserRole;
  plan: UserPlan;
  createdAt: string;
  updatedAt: string;
}

export interface PlanFeatures {
  maxMatchesPerMonth: number | null;
  maxTournamentsPerMonth: number | null;
  advancedStats: boolean;
  knockoutMode: boolean;
  teamManagement: boolean;
  prioritySupport: boolean;
}

export interface MyPlanResponse {
  plan: string;
  price: number;
  features: PlanFeatures;
  usage: {
    matchesThisMonth: number;
    tournamentsThisMonth: number;
  };
}

export interface Game {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  category: GameCategory;
  scoringType: ScoringType;
  minPlayers: number;
  maxPlayers: number;
  minTeams: number;
  maxTeams: number;
  allowDraw: boolean;
  rules: Record<string, unknown> | null;
  isActive: boolean;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Team {
  id: string;
  name: string;
  score: number | null;
  players: User[];
  createdAt: string;
}

export interface Match {
  id: string;
  gameId: string;
  game: Game;
  status: MatchStatus;
  teamFormationMode: TeamFormationMode;
  teamCount: number;
  winnerTeamId: string | null;
  winnerTeam: Team | null;
  isDraw: boolean;
  finishedAt: string | null;
  createdById: string;
  createdBy: User;
  players: User[];
  teams: Team[];
  createdAt: string;
  updatedAt: string;
}

export interface TournamentParticipant {
  id: string;
  tournamentId: string;
  name: string;
  userId: string | null;
  seed: number | null;
  createdAt: string;
}

export interface TournamentMatch {
  id: string;
  tournamentId: string;
  round: number;
  matchOrder: number;
  participantAId: string | null;
  participantBId: string | null;
  scoreA: number | null;
  scoreB: number | null;
  winnerId: string | null;
  isDraw: boolean;
  status: TournamentMatchStatus;
  playedAt: string | null;
}

export interface Tournament {
  id: string;
  name: string;
  description: string | null;
  gameId: string;
  game: Game;
  format: TournamentFormat;
  status: TournamentStatus;
  maxParticipants: number;
  pointsForWin: number;
  pointsForDraw: number;
  pointsForLoss: number;
  startDate: string | null;
  endDate: string | null;
  createdById: string;
  participants: TournamentParticipant[];
  matches: TournamentMatch[];
  createdAt: string;
  updatedAt: string;
}

export interface StandingEntry {
  participantId: string;
  name: string;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  scoreFor: number;
  scoreAgainst: number;
  scoreDiff: number;
  points: number;
}
```

---

## 11. Dicas Rápidas de UX no Frontend

- **Feature gating:** carregue `GET /plans/my-plan` após o login para desabilitar visualmente a opção `knockout` quando `features.knockoutMode === false` e exibir o consumo mensal (`usage.matchesThisMonth / features.maxMatchesPerMonth`).
- **Formulário dinâmico de partida:** ao selecionar o jogo em `GET /games`, use `minPlayers`, `maxPlayers`, `minTeams`, `maxTeams` e `allowDraw` para validar o formulário antes do submit.
- **Confrontos com `participantBId === null`:** em campeonatos `knockout` com número ímpar de inscritos, isso representa um **bye automático** (exiba como *"Avança direto (BYE)"* na chave).
- **Anúncios (`adFree`):** consulte `GET /ads/config` (ou `showAds` em `GET /plans/my-plan`). Usuários no plano `free` recebem `showAds: true`; assinantes `basic`/`pro`/`enterprise` recebem `showAds: false` (`adFree: true`) e não devem renderizar AdSense nem banners diretos (`GET /ads/serve`).
- **Pagamentos/upgrade (Mercado Pago):** use `POST /billing/checkout` (`{ planId: 'basic' | 'pro' }`). Em desenvolvimento/sandbox (`BILLING_SANDBOX_MODE=true`), confirme o pagamento via `POST /billing/sandbox/confirm/:subscriptionId` para promover o usuário e remover anúncios imediatamente. Consulte `GET /billing/subscription` e cancele via `POST /billing/subscription/cancel`.
- **Recuperação de senha:** `POST /auth/forgot-password` ainda não está implementado no backend (depende de provedor SMTP/Resend).
