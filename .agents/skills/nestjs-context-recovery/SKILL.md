---
name: nestjs-context-recovery
description: >-
  Use this skill at the start of a new session or handoff to quickly recover
  the exact architecture, active modules, migrations, contracts, and test gates
  of api_gerenciador_de_jogos.
---

# Context Recovery & Repository Intelligence

Runbook rápido para retomar o contexto completo do backend sem suposições.

## Critérios de Ativação
- Início de nova conversa ou transferência entre agentes.
- Antes de propor grandes refatorações ou novos módulos.

## Procedimento Operacional
1. Leia `AGENTS.md` (regras canônicas) e `docs/backend/HANDOFF.md` (estado mais recente e prioridades).
2. Verifique versão de runtime e árvore Git:
   - `node -v; git status --short; git log -n 5 --oneline`
3. Inspecione os módulos registrados em `src/app.module.ts` e as migrações em `src/migrations/` (nunca presuma endpoints sem ler os controllers).
4. Confira contratos reais em `docs/openapi.json` e `docs/backend/API_CONTRACTS.md`.
5. Execute o baseline antes de editar:
   - `npm run lint:check`
   - `npm run build`
   - `npm run test`

## Critérios de Validação
- Inventário real de módulos, migrações e testes confirmado antes da primeira alteração de código.
