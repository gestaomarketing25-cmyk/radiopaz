import { defaultWeatherCity } from './news-weather.js';
import { horoscopePath, moonSource } from './news-horoscope.js';
import { jobPath, jobsPath } from './news-jobs.js';
import { applicationMethods, jobModes, jobTypes } from '../assets/news-job-fields.js';
import { searchPath } from './news-search.js';
import { renderFootball } from './news-football-page.js';
import { categories } from '../assets/news-fields.js';

export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g,
  (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

const e = escapeHtml;
const articlePath = (slug) => '/noticias/' + slug;
const categoryPath = (category) => '/noticias/editoria/' + category;
const dateFormat = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo'
});
const date = (value) => value ? dateFormat.format(new Date(value)) : '';
const brand = 'Notícias da Cidade | Rádio Paz 98.1 FM';

function promoImage(item, eager = false) {
  if (!item.image) return '';
  return `<img src="${e(item.image.url)}" alt="${e(item.image.alt || item.image.caption)}" decoding="async" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'}>`;
}

function card(item, lead = false) {
  return `<article class="story ${lead ? 'story-lead' : ''} ${item.image ? 'with-photo' : ''}">
    <a href="${articlePath(item.slug)}" class="story-link">
      ${promoImage(item, lead)}
      <div class="story-copy">
        <p class="kicker">${e(categories[item.category])}</p>
        <h${lead ? 2 : 3}>${e(item.title)}</h${lead ? 2 : 3}>
        ${item.deck ? `<p class="deck">${e(item.deck)}</p>` : ''}
        <time datetime="${e(item.publishedAt)}">${date(item.publishedAt)}</time>
      </div>
    </a>
  </article>`;
}

function masthead(radio, current, query) {
  const links = [
    ['/noticias/planaltina', 'Planaltina-GO'],
    [jobsPath, 'Vagas de emprego'],
    ...Object.entries(categories).map(([category, label]) => [categoryPath(category), label]),
    [horoscopePath, 'Horóscopo']
  ];
  return `<a class="skip" href="#conteudo">Ir para o conteúdo</a>
  <header class="masthead">
    <div class="container mast-inner">
      <a class="brand" href="/noticias" aria-label="Notícias da Cidade, página inicial">
        <img src="/assets/logo.png" width="68" height="54" alt="">
        <span><strong>Notícias da Cidade</strong><small>Rádio Paz 98.1 FM</small></span>
      </a>
      <form class="news-search-form" role="search" action="${searchPath}" method="get">
        <input type="search" name="q" value="${e(query)}" placeholder="Buscar notícias, signos e futebol" aria-label="Buscar no portal" maxlength="100" required>
        <button type="submit">Buscar</button>
      </form>
      <div class="news-player">
        <button type="button" class="live" data-news-play aria-label="Ouvir a Rádio Paz ao vivo" hidden disabled>
          <span class="news-player-icon" aria-hidden="true"></span><span data-news-play-label>Ouvir a Rádio Paz</span>
        </button>
        <audio data-news-audio preload="none" playsinline></audio>
        <p class="news-player-status" data-news-play-status role="status"></p>
        <noscript><a href="${e(radio)}" target="_blank" rel="noopener">Ouvir a Rádio Paz</a></noscript>
      </div>
    </div>
    <nav class="container editors" aria-label="Editorias">${links.map(([href, label]) =>
      `<a href="${href}"${current === href ? ' aria-current="page"' : ''}>${e(label)}</a>`).join('')}</nav>
  </header>`;
}

