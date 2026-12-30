# Handoff e Status de Lançamento — API Gerenciador de Jogos

Este documento resume o estado completo do backend NestJS 12 após a execução da **Fase 0 (MVP)**, **Fase 1 (`ads` + `adFree` + Patrocinadores)** e **Fase 2 (`billing` com Mercado Pago em modo sandbox/produção)**.

---

## 1. Ecossistema de Skills (`.agents/skills/`)

- **Instaladas do Marketplace:** `0` (nenhuma skill específica de NestJS/TypeORM/OpenAPI/Nuxt disponível no catálogo).
- **Skills operacionais no repositório:** `14` (`12` criadas + `2` mantidas/atualizadas):
  - Arquitetura & Banco: `nestjs-architecture`, `nestjs-database-typeorm`, `typeorm-migrations`
  - Contratos & Nuxt: `nestjs-api-contracts`, `nestjs-nuxt-integration`
  - Segurança & Performance: `nestjs-security-owasp`, `nestjs-performance-caching`
  - Domínio Gamer: `gaming-domain-library`, `gaming-external-integrations`
  - Testes, DevOps & Continuidade: `nestjs-testing-suite`, `nestjs-devops-production`, `nestjs-context-recovery`, `nestjs-module-generator`, `api-quality-gate`

---

## 2. Módulos Implementados

| Módulo | Responsabilidade |
|---|---|
| `src/auth/` | JWT access (`15m`) + refresh (`30d`, rotação/revogação), `@Throttle`, `OptionalJwtAuthGuard`, OAuth2 opcional (Google/Facebook/Discord via one-time code), RBAC |
| `src/users/` | CRUD admin, `/users/me` (`UpdateProfileDto`), troca de senha, filtros/ordenação, paginação, soft delete |
| `src/plans/` | Planos SaaS (`free`, `basic`, `pro`, `enterprise`), limites mensais, `adFree`, `customSponsors`, `showAds` em `/plans/my-plan` |
| `src/games/` | Catálogo global de jogos/modalidades (`sport`, `esport`, `board`, `card`, `other`), regras em `jsonb`, seed |
| `src/library/` | Biblioteca pessoal (`user_games`) isolada por `userId` |
| `src/matches/` | Partidas com FK para `games`, formação manual/aleatória em lote, placar/resultado |
| `src/tournaments/` | Campeonatos `league` e `knockout` (bye + avanço automático), `sponsors` (Pro/Enterprise), classificação (`/standings`), `recordMatchResult` retornando `Tournament` completo |
| `src/statistics/` | Estatísticas pessoais (`/statistics/me`) e avançadas (`/statistics/me/advanced`, exige `advancedStats`) |
| `src/ads/` | **Novo:** `GET /ads/config` (AdSense + `adFree`), `GET /ads/serve` (por slot/categoria), tracking atômico de impressão/clique e CRUD + métricas CTR (Admin) |
| `src/billing/` | **Novo:** Assinaturas Mercado Pago (sandbox e produção via REST), `POST /billing/checkout`, `GET /billing/subscription`, `POST /billing/subscription/cancel`, `POST /billing/sandbox/confirm/:subscriptionId`, webhook idempotente com HMAC-SHA256 (`POST /billing/webhooks/mercadopago`) e listagem Admin |
| `src/tickets/` | **Novo:** Lotes e venda de ingressos com reserva atômica de estoque, código único para QR Code (`TKT-...`), checkout Mercado Pago (sandbox/produção), check-in atômico (`409` em duplicidade) e resumo financeiro (`/tournaments/:tournamentId/tickets/summary`) |
| `src/comments/` | **Novo:** Comentários e respostas (1 nível) em `tournament`, `game` e `match` com moderação e soft delete |
| `src/notifications/` | **Novo:** Notificações in-app paginadas com `unreadCount`, disparadas em ingressos confirmados e comentários/respostas |
| `src/collections/` | **Novo:** Coleções/listas personalizadas (privadas e públicas `/collections/public`) de jogos da comunidade |
| `src/rankings/` | **Novo:** Ranking/leaderboard público (`/rankings`) cacheado por jogo e categoria |
| `src/audit/` | **Novo:** Audit log financeiro e administrativo (`audit_logs`, `GET /audit-logs` Admin) |
| `src/common/mail/` | **Novo:** Serviço de e-mail transacional plugável via Resend API (com fallback sandbox seguro) integrado a `forgot-password` |
| `src/config/` | `env.validation.ts`, `cors.config.ts` (porta `3001` do Nuxt garantida em dev), `swagger.config.ts`, `typeorm.config.ts` |
| `src/common/` | `cache.constants.ts`, `pagination-query.dto.ts`, `sort-order.enum.ts`, `RequestIdMiddleware`, `AllExceptionsFilter` |
| `src/openapi/` | Exportador offline (`docs/openapi.json` → `docs/contracts/api.types.d.ts`) |
| `src/i18n/` | Traduções `pt-br`, `en` e `es` (incluindo `library`, `ads` e `billing`) |

---

## 3. Problemas Diagnosticados e Corrigidos Nesta Rodada

