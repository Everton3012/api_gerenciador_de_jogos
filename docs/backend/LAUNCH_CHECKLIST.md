# 🚀 Checklist de Lançamento em Produção (Go-Live Runbook)

Guia operacional passo a passo para colocar a **API Gerenciador de Jogos** em produção com segurança, faturamento real no Mercado Pago, anúncios AdSense e e-mails transacionais.

---

## 1. Variáveis de Ambiente Obrigatórias (Produção)

A API valida automaticamente todas as variáveis no boot via `src/config/env.validation.ts` e **aborta a inicialização** se encontrar valores inseguros ou ausentes.

```env
NODE_ENV=production
PORT=3000
TRUST_PROXY=1
SWAGGER_ENABLED=false

# URLs públicas (sem barra final)
API_URL=https://api.seudominio.com.br
FRONTEND_URL=https://app.seudominio.com.br
CORS_ORIGIN=https://app.seudominio.com.br

# Banco de dados gerenciado (PostgreSQL 16+)
DATABASE_URL=postgresql://usuario:senha@host:5432/api_jogos_prod
DATABASE_SSL=true
DATABASE_SSL_REJECT_UNAUTHORIZED=true
DATABASE_POOL_MAX=20
DATABASE_MIGRATIONS_RUN=false

# Segredos JWT (gere 2 valores aleatórios distintos >= 32 bytes hex/base64; não use "change-me")
JWT_SECRET=<openssl rand -hex 32>
JWT_EXPIRES_IN=15m
JWT_REFRESH_SECRET=<openssl rand -hex 32>
JWT_REFRESH_EXPIRES_IN=30d

# Rate limiting (por IP real via TRUST_PROXY)
THROTTLE_TTL=60000
THROTTLE_LIMIT=100

# Faturamento real — Mercado Pago
BILLING_SANDBOX_MODE=false
MERCADO_PAGO_ACCESS_TOKEN=APP_USR-...
MERCADO_PAGO_WEBHOOK_SECRET=<chave-secreta-do-webhook-mp>

# Anúncios — Google AdSense (opcional)
ADSENSE_CLIENT_ID=ca-pub-...

# E-mail transacional — Resend
RESEND_API_KEY=re_...
MAIL_FROM=Gerenciador de Jogos <noreply@seudominio.com.br>

# Comercial Enterprise sob demanda (opcional — retornado em /plans/compare e destino dos leads)
SALES_EMAIL=vendas@seudominio.com.br
SALES_WHATSAPP_URL=https://wa.me/5511999999999
```

> **Regras aplicadas automaticamente em `NODE_ENV=production`:**
> - `JWT_SECRET` e `JWT_REFRESH_SECRET` precisam ter `>= 32` caracteres, ser diferentes entre si e não começar com `change-me`.
> - `BILLING_SANDBOX_MODE=true` é rejeitado no boot; rotas `/billing/sandbox/confirm/*` e `/tickets/sandbox/confirm/*` retornam `403`.
> - Se `MERCADO_PAGO_ACCESS_TOKEN` estiver definido, `MERCADO_PAGO_WEBHOOK_SECRET` é obrigatório; webhooks sem assinatura HMAC-SHA256 válida retornam `401`.
> - `POST /auth/forgot-password` nunca retorna `sandboxResetToken` na resposta HTTP.
> - Swagger UI (`/api`) fica desativado por padrão (só habilita se `SWAGGER_ENABLED=true`).

---

## 2. Banco de Dados e Release de Migrações

1. **Mantenha `DATABASE_MIGRATIONS_RUN=false`** nas réplicas web para evitar corrida de migração durante autoscaling.
2. Execute as migrações como etapa dedicada de release **antes** de subir a nova versão da API:
   ```bash
   npm run migration:run
   npm run migration:show
   ```
3. Confirme que as **19 migrações** estão aplicadas (incluindo preços comerciais dos planos, regras estruturadas nos 5 jogos seedados, `enterprise_inquiries`, campos de cancelamento, `device_tokens` para push mobile, providers `apple_iap`/`google_play`/`revenuecat` e a **Migração 19 de blindagem Supabase RLS + revogação de grants `anon`/`authenticated`** em todas as 26 tabelas de `public`).
4. **Se o PostgreSQL estiver no Supabase:**
   - Use a connection string do **Shared / Session Pooler** (`aws-*-pooler.supabase.com:5432`, IPv4) em `DATABASE_URL` na Vercel. O helper `src/database/database-ssl.util.ts` ajusta automaticamente o SSL para o `pg@8.23` e limita `DATABASE_POOL_MAX=3` em ambiente serverless.
   - A Migração 19 habilita RLS (default-deny) e revoga privilégios de `anon`/`authenticated` nas 26 tabelas de `public`, zerando erros críticos `rls_disabled_in_public` no Supabase Security Advisor sem afetar o backend NestJS.
   - Como camada extra no Supabase Dashboard, acesse **Integrations → Data API** e desative **Enable Data API** (já que o acesso é 100% feito pela API NestJS).
