# Beauty Room — Site Oficial, Agendamento e Clube Fidelidade

Aplicação web do estúdio **Beauty Room** (`https://www.beautyroom.com.br`), construída em **SvelteKit (`@sveltejs/adapter-node`)** + **MongoDB** em Docker, rodando atrás de **Cloudflare** e **Traefik** com **Docker Secrets** (zero arquivo `.env` em produção).

## Estrutura do Repositório

- `beautyroom-svelte/` — Aplicação principal SvelteKit em produção (`/`, `/conta`, `/admin`, `/comprovante/[id]`, APIs).
- `docker-compose.vps.yml` — Orquestração do container `beautyroom-web` na VPS com Traefik, rate limit e Docker Secrets.
- `.github/workflows/deploy.yml` — Pipeline CI/CD (testes, `svelte-check`, build e deploy automático na branch `main`).
- `google_apps_script_sincronizacao.js` — Script v2 endurecido para sincronização bidirecional com o Google Agenda.

## Desenvolvimento Local

```bash
cd beautyroom-svelte
npm install
npm test
npm run check
npm run dev
```

## Observabilidade (GlitchTip)

O projeto possui integração nativa com **GlitchTip 7** (protocolo compatível com Sentry) implementada em `beautyroom-svelte/src/lib/server/glitchtip.ts` usando apenas `fetch` nativo do Node.js (zero dependências externas de runtime como `@sentry/*`).

### Como ativar

- **Produção (GitHub Secrets → Docker Secret)**: cadastre o secret **`GLITCHTIP_DSN`** em *Settings → Secrets and variables → Actions* no formato `https://<chave>@gtip.jnrtec.com.br/<idProjeto>`. No próximo deploy na `main`, o workflow grava automaticamente `/etc/beautyroom/secrets/glitchtip_dsn` (`chmod 0400`) e injeta `APP_RELEASE` com o SHA do commit.
- **Desenvolvimento local**: opcionalmente defina `GLITCHTIP_DSN` em `beautyroom-svelte/.env` (arquivo ignorado pelo Git).
- **Sem `GLITCHTIP_DSN`**: toda a integração opera em **modo no-op** — nenhuma chamada de rede é disparada e dev/CI/testes seguem sem efeito colateral.
- **Amostragem de Performance**: controlada por `GLITCHTIP_TRACES_RATE` (`0` a `1`, padrão `1`).

### O que é coletado

| Aba no GlitchTip | Origem | Detalhes |
|---|---|---|
| **Issues (Erros)** | `hooks.server.ts` (`handleError`), `hooks.client.ts` + `POST /api/erros` | Todos os erros do servidor (exceto 404) e até 5 erros por aba do navegador (rate limit de 10 req/min por IP em `/api/erros`, sem expor o DSN ao cliente). |
| **Logs** | `hooks.server.ts`, rotas de auth/admin, `console.warn/error` e espelho de `point_ledger` (MongoDB) | Categorias `acesso` (ignorando `/_app/*`, estáticos e `/api/health`), `autenticacao`, `auditoria`, `seguranca` e `console`, enviados em envelopes NDJSON com buffer de 5s / 100 itens (teto 1000). |
| **Performance** | `hooks.server.ts` (`registrarTransacao`) | Transações `http.server` correlacionadas com `x-trace-id` / `trace_id` (32 hex) e release (`APP_RELEASE`). |

### Privacidade e LGPD

Antes de qualquer envio, `mascararTexto` substitui automaticamente:
- E-mails → `[e-mail]`
- CPF → `[documento]`
- Telefones brasileiros → `[telefone]`
- Tokens / credenciais hex 32+ chars → `[token]`

Senhas, hashes, cookies, cabeçalhos `Authorization`/`Cookie`, corpos de requisição e dados de pagamento **nunca** são enviados.
