# 📱 Guia de Integração App Mobile (Android & iOS) — API Gerenciador de Jogos

Guia completo para conectar aplicativos **Flutter, React Native / Expo, Capacitor / Ionic, Swift (iOS) ou Kotlin (Android)** à **API Gerenciador de Jogos**.

> **Contratos OpenAPI 3:** `docs/openapi.json` (**98 paths**, **128 operações**, **51 schemas**, **17 tags**) — compatível com geradores automáticos para Dart/Flutter (`openapi-generator`), Swift, Kotlin e TypeScript (`docs/contracts/api.types.d.ts`).

---

## 1. Headers Padrão do App Mobile

Envie estes headers em todas as requisições do app:

```http
Authorization: Bearer <access_token>
Content-Type: application/json
Accept-Language: pt-br
X-App-Platform: android
X-App-Version: 1.0.0
```

- **Auth 100% stateless:** guarde `access_token` (`15m`) e `refresh_token` (`30d`) em armazenamento seguro nativo (**Keychain** no iOS / **EncryptedSharedPreferences / Keystore** no Android).
- **Renovação automática:** ao receber `401`, chame `POST /auth/refresh` com `{ "refresh_token": "..." }` (rotacionado a cada uso) e refaça a requisição original.
- **CORS WebView / Capacitor / Ionic:** em desenvolvimento `capacitor://localhost` e `ionic://localhost` já estão liberados automaticamente. Em produção, inclua-os em `CORS_ORIGIN` se o app rodar em WebView.

---

## 2. Bootstrap & Force-Update (`GET /mobile/config`)

Chame logo na abertura (splash screen) do app, sem rate limit (`@SkipThrottle()`):

```http
GET /mobile/config?platform=android
X-App-Version: 1.0.0
```

Resposta `200`:
```json
{
  "platform": "android",
  "currentVersion": "1.0.0",
  "minSupportedVersion": "1.2.0",
  "latestVersion": "1.5.0",
  "forceUpdate": true,
  "updateAvailable": true,
  "maintenanceMode": false,
  "maintenanceMessage": null,
  "storeUrl": "https://play.google.com/store/apps/details?id=...",
  "features": {
    "oauthDeepLinkEnabled": true,
    "pushNotificationsEnabled": true,
    "admobEnabled": true
  }
}
```

- Se `maintenanceMode === true`: exiba tela de manutenção com `maintenanceMessage`.
- Se `forceUpdate === true`: bloqueie o app com modal de atualização apontando para `storeUrl`.
- Se `updateAvailable === true` (e `forceUpdate === false`): exiba banner suave sugerindo atualização.

---

## 3. Push Notifications & Registro de Dispositivos (`/notifications/devices`)

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| `POST` | `/notifications/devices` | JWT | Registra ou atualiza token push (`fcm`, `expo` ou `apns`). Tokens `ExponentPushToken[...]` são detectados automaticamente como `provider: "expo"`. |
| `GET` | `/notifications/devices` | JWT | Lista dispositivos ativos do usuário (sem expor o token bruto) |
| `POST` | `/notifications/devices/unregister` | JWT | Body `{ "token": "..." }` — **chamar no logout do app** para parar de receber pushes naquele celular |
| `DELETE` | `/notifications/devices/:id` | JWT | Remove um dispositivo específico pelo `id` |

### Exemplo no login do App
```json
// POST /notifications/devices
{
  "token": "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]",
  "platform": "android",
  "deviceName": "Pixel 9 Pro",
  "appVersion": "1.5.0"
}
```
> Se outro usuário fizer login no mesmo aparelho, o backend transfere automaticamente o `token` para o novo `userId` (sem duplicidade). Tokens inválidos (`DeviceNotRegistered`) são marcados automaticamente como `isActive: false`.

### Eventos que disparam Push + In-App automaticamente
- Ingresso confirmado (`ticket_confirmed`)
- Inscrição paga em torneio confirmada (`system`)
- Campeonato iniciado (`tournament_started`)
- Novo comentário ou resposta (`new_comment`)

---

## 4. Login Social OAuth2 com Deep Link

Para abrir o OAuth2 no navegador do sistema (**ASWebAuthenticationSession** no iOS / **Chrome Custom Tabs** no Android) e retornar diretamente ao app:

