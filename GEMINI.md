# GEMINI.md

Instruções específicas para agentes Gemini / Antigravity neste repositório.

A fonte canônica de arquitetura, regras de segurança, banco de dados, cache e convenções está em [AGENTS.md](./AGENTS.md) — leia e siga todas as diretrizes lá definidas antes de editar código.

## Skills do Projeto

- [typeorm-migrations](./.agents/skills/typeorm-migrations/SKILL.md) — criar, ordenar e validar migrações TypeORM/PostgreSQL com segurança.
- [api-quality-gate](./.agents/skills/api-quality-gate/SKILL.md) — checklist de segurança, cache, i18n e validação de build/lint/testes antes de encerrar uma tarefa.

## Notas de Ambiente (Windows / PowerShell)

- O shell padrão local é Windows PowerShell 5.1: não use `&&`/`||` nem utilitários POSIX (`rm -rf`, `grep`, `head`); use `;` checando `$LASTEXITCODE` e cmdlets do PowerShell.
- Banco de dev (`5432`) e banco de testes (`5433`) estão definidos em `docker-compose.yml`.
- Testes unitários (`npm run test`) não dependem de PostgreSQL ativo.
- Antes de finalizar alterações, execute `npm run lint:check`, `npm run build` e `npm run test -- --coverage`.
