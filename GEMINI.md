# GEMINI.md

Instruções específicas para agentes Gemini / Antigravity neste repositório (**Backend NestJS 12** para o frontend **Nuxt**).

A fonte canônica de arquitetura, segurança, banco de dados, cache, contratos OpenAPI e convenções está em [AGENTS.md](./AGENTS.md) — leia-o antes de alterar código. Para retomar contexto rapidamente, consulte também [docs/backend/HANDOFF.md](./docs/backend/HANDOFF.md).

## Skills do Projeto (`.agents/skills/`)

- **Arquitetura & Banco:** `nestjs-architecture`, `nestjs-database-typeorm`, `typeorm-migrations`
- **API & Nuxt:** `nestjs-api-contracts`, `nestjs-nuxt-integration`
- **Segurança & Performance:** `nestjs-security-owasp`, `nestjs-performance-caching`
- **Domínio Gamer:** `gaming-domain-library`, `gaming-external-integrations`
- **Testes, DevOps & Continuidade:** `nestjs-testing-suite`, `nestjs-devops-production`, `nestjs-context-recovery`, `nestjs-module-generator`, `api-quality-gate`

## Notas de Ambiente (Windows / PowerShell)

- O shell padrão local é Windows PowerShell 5.1: não use `&&`/`||` nem utilitários POSIX (`rm -rf`, `grep`, `head`); use `;` checando `$LASTEXITCODE` e cmdlets do PowerShell.
- Runtime exigido: Node.js `>= 24.9.0` (Jest roda via `node --experimental-vm-modules` devido ao ESM do NestJS 12).
- Gate obrigatório antes de finalizar: `npm run lint:check`, `npm run typecheck`, `npm run build`, `npm run test -- --coverage` e (quando mudar contratos) `npm run contracts:generate`.