function frame({ title, description, canonical, image, article, radio, current, body, noindex, query, trackVisit = true }) {
  const structured = article && {
    '@context': 'https://schema.org', '@type': 'NewsArticle', mainEntityOfPage: canonical,
    headline: article.title, description, datePublished: article.publishedAt, dateModified: article.updatedAt,
    author: { '@type': 'Organization', name: article.author },
    publisher: { '@type': 'Organization', name: 'Rádio Paz 98.1 FM', logo: { '@type': 'ImageObject', url: new URL('/assets/logo.png', canonical).href } },
    articleSection: categories[article.category], keywords: article.tags.join(', '),
    ...(image ? { image: [image] } : {})
  };
  return `<!doctype html><html lang="pt-BR"><head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${e(title)}</title><meta name="description" content="${e(description)}">
  <link rel="canonical" href="${e(canonical)}">
  ${noindex ? '<meta name="robots" content="noindex, follow">' : ''}
  <meta property="og:locale" content="pt_BR"><meta property="og:site_name" content="${brand}">
  <meta property="og:type" content="${article ? 'article' : 'website'}">
  <meta property="og:title" content="${e(title)}"><meta property="og:description" content="${e(description)}">
  <meta property="og:url" content="${e(canonical)}">
  ${image ? `<meta property="og:image" content="${e(image)}">` : ''}
  ${structured ? `<meta name="keywords" content="${e(article.tags.join(', '))}"><script type="application/ld+json">${JSON.stringify(structured).replace(/</g, '\\u003c')}</script>` : ''}
  <link rel="icon" href="/assets/logo.png"><link rel="stylesheet" href="/assets/news.css">
  <script src="/assets/news-player.js" type="module"></script><script src="/assets/news-clicks.js" defer></script><script src="/assets/news-ads.js" type="module"></script></head><body>
  ${trackVisit ? '<script src="/assets/site-traffic.js" data-surface="news" defer></script>' : ''}
  ${masthead(radio, current, query)}
  <main id="conteudo" class="container">${body}</main>
  <footer class="footer"><div class="container"><a href="/noticias">Notícias da Cidade</a><span>Rádio Paz 98.1 FM · Planaltina, Goiás</span></div></footer>
  </body></html>`;
}

function mostRead(items) {
  return `<aside class="popular" aria-labelledby="mais-lidas">
    <h2 id="mais-lidas">Mais lidas</h2><p>Nos últimos 7 dias</p>
    ${items.length ? '<ol>' + items.map((item) => `<li><a href="${articlePath(item.slug)}">
      <small>${e(categories[item.category])}</small><strong>${e(item.title)}</strong></a></li>`).join('') + '</ol>'
      : '<p class="muted">O ranking aparece conforme as matérias recebem leituras.</p>'}
  </aside>`;
}

function adSlot(position, format) {
  return `<div class="news-ad news-ad-${format}" data-ad-position="${position}" data-ad-format="${format}" hidden>
    <span class="news-ad-label">Publicidade</span><div class="news-ad-visual"></div>
  </div>`;
}

function adSidebar(content = '') {
  return `<div class="news-ad-rail">${adSlot(2, 'side')}${content}${adSlot(3, 'side')}</div>`;
}

function sectionHeading(label, link, linkLabel) {
  return `<div class="section-heading"><h2>${e(label)}</h2>${link ? `<a href="${link}">${e(linkLabel)}</a>` : ''}</div>`;
}

function headlines(items, label = 'Manchetes do Brasil') {
  if (!items.length) return '';
  return `<section class="block">${sectionHeading(label)}
    <div class="headlines">${items.map((item) => `<article><a class="headline-link" href="${e(item.url)}"
    data-news-click="${e(item.id)}" target="_blank" rel="noopener noreferrer">
      <div class="headline-thumbnail" aria-hidden="true">${item.imageUrl ? `<img src="${e(item.imageUrl)}" alt=""
        width="640" height="360" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-headline-image>` : ''}</div>
      <p class="kicker">${e(item.source)}</p>
      <h3>${e(item.title)}</h3>
    </a></article>`).join('')}</div></section>`;
}

const jobDate = (day) => day.split('-').reverse().join('/');

function jobCards(jobs) {
  return jobs.length ? `<div class="job-grid">${jobs.map((job) => `<article class="job-card">
    <a href="${e(jobPath(job))}">
      ${job.art ? `<img src="${e(job.art)}" alt="" loading="lazy" decoding="async">` : ''}
      <div><h3>${e(job.title)}</h3><p>${e(job.company)} · ${e(job.city)}</p>
      <p class="muted">${e(jobTypes[job.type])} · ${e(jobModes[job.mode])}</p>
      ${job.salary ? `<p>${e(job.salary)}</p>` : ''}
      <p class="job-deadline">Currículos até <time datetime="${e(job.deadline)}">${e(jobDate(job.deadline))}</time></p></div>
    </a></article>`).join('')}</div>` : '<p class="muted">Nenhuma vaga aberta no momento.</p>';
}

