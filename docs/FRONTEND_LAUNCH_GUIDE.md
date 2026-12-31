# Guia Completo de Integração Frontend (Nuxt 4) — MVP, Anúncios & Faturamento

Documentação completa e pronta para uso no repositório **`front_gerenciador_de_games` (Nuxt 4)** cobrindo autenticação, planos/feature gating, torneios com patrocinadores, anúncios (`adFree` + Google AdSense + banners diretos), faturamento Mercado Pago (sandbox e produção), biblioteca pessoal, partidas, jogos e estatísticas.

> **Baseado nos contratos reais da API:** `docs/openapi.json` (**98 paths**, **128 operações**, **51 schemas**, **17 tags**) e `docs/contracts/api.types.d.ts`. Para integração de apps móveis (Android/iOS), consulte também `docs/MOBILE_APP_GUIDE.md`.

---

## 1. Visão Geral, Portas, CORS e Headers

| Item | Valor padrão (dev) |
|---|---|
| Backend NestJS (`apiBaseUrl`) | `http://localhost:3000` (sem prefixo global `/api`) |
| Frontend Nuxt (`appUrl`) | `http://localhost:3001` (já liberado no CORS em dev) |
| Swagger UI | `http://localhost:3000/api` |
| OpenAPI JSON ao vivo | `http://localhost:3000/api-json` |
| Healthcheck | `GET http://localhost:3000/health` |
| Rate Limit global | `100 req / 60s` por IP (`429` se exceder) |

### CORS em desenvolvimento vs produção
- Em desenvolvimento (`NODE_ENV !== 'production'`), o backend libera automaticamente `http://localhost:3000`, `http://localhost:3001`, `http://localhost:5173` (e equivalentes `127.0.0.1`), mesmo se `CORS_ORIGIN` estiver restrito.
- Em produção, apenas as origens definidas em `CORS_ORIGIN` e `FRONTEND_URL` são aceitas.

### Headers recomendados no `apiFetch`
```http
Content-Type: application/json
Authorization: Bearer <access_token>
Accept-Language: pt-br
```

### Idioma das mensagens (i18n)
A API responde mensagens traduzidas em **`pt-br`** (padrão), **`en`** e **`es`**, lendo nesta ordem:
1. Query param `?lang=en`
2. Header `Accept-Language: pt-br | en | es`
3. Header `x-lang: pt-br | en | es`

### Rastreamento e validação estrita
- Toda resposta inclui o header **`X-Request-Id`** (também presente em erros JSON como `requestId`).
- A API usa `ValidationPipe` com `whitelist: true` e `forbidNonWhitelisted: true` — **envie somente os campos documentados**, senão recebe `400 Bad Request`.
- Todos os `:id` validam UUID v4 (`ParseUUIDPipe`).

### Padrão de Paginação (`PaginatedResult<T>`)
Listagens paginadas aceitam `?page=1&limit=20` (`limit` de `1` a `100`) e retornam:
```ts
export interface PaginatedResult<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}
```

### Padrão de Erro (`ApiErrorResponse`)
```ts
export interface ApiErrorResponse {
  statusCode: number;
  error: string;
  message: string | string[];
  path: string;
  requestId?: string;
  timestamp: string;
}
```

| Status | Significado comum |
|---|---|
| `400` | Dados inválidos, campo não permitido, UUID inválido, transição de status inválida ou regra de jogo violada |
| `401` | Sem token, `access_token` expirado, `refresh_token` inválido/revogado ou conta desativada |
| `403` | Sem permissão (`admin`), recurso de outro usuário ou limite/feature do plano atingido |
| `404` | Recurso não encontrado |
| `409` | Conflito de unicidade (e-mail já cadastrado, `slug` duplicado, participante repetido, jogo já na biblioteca) |
| `429` | Limite de requisições por minuto excedido |
| `503` | Provedor OAuth não configurado, gateway indisponível ou banco offline (`/health`) |

---

## 2. Contratos TypeScript Automáticos

Para evitar divergência manual de tipos entre backend e Nuxt:

1. No repositório do backend, sempre que houver mudança em controllers ou DTOs:
   ```powershell
   npm run contracts:generate
   ```
2. Copie `docs/contracts/api.types.d.ts` para o Nuxt, ex.: `app/types/api.types.d.ts`.
3. Importe os tipos gerados diretamente:
   ```ts
   import type { paths, components } from '~/types/api.types';

   type GameListResponse =
     paths['/games']['get']['responses'][200]['content']['application/json'];
   type CreateGameBody = components['schemas']['CreateGameDto'];
   ```

---

## 3. Autenticação (`/auth`) e Perfil (`/users/me`)

Tokens JWT (`snake_case` no topo da resposta):
- `access_token`: TTL curto (`15m`).
- `refresh_token`: TTL longo (`30d`), **rotacionado** a cada refresh e **revogado** no logout.

### Endpoints de Autenticação

| Método | Rota | Acesso | Rate Limit | Body / Retorno |
|---|---|---|---|---|
| `POST` | `/auth/register` | Público | `10 / 60s` | Body: `{ name, email, password }` (`min 6` no back, `min 8` no front) → `201` `{ access_token, refresh_token, user }` |
| `POST` | `/auth/login` | Público | `10 / 60s` | Body: `{ email, password }` → `200` `{ access_token, refresh_token, user }` (`user` inclui `username`, `isProfilePublic`, `createdAt`, `updatedAt`) |
| `GET` | `/auth/me` | JWT | Global | `200` `User` (inclui `plan`, `role`, `username`, `isProfilePublic`, `createdAt`, `updatedAt`; nunca inclui `password`) |
| `POST` | `/auth/refresh` | Público | `20 / 60s` | Body: `{ refresh_token }` → `200` `{ access_token, refresh_token }` |
| `POST` | `/auth/logout` | Público | `20 / 60s` | Body: `{ refresh_token }` → `200` (revoga o `jti` do refresh token) |
| `POST` | `/auth/forgot-password` | Público | `5 / 60s` | Body: `{ email }` → `200` `{ message, sandboxResetToken? }` (token só retornado fora de produção) |
| `POST` | `/auth/reset-password` | Público | `5 / 60s` | Body: `{ token, newPassword }` → `200` `{ message }` (uso único, TTL `15m`) |
| `GET` | `/auth/google` | Público | Global | `302` para OAuth ou `503` se não configurado |
| `GET` | `/auth/facebook` | Público | Global | `302` para OAuth ou `503` se não configurado |
| `GET` | `/auth/discord` | Público | Global | `302` para OAuth ou `503` se não configurado |
| `POST` | `/auth/oauth/exchange` | Público | `10 / 60s` | Body: `{ code }` (one-time code, TTL `60s`) → `200` `{ access_token, refresh_token, user }` |

> **Observações importantes:**
> - `RegisterDto` e `LoginDto` normalizam automaticamente `name` (`trim`) e `email` (`trim` + `lowercase`).
> - `login` já retorna `createdAt` e `updatedAt` dentro de `user`.
> - **`POST /auth/forgot-password` e `POST /auth/reset-password` já estão implementados com suporte a Resend:** configure `RESEND_API_KEY` + `MAIL_FROM` para envio real de e-mail em produção; fora de produção sem chave, opera em modo sandbox retornando `sandboxResetToken` para testar a tela inteira localmente.
> - No callback OAuth do Nuxt, execute `POST /auth/oauth/exchange` **somente no client (`onMounted`)** para não consumir o one-time code duas vezes em SSR.

### Endpoints de Perfil e Usuários (`/users`)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `GET` | `/users/me` | JWT | Dados do usuário autenticado |
| `PATCH` | `/users/me` | JWT | Atualiza **apenas** `{ name?, email?, avatarUrl?, username?, isProfilePublic? }` (`avatarUrl` exige protocolo `http://` ou `https://`; `role`/`plan`/`isActive`/`emailVerified` retornam `400`) |
| `POST` | `/users/me/change-password` | JWT | Troca senha (`{ currentPassword, newPassword }`) |
| `GET` | `/users/:id` | Próprio ou Admin | Detalha usuário |
| `GET` | `/users` | Admin | Lista paginada (`role`, `plan`, `search`, `sortBy`, `sortOrder`) |
| `POST` | `/users` | Admin | Cria usuário |
| `PATCH` | `/users/:id` | Admin | Atualiza usuário |
| `PATCH` | `/users/:id/plan` | Admin | Altera plano manualmente (`{ plan }`) |
| `DELETE` | `/users/:id` | Admin | Soft delete |

---