1. **Erro de CORS bloqueando o frontend Nuxt (`http://localhost:3001`)**: `.env` e `.env.example` listavam apenas `3000` e `5173`. Extraído `resolveCorsOrigins()` em `src/config/cors.config.ts`: em desenvolvimento sempre inclui `3000`, `3001` e `5173` (e `127.0.0.1` equivalentes); em produção usa exclusivamente `CORS_ORIGIN` + `FRONTEND_URL` (emitindo warning se ambos vazios).
2. **Normalização de cadastro/login e campos do `user`**: `RegisterDto` e `LoginDto` fazem `trim()`/`toLowerCase()`; `UsersService.findByEmail` agora inclui `createdAt` e `updatedAt` (esperados pelo Nuxt no login).
3. **Banco e migrações desatualizadas**: aplicadas 6 migrações pendentes (total **11/11**) no PostgreSQL de dev (`api_jogos_dev`).
4. **Bug `500` (`23502` NOT NULL) em `POST /tournaments/:id/start` e finalização**: `manager.save(Tournament, tournament)` com relações carregadas e `cascade: true` causava erro de constraint no PostgreSQL. Corrigido para `manager.update(Tournament, { id: tournamentId }, { status: ... })` nos 3 pontos.
5. **Alinhamento de contrato em Torneios**: `POST /tournaments/:id/matches/:matchId/result` agora valida `status === 'in_progress'` (i18n `pt-br`/`en`/`es`) e retorna o objeto `Tournament` completo (igual ao esperado pelo Nuxt).
6. **Isolamento de banco nos testes E2E**: `AppModule` agora usa `.env.test` automaticamente quando `NODE_ENV=test`.

---

## 4. Como Subir o MVP Localmente (com Anúncios e Faturamento Sandbox)

```powershell
# 1. Subir PostgreSQL (dev: 5432, test: 5433)
docker compose up -d postgres postgres_test

# 2. Build + migrações no banco de dev
npm run build
npx typeorm migration:run -d dist/config/typeorm.config.js

# 3. Iniciar a API (se já houver instância antiga na porta 3000, reinicie-a!)
npm run start:dev
```

- **Swagger:** `http://localhost:3000/api`
- **Health:** `http://localhost:3000/health`
- **Frontend Nuxt:** `http://localhost:3001` (já autorizado no CORS).
- **Testando upgrade + remoção de anúncios sem chaves reais:**
  1. `GET /ads/config` (Free) → `{ showAds: true, adFree: false }`
  2. `POST /billing/checkout` `{ "planId": "pro" }` → retorna `subscriptionId` e `checkoutUrl` sandbox
  3. `POST /billing/sandbox/confirm/:subscriptionId` → promove o usuário para `pro` e invalida cache
  4. `GET /ads/config` (Pro) → `{ showAds: false, adFree: true }`

### Virando Mercado Pago e AdSense para Produção
Configure no ambiente de produção:
```env
NODE_ENV=production
DATABASE_SSL=true
CORS_ORIGIN=https://app.seudominio.com.br
FRONTEND_URL=https://app.seudominio.com.br
API_URL=https://api.seudominio.com.br

BILLING_SANDBOX_MODE=false
MERCADO_PAGO_ACCESS_TOKEN=APP_USR-...
MERCADO_PAGO_WEBHOOK_SECRET=...

ADSENSE_CLIENT_ID=ca-pub-...
```
> Em produção, `POST /billing/sandbox/confirm/:subscriptionId` é automaticamente bloqueado (`403`) e webhooks sem assinatura HMAC válida são rejeitados (`401`).

---

## 5. Pendências e Próximas Prioridades (Fases 3 e 4)

- **Recuperação de senha (`POST /auth/forgot-password` e `/auth/reset-password`)**: endpoint já chamado pelo frontend Nuxt (requer provedor transacional como Resend/SMTP).
- **Inscrição paga em torneios** (`entryFeeCents` + split/taxa da plataforma via Mercado Pago).
- **Diferenciais de retenção e SEO (Fase 3)**:
  - Convites por código/link (`inviteCode`) para partidas e torneios.
  - Desempate por confronto direto, disputa de 3º lugar, correção segura de placar e check-in em torneios.
  - Rankings públicos (`/rankings`) e perfil gamer compartilhável (`/u/:username`).
  - Coleções customizadas (`/collections`) e histórico de sessões (`/library/:id/sessions`).
- **Operação & Compliance (Fase 4)**:
  - `AuditLog` de faturamento/admin, consentimento LGPD de cookies/anúncios no Nuxt, upload de mídia (Cloudflare R2/S3), Sentry, backup automático do PostgreSQL.
  - Integração opcional com RAWG (capas/gêneros do catálogo) conforme `docs/backend/DOMAIN_MODEL.md`.
- **Testes adicionais**: E2E dedicados para `/ads` e `/billing` e aumento de cobertura nos controllers.
- **Scripts de migration**: `package.json` ainda aponta `migration:*` para `typeorm-ts-node-commonjs`; em Node 26/ESM recomenda-se usar `npx typeorm migration:run -d dist/config/typeorm.config.js` após `npm run build` (ou atualizar os scripts).

*Relatório completo de testes e métricas verificadas em [TEST_REPORT.md](./TEST_REPORT.md).*