export function renderJobs({ jobs, job, ...options }) {
  if (!job) return frame({ ...options, title: 'Vagas de emprego | ' + brand,
    description: 'Confira as vagas em aberto e saiba como enviar seu currículo.',
    body: `${adSlot(0, 'large')}<section class="job-board" aria-labelledby="jobs-title">
    <h1 id="jobs-title">Vagas de emprego</h1>${jobCards(jobs)}</section>${adSlot(4, 'strip')}` });

  const facts = [
    ['Local', job.city], ['Contrato', jobTypes[job.type]], ['Modalidade', jobModes[job.mode]],
    ['Salário', job.salary || 'Não informado'], ['Horário', job.schedule],
    ['Abertura', job.startDate && jobDate(job.startDate)], ['Recebe currículos até', jobDate(job.deadline)]
  ];
  const action = { email: 'Enviar currículo por e-mail', whatsapp: 'Enviar currículo pelo WhatsApp', site: 'Abrir a página de candidatura' }[job.method];

  return frame({ ...options, title: job.title + ' | Vagas de emprego | ' + brand,
    description: (job.title + ' · ' + job.company + ' · ' + job.city + '. ' + job.description).slice(0, 160),
    body: `${adSlot(0, 'large')}<article class="job-board job-detail">
      <a class="kicker" href="${jobsPath}">Vagas de emprego</a>
      <h1>${e(job.title)}</h1><p class="job-company">${e(job.company)}</p>
      <dl class="job-facts">${facts.filter(([, value]) => value).map(([label, value]) =>
        `<div><dt>${e(label)}</dt><dd>${e(value)}</dd></div>`).join('')}</dl>
      <section class="job-apply" aria-labelledby="job-apply-title"><h2 id="job-apply-title">Como se candidatar</h2>
        <p>${e(applicationMethods[job.method])}${job.method !== 'site' ? ' · ' + e(job.contact) : ''}</p>
        ${job.applyUrl ? `<a href="${e(job.applyUrl)}"${job.method === 'email' ? '' : ' target="_blank" rel="noopener noreferrer"'}>${e(action)}</a>` : ''}
      </section>
      ${job.art ? `<img class="job-detail-art" src="${e(job.art)}" alt="Arte da vaga de ${e(job.title)}" decoding="async">` : ''}
      ${[['Descrição', job.description], ['Requisitos', job.requirements], ['Benefícios', job.benefits]]
        .filter(([, value]) => value)
        .map(([label, value]) => `<section class="job-description"><h2>${e(label)}</h2><p>${e(value)}</p></section>`).join('')}
    </article>${adSlot(4, 'strip')}` });
}

export function renderHome({ city, latest, popular, jobs = [], headlines: external, ...options }) {
  return frame({
    ...options, title: 'Notícias de Planaltina de Goiás e região | Notícias da Cidade',
    description: 'Acompanhe as notícias de Planaltina de Goiás e da região no portal da Rádio Paz 98.1 FM. Confira as manchetes locais, os esportes e as vagas de emprego.',
    body: `${adSlot(0, 'large')}<section class="opening" aria-labelledby="city-heading">
      <p class="kicker city-label">Jornalismo local</p>
      <div class="city-heading"><h1 id="city-heading">Notícias de Planaltina de Goiás</h1><a href="/noticias/planaltina">Ver notícias da cidade</a></div>
      ${city.length ? `<div class="opening-grid">${card(city[0], true)}
        ${city.length > 1 ? `<div class="secondary">${city.slice(1, 4).map((item) => card(item)).join('')}</div>` : ''}</div>`
        : '<div class="empty-lead"><div><h2>Notícias de Planaltina-GO</h2><p>As matérias da redação sobre a cidade serão publicadas aqui.</p></div><img src="/assets/logo.png" width="148" height="117" alt=""></div>'}
    </section>
    ${adSlot(1, 'strip')}
    <section class="job-board job-home" aria-labelledby="jobs-home-title">
      <div class="section-heading"><h2 id="jobs-home-title">Vagas de emprego</h2><a href="${jobsPath}">Ver todas as vagas</a></div>
      ${jobCards(jobs)}
    </section>
    <div class="content-grid"><section aria-label="Últimas notícias">${sectionHeading('Últimas notícias', '/noticias/ultimas', 'Ver todas')}
      ${latest.length ? `<div class="story-list">${latest.map((item) => card(item)).join('')}</div>` : '<p class="muted">As próximas publicações da Rádio Paz aparecem aqui.</p>'}
    </section>${adSidebar(mostRead(popular))}</div>
    ${adSlot(4, 'strip')}
    ${headlines(external)}`
  });
}