## 4. Planos, Feature Gating e Enterprise sob Demanda (`/plans`)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `GET` | `/plans` | Público | Lista planos ativos ordenados comercialmente (`free` → `basic` → `pro` → `enterprise`) |
| `GET` | `/plans/compare` | Público | Comparação completa com `pricingModel`, `priceDisplay`, `platformFeePercent`, `recommended: true` (`pro`) e `contactSales` (`enterprise`) |
| `GET` | `/plans/:id` | Público | Detalhes de um plano |
| `GET` | `/plans/my-plan` | JWT | Plano atual, **`showAds`**, `features` e `usage` real do mês |
| `GET` | `/plans/upgrade-options` | JWT | Planos superiores ao atual |
| `POST` | `/plans/enterprise-inquiry` | Público ou JWT (`5 / 60s`) | Solicita contato/negociação sob demanda para o plano Enterprise (salva lead + e-mail para `SALES_EMAIL`) |
| `GET` | `/plans/admin/enterprise-inquiries` | Admin | Lista leads Enterprise paginados (`?status=new\|contacted\|negotiating\|closed_won\|closed_lost`) |
| `PATCH` | `/plans/admin/enterprise-inquiries/:id` | Admin | Atualiza `status` e `adminNotes` do lead comercial |

### Matriz de Planos (preços em centavos `BRL`)

| Plano | Preço | Modelo | Taxa ingressos/inscrição | Partidas/mês | Torneios/mês | `knockoutMode` | `advancedStats` | `adFree` | `customSponsors` |
|---|---:|---|---:|---:|---:|:---:|:---:|:---:|:---:|
| `free` | `0` (Grátis) | `free` | `10%` | `10` | `1` | Não | Não | **Não** | Não |
| `basic` | `2490` (R\$ 24,90/mês) | `fixed` | `8%` | `60` | `6` | Sim | Não | **Sim** | Não |
| `pro` | `5990` (R\$ 59,90/mês) | `fixed` | `5%` | Ilimitado | Ilimitado | Sim | Sim | **Sim** | **Sim** |
| `enterprise` | **Sob consulta** | `custom` | Negociável (a partir de `0%`) | Ilimitado | Ilimitado | Sim | Sim | **Sim** | **Sim** |

> **Importante para a tela de preços no Nuxt:** quando `plan.pricingModel === 'custom'` (`isEnterprise === true`), **não** exiba preço `"R$ 0,00"` nem chame `POST /billing/checkout` (que retorna `400`). Exiba `plan.priceDisplay` (`"Sob consulta"`) e o botão **"Falar com vendas / Negociar sob demanda"** abrindo o formulário para `POST /plans/enterprise-inquiry` (e opcionalmente o link direto `contactSales.whatsappUrl` / `contactSales.email`).

### Tipos e Composable Enterprise (`POST /plans/enterprise-inquiry`)
```ts
export interface PlanComparisonItem {
  id: 'free' | 'basic' | 'pro' | 'enterprise';
  name: string;
  description: string | null;
  price: number;
  currency: string;
  pricingModel: 'free' | 'fixed' | 'custom';
  priceDisplay: string; // 'Grátis' | 'R$ 24,90/mês' | 'R$ 59,90/mês' | 'Sob consulta'
  billingCycle: 'monthly' | 'custom' | null;
  platformFeePercent: number;
  isEnterprise: boolean;
  contactRequired: boolean;
  contactSales: {
    inquiryEndpoint: string;
    email: string | null;
    whatsappUrl: string | null;
    note: string;
  } | null;
  features: MyPlanResponse['features'];
  recommended: boolean;
}

export interface CreateEnterpriseInquiryPayload {
  name: string;
  email: string;
  phone?: string;
  organization?: string;
  expectedTournamentsPerMonth?: number;
  expectedParticipants?: number;
  preferredGames?: string;
  budgetNotes?: string;
  message: string; // mín. 10, máx. 2000 caracteres
}
```

### Resposta de `GET /plans/my-plan`
```ts
export interface MyPlanResponse {
  planId: 'free' | 'basic' | 'pro' | 'enterprise';
  plan: string;
  price: number;
  pricingModel: 'free' | 'fixed' | 'custom';
  priceDisplay: string;
  platformFeePercent: number;
  isEnterprise: boolean;
  showAds: boolean; // derivado de !features.adFree
  features: {
    maxMatchesPerMonth: number | null;
    maxTournamentsPerMonth: number | null;
    advancedStats: boolean;
    knockoutMode: boolean;
    teamManagement: boolean;
    prioritySupport: boolean;
    adFree?: boolean;
    customSponsors?: boolean;
  };
  usage: {
    matchesThisMonth: number;
    tournamentsThisMonth: number;
  };
}
```

---

## 5. Anúncios (`adFree` + Google AdSense + Banners Diretos — `/ads`)

Usuários no plano **`free`** (e visitantes anônimos) veem anúncios. Assinantes **`basic`, `pro` e `enterprise`** recebem `adFree: true` / `showAds: false` e **não devem ver nenhum anúncio nem carregar o script do AdSense**.

### Endpoints

| Método | Rota | Acesso | Rate Limit | Descrição |
|---|---|---|---|---|
| `GET` | `/ads/config` | Público ou JWT opcional | Global | `{ showAds, adFree, adsenseClientId, provider }` |
| `GET` | `/ads/serve` | Público ou JWT opcional | Global | Query: `slot` (obrig.), `category?`, `limit?` (`1..5`) → `{ showAds, items }` |
| `POST` | `/ads/:id/impression` | Público | `60 / 60s` | Contabiliza 1 impressão atômica (`{ ok: true }`) |
| `POST` | `/ads/:id/click` | Público | `30 / 60s` | Contabiliza 1 clique atômico (`{ ok: true }`) |
| `POST` | `/ads` | Admin | Global | Cria campanha (`status`: `draft`/`active`/`paused`/`ended`) |
| `GET` | `/ads` | Admin | Global | Lista campanhas paginada (`slot`, `status`, `targetCategory`) |
| `GET` | `/ads/:id` | Admin | Global | Detalha campanha |
| `GET` | `/ads/:id/metrics` | Admin | Global | `{ campaignId, impressions, clicks, ctrPercent }` |
| `PATCH` | `/ads/:id` | Admin | Global | Atualiza campanha |
| `DELETE` | `/ads/:id` | Admin | Global | Remove campanha (`204`) |

### Slots disponíveis (`AdSlot`)
- `home_banner`
- `tournament_header`
- `tournament_sidebar`
- `library_banner`
- `match_card`

### Tipos TypeScript
```ts
export type AdSlot =
  | 'home_banner'
  | 'tournament_header'
  | 'tournament_sidebar'
  | 'library_banner'
  | 'match_card';

export type GameCategory = 'sport' | 'esport' | 'board' | 'card' | 'other';

export interface AdConfigResponse {
  showAds: boolean;
  adFree: boolean;
  adsenseClientId: string | null;
  provider: 'adsense_and_direct' | 'direct_only';
}

export interface AdItem {
  id: string;
  title: string;
  advertiserName: string;
  slot: AdSlot;
  targetCategory: GameCategory | null;
  imageUrl: string;
  targetUrl: string;
  ctaText: string | null;
}

export interface ServeAdsResponse {
  showAds: boolean;
  items: AdItem[];
}

export interface AdMetricsResponse {
  campaignId: string;
  impressions: number;
  clicks: number;
  ctrPercent: number;
}
```

### Exemplo de Composable: `app/composables/useAds.ts`
```ts
import type { AdConfigResponse, AdSlot, GameCategory, ServeAdsResponse } from '~/types/ads';

export function useAds() {
  const configState = useState<AdConfigResponse | null>('ads:config', () => null);
  const { apiFetch } = useApi(); // seu wrapper de $fetch já existente

  async function loadAdConfig(force = false): Promise<AdConfigResponse> {
    if (configState.value && !force) {
      return configState.value;
    }

    const res = await apiFetch<AdConfigResponse>('/ads/config');
    configState.value = res;
    return res;
  }

  async function fetchSlotAds(
    slot: AdSlot,
    options?: { category?: GameCategory; limit?: number },
  ): Promise<ServeAdsResponse> {
    const query = new URLSearchParams({ slot });
    if (options?.category) query.set('category', options.category);
    if (options?.limit) query.set('limit', String(options.limit));

    return apiFetch<ServeAdsResponse>(`/ads/serve?${query.toString()}`);
  }

  async function trackImpression(id: string): Promise<void> {
    await apiFetch(`/ads/${id}/impression`, { method: 'POST', skipAuth: true }).catch(() => {});
  }

  async function trackClick(id: string): Promise<void> {
    await apiFetch(`/ads/${id}/click`, { method: 'POST', skipAuth: true }).catch(() => {});
  }

  return {
    adConfig: configState,
    showAds: computed(() => configState.value?.showAds ?? false),
    adFree: computed(() => configState.value?.adFree ?? false),
    loadAdConfig,
    fetchSlotAds,
    trackImpression,
    trackClick,
  };
}
```

