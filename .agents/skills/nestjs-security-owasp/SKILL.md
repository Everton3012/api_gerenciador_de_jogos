---
name: nestjs-security-owasp
description: >-
  Use this skill when implementing or auditing authentication, authorization,
  RBAC, BOLA/ownership isolation, JWT/OAuth2 flows, rate limiting, CORS,
  Helmet, or secrets hygiene in api_gerenciador_de_jogos.
---

# NestJS Security & OWASP API Top 10

Checklist e controles obrigatórios para blindar a API contra as principais vulnerabilidades OWASP API Security.

## Critérios de Ativação
- Alterar `src/auth/`, `src/users/`, guards, DTOs públicos ou configuração HTTP em `src/main.ts`.
- Revisar isolamento de dados por usuário (`library`, `matches`, `tournaments`, `statistics`).
- Auditar segurança antes de release.

## Procedimento Operacional
1. **API1 (BOLA / Ownership):** toda leitura/mutação de recurso pessoal (`library`, `GET /users/:id`, `PATCH/DELETE /matches/:id`, `PATCH/DELETE /tournaments/:id`) exige `resource.userId === currentUser.id` (ou `createdById === currentUser.id || currentUser.role === UserRole.ADMIN`).
2. **API2 (Broken Authentication):**
   - Access tokens carregam `type: 'access'` (TTL curto `15m`); refresh tokens carregam `type: 'refresh'` + `jti` único + segredo separado (`JWT_REFRESH_SECRET`) + rotação e revogação em logout.
   - OAuth2 usa one-time exchange code (TTL 60s, uso único) via `POST /auth/oauth/exchange` — jamais JWT em query string.
   - Valide sempre `user.isActive === true`.
3. **API3 (Mass Assignment / Excessive Data Exposure):**
   - Separe DTOs de auto-edição (`UpdateProfileDto`) dos DTOs administrativos (`UpdateUserDto`).
   - Jamais exponha `password` (mantenha `select: false` + `@Exclude()` + `ClassSerializerInterceptor`).
4. **API4 (Rate Limiting):** mantenha `ThrottlerGuard` global e aplique `@Throttle` mais restrito em rotas críticas de autenticação (`login`, `register`, `refresh`, `oauth/exchange`).
5. **API5 (BFLA / RBAC):** rotas administrativas exigem `@UseGuards(JwtAuthGuard, RolesGuard)` + `@Roles(UserRole.ADMIN)`.
6. **Segredos e Logs:** proibido logar `password`, hashes, tokens JWT ou `clientSecret`; valide env vars no boot (`src/config/env.validation.ts`).

## Exemplo Prático
```ts
@Post('login')
@Throttle({ default: { limit: 10, ttl: 60000 } })
@HttpCode(HttpStatus.OK)
login(@Body() loginDto: LoginDto, @I18nLang() lang: string) {
  return this.authService.login(loginDto, lang);
}
```

## Critérios de Validação
- `src/common/security.spec.ts` e `src/auth/guards/roles.guard.spec.ts` passam 100%.
- Busca por `console.log` e `SELECT u.*` em `src/` retorna zero ocorrências.