const forecastDay = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' });

export function renderWeatherContent(forecast, label) {
  if (!forecast) return `<h3 data-weather-city>${e(label)}</h3><p class="muted">A previsão está temporariamente indisponível.</p>`;
  const { current, days, updated, timezone } = forecast;
  const localTime = new Intl.DateTimeFormat('pt-BR', { timeZone: timezone, dateStyle: 'short', timeStyle: 'short' });
  return `<h3 data-weather-city>${e(label)}</h3>
    <div class="weather-current"><span class="weather-icon" aria-hidden="true">${e(current.icon)}</span>
      <strong>${current.temp} °C</strong><div><strong>${e(current.label)}</strong>
      <p class="muted">Previsão para ${e(localTime.format(current.time))}</p></div></div>
    <p class="weather-details">${[current.humidity !== null ? `Umidade ${current.humidity}%` : '',
      current.wind !== null ? `Vento ${current.wind} km/h` : ''].filter(Boolean).join(' · ')}</p>
    ${days.length ? `<h4>Próximos dias</h4><ul class="weather-days">${days.map(({ day, icon, label, min, max }) => `<li>
      <time datetime="${e(day)}">${e(forecastDay.format(new Date(day + 'T12:00:00Z')))}</time>
      <span class="weather-icon" aria-hidden="true">${e(icon)}</span><span>${e(label)}</span>
      <strong>Máx. ${max}° <span class="muted">Mín. ${min}°</span></strong>
    </li>`).join('')}</ul>` : ''}
    <p class="weather-source">Dados adaptados do <a href="https://api.met.no/weatherapi/locationforecast/2.0/documentation">Instituto Meteorológico da Noruega</a>
      (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>)${updated ? ' · Modelo atualizado em ' + e(localTime.format(new Date(updated))) : ''}</p>`;
}

function renderWeather(forecast) {
  return `<section class="weather-panel" data-weather-panel aria-labelledby="weather-title">
    <h2 id="weather-title">Previsão do tempo</h2>
    <div class="weather-actions">
      <button type="button" data-weather-locate aria-describedby="weather-location-info" hidden>Usar minha localização</button>
      <button type="button" data-weather-reset hidden>Voltar para ${e(defaultWeatherCity)}</button>
    </div>
    <p class="muted weather-status" role="status" data-weather-status></p>
    <p class="muted weather-status" id="weather-location-info" hidden>Ao autorizar, o serviço <a href="https://www.bigdatacloud.com/privacy-and-cookie-policy">BigDataCloud</a> recebe sua localização para identificar a cidade.</p>
    <div data-weather-content>${renderWeatherContent(forecast, defaultWeatherCity)}</div>
    <script type="module" src="/assets/news-weather.js"></script>
  </section>`;
}

export function renderListing({ label, items, external = [], football, weather, page, hasMore, path, ...options }) {
  const isCity = path === '/noticias/planaltina';
  const cityLabel = isCity ? '<p class="kicker"><a href="/noticias">Notícias da Cidade</a></p>' : '';
  const heading = `${cityLabel}<h1>${e(isCity ? 'Últimas notícias de Planaltina de Goiás' : label)}</h1>`;
  return frame({ ...options,
    title: (isCity ? 'Últimas notícias de Planaltina de Goiás' : label) + ' | ' + brand,
    description: isCity
      ? 'Veja as últimas notícias de Planaltina de Goiás publicadas pela redação da Rádio Paz 98.1 FM.'
      : 'Acompanhe as últimas publicações de ' + label + ' na Rádio Paz.',
    body: `${adSlot(0, 'large')}
    ${football || weather !== undefined ? `<div class="listing listing-heading">${heading}</div>${football ? renderFootball(football) : renderWeather(weather)}` : ''}
    <div class="listing-grid"><div><div class="listing">${football ? '<h2>Notícias de Esportes</h2>' : weather !== undefined ? '<h2>Notícias sobre o tempo</h2>' : heading}
    ${items.length ? `<div class="story-list">${items.map((item) => card(item)).join('')}</div>`
      : '<p class="muted">Ainda não há matérias da Rádio Paz nesta seção.</p>'}
    <nav aria-label="Paginação" class="pages">${page > 1 ? `<a href="${path}${page > 2 ? '?pagina=' + (page - 1) : ''}">Página anterior</a>` : ''}
    ${hasMore ? `<a href="${path}?pagina=${page + 1}">Próxima página</a>` : ''}</nav></div>
    ${adSlot(1, 'strip')}</div>${adSidebar()}</div>
    ${adSlot(4, 'strip')}
    ${headlines(external, 'Notícias de outros veículos')}`
  });
}