### Exemplo de Componente: `app/components/ads/AdBanner.vue`
```vue
<script setup lang="ts">
import type { AdItem, AdSlot, GameCategory } from '~/types/ads';

const props = defineProps<{
  slotName: AdSlot;
  category?: GameCategory;
}>();

const { loadAdConfig, fetchSlotAds, trackImpression, trackClick } = useAds();
const ad = ref<AdItem | null>(null);
const bannerEl = ref<HTMLElement | null>(null);
let tracked = false;
let observer: IntersectionObserver | null = null;

onMounted(async () => {
  const cfg = await loadAdConfig();
  if (!cfg.showAds) return;

  const served = await fetchSlotAds(props.slotName, {
    category: props.category,
    limit: 1,
  });
  if (!served.showAds || !served.items.length) return;

  ad.value = served.items[0] ?? null;

  await nextTick();
  if (ad.value && bannerEl.value) {
    observer = new IntersectionObserver(
      (entries) => {
        if (!tracked && entries.some((e) => e.isIntersecting) && ad.value) {
          tracked = true;
          void trackImpression(ad.value.id);
          observer?.disconnect();
        }
      },
      { threshold: 0.5 },
    );
    observer.observe(bannerEl.value);
  }
});

onBeforeUnmount(() => {
  observer?.disconnect();
});

function handleClick() {
  if (ad.value) {
    void trackClick(ad.value.id);
  }
}
</script>

<template>
  <a
    v-if="ad"
    ref="bannerEl"
    :href="ad.targetUrl"
    target="_blank"
    rel="noopener noreferrer sponsored"
    class="block overflow-hidden rounded-xl border border-zinc-200 bg-white transition hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900"
    @click="handleClick"
  >
    <img :src="ad.imageUrl" :alt="ad.title" class="h-32 w-full object-cover" />
    <div class="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
      <div>
        <p class="font-medium">{{ ad.title }}</p>
        <p class="text-xs text-zinc-500">Patrocinado por {{ ad.advertiserName }}</p>
      </div>
      <span
        v-if="ad.ctaText"
        class="shrink-0 rounded-lg bg-zinc-900 px-3 py-1 text-xs font-semibold text-white dark:bg-white dark:text-zinc-900"
      >
        {{ ad.ctaText }}
      </span>
    </div>
  </a>
</template>
```

> **Google AdSense:** só injete o `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=...">` no client quando `adConfig.showAds === true && adConfig.adsenseClientId`.

---

## 6. Faturamento e Assinaturas — Mercado Pago (`/billing`)

O backend suporta **modo Sandbox** (para testar todo o fluxo sem chaves reais) e **modo Produção** (Checkout Preferences do Mercado Pago + webhook HMAC-SHA256 idempotente).

### Endpoints

| Método | Rota | Acesso | Rate Limit | Descrição |
|---|---|---|---|---|
| `GET` | `/billing/coupons/validate` | Público | `20 / 60s` | Query: `?code=LANCAMENTO20&planId=pro` → `{ valid, code, planId, originalAmountCents, discountCents, finalAmountCents }` |
| `POST` | `/billing/checkout` | JWT | `20 / 60s` | Body: `{ planId: 'basic' \| 'pro', couponCode? }` → `201` `CheckoutResponse` (aplica desconto atômico; mínimo `100` centavos; `enterprise` retorna `400` orientando `/plans/enterprise-inquiry`) |
| `GET` | `/billing/subscription` | JWT | Global | `{ current: Subscription \| null, history: Subscription[], cancellationOptions }` (traz janela legal de reembolso 7 dias CDC, `canCancel`, `canReactivate`, `supportedModes` e `availableReasons`) |
| `POST` | `/billing/subscription/cancel` | JWT | Global | Body: `{ mode?: 'end_of_period' \| 'immediate', immediate?: boolean, reason?, feedback?, requestRefund? }` → `200` `CancelSubscriptionResponse` |
| `POST` | `/billing/subscription/reactivate` | JWT | Global | Desfaz cancelamento agendado (`cancelAtPeriodEnd: true`) enquanto o ciclo atual ainda está ativo → `200` `Subscription` |
| `POST` | `/billing/sandbox/confirm/:subscriptionId` | JWT | Global | Confirma pagamento sandbox (**bloqueado em produção com `403`**) |
| `POST` | `/billing/webhooks/mercadopago` | Público (gateway) | `60 / 60s` | **Webhook unificado e idempotente** (HMAC-SHA256 em produção): processa assinaturas (`sub_*`), ingressos (`tkt_*` com liberação de estoque em reembolso/cancelamento) e inscrições pagas (`entry_*`) |
| `GET` | `/billing/admin/subscriptions` | Admin | Global | Lista paginada (`status?`) |
| `POST` | `/billing/admin/reconcile` | Admin | Global | Reconcilia assinaturas vencidas e libera ingressos pendentes abandonados (> 30 min) |
| `POST` / `GET` / `PATCH` / `DELETE` | `/billing/admin/coupons` (`/:id`) | Admin | Global | CRUD de cupons promocionais (`discountPercent` ou `discountCents`, `maxUses`, `applicablePlans`, `expiresAt`) |

### Tipos TypeScript
```ts
export type SubscriptionStatus =
  | 'pending'
  | 'active'
  | 'past_due'
  | 'cancelled'
  | 'expired';

export interface CouponValidationResponse {
  valid: true;
  code: string;
  planId: string;
  originalAmountCents: number;
  discountCents: number;
  finalAmountCents: number;
}

export interface CheckoutResponse {
  subscriptionId: string;
  planId: 'basic' | 'pro';
  originalAmountCents: number;
  discountCents: number;
  amountCents: number; // valor final com desconto (mínimo 100 centavos)
  couponCode: string | null;
  currency: 'BRL';
  provider: 'mercadopago';
  status: SubscriptionStatus;
  isSandbox: boolean;
  checkoutUrl: string;
  externalReference: string;
}

export interface Subscription {
  id: string;
  userId: string;
  planId: string;
  provider: 'mercadopago';
  externalReference: string;
  externalSubscriptionId: string | null;
  externalPaymentId: string | null;
  checkoutUrl: string | null;
  status: SubscriptionStatus;
  amountCents: number;
  currency: string;
  isSandbox: boolean;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MySubscriptionResponse {
  current: Subscription | null;
  history: Subscription[];
}
```

### Fluxo de Checkout no Nuxt (Sandbox vs Produção)
1. Usuário clica em **Assinar Basic / Pro** → chame `POST /billing/checkout` com `{ planId }`.
2. **Se `isSandbox === false` (produção):** redirecione `window.location.href = res.checkoutUrl` (Checkout Mercado Pago).
   - Crie as rotas de retorno no Nuxt:
     - `/billing/success` (recarrega `/auth/me`, `/plans/my-plan`, `/ads/config` e `/billing/subscription`)
     - `/billing/failure` (mostra opção de tentar novamente)
     - `/billing/pending` (exibe status *"Aguardando confirmação do pagamento / Pix"*)
3. **Se `isSandbox === true` (dev/local):** redirecione para `/billing/checkout` (lendo `ref` e `plan` na query) ou mostre um modal **"Simular pagamento aprovado (Sandbox)"** que chama:
   ```ts
   POST /billing/sandbox/confirm/${res.subscriptionId}
   ```
4. **Sincronização obrigatória após confirmar pagamento ou cancelar imediatamente (`immediate: true`):**
   - `GET /auth/me` (atualiza `user.plan`)
   - `GET /plans/my-plan` (atualiza limites e `features`)
   - `GET /ads/config` com `force = true` (desliga/liga anúncios imediatamente!)