5. Ative **backups diários automáticos** (PITR / snapshots) no provedor PostgreSQL (Supabase, Neon, RDS ou Render).

---

## 3. Bootstrap do Primeiro Administrador

O cadastro público (`POST /auth/register`) cria exclusivamente usuários `role: "user"`. Crie ou promova a conta administrativa executando o script dedicado:

```bash
ADMIN_EMAIL=admin@seudominio.com.br \
ADMIN_PASSWORD='UseUmaSenhaMuitoForte!2027' \
ADMIN_NAME='Administrador' \
npm run admin:bootstrap
```
- Se o e-mail já existir, promove o usuário para `role: "admin"`, `isActive: true`, `emailVerified: true`.
- Se não existir, cria a conta Admin com plano `enterprise` e perfil privado (`isProfilePublic: false`).
- **Nunca** deixe `ADMIN_PASSWORD` salvo em arquivos versionados ou variáveis permanentes do servidor web.

---

## 4. Integração Mercado Pago (Produção)

1. No painel de desenvolvedores do Mercado Pago, configure a URL de notificações (Webhooks):
   ```text
   https://api.seudominio.com.br/billing/webhooks/mercadopago
   ```
2. Ative eventos de **Pagamentos (`payment`)** e copie a assinatura secreta para `MERCADO_PAGO_WEBHOOK_SECRET`.
3. O webhook unificado trata automaticamente e com idempotência (`payment_webhook_events`):
   - `sub_*` — ativa/cancela assinatura SaaS, atualiza `user.plan`, invalida caches e envia e-mail de confirmação.
   - `tkt_*` — ativa ingressos (`pending` → `valid`) ou cancela/reembolsa **devolvendo estoque ao lote** (sem regredir ingressos `checked_in`).
   - `entry_*` — confirma ou reembolsa taxa de inscrição de campeonato (`POST /tournaments/:id/participants/entry-checkout`).
4. **Reconciliação automática:** um timer interno executa a cada 1h expirando assinaturas com `cancelAtPeriodEnd=true` vencidas e liberando estoque de ingressos `pending` abandonados há mais de 30 minutos. Também pode ser disparado sob demanda via `POST /billing/admin/reconcile` (Admin).

---

## 5. E-mail Transacional (Resend) & Anúncios (AdSense / LGPD)

- **Resend:** verifique seu domínio (registros **SPF, DKIM e DMARC**) e defina `MAIL_FROM` com um remetente do domínio verificado.
- **Google AdSense:** só injete o script do AdSense no Nuxt após consentimento de cookies (LGPD) e apenas quando `GET /ads/config` retornar `showAds: true`.
- **OAuth2 (opcional):** para habilitar Google/Facebook/Discord, preencha as 3 variáveis (`CLIENT_ID`, `CLIENT_SECRET`, `CALLBACK_URL`) de cada provedor desejado e cadastre a URL de callback HTTPS no console do provedor.

---

## 6. Containerização, Proxy e Monitoramento

- **Build Docker seguro:** `.dockerignore` bloqueia `.env`, `.git`, `node_modules` e `coverage`; `Dockerfile` usa multi-stage `node:24-alpine`, `USER node` e `HEALTHCHECK` nativo em `GET /health`.
- **Healthcheck externo:** configure seu load balancer / uptime monitor em `GET https://api.seudominio.com.br/health` (espera `200 { "status": "ok", "database": "up" }`, sem rate limiting via `@SkipThrottle()`).
- **Proxy reverso:** confirme `TRUST_PROXY=1` (ou o número exato de proxies à frente da API) para que `ThrottlerGuard` limite por IP real do cliente.
- **Auditoria:** monitore operações financeiras e administrativas em `GET /audit-logs` (Admin) e rastreie incidentes pelo header `X-Request-Id`.

---

## 7. Validação Pré-Deploy & Rollback

Antes de publicar uma nova release:
```powershell
npm run typecheck
npm run lint:check
npm run build
npm run contracts:generate
npm run test -- --maxWorkers=2 --coverage
# Com Docker PostgreSQL de teste ativo (porta 5433):
$env:NODE_ENV='test'; npm run test:e2e
```

**Em caso de falha após deploy:**
1. Reverta a imagem Docker para a tag anterior estável.
2. Só execute `npm run migration:revert` se uma nova migração recém-aplicada for a causa do problema e após confirmar snapshot/backup recente do banco.