export function renderHoroscope({ edition, ...options }) {
  const { day, lunar, cards } = edition;
  const areaNames = ['Amor', 'Trabalho', 'Dinheiro', 'Bem-estar'];
  return frame({ ...options, title: 'Horóscopo do dia | ' + brand,
    description: 'Confira o horóscopo diário dos 12 signos com uma leitura sobre amor, trabalho, dinheiro e bem-estar.',
    body: `${adSlot(0, 'large')}
    <section class="horoscope-hero" aria-labelledby="horoscope-title">
      <time class="kicker" datetime="${e(day)}">${date(day + 'T12:00:00-03:00')}</time>
      <h1 id="horoscope-title">Horóscopo do dia</h1>
      <p>Escolha seu signo para ler sobre amor, trabalho, dinheiro e bem-estar.</p>
      ${lunar ? `<div class="horoscope-moon"><span class="horoscope-moon-icon" aria-hidden="true">☾</span>
        <div><strong>${e(lunar[0])}</strong><p>${e(lunar[1])}</p></div></div>` : ''}
    </section>
    <nav class="horoscope-signs" id="signos" aria-label="Escolha seu signo">${cards.map(({ id, name, symbol }) =>
      `<a href="#${e(id)}"><span aria-hidden="true">${e(symbol)}</span>${e(name)}</a>`).join('')}</nav>
    <div class="horoscope-grid">${cards.map(({ id, name, symbol, period, focus, areas, color, number }) =>
      `<article class="horoscope-card" id="${e(id)}" aria-labelledby="signo-${e(id)}">
        <header><span class="horoscope-symbol" aria-hidden="true">${e(symbol)}</span><div>
          <h2 id="signo-${e(id)}">${e(name)}</h2><p class="muted">${e(period)}</p>
        </div></header>
        <p class="horoscope-focus"><strong>Foco do dia</strong> ${e(focus)}</p>
        <dl class="horoscope-areas">${areaNames.map((area, index) => `<div><dt>${e(area)}</dt><dd>${e(areas[index])}</dd></div>`).join('')}</dl>
        <p class="horoscope-luck"><span><strong>Cor do dia</strong> ${e(color)}</span><span><strong>Número da sorte</strong> ${number}</span></p>
        <a class="horoscope-back" href="#signos">Escolher outro signo</a>
      </article>`).join('')}</div>
    <p class="horoscope-sources">Leitura original da Rádio Paz para entretenimento.
      ${lunar ? `<a href="${moonSource}" rel="noopener" target="_blank">Dados lunares do Observatório Naval dos EUA</a>` : ''}
      <a href="https://joaobidu.com.br/horoscopo-do-dia/" rel="noopener" target="_blank">Veja também o horóscopo de João Bidu</a>
    </p>
    ${adSlot(4, 'strip')}` });
}