### Exemplo de Composable: `app/composables/useBilling.ts`
```ts
import type { CheckoutResponse, MySubscriptionResponse, Subscription } from '~/types/billing';

export function useBilling() {
  const { apiFetch } = useApi();
  const { loadAdConfig } = useAds();

  async function syncEntitlements() {
    await Promise.all([
      apiFetch('/auth/me'),
      apiFetch('/plans/my-plan'),
      loadAdConfig(true),
    ]);
  }

  async function validateCoupon(code: string, planId: 'basic' | 'pro') {
    const qs = new URLSearchParams({ code: code.trim().toUpperCase(), planId });
    return apiFetch<{
      valid: true;
      code: string;
      planId: string;
      originalAmountCents: number;
      discountCents: number;
      finalAmountCents: number;
    }>(`/billing/coupons/validate?${qs.toString()}`, { skipAuth: true });
  }

  async function startCheckout(
    planId: 'basic' | 'pro',
    couponCode?: string,
  ): Promise<CheckoutResponse> {
    return apiFetch<CheckoutResponse>('/billing/checkout', {
      method: 'POST',
      body: couponCode ? { planId, couponCode } : { planId },
    });
  }

  async function confirmSandbox(subscriptionId: string): Promise<Subscription> {
    const sub = await apiFetch<Subscription>(
      `/billing/sandbox/confirm/${subscriptionId}`,
      { method: 'POST' },
    );
    await syncEntitlements();
    return sub;
  }

  async function getMySubscription(): Promise<MySubscriptionResponse> {
    return apiFetch<MySubscriptionResponse>('/billing/subscription');
  }

  async function cancelSubscription(payload: {
    mode?: 'end_of_period' | 'immediate';
    immediate?: boolean;
    reason?:
      | 'too_expensive'
      | 'not_using_enough'
      | 'missing_features'
      | 'switching_plan'
      | 'temporary_pause'
      | 'technical_issues'
      | 'other';
    feedback?: string;
    requestRefund?: boolean;
  }): Promise<Subscription & { mode: string; effectiveAt: string | null; refundEligible: boolean }> {
    const sub = await apiFetch<
      Subscription & { mode: string; effectiveAt: string | null; refundEligible: boolean }
    >('/billing/subscription/cancel', {
      method: 'POST',
      body: payload,
    });
    if (payload.mode === 'immediate' || payload.immediate) {
      await syncEntitlements();
    }
    return sub;
  }

  async function reactivateSubscription(): Promise<Subscription> {
    const sub = await apiFetch<Subscription>('/billing/subscription/reactivate', {
      method: 'POST',
    });
    await syncEntitlements();
    return sub;
  }

  return {
    validateCoupon,
    startCheckout,
    confirmSandbox,
    getMySubscription,
    cancelSubscription,
    reactivateSubscription,
    syncEntitlements,
  };
}
```
> **UX do Modal de Cancelamento no Nuxt:** use `cancellationOptions` retornado por `GET /billing/subscription`:
> - Exiba 2 opções claras: **"Manter até o fim do período"** (`mode: 'end_of_period'`, mostra `currentPeriodEnd`) e **"Cancelar imediatamente"** (`mode: 'immediate'`).
> - Quando `withinRefundWindow === true` (até 7 dias corridos da ativação — CDC Art. 49), exiba o checkbox **"Solicitar reembolso integral (direito de arrependimento em 7 dias)"** enviando `requestRefund: true` junto com `mode: 'immediate'`.
> - Quando `canReactivate === true` (assinatura com `cancelAtPeriodEnd: true`), exiba banner com botão **"Desfazer cancelamento"** chamando `POST /billing/subscription/reactivate`.

---

## 7. Demais Módulos da API

### 7.1 Torneios (`/tournaments`)
| Método | Rota | Acesso | Observação |
|---|---|---|---|
| `GET` | `/tournaments` | Público | Paginado; filtros: `gameId`, `format`, `status`, `search`, `sortBy`, `sortOrder` |
| `GET` | `/tournaments/:id` | Público | `Tournament` completo com `game`, `participants`, `matches` e `sponsors` |
| `GET` | `/tournaments/:id/standings` | Público | Array `StandingEntry[]` ordenado por pontos, vitórias, saldo, pró e nome |
| `POST` | `/tournaments` | JWT | `knockout` exige `features.knockoutMode`; `sponsors` exige `features.customSponsors` (`pro`/`enterprise`) |
| `PATCH` | `/tournaments/:id` | Dono ou Admin | Permite editar `sponsors`, `status`, `maxParticipants`, datas etc. |
| `DELETE` | `/tournaments/:id` | Dono ou Admin | Remove campeonato |
| `POST` | `/tournaments/:id/participants` | JWT | `{ name, userId?, seed? }` |
| `DELETE` | `/tournaments/:id/participants/:participantId` | Dono ou Admin | Apenas antes de iniciar |
| `POST` | `/tournaments/:id/start` | Dono ou Admin | Gera tabela `league` ou rodada 1 `knockout` (com bye automático se ímpar) |
| `POST` | `/tournaments/:id/matches/:matchId/result` | Dono ou Admin | `{ scoreA, scoreB }` — exige `status === 'in_progress'` e **retorna o `Tournament` completo atualizado** |

```ts
export interface TournamentSponsor {
  name: string;        // obrig., max 80
  logoUrl?: string;    // http(s) URL, max 500
  websiteUrl?: string; // http(s) URL, max 500
}
// Máximo de 5 patrocinadores por campeonato (planos Pro e Enterprise)
```
> **Dica de UI:** em `knockout` com número ímpar de inscritos, um confronto com `participantBId === null` é um **BYE automático** (`status: 'finished'`, `winnerId: participantAId`).

### 7.2 Catálogo de Jogos (`/games`) & Construtor de Regras Estruturadas
| Método | Rota | Acesso | Filtros / Notas |
|---|---|---|---|
| `GET` | `/games/rule-types` | Público | Lista os 4 tipos suportados (`number`, `text`, `boolean`, `list`) com rótulo, descrição e exemplo para o formulário |
| `GET` | `/games` | Público | `category`, `scoringType`, `search`, `sortBy`, `sortOrder`, `page`, `limit` |
| `GET` | `/games/:id` | Público | Detalhes e regras estruturadas (`minPlayers`, `maxPlayers`, `minTeams`, `maxTeams`, `allowDraw`, `rules: StructuredRule[]`) |
| `POST` | `/games` | JWT | Cria novo jogo no catálogo com `rules?: StructuredRule[]` (máx. 30) |
| `PATCH` | `/games/:id` | Criador ou Admin | Atualiza jogo e regras estruturadas |
| `DELETE` | `/games/:id` | Criador ou Admin | Remove jogo |

#### Contrato de Regras Estruturadas (usado em `games.rules` e `tournaments.customRules`)
Em vez de exigir que o usuário digite JSON manualmente, a API recebe um array intuitivo onde cada regra tem **tipo (`type`)**, **nome (`name`)** e **regra (`rule`)** (+ `unit` e `description` opcionais):

```ts
export type RuleType = 'number' | 'text' | 'boolean' | 'list';

export interface StructuredRule {
  type: RuleType;
  name: string;                                  // máx. 100 chars
  rule: number | string | boolean | string[];    // validado no backend conforme `type`
  unit?: string;                                 // opcional p/ type='number' (ex.: 'min', 'pontos', 'sets')
  description?: string;                          // explicação complementar (máx. 300 chars)
}

// Exemplo real enviado no POST /games ou POST /tournaments (campo customRules)
const rulesExample: StructuredRule[] = [
  { type: 'number', name: 'Duração da partida', rule: 50, unit: 'min' },
  { type: 'text', name: 'Critério de desempate', rule: 'Prorrogação de 5 min seguida de pênaltis' },
  { type: 'boolean', name: 'Substituições livres', rule: true },
  { type: 'list', name: 'Mapas permitidos', rule: ['Ascent', 'Bind', 'Haven'] },
];
```
> **Dica de UI (componente `<RuleBuilder>` reutilizável):** crie um único componente Vue com botão **"+ Adicionar regra"** onde o usuário escolhe o `type` no select (`Número`, `Texto / Descritiva`, `Sim / Não`, `Lista de itens`), digita o `name` e preenche o input dinâmico de `rule` (`<input type="number">` + campo `unit` para `number`; `<textarea>` para `text`; `<USwitch>` para `boolean`; chips/tags para `list`). Reutilize o mesmo componente no formulário de **Jogos** (`rules`) e **Torneios** (`customRules`)!

### 7.3 Biblioteca Pessoal (`/library`) — isolada por `userId`
| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `GET` | `/library` | JWT | Filtros: `status` (`wishlist\|backlog\|playing\|completed\|dropped`), `isFavorite`, `platform`, `search`, `sortBy`, `sortOrder`, `page`, `limit` |
| `POST` | `/library` | JWT | Adiciona jogo do catálogo (`gameId`, `status?`, `platform?`, `personalRating?`, `playtimeMinutes?`, `progressPercent?`, `isFavorite?`, `notes?`) |
| `GET` | `/library/:id` | JWT | Detalha item do próprio usuário |
| `PATCH` | `/library/:id` | JWT | Atualiza progresso, nota, favorito, status ou notas |
| `DELETE` | `/library/:id` | JWT | Remove item da biblioteca |

