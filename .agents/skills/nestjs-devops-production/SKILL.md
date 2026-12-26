---
name: nestjs-devops-production
description: >-
  Use this skill when working with Dockerfile, docker-compose.yml, GitHub
  Actions CI, health checks, environment validation, structured logging, or
  production readiness in api_gerenciador_de_jogos.
---

# DevOps, Observability & Production Readiness

Padrões de containerização, CI, health checks, rastreabilidade de requisições e prontidão para produção.

## Critérios de Ativação
- Alterar `Dockerfile`, `docker-compose.yml`, `.github/workflows/ci.yml`, `.env*.example`, `src/config/env.validation.ts` ou middleware de logging.
- Preparar deploy ou diagnosticar falhas de inicialização em produção.

## Procedimento Operacional
1. **Runtime padronizado:** Node `>= 24.9.0` (`node:24-alpine` no `Dockerfile`, `node-version: '24'` no CI, `"engines"` no `package.json`).
2. **Container multi-stage seguro:** builder compila `dist/` (incluindo `dist/i18n/`), runner instala somente dependências de produção (`npm ci --omit=dev`) e roda como usuário não-root (`USER node`).
3. **Validação de ambiente no boot:** `src/config/env.validation.ts` valida variáveis obrigatórias antes de abrir portas. Nunca commite `.env` ou `.env.test`.
4. **Healthcheck e rastreabilidade:**
   - `GET /health` valida `SELECT 1` no PostgreSQL (retorna `503` se indisponível).
   - `RequestIdMiddleware` propaga/gera `X-Request-Id` e registra método, rota, status e duração (ms) sem vazar headers/body sensíveis.
5. **Migrações em produção:** mantenha `DATABASE_MIGRATIONS_RUN=false` em réplicas web e execute `npm run migration:run` como etapa dedicada de release.

## Exemplo Prático
```powershell
docker compose up -d
npm run build
npm run migration:run
npm run start:prod
```

## Critérios de Validação
- `npm run build` gera `dist/main.js` e `dist/i18n/{pt-br,en,es}/*.json`.
- `.github/workflows/ci.yml` executa `npm ci`, `npm run lint:check`, `npm run build` e `npm run test -- --coverage`.