export function renderSearch({ query, items, total, page, lastPage, ...options }) {
  const href = (number) => searchPath + '?' + new URLSearchParams({ q: query, ...(number > 1 ? { pagina: number } : {}) });
  return frame({ ...options, query, title: 'Busca | ' + brand,
    description: 'Encontre notícias, horóscopo e futebol no portal da Rádio Paz.',
    body: `<section class="listing search-results" aria-labelledby="search-title">
      <h1 id="search-title">Busca no portal</h1>
      ${query ? `<p class="muted">${total === 1 ? '1 resultado' : total + ' resultados'} para <strong>${e(query)}</strong>.</p>` :
        '<p class="muted">Digite um assunto, signo, campeonato ou time no campo de busca.</p>'}
      ${items.length ? `<ol class="search-list">${items.map((item) => `<li>
        <p class="kicker">${e(item.kind)}</p><h2><a href="${e(item.url)}">${e(item.title)}</a></h2>
        ${item.description ? `<p class="muted">${e(item.description)}</p>` : ''}</li>`).join('')}</ol>` :
        query ? '<p class="search-empty">Tente buscar por outro termo ou usar menos palavras.</p>' : ''}
      ${lastPage > 1 ? `<nav aria-label="Paginação da busca" class="pages search-pages">
        ${page > 1 ? `<a href="${e(href(page - 1))}">Anterior</a>` : ''}
        <span>Página ${page} de ${lastPage}</span>
        ${page < lastPage ? `<a href="${e(href(page + 1))}">Próxima</a>` : ''}
      </nav>` : ''}
    </section>` });
}

export function renderArticle({ article, popular, ...options }) {
  const image = article.images[0]?.url;
  const photos = article.images.map((photo, index) => `<figure><img src="${e(photo.url)}" alt="${e(photo.alt || photo.caption)}" ${index ? 'loading="lazy"' : 'fetchpriority="high"'} decoding="async">
    ${photo.caption || photo.credit ? `<figcaption>${e(photo.caption)}${photo.caption && photo.credit ? ' · ' : ''}${photo.credit ? 'Foto: ' + e(photo.credit) : ''}</figcaption>` : ''}</figure>`);
  return frame({
    ...options, title: article.seoTitle + ' | ' + brand, description: article.description, article,
    image: image ? new URL(image, options.canonical).href : '',
    body: `${adSlot(0, 'large')}
    <article class="article" data-news-article="${e(article.slug)}">
      <header class="article-heading">
        <p class="kicker">${article.isLocal ? '<a href="/noticias/planaltina">Planaltina-GO</a> <span aria-hidden="true">/</span> ' : ''}
          <a href="${categoryPath(article.category)}">${e(categories[article.category])}</a></p>
        <h1>${e(article.title)}</h1>${article.deck ? `<p class="article-deck">${e(article.deck)}</p>` : ''}
        <p class="byline"><strong>${e(article.author)}</strong> ${article.city ? '· ' + e(article.city) : ''} · <time datetime="${e(article.publishedAt)}">${date(article.publishedAt)}</time></p>
      </header>
      ${adSlot(1, 'strip')}
      <div class="article-layout"><div class="article-body">
        ${photos[0] || ''}
        ${article.body.split(/\n\s*\n/).map((part) => {
          const title = part.match(/^##\s+([^\n]+)(?:\n([\s\S]*))?$/);
          if (title) return `<h2>${e(title[1])}</h2>${title[2] ? `<p>${e(title[2]).replace(/\n/g, '<br>')}</p>` : ''}`;
          return `<p>${e(part).replace(/\n/g, '<br>')}</p>`;
        }).join('')}
        ${photos.slice(1).join('')}
        ${article.sources.length ? `<section class="sources"><h2>Fontes</h2><ul>${article.sources.map((url) =>
          `<li><a href="${e(url)}" rel="noopener noreferrer" target="_blank">${e(new URL(url).hostname.replace(/^www\./, ''))}</a></li>`).join('')}</ul></section>` : ''}
        ${article.tags.length ? `<ul class="tags" aria-label="Assuntos">${article.tags.map((tag) => `<li>${e(tag)}</li>`).join('')}</ul>` : ''}
      </div>${adSidebar(mostRead(popular.filter((item) => item.slug !== article.slug)))}</div>
    </article>
    ${adSlot(4, 'strip')}`
  });
}

export function renderError(options, unavailable) {
  const title = unavailable ? 'Portal temporariamente indisponível' : 'Página não encontrada';
  return frame({ ...options, title: title + ' | ' + brand, description: title, noindex: true, trackVisit: false,
    body: `<div class="listing"><h1>${title}</h1><a href="/noticias">Voltar para Notícias da Cidade</a></div>` });
}