### 7.4 Partidas (`/matches`)
| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `GET` | `/matches` | JWT | Filtros: `gameId`, `status`, `mine`, `sortBy`, `sortOrder`, `page`, `limit` |
| `POST` | `/matches` | JWT | `{ gameId, teamFormationMode: 'manual'\|'random', teamCount, players: string[] }` |
| `GET` | `/matches/:id` | JWT | Detalhes completos com times e placares |
| `PATCH` | `/matches/:id` | Dono ou Admin | Atualiza status |
| `DELETE` | `/matches/:id` | Dono ou Admin | Remove partida |
| `POST` | `/matches/:id/teams` | Dono ou Admin | `{ teams: [{ name, players: string[] }] }` |
| `POST` | `/matches/:id/teams/random` | Dono ou Admin | `{ seed? }` (determinístico quando `seed` é informado) |
| `POST` | `/matches/:id/result` | Dono ou Admin | `{ scores: [{ teamId, score }] }` |

### 7.5 Estatísticas (`/statistics`)
| Método | Rota | Acesso | Uso no Nuxt |
|---|---|---|---|
| `GET` | `/statistics/me` | JWT | Resumo de biblioteca, partidas, torneios e uso mensal do plano |
| `GET` | `/statistics/me/advanced` | JWT (`advancedStats`) | Detalhamento por categoria e por jogo (bom gatilho de upgrade **Pro** com blur/cadeado no plano `free`) |

### 7.6 Ingressos com QR Code & Check-in (`/tickets`)

| Método | Rota | Acesso | Uso no Nuxt |
|---|---|---|---|
| `GET` | `/tournaments/:tournamentId/ticket-batches` | Público | Lista lotes ativos com `quantityAvailable` |
| `POST` | `/tournaments/:tournamentId/ticket-batches` | Dono ou Admin | Cria lote (`name`, `description?`, `priceCents`, `quantityTotal`, `salesStartsAt?`, `salesEndsAt?`, `isActive?`) |
| `PATCH` | `/tickets/batches/:batchId` | Dono ou Admin | Atualiza lote (não permite `quantityTotal < quantitySold`) |
| `POST` | `/tickets/checkout` | JWT (`20/60s`) | `{ batchId, quantity }` (`1..10`) — lotes gratuitos saem `valid`; pagos saem `pending` com `checkoutUrl` |
| `POST` | `/tickets/sandbox/confirm/:orderReference` | JWT | Confirma pedido sandbox em dev (**`403` em produção**) e dispara notificação |
| `GET` | `/tickets/me` | JWT | Carteira de ingressos do usuário; use `ticket.code` (`TKT-...`) para renderizar o QR Code no Nuxt |
| `POST` | `/tickets/check-in` | Dono ou Admin | `{ code }` — valida na portaria de forma atômica (`409` se já utilizado) |
| `GET` | `/tournaments/:tournamentId/tickets/summary` | Dono ou Admin | Resumo financeiro e de check-in do campeonato |

#### Tipos TypeScript (`app/types/tickets.ts`)
```ts
export type TicketStatus =
  | 'pending'
  | 'valid'
  | 'checked_in'
  | 'cancelled'
  | 'refunded';

export interface PublicTicketBatch {
  id: string;
  tournamentId: string;
  name: string;
  description: string | null;
  priceCents: number; // 0 = gratuito
  currency: string;
  quantityTotal: number;
  quantitySold: number;
  quantityAvailable: number;
  salesStartsAt: string | null;
  salesEndsAt: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Ticket {
  id: string;
  batchId: string;
  tournamentId: string;
  buyerId: string;
  code: string; // ex.: "TKT-56C2212AE44B" (renderize como QR Code)
  orderReference: string;
  status: TicketStatus;
  unitPriceCents: number;
  platformFeeCents: number;
  isSandbox: boolean;
  checkoutUrl: string | null;
  checkedInAt: string | null;
  checkedInById: string | null;
  batch?: PublicTicketBatch;
  tournament?: { id: string; name: string; startDate: string | null };
  createdAt: string;
  updatedAt: string;
}

export interface TicketCheckoutResponse {
  orderReference: string;
  batchId: string;
  tournamentId: string;
  quantity: number;
  unitPriceCents: number;
  totalAmountCents: number;
  currency: string;
  status: TicketStatus;
  isSandbox: boolean;
  checkoutUrl: string | null;
  tickets: Ticket[];
}

export interface TournamentTicketsSummary {
  tournamentId: string;
  totalBatches: number;
  totalTicketsSold: number;
  totalCheckedIn: number;
  grossRevenueCents: number;
  platformFeesCents: number;
  netOrganizerRevenueCents: number;
}
```

#### Exemplos de Payload / Resposta
```json
// POST /tournaments/:tournamentId/ticket-batches (Organizador/Admin)
{
  "name": "1º Lote — Arquibancada",
  "description": "Acesso completo às finais",
  "priceCents": 1500,
  "quantityTotal": 100
}

// POST /tickets/checkout (Comprador)
{
  "batchId": "<uuid-do-lote>",
  "quantity": 2
}

// Resposta 201 (lote pago em sandbox -> "pending"; lote gratuito -> "valid" imediato)
{
  "orderReference": "tkt_11111111_1798591587411_a1b2c3d4",
  "batchId": "<uuid-do-lote>",
  "tournamentId": "<uuid-do-torneio>",
  "quantity": 2,
  "unitPriceCents": 1500,
  "totalAmountCents": 3000,
  "currency": "BRL",
  "status": "pending",
  "isSandbox": true,
  "checkoutUrl": "http://localhost:3001/billing/checkout?provider=mercadopago&...",
  "tickets": [
    {
      "id": "<uuid>",
      "code": "TKT-56C2212AE44B",
      "status": "pending",
      "unitPriceCents": 1500,
      "platformFeeCents": 150
    }
  ]
}

// POST /tickets/check-in (Organizador/Admin)
{ "code": "TKT-56C2212AE44B" }
// 1ª vez -> 200 { ..., "status": "checked_in", "checkedInAt": "..." }
// 2ª vez -> 409 { "message": "Este ingresso já foi utilizado (check-in realizado)" }

// GET /tournaments/:tournamentId/tickets/summary -> 200
{
  "tournamentId": "<uuid-do-torneio>",
  "totalBatches": 1,
  "totalTicketsSold": 2,
  "totalCheckedIn": 1,
  "grossRevenueCents": 3000,
  "platformFeesCents": 300,
  "netOrganizerRevenueCents": 2700
}
```

#### Composable pronto: `app/composables/useTickets.ts`
```ts
import type {
  PublicTicketBatch,
  Ticket,
  TicketCheckoutResponse,
  TournamentTicketsSummary,
} from '~/types/tickets';

export function useTickets() {
  const { apiFetch } = useApi();

  async function listBatches(tournamentId: string): Promise<PublicTicketBatch[]> {
    return apiFetch<PublicTicketBatch[]>(
      `/tournaments/${tournamentId}/ticket-batches`,
      { skipAuth: true },
    );
  }

  async function createBatch(
    tournamentId: string,
    body: {
      name: string;
      description?: string;
      priceCents: number;
      quantityTotal: number;
      salesStartsAt?: string;
      salesEndsAt?: string;
      isActive?: boolean;
    },
  ): Promise<PublicTicketBatch> {
    return apiFetch<PublicTicketBatch>(
      `/tournaments/${tournamentId}/ticket-batches`,
      { method: 'POST', body },
    );
  }

  async function checkoutTickets(
    batchId: string,
    quantity: number,
  ): Promise<TicketCheckoutResponse> {
    return apiFetch<TicketCheckoutResponse>('/tickets/checkout', {
      method: 'POST',
      body: { batchId, quantity },
    });
  }

  async function confirmSandboxOrder(orderReference: string): Promise<Ticket[]> {
    return apiFetch<Ticket[]>(`/tickets/sandbox/confirm/${orderReference}`, {
      method: 'POST',
    });
  }

  async function getMyTickets(): Promise<Ticket[]> {
    return apiFetch<Ticket[]>('/tickets/me');
  }

  async function checkInTicket(code: string): Promise<Ticket> {
    return apiFetch<Ticket>('/tickets/check-in', {
      method: 'POST',
      body: { code: code.trim().toUpperCase() },
    });
  }

  async function getSalesSummary(
    tournamentId: string,
  ): Promise<TournamentTicketsSummary> {
    return apiFetch<TournamentTicketsSummary>(
      `/tournaments/${tournamentId}/tickets/summary`,
    );
  }

  return {
    listBatches,
    createBatch,
    checkoutTickets,
    confirmSandboxOrder,
    getMyTickets,
    checkInTicket,
    getSalesSummary,
  };
}
```

> **Dica de UX (QR Code & Portaria):**
> - Na carteira `/tickets/me`, renderize `ticket.code` (`TKT-...`) como QR Code usando uma lib leve (ex.: `qrcode` ou `vue-qrcode`), exibindo o código textual logo abaixo para digitação manual caso a câmera falhe.
> - Na tela do organizador `/tournaments/[id]/check-in`, ofereça leitura de câmera + campo de texto chamando `checkInTicket(code)` e diferencie claramente **verde (`200`)** de **amarelo/vermelho (`409` já utilizado / `400` inválido)**.

