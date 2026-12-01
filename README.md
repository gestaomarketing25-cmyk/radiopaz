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

## Notícias da Cidade

- Portal: `/noticias`. Editorias em `/noticias/editoria/<editoria>` e matérias em `/noticias/<slug>`.
- Acesse a aba **Notícias** em `/admin.html#noticias`. Ela reutiliza a senha e o Upstash do site. A aba publica PDFs, permite corrigir e retirar matérias do ar, e mostra cliques, atividade diária e ranking de 7 ou 30 dias.
- Importe o PDF editorial com texto selecionável e fotos incorporadas. O modelo da redação usa categoria, título, linha fina, autoria e local, seguidos da matéria. O bloco “NOTAS EDITORIAIS • NÃO PUBLICAR” fornece título SEO, meta descrição, slug, tags e fontes. As notas internas ficam fora do texto público. A primeira foto vira capa. PDFs só com páginas digitalizadas precisam de OCR ou preenchimento manual.
- O ranking público conta aberturas de matérias e cliques nas manchetes externas. A mesma matéria é contada uma vez por navegador em uma janela de 30 minutos. A abertura conserva a prioridade de Planaltina-GO e ordena seus destaques por engajamento dos últimos sete dias, completando com as mais recentes.
- Defina `THENEWSAPI_TOKEN` como variável sensível de produção na Vercel para ativar **Manchetes do Brasil**. O servidor consulta o endpoint `/v1/news/top` da The News API com `locale=br` e `language=pt`. O portal exibe a manchete, o domínio do veículo, o link original e a imagem quando disponível. A primeira página de Política, Economia, Esportes, Saúde, Cultura, Policial, Educação, Tempo e Brasil mostra notícias externas depois das matérias da rádio. O cache do Brasil é compartilhado com a página inicial e dura 45 minutos. As demais editorias têm cache de 3 horas.
- Para um endereço próprio, adicione `noticias.<domínio-da-rádio>` como domínio deste projeto na Vercel e configure o DNS indicado pelo painel. Defina `NEWS_PORTAL_URL=https://noticias.<domínio-da-rádio>` e, se a rádio mudar de endereço, `NEWS_RADIO_URL` com o endereço público do site principal. O subdomínio serve a abertura do portal na raiz. O sitemap fica em `/noticias/sitemap.xml`.
- O comando `npm run build` monta os arquivos estáticos e o PDF.js em `dist/`. O navegador lê o PDF localmente e envia os dados e imagens extraídos usando a API autenticada do painel.

### Publicidade nas páginas de notícias

- A aba **Publicidade nas notícias** cadastra campanhas para a página inicial do portal, editorias e matérias. Envie PNG, JPEG ou WebP e informe um link de destino se desejar.
- Formatos de arte: topo (971 × 250), faixa (970 × 90) e lateral (800 × 600). O maior espaço abre a página. Há uma faixa após os destaques, dois espaços laterais e uma faixa inferior. Cada arte aparece apenas nos espaços do formato correspondente.
- A cada 7 segundos, o rodízio sorteia as artes ativas para os espaços dos respectivos formatos, com transição de opacidade. Uma campanha pode ocupar mais de um formato ao mesmo tempo. Cada arte é exibida em um único espaço por vez. Quando só há uma arte de um formato com dois espaços, ela alterna entre eles. Ao recarregar, o topo evita repetir a última campanha quando houver outra opção. A rotação pausa enquanto um anúncio está com foco.
- Informe datas de vigência opcionais e um intervalo diário no horário de Brasília. Sem horários, a campanha fica ativa o dia todo. Intervalos que atravessam a meia-noite se estendem até a manhã seguinte.

### Tabelas de futebol

Esportes exibe Série A, Série B, Série C, Copa do Brasil, Carioca, Paulistão e Mineiro. A tabela é extraída do HTML público do ge, com a classificação ou confrontos da fase publicada. Cada competição é consultada a cada 15 minutos conforme recebe visitas, e a página aberta solicita atualizações no mesmo intervalo. A última consulta bem-sucedida fica visível em caso de falha temporária da fonte. Não exige conta nem chave de API.