1. Configure o deep link na variável do backend:
   ```env
   MOBILE_ALLOWED_REDIRECT_URIS=jogosapp://auth/callback,jogosapp://billing
   ```
2. Abra a URL informando `?redirectUri=`:
   ```text
   https://api.seudominio.com.br/auth/google?redirectUri=jogosapp%3A%2F%2Fauth%2Fcallback
   ```
   *(Funciona igualmente para `/auth/facebook` e `/auth/discord`.)*
3. Após o login, a API valida o `redirectUri` novamente contra a whitelist (bloqueando open redirect) e redireciona para:
   ```text
   jogosapp://auth/callback?code=<one-time-uuid-60s>
   ```
4. O app intercepta o deep link e troca o `code` pelos tokens JWT:
   ```http
   POST /auth/oauth/exchange
   { "code": "<one-time-uuid>" }
   ```

> **Nota App Store (Apple):** se o app iOS exibir login com Google, Facebook ou Discord, a política da Apple exige oferecer também **"Sign in with Apple"**.

---

## 5. Anúncios Mobile (Google AdMob + Banners Diretos — `/ads`)

Consulte `GET /ads/config?platform=android` (ou `?platform=ios`) enviando o Bearer token se o usuário estiver logado:

```json
{
  "platform": "android",
  "showAds": true,
  "adFree": false,
  "adsenseClientId": null,
  "admob": {
    "appId": "ca-app-pub-...",
    "bannerUnitId": "ca-app-pub-.../...",
    "interstitialUnitId": "ca-app-pub-.../..."
  },
  "provider": "admob_and_direct"
}
```
- Quando o usuário for assinante (`basic`, `pro` ou `enterprise`), a API retorna **`showAds: false`, `adFree: true`, `admob: null`** — **não inicialize nem exiba anúncios AdMob**.
- Campanhas diretas (`GET /ads/serve?slot=home_banner&category=esport`) + tracking (`POST /ads/:id/impression` e `POST /ads/:id/click`) funcionam nativamente no app.

---

## 6. Checkouts com Deep Link & Política das Lojas (IAP)

Os 3 fluxos de checkout Mercado Pago aceitam `returnUrl` opcional (validado contra `MOBILE_ALLOWED_REDIRECT_URIS`):
- `POST /billing/checkout` → `{ "planId": "pro", "couponCode?": "...", "returnUrl": "jogosapp://billing" }`
- `POST /tickets/checkout` → `{ "batchId": "...", "quantity": 2, "returnUrl": "jogosapp://billing" }`
- `POST /tournaments/:id/participants/entry-checkout` → `{ "returnUrl": "jogosapp://billing" }`

Ao finalizar o pagamento no navegador/WebView, o Mercado Pago retorna para:
- `jogosapp://billing/success?ref=...`
- `jogosapp://billing/failure?ref=...`
- `jogosapp://billing/pending?ref=...`

> **Política Apple App Store / Google Play:**
> - **Ingressos e inscrições de eventos presenciais:** podem usar Mercado Pago diretamente no app.
> - **Assinaturas digitais (`basic`/`pro`, `adFree`) vendidas dentro do app:** as lojas exigem **In-App Purchase (StoreKit / Play Billing / RevenueCat)**. O banco de dados (`billing_provider_enum`) já possui os valores `apple_iap`, `google_play` e `revenuecat` preparados para quando você publicar nas lojas.

---

## 7. Fluxos Nativos Prontos para o App

- **Leitor de QR Code na portaria:** leia o código `TKT-...` da câmera e envie para `POST /tickets/check-in` (`200` válido / `409` já utilizado).
- **Carteira de ingressos:** `GET /tickets/me` retorna os códigos `ticket.code` para renderizar o QR Code offline na tela do comprador.
- **Regras estruturadas:** `GET /games/rule-types` retorna os 4 tipos (`number`, `text`, `boolean`, `list`) para montar inputs nativos sem JSON livre.
- **Enterprise sob demanda:** `GET /plans/compare` traz `priceDisplay: "Sob consulta"` e `contactSales`; o botão comercial chama `POST /plans/enterprise-inquiry`.