---

### 7.7 Inscrição Paga & Convites em 1 Clique

Novos campos em `Tournament`, `TournamentParticipant` e `Match`:
```ts
export type ParticipantPaymentStatus =
  | 'free'
  | 'pending_payment'
  | 'confirmed'
  | 'refunded';

// Campos adicionados em Tournament:
interface TournamentExtras {
  inviteCode: string | null;   // ex.: "TRN-4046DB"
  entryFeeCents: number;       // 0 = gratuito
  platformFeePercent: number;  // 10 (free/basic), 5 (pro), 0 (enterprise)
}

// Campos adicionados em TournamentParticipant:
interface ParticipantExtras {
  paymentStatus: ParticipantPaymentStatus;
  entryPaymentReference: string | null;
  checkedInAt: string | null;
}

// Campo adicionado em Match:
interface MatchExtras {
  inviteCode: string | null;   // ex.: "MCH-B77802"
}
```

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `POST` | `/tournaments/join/:inviteCode` | JWT | Body opcional `{ name? }`. Se `entryFeeCents > 0`, cria com `paymentStatus: 'pending_payment'` |
| `POST` | `/tournaments/:id/participants/check-in` | JWT (inscrito) | Realiza check-in pré-torneio do participante autenticado (exige inscrições abertas e pagamento confirmado/gratuito) |
| `POST` | `/tournaments/:id/participants/entry-checkout` | JWT (inscrito, `20 / 60s`) | Gera link de checkout Mercado Pago (`{ participantId, tournamentId, entryPaymentReference, amountCents, currency, isSandbox, checkoutUrl }`) para taxa de inscrição `pending_payment` |
| `POST` | `/tournaments/:id/participants/:participantId/confirm-payment` | Dono ou Admin | Move `pending_payment` → `confirmed`, notifica o inscrito e libera para o `POST /start` (também confirmado automaticamente pelo webhook `entry_*`) |
| `POST` | `/matches/join/:inviteCode` | JWT | Adiciona o usuário autenticado à partida (valida limite `game.maxPlayers` e duplicidade) |

> **Notificação automática:** quando o organizador inicia o campeonato (`POST /tournaments/:id/start`), todos os participantes vinculados recebem automaticamente uma notificação `tournament_started`.

#### Rotas compartilháveis recomendadas no Nuxt + Botão WhatsApp/Discord
- `/tournaments/join/[code].vue` → lê `route.params.code`, chama `POST /tournaments/join/${code}` e redireciona para `/tournaments/${res.tournamentId}`.
- `/matches/join/[code].vue` → lê `route.params.code`, chama `POST /matches/join/${code}` e redireciona para `/matches/${res.id}`.
```ts
function buildShareLinks(inviteCode: string, kind: 'tournaments' | 'matches') {
  const url = `${useRuntimeConfig().public.appUrl}/${kind}/join/${inviteCode}`;
  const text = encodeURIComponent(`Bora jogar! Entre pelo link: ${url}`);
  return {
    url,
    whatsappUrl: `https://wa.me/?text=${text}`,
  };
}
```
> **Na tela de inscritos do organizador:** exiba um selo *"Aguardando pagamento"* quando `paymentStatus === 'pending_payment'` com botão **"Confirmar pagamento"** chamando `POST /tournaments/:id/participants/:participantId/confirm-payment` (participantes pendentes não entram no chaveamento ao iniciar).

---

### 7.8 Comentários e Moderação (`/comments`)

| Método | Rota | Acesso | Observação |
|---|---|---|---|
| `GET` | `/comments?targetType=tournament\|game\|match&targetId=<uuid>&page&limit` | Público | Lista paginada com autor seguro (`id`, `name`, `avatarUrl`, `role`) |
| `POST` | `/comments` | JWT (`20/60s`) | `{ targetType, targetId, content, parentId? }` (máx. **1 nível** de resposta; dispara notificação) |
| `PATCH` | `/comments/:id` | Autor | `{ content }` |
| `DELETE` | `/comments/:id` | Autor, dono do recurso ou Admin | Soft delete (`204`) |

#### Tipos e Composable: `app/composables/useComments.ts`
```ts
export type CommentTargetType = 'tournament' | 'game' | 'match';

export interface CommentAuthor {
  id: string;
  name: string;
  avatarUrl: string | null;
  role: 'user' | 'admin';
}

