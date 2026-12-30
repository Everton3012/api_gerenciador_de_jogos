# Guia de Integração com Frontend Nuxt (SSR + Client)

Este documento descreve como integrar um aplicativo **Nuxt (3/4)** ao backend NestJS 12 de forma tipada, segura e resiliente.

## 1. Portas, Variáveis e CORS em Desenvolvimento

Como Nuxt e NestJS usam porta `3000` por padrão, no setup atual:
- **Backend NestJS:** `PORT=3000`
- **Frontend Nuxt:** `devServer.port = 3001` (`http://localhost:3001`)
- **`.env` do backend:**
  ```env
  PORT=3000
  FRONTEND_URL=http://localhost:3001
  CORS_ORIGIN=http://localhost:3001,http://localhost:3000,http://localhost:5173
  BILLING_SANDBOX_MODE=true
  ```
- Em desenvolvimento (`NODE_ENV !== 'production'`), `src/config/cors.config.ts` garante `localhost:3000`, `localhost:3001` e `localhost:5173` (e `127.0.0.1` equivalentes) mesmo que `CORS_ORIGIN` esteja restrito.
- **`nuxt.config.ts`:**
  ```ts
  export default defineNuxtConfig({
    runtimeConfig: {
      public: {
        apiBaseUrl: process.env.NUXT_PUBLIC_API_BASE_URL || 'http://localhost:3000',
      },
    },
  });
  ```

## 2. Contratos Tipados a partir do OpenAPI

Gere os tipos sempre que o backend mudar:
```powershell
npm run contracts:generate
```
Copie ou compartilhe `docs/contracts/api.types.d.ts` no projeto Nuxt (ex.: `types/api.types.d.ts`). Ele expõe `paths` e `components['schemas']` gerados diretamente da especificação real (`docs/openapi.json`) via `openapi-typescript`.

## 3. Plugin `$fetch` com Fila Única de Refresh Token (Single-Flight)

Como `POST /auth/refresh` **rotaciona e revoga imediatamente** o `refresh_token` anterior, chamadas paralelas que recebam `401` devem compartilhar a mesma Promise de refresh:

```ts
// plugins/api.ts (Nuxt)
let refreshPromise: Promise<string | null> | null = null;

export default defineNuxtPlugin(() => {
  const config = useRuntimeConfig();
  const accessToken = useCookie<string | null>('access_token');
  const refreshToken = useCookie<string | null>('refresh_token');

  async function refreshAccessToken(): Promise<string | null> {
    if (!refreshToken.value) return null;
    if (!refreshPromise) {
      refreshPromise = $fetch<{ access_token: string; refresh_token: string }>(
        `${config.public.apiBaseUrl}/auth/refresh`,
        {
          method: 'POST',
          body: { refresh_token: refreshToken.value },
        },
      )
        .then((tokens) => {
          accessToken.value = tokens.access_token;
          refreshToken.value = tokens.refresh_token;
          return tokens.access_token;
        })
        .catch(() => {
          accessToken.value = null;
          refreshToken.value = null;
          return null;
        })
        .finally(() => {
          refreshPromise = null;
        });
    }
    return refreshPromise;
  }

  const api = $fetch.create({
    baseURL: config.public.apiBaseUrl,
    onRequest({ options }) {
      const headers = new Headers(options.headers);
      headers.set('Accept-Language', 'pt-br');
      if (accessToken.value) {
        headers.set('Authorization', `Bearer ${accessToken.value}`);
      }
      options.headers = headers;
    },
    async onResponseError({ request, options, response }) {
      if (response.status === 401 && refreshToken.value && !(options as any)._retried) {
        const newToken = await refreshAccessToken();
        if (newToken) {
          (options as any)._retried = true;
          return $fetch(request, {
            ...options,
            headers: { ...Object.fromEntries(new Headers(options.headers)), Authorization: `Bearer ${newToken}` },
          });
        }
      }
    },
  });

  return { provide: { api } };
});
```

## 4. Página OAuth Callback no Nuxt (`/auth/callback`)

Execute a troca **somente no client (`onMounted`)** para evitar consumo duplicado do one-time code em SSR:

```vue
<script setup lang="ts">
const route = useRoute();
const { $api } = useNuxtApp();
const accessToken = useCookie<string | null>('access_token');
const refreshToken = useCookie<string | null>('refresh_token');

onMounted(async () => {
  const code = String(route.query.code || '');
  if (!code) return navigateTo('/login?error=missing_code');

  try {
    const res = await $api<{ access_token: string; refresh_token: string }>(
      '/auth/oauth/exchange',
      { method: 'POST', body: { code } },
    );
    accessToken.value = res.access_token;
    refreshToken.value = res.refresh_token;
    await navigateTo('/dashboard');
  } catch {
    await navigateTo('/login?error=oauth_exchange_failed');
  }
});
</script>
```

## 5. Checklist de Erros Comuns no Nuxt

1. **Cadastro (`POST /auth/register`):** envie **apenas** `{ name, email, password }` — remova `confirmPassword` antes do envio (`forbidNonWhitelisted: true` retorna `400`).
2. **Edição de perfil (`PATCH /users/me`):** envie apenas `{ name?, email?, avatarUrl? }`.
3. **Feature gating SaaS:** carregue `GET /plans/my-plan` após o login para controlar visualmente `knockoutMode`, `advancedStats` e barras de uso (`usage.matchesThisMonth`, `usage.tournamentsThisMonth`).
4. **Rastreamento de bugs:** exiba ou logue `error.data?.requestId` (e header `X-Request-Id`) para correlacionar erros do Nuxt com os logs do NestJS.
