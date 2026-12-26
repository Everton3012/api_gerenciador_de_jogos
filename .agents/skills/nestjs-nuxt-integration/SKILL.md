---
name: nestjs-nuxt-integration
description: >-
  Use this skill when preparing API contracts, CORS, auth/refresh flows, OAuth
  callbacks, error responses, or TypeScript types consumed by the Nuxt frontend.
---

# NestJS ↔ Nuxt Integration Guide

Regras para manter compatibilidade total entre este backend NestJS 12 e o frontend Nuxt (SSR + Client).

## Critérios de Ativação
- Alterar CORS, autenticação, refresh tokens, OAuth callbacks, headers ou contratos consumidos pelo Nuxt.
- Atualizar `docs/backend/NUXT_INTEGRATION.md`, `docs/openapi.json` ou `docs/contracts/api.types.d.ts`.

## Procedimento Operacional
1. **Portas e CORS:**
   - Nuxt e NestJS ambos usam porta `3000` por padrão — em dev, configure `PORT=3001` no backend (ou Nuxt em `3001`) e mantenha ambas em `CORS_ORIGIN`.
   - Permita `credentials: true`, headers `Content-Type, Authorization, Accept-Language, x-lang, X-Request-Id` e exponha `X-Request-Id`.
2. **Rotação de `refresh_token` no Nuxt:**
   - Como `POST /auth/refresh` invalida o token anterior imediatamente, o plugin `$fetch` do Nuxt **deve** serializar refreshes concorrentes em uma única Promise compartilhada (single-flight lock).
3. **OAuth2 One-Time Code:**
   - O backend redireciona para `${FRONTEND_URL}/auth/callback?code=<uuid>`.
   - A página Nuxt `/auth/callback` (client-only `onMounted` para evitar double-call em SSR) envia `POST /auth/oauth/exchange` com `{ code }`.
4. **Tipagem sincronizada sem divergência:**
   - Gere `docs/openapi.json` (`npm run openapi:export`) e `docs/contracts/api.types.d.ts` (`npm run contracts:generate`) e copie/importe os tipos gerados no Nuxt.
5. **Campos extras rejeitados:** `forbidNonWhitelisted: true` rejeita campos como `confirmPassword` — sanitize o payload no composable Nuxt antes do `POST`/`PATCH`.

## Critérios de Validação
- `docs/openapi.json` e `docs/contracts/api.types.d.ts` atualizados após qualquer alteração de contrato.
- `docs/backend/NUXT_INTEGRATION.md` reflete os endpoints reais sem inventar rotas.