export interface CommentItem {
  id: string;
  targetType: CommentTargetType;
  targetId: string;
  authorId: string;
  author: CommentAuthor;
  parentId: string | null;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCommentPayload {
  targetType: CommentTargetType;
  targetId: string;
  content: string;
  parentId?: string;
}

export function useComments() {
  const { apiFetch } = useApi();

  async function listComments(
    targetType: CommentTargetType,
    targetId: string,
    page = 1,
    limit = 20,
  ) {
    return apiFetch<{
      data: CommentItem[];
      meta: { total: number; page: number; limit: number; totalPages: number };
    }>(`/comments?targetType=${targetType}&targetId=${targetId}&page=${page}&limit=${limit}`, {
      skipAuth: true,
    });
  }

  async function postComment(payload: CreateCommentPayload): Promise<CommentItem> {
    return apiFetch<CommentItem>('/comments', { method: 'POST', body: payload });
  }

  async function updateComment(id: string, content: string): Promise<CommentItem> {
    return apiFetch<CommentItem>(`/comments/${id}`, {
      method: 'PATCH',
      body: { content },
    });
  }

  async function deleteComment(id: string): Promise<void> {
    await apiFetch(`/comments/${id}`, { method: 'DELETE' });
  }

  return { listComments, postComment, updateComment, deleteComment };
}
```
> **Dica de UI:** agrupe localmente os itens com `parentId === null` como comentários raiz e exiba seus filhos (`c.parentId === root.id`) indentados logo abaixo. Esconda o botão *"Responder"* em respostas (`parentId !== null`), pois a API limita a 1 nível.

---

### 7.9 Notificações In-App (`/notifications`)

| Método | Rota | Acesso | Retorno |
|---|---|---|---|
| `GET` | `/notifications?page&limit` | JWT | `{ data: NotificationItem[], meta, unreadCount }` |
| `PATCH` | `/notifications/:id/read` | JWT | Marca 1 notificação como lida |
| `PATCH` | `/notifications/read-all` | JWT | `{ updated: number }` |

#### Tipos e Composable: `app/composables/useNotifications.ts`
```ts
export type NotificationType =
  | 'tournament_started'
  | 'tournament_result'
  | 'ticket_confirmed'
  | 'new_comment'
  | 'system';

export interface NotificationItem {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  actionUrl: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationsListResponse {
  data: NotificationItem[];
  meta: { total: number; page: number; limit: number; totalPages: number };
  unreadCount: number;
}

export function useNotifications() {
  const { apiFetch } = useApi();
  const unreadCount = useState<number>('notifications:unread', () => 0);
  const items = useState<NotificationItem[]>('notifications:items', () => []);

  async function fetchNotifications(page = 1, limit = 20): Promise<NotificationsListResponse> {
    const res = await apiFetch<NotificationsListResponse>(
      `/notifications?page=${page}&limit=${limit}`,
    );
    unreadCount.value = res.unreadCount;
    items.value = page === 1 ? res.data : [...items.value, ...res.data];
    return res;
  }

  async function markAsRead(notification: NotificationItem): Promise<void> {
    if (!notification.readAt) {
      const updated = await apiFetch<NotificationItem>(
        `/notifications/${notification.id}/read`,
        { method: 'PATCH' },
      );
      notification.readAt = updated.readAt;
      unreadCount.value = Math.max(0, unreadCount.value - 1);
    }
    if (notification.actionUrl) {
      await navigateTo(notification.actionUrl);
    }
  }

  async function markAllAsRead(): Promise<void> {
    await apiFetch('/notifications/read-all', { method: 'PATCH' });
    const now = new Date().toISOString();
    items.value = items.value.map((n) => ({ ...n, readAt: n.readAt ?? now }));
    unreadCount.value = 0;
  }

  return { items, unreadCount, fetchNotifications, markAsRead, markAllAsRead };
}
```
> **Dica de UI:** exiba `unreadCount` no badge do sino no header e recarregue `fetchNotifications()` no login e a cada troca de rota autenticada (ou polling leve de 60s).

### 7.10 Recuperação de Senha (`/auth/forgot-password` & `/auth/reset-password`)

| Método | Rota | Acesso | Rate Limit | Body / Retorno |
|---|---|---|---|---|
| `POST` | `/auth/forgot-password` | Público | `5 / 60s` | `{ email }` → `200` `{ message, sandboxResetToken? }` |
| `POST` | `/auth/reset-password` | Público | `5 / 60s` | `{ token, newPassword }` → `200` `{ message }` (`400` se inválido/expirado/reusado) |

> **Comportamento de segurança (anti-enumeração):**
> - Em **produção**, a resposta nunca revela se o e-mail existe nem expõe o token (aguarda integração SMTP/Resend).
> - Em **desenvolvimento** (`NODE_ENV !== 'production'`), se o e-mail pertencer a um usuário ativo, a resposta inclui `sandboxResetToken` (TTL `15m`, uso único SHA-256) para testar o fluxo inteiro no Nuxt.

#### Fluxo no Nuxt (`/forgot-password` → `/reset-password`)
```ts
// app/pages/forgot-password/index.vue
const { apiFetch } = useApi();

async function requestReset(email: string) {
  const res = await apiFetch<{ message: string; sandboxResetToken?: string }>(
    '/auth/forgot-password',
    { method: 'POST', body: { email }, skipAuth: true },
  );

  // Em dev, já redireciona com o token preenchido para facilitar o teste
  if (res.sandboxResetToken) {
    await navigateTo(`/reset-password?token=${encodeURIComponent(res.sandboxResetToken)}`);
    return;
  }

  return res.message; // Em produção: exibe mensagem genérica de confirmação
}

// app/pages/reset-password/index.vue
async function submitNewPassword(token: string, newPassword: string) {
  return apiFetch<{ message: string }>('/auth/reset-password', {
    method: 'POST',
    body: { token, newPassword },
    skipAuth: true,
  });
}
```

---

### 7.11 Histórico de Sessões de Jogo (`/library/:id/sessions`)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `POST` | `/library/:id/sessions` | JWT (dono) | Registra sessão e **soma automaticamente** `durationMinutes` em `user_games.playtimeMinutes` |
| `GET` | `/library/:id/sessions?page&limit` | JWT (dono) | Lista histórico paginado (mais recentes primeiro) |
| `DELETE` | `/library/:id/sessions/:sessionId` | JWT (dono) | Remove sessão e **reverte** `durationMinutes` em `playtimeMinutes` |

#### Tipos e Composable: `app/composables/usePlaySessions.ts`
```ts
export interface PlaySession {
  id: string;
  userGameId: string;
  userId: string;
  durationMinutes: number;
  playedAt: string;
  notes: string | null;
  createdAt: string;
}

export interface CreatePlaySessionPayload {
  durationMinutes: number; // 1..1440
  playedAt?: string;       // ISO 8601 (default: agora)
  notes?: string;          // max 500
}

export function usePlaySessions() {
  const { apiFetch } = useApi();

  async function listSessions(userGameId: string, page = 1, limit = 20) {
    return apiFetch<{
      data: PlaySession[];
      meta: { total: number; page: number; limit: number; totalPages: number };
    }>(`/library/${userGameId}/sessions?page=${page}&limit=${limit}`);
  }

  async function addSession(userGameId: string, payload: CreatePlaySessionPayload) {
    return apiFetch<PlaySession>(`/library/${userGameId}/sessions`, {
      method: 'POST',
      body: payload,
    });
  }

  async function removeSession(userGameId: string, sessionId: string) {
    await apiFetch(`/library/${userGameId}/sessions/${sessionId}`, {
      method: 'DELETE',
    });
  }

  return { listSessions, addSession, removeSession };
}
```
> **Dica de UX:** após `addSession` ou `removeSession`, recarregue `GET /library/${userGameId}` (ou atualize localmente `playtimeMinutes`) para manter o contador total sincronizado na tela.

---

### 7.12 Coleções Personalizadas e Públicas (`/collections`)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `GET` | `/collections/public?page&limit` | Público | Listas públicas da comunidade com `owner` seguro e `itemsCount` |
| `GET` | `/collections?page&limit` | JWT | Minhas coleções (com `items` e `game`) |
| `GET` | `/collections/:id` | Público ou JWT | Pública para todos; privada somente para o dono (`403` para terceiros) |
| `POST` | `/collections` | JWT | Cria coleção (slug gerado automaticamente se omitido) |
| `PATCH` | `/collections/:id` | JWT (dono) | Atualiza nome, slug, descrição ou visibilidade (`isPublic`) |
| `DELETE` | `/collections/:id` | JWT (dono) | Remove coleção (`204`) |
| `POST` | `/collections/:id/items` | JWT (dono) | `{ gameId, position?, note? }` — adiciona jogo à coleção |
| `DELETE` | `/collections/:id/items/:gameId` | JWT (dono) | Remove jogo da coleção (`204`) |

#### Tipos e Composable: `app/composables/useCollections.ts`
```ts
export interface CollectionOwner {
  id: string;
  name: string;
  username: string | null;
  avatarUrl: string | null;
}

export interface CollectionItem {
  id: string;
  collectionId: string;
  gameId: string;
  position: number;
  note: string | null;
  game?: { id: string; name: string; slug: string; category: string };
  createdAt: string;
}

export interface Collection {
  id: string;
  userId: string;
  user?: CollectionOwner;
  name: string;
  slug: string;
  description: string | null;
  isPublic: boolean;
  items?: CollectionItem[];
  itemsCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCollectionPayload {
  name: string;
  slug?: string;
  description?: string;
  isPublic?: boolean;
}

export function useCollections() {
  const { apiFetch } = useApi();

  const listPublic = (page = 1, limit = 20) =>
    apiFetch<{ data: Collection[]; meta: { total: number; page: number; limit: number; totalPages: number } }>(
      `/collections/public?page=${page}&limit=${limit}`,
      { skipAuth: true },
    );

  const listMine = (page = 1, limit = 20) =>
    apiFetch<{ data: Collection[]; meta: { total: number; page: number; limit: number; totalPages: number } }>(
      `/collections?page=${page}&limit=${limit}`,
    );

  const getById = (id: string) => apiFetch<Collection>(`/collections/${id}`);

  const create = (body: CreateCollectionPayload) =>
    apiFetch<Collection>('/collections', { method: 'POST', body });

  const update = (id: string, body: Partial<CreateCollectionPayload>) =>
    apiFetch<Collection>(`/collections/${id}`, { method: 'PATCH', body });

  const remove = (id: string) =>
    apiFetch(`/collections/${id}`, { method: 'DELETE' });

  const addItem = (
    collectionId: string,
    body: { gameId: string; position?: number; note?: string },
  ) =>
    apiFetch<CollectionItem>(`/collections/${collectionId}/items`, {
      method: 'POST',
      body,
    });

  const removeItem = (collectionId: string, gameId: string) =>
    apiFetch(`/collections/${collectionId}/items/${gameId}`, {
      method: 'DELETE',
    });

  return { listPublic, listMine, getById, create, update, remove, addItem, removeItem };
}
```

---

### 7.13 Perfil Gamer Público (`/users/public/:username`)

- **Configuração pelo usuário (`PATCH /users/me`):** aceita `username` (`a-z`, `0-9`, `_`, `-`, `3..40`, normalizado para lowercase) e `isProfilePublic: boolean`.
- **Página pública (`GET /users/public/:username`):** retorna **somente dados públicos** (nunca `email`, `password`, `role` ou `plan`). Retorna `404` se não existir ou estiver privado.

```ts
export interface PublicUserProfile {
  id: string;
  name: string;
  username: string;
  avatarUrl: string | null;
  createdAt: string;
  stats: {
    tournamentsCreated: number;
    matchesCreated: number;
  };
  favoriteGames: Array<{
    id: string;
    name: string;
    category: string;
  }>;
}
```

#### Exemplo SSR/SEO no Nuxt (`app/pages/u/[username].vue`)
```vue
<script setup lang="ts">
import type { PublicUserProfile } from '~/types/users';

const route = useRoute();
const config = useRuntimeConfig();
const username = computed(() => String(route.params.username));

const { data: profile, error } = await useAsyncData(
  () => `public-profile-${username.value}`,
  () =>
    $fetch<PublicUserProfile>(
      `${config.public.apiBaseUrl}/users/public/${encodeURIComponent(username.value)}`,
    ),
);

useSeoMeta({
  title: () => (profile.value ? `${profile.value.name} (@${profile.value.username})` : 'Perfil'),
  description: () =>
    profile.value
      ? `${profile.value.stats.tournamentsCreated} torneios criados • ${profile.value.stats.matchesCreated} partidas`
      : 'Perfil gamer público',
});
</script>
```

---

### 7.14 Rankings Públicos (`/rankings`) & Upgrades de Torneios

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `GET` | `/rankings?gameId=&category=&limit=20` | Público (cache `2m`) | Top jogadores por pontos (`3` vitória, `1` empate), vitórias e win-rate (`limit` `1..50`) |
| `GET` | `/tournaments/:id/standings` | Público | Agora aplica **desempate por confronto direto** antes de vitórias e saldo |
| `PATCH` | `/tournaments/:id/matches/:matchId/result` | Dono ou Admin | `{ scoreA, scoreB }` — corrige placar de confronto finalizado (em `knockout`, permitido antes de a próxima rodada ser gerada) e retorna `Tournament` completo |

#### Tipos e Composable: `app/composables/useRankings.ts`
```ts
export interface RankingEntry {
  position: number;
  userId: string;
  name: string;
  username: string | null;
  avatarUrl: string | null;
  matchesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  winRatePercent: number;
  points: number;
}

export function useRankings() {
  const { apiFetch } = useApi();

  async function fetchRankings(filters?: {
    gameId?: string;
    category?: 'sport' | 'esport' | 'board' | 'card' | 'other';
    limit?: number;
  }): Promise<RankingEntry[]> {
    const query = new URLSearchParams();
    if (filters?.gameId) query.set('gameId', filters.gameId);
    if (filters?.category) query.set('category', filters.category);
    if (filters?.limit) query.set('limit', String(filters.limit));

    const qs = query.toString();
    return apiFetch<RankingEntry[]>(`/rankings${qs ? `?${qs}` : ''}`, {
      skipAuth: true,
    });
  }

  return { fetchRankings };
}
```
> **Dica de SEO e monetização:** torne `/rankings`, `/collections` (públicas) e `/u/[username]` páginas **SSR públicas** com `<AdBanner>` (oculto automaticamente para usuários `adFree`), gerando tráfego orgânico indexável no Google.

### 7.15 Feed de Atividades do Usuário (`/users/me/activity`) & Audit Logs Admin (`/audit-logs`)

#### Feed cronológico unificado (`GET /users/me/activity?limit=20`)
Ideal para o widget *"Atividade Recente"* no Dashboard do Nuxt — une em ordem cronológica as últimas sessões de jogo, ingressos comprados, campeonatos criados, comentários e assinaturas (`limit` `1..50`).

```ts
export interface UserActivityItem {
  type:
    | 'play_session'
    | 'ticket'
    | 'tournament_created'
    | 'comment'
    | 'subscription';
  id: string;
  title: string;
  subtitle: string | null;
  actionUrl: string;
  occurredAt: string;
}

// Composable rápido
export function useActivityFeed() {
  const { apiFetch } = useApi();
  const fetchActivity = (limit = 20) =>
    apiFetch<UserActivityItem[]>(`/users/me/activity?limit=${limit}`);
  return { fetchActivity };
}
```

#### Audit Logs Financeiros e Administrativos (`GET /audit-logs` & `POST /billing/admin/reconcile` — Admin)
Para painéis de backoffice (`user.role === 'admin'`):
- **`GET /audit-logs?action=&resourceType=&actorId=&page=1&limit=20`**
- **`POST /billing/admin/reconcile`** — dispara reconciliação imediata de assinaturas canceladas expiradas e liberação de estoque de ingressos `pending` abandonados (> 30 min), retornando `{ expiredSubscriptions, releasedTickets, releasedOrders }` (também executada automaticamente a cada 1h no backend).
- Registra automaticamente: `billing.checkout`, `billing.subscription_activated`, `billing.subscription_cancelled`, `billing.webhook_processed`, `billing.coupon_created`, `billing.reconcile_expired`, `tickets.checked_in` e `users.plan_changed` (com `actorId` do Admin).

---

## 8. Checklist de Integração & Teste no Nuxt

1. **Subir / reiniciar o backend** na porta `3000` (`npm run start:dev`) — o Postgres (`5432`) já está com as **18 migrações** aplicadas (`npm run migration:run`).
2. **Copiar tipos:** `docs/contracts/api.types.d.ts` → `app/types/api.types.d.ts`.
3. **Auth:** testar cadastro em `http://localhost:3001/register` e login em `/login` (sem erro de CORS; `user.createdAt`/`updatedAt` presentes).
4. **Torneios:** criar torneio, inscrever 2+ participantes, iniciar (`POST /start`), registrar placar (`POST /matches/:matchId/result` retorna `Tournament` completo) e conferir `/standings`.
5. **Anúncios (`adFree`):** criar `useAds()` + `AdBanner.vue` consumindo `GET /ads/config` e `GET /ads/serve` (e rastreando impressão/clique).
6. **Faturamento (Sandbox):** criar tela de planos chamando `POST /billing/checkout` (`basic`/`pro`) + botão sandbox `POST /billing/sandbox/confirm/:subscriptionId`, chamando `syncEntitlements()` em seguida e validando que `GET /ads/config` muda de `showAds: true` para `showAds: false`.
7. **Patrocinadores (Pro):** exibir o campo `sponsors` (máx. 5) na criação/edição de torneios apenas quando `plan.features.customSponsors === true`.
8. **Rotas de retorno Mercado Pago (Produção):** criar páginas `/billing/success`, `/billing/failure` e `/billing/pending`.
9. **Esqueci a senha:** `/forgot-password` e `/reset-password` já podem chamar `POST /auth/forgot-password` e `POST /auth/reset-password` (em dev, a resposta traz `sandboxResetToken`).
10. **LGPD (Produção):** exibir banner de consentimento de cookies antes de ativar scripts do Google AdSense.
11. **Contratos atualizados:** confirmar que `app/types/api.types.d.ts` contém os **98 paths / 128 operações / 51 schemas / 17 tags** atuais.
12. **Convites & Inscrição paga:** compartilhar `/tournaments/join/:inviteCode` (e `/matches/join/:inviteCode`), validar entrada com `paymentStatus: 'pending_payment'`, gerar checkout via `POST /tournaments/:id/participants/entry-checkout` e confirmar via webhook `entry_*` ou botão do organizador (`confirm-payment`).
13. **Ingressos QR & Check-in:** criar lote → comprar em `/tickets/checkout` → confirmar sandbox → abrir `/tickets/me` exibindo QR Code (`ticket.code`) → validar check-in (`200`), testar reuso (`409`) e conferir `/tournaments/:id/tickets/summary`.
14. **Comentários & Notificações:** publicar comentário raiz + resposta em 1 nível (`parentId`), testar moderação pelo organizador e validar badge `unreadCount` + `actionUrl` no sino do header.
15. **Recuperação de senha:** testar `/forgot-password` → redirecionamento com `sandboxResetToken` → `/reset-password` → novo login (`200`) e reuso do mesmo token (`400`).
16. **Sessões de jogo:** registrar sessão em `/library/:id/sessions`, validar soma automática em `playtimeMinutes` e reversão ao excluir a sessão.
17. **Coleções:** criar coleção pública (`POST /collections`), adicionar jogos (`/items`) e confirmar exibição em `/collections/public` (e bloqueio `403` para coleções privadas de terceiros).
18. **Perfil público, Rankings & Correção de placar:** definir `username` em `/users/me`, abrir `/u/[username]` (SSR sem `email`), exibir `/rankings` com filtros por jogo/categoria e botão *"Corrigir placar"* (`PATCH /tournaments/:id/matches/:matchId/result`) para o organizador.
19. **Cupons promocionais:** adicionar campo de cupom na tela de planos chamando `GET /billing/coupons/validate?code=...&planId=...` para mostrar o desconto antes de enviar `couponCode` no `POST /billing/checkout`.
20. **Check-in pré-torneio & Notificação de início:** exibir botão *"Fazer check-in"* (`POST /tournaments/:id/participants/check-in`) para participantes confirmados e verificar chegada da notificação `tournament_started` ao iniciar o campeonato.
21. **Dashboard Activity Feed & Backoffice Audit:** consumir `GET /users/me/activity` no dashboard do usuário e `GET /audit-logs` + `/billing/admin/coupons` + `POST /billing/admin/reconcile` no painel Admin.
22. **Construtor de Regras Estruturadas:** substituir qualquer textarea JSON no cadastro de Jogos (`rules`) e Torneios (`customRules`) pelo `<RuleBuilder>` alimentado por `GET /games/rule-types` (`number`, `text`, `boolean`, `list`).
23. **Enterprise sob Demanda:** exibir `"Sob consulta"` + botão **"Falar com vendas"** no card Enterprise enviando para `POST /plans/enterprise-inquiry` (e painel Admin em `/plans/admin/enterprise-inquiries`).
24. **Cancelamento & Reativação:** usar `cancellationOptions` de `GET /billing/subscription` para exibir escolha entre `end_of_period` e `immediate`, checkbox de reembolso nos primeiros 7 dias (`withinRefundWindow`), motivos de cancelamento e botão **"Desfazer cancelamento"** (`POST /billing/subscription/reactivate`).
