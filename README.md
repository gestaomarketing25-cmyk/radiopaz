# Rádio Paz FM 98.1 — site + painel

- Site do ouvinte: `/`
- Painel do administrador: `/admin.html` (não tem link no site; guarde o endereço)

## Configuração na Vercel (uma vez só)

1. **Banco de dados**: no projeto da Vercel, vá em **Storage → Create Database → Upstash for Redis** (plano Free) e conecte ao projeto.
   Isso cria sozinho as variáveis `KV_REST_API_URL` e `KV_REST_API_TOKEN`.
2. **Senha do painel**: em **Settings → Environment Variables**, crie `ADMIN_PASSWORD` com a senha que você quiser.
3. Faça um novo deploy (**Deployments → ⋯ → Redeploy**) para as variáveis valerem.
4. Abra `/admin.html`, entre com a senha e, em **Stream e contato**, cole o link da Zeno (`https://stream.zeno.fm/...`).

Tudo que for alterado no painel (banners, promoções, programação, contato, redes) aparece para todos os
ouvintes, no celular e no computador, em até 30 segundos.

## Estrutura
- `index.html`, `assets/site.js` — site do ouvinte
- `admin.html`, `assets/admin.js` — painel
- `assets/core.js` — programação padrão (PDF), horário de Brasília, metadados
- `api/` — funções da Vercel (estado público, painel, contagem de cliques, músicas tocadas, imagens)
- `lib/redis.js` — acesso ao Upstash Redis
