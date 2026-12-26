---
name: gaming-external-integrations
description: >-
  Use this skill when evaluating, designing, or implementing integrations with
  external gaming APIs (RAWG, IGDB, Steam Web API, GOG, Epic, Xbox, PlayStation)
  in api_gerenciador_de_jogos.
---

# External Gaming APIs — Viability & Safe Integration

Diretrizes oficiais de viabilidade, limites, privacidade e resiliência para integrações externas de jogos.

## Critérios de Ativação
- Planejar ou implementar importação de metadados de jogos ou sincronização de contas externas.
- Avaliar solicitações envolvendo Steam, IGDB, RAWG, GOG, Epic Games, Xbox ou PlayStation.

## Matriz de Viabilidade Oficial
- **RAWG (`api.rawg.io/api`) — Viável (Catálogo):** API key via env (`RAWG_API_KEY`), grátis até 100k MAU / 500k views/mês, exige atribuição com link ativo para RAWG. Ideal para enriquecer catálogo global com cache longo (24h).
- **IGDB (`api.igdb.com/v4`) — Viável com licença:** Twitch OAuth2 Client Credentials (`Client-ID` + Bearer), limite rígido de **4 req/s** e **8 concorrentes** (`429`). Gratuito apenas para uso **não comercial** (comercial exige contrato com `partner@igdb.com`).
- **Steam Web API (`IPlayerService/GetOwnedGames/v1`) — Viável apenas para perfis públicos:** requer `STEAM_API_KEY` + 64-bit SteamID; perfis/jogos privados retornam `HTTP 200 {"response":{}}`. Sempre valide `ISteamUser/GetPlayerSummaries` (`communityvisibilitystate === 3`) e informe o usuário quando a biblioteca estiver privada.
- **GOG, Epic Games, Xbox, PlayStation — NÃO implementar sem acordo oficial:** não oferecem API pública oficial para leitura de biblioteca privada por terceiros. **Proibido** usar scraping, cookies não oficiais (`npsso`) ou wrappers reversos.

## Procedimento Operacional
1. **Isolamento:** toda integração fica em provider dedicado dentro de `src/integrations/`, opcional via env vars (nunca quebrar boot sem credenciais).
2. **Resiliência:** use `AbortSignal.timeout(5000)`, cache agressivo por ID/query no `CACHE_MANAGER`, degradação graciosa (fallback para catálogo local) e nunca exponha API keys ao frontend Nuxt.
3. **Privacidade:** nunca assuma acesso a bibliotecas privadas e só sincronize contas com consentimento explícito do usuário.

## Critérios de Validação
- Nenhuma credencial externa hardcoded ou retornada em responses/logs.
- Timeout explícito e tratamento de `429`/`5xx` testados com `fetch` mockado.
