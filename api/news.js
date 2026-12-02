import { dbReady, readBody } from '../lib/redis.js';
import { activeNewsAds } from '../lib/news-ads.js';
import { footballPanel } from '../lib/news-football.js';
import { dailyHoroscope, horoscopePath } from '../lib/news-horoscope.js';
import { searchPath, searchPortal, searchQuery } from '../lib/news-search.js';
import { renderFootballData } from '../lib/news-football-page.js';
import { categories, countClick, editorialList, getArticle, newsHeadlines, popularNews, portalUrl, sortHeadlines, validSlug } from '../lib/news.js';
import { escapeHtml, renderArticle, renderError, renderHome, renderHoroscope, renderListing, renderSearch } from '../lib/news-page.js';

const primaryUrl = 'https://radiopazfm981.vercel.app';
const radio = process.env.NEWS_RADIO_URL || primaryUrl;

function sendHtml(res, html, code = 200) {
  res.setHeader('Cache-Control', code === 200 ? 'public, max-age=0, s-maxage=15, stale-while-revalidate=30' : 'no-store');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(code).send(html);
}

export default async function handler(req, res) {
  const { mode, slug, category } = req.query;
  const base = portalUrl();
  const canonicalBase = base.startsWith('/') ? primaryUrl + base : base;
  const noindex = process.env.VERCEL_ENV === 'preview' || !dbReady();
  const options = { radio, canonical: canonicalBase, noindex };
  const available = dbReady();

  try {
    if (mode === 'click') {
      res.setHeader('Cache-Control', 'no-store');
      if (req.method !== 'POST') return res.status(405).end();
      if (!available || req.headers['sec-fetch-site'] === 'cross-site') return res.status(204).end();
      const { id, visitor } = await readBody(req);
      if (validSlug(id) && typeof visitor === 'string' && /^[a-f0-9-]{36}$/.test(visitor)) await countClick(id, visitor);
      return res.status(204).end();
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).end();
    if (mode === 'search') {
      const query = searchQuery(req.query.q);
      const page = Math.min(10_000, Math.max(1, Number.parseInt(req.query.pagina, 10) || 1));
      const results = await searchPortal(query, page, available);
      return sendHtml(res, renderSearch({ ...options, ...results, query, noindex: true,
        canonical: new URL(searchPath, canonicalBase).href }));
    }
    if (mode === 'futebol') {
      const data = await footballPanel(req.query.competicao);
      return data ? sendHtml(res, renderFootballData({ ...data, selectedTeam: req.query.time })) : res.status(404).end();
    }
    if (mode === 'ads') {
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=5');
      const now = new Date();
      const campaigns = available ? await activeNewsAds(now) : [];
      return res.json({ campaigns, now: now.getTime() });
    }
    if (mode === 'widget') {
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=15, stale-while-revalidate=30');
      if (!available) return res.json({ url: base, items: [] });
      const [{ items }, popular] = await Promise.all([editorialList({ cityOnly: true, limit: 3 }), popularNews(7, 3, true)]);
      const stories = [...new Map([...popular, ...items].map((item) => [item.slug, item])).values()].slice(0, 3);
      const origin = base.startsWith('/') ? '' : new URL(base).origin;
      return res.json({ url: base, items: stories.map(({ title, slug, category: section, image, city }) => ({
        title, url: origin + '/noticias/' + slug, category: categories[section], city, image
      })) });
    }
    if (mode === 'sitemap') {
      if (noindex) return res.status(404).end();
      const paths = [canonicalBase, new URL(horoscopePath, canonicalBase).href, ...['/planaltina', '/ultimas', ...Object.keys(categories).map((key) => '/editoria/' + key)].map((path) => new URL('/noticias' + path, canonicalBase).href)];
      for (let page = 1; page <= 100; page += 1) {
        const { items, hasMore } = await editorialList({ page, limit: 80 });
        paths.push(...items.map((item) => new URL('/noticias/' + item.slug, canonicalBase).href));
        if (!hasMore) break;
      }
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60');
      return res.send('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        + paths.map((path) => '<url><loc>' + escapeHtml(path) + '</loc></url>').join('') + '</urlset>');
    }
    if (mode === 'article') {
      const article = available ? await getArticle(slug) : null;
      if (!article) return sendHtml(res, renderError(options, !available), available ? 404 : 503);
      const canonical = new URL('/noticias/' + article.slug, canonicalBase).href;
      return sendHtml(res, renderArticle({ ...options, article, canonical, popular: await popularNews() }));
    }
    if (mode === 'listing' && category === 'horoscopo') {
      const edition = await dailyHoroscope();
      return sendHtml(res, renderHoroscope({
        ...options, edition, canonical: new URL(horoscopePath, canonicalBase).href, current: horoscopePath,
        noindex: process.env.VERCEL_ENV === 'preview'
      }));
    }
    if (mode === 'listing') {
      if (category && !Object.hasOwn(categories, category)) return sendHtml(res, renderError(options), 404);
      const cityOnly = slug === 'planaltina';
      const path = category ? '/noticias/editoria/' + category : cityOnly ? '/noticias/planaltina' : '/noticias/ultimas';
      const page = Math.min(10_000, Math.max(1, Number.parseInt(req.query.pagina, 10) || 1));
      const [listing, external, football] = available ? await Promise.all([
        editorialList({ category, cityOnly, page }),
        category && page === 1 ? newsHeadlines(category).then(sortHeadlines).catch(() => []) : [],
        category === 'esportes' && page === 1 ? footballPanel(req.query.competicao).then((view) => ({ ...view, selectedTeam: req.query.time })).catch(() => null) : null
      ]) : [{ items: [], hasMore: false }, [], null];
      if (page > 1 && !listing.items.length) return sendHtml(res, renderError(options), 404);
      const label = category ? categories[category] : cityOnly ? 'Planaltina, Goiás' : 'Últimas notícias';
      const canonical = new URL(path + (page > 1 ? '?pagina=' + page : ''), canonicalBase).href;
      return sendHtml(res, renderListing({ ...options, ...listing, external, football, label, page, path, canonical, current: path }));
    }
    if (mode !== 'home') return res.status(404).end();
    if (available) {
      const [local, latest, popular, localPopular, external] = await Promise.all([
        editorialList({ cityOnly: true, limit: 4 }), editorialList({ limit: 8 }), popularNews(), popularNews(7, 4, true),
        newsHeadlines().then(sortHeadlines).catch(() => [])
      ]);
      const city = [...new Map([...localPopular, ...local.items].map((item) => [item.slug, item])).values()].slice(0, 4);
      return sendHtml(res, renderHome({ ...options, city, latest: latest.items.slice(0, 6), popular, headlines: external }));
    }
    return sendHtml(res, renderHome({ ...options, city: [], latest: [], popular: [], headlines: [] }));
  } catch (error) {
    console.error('Portal de notícias:', error.name);
    if (mode === 'widget') return res.status(503).json({ url: base, items: [] });
    if (mode === 'click' || mode === 'sitemap' || mode === 'ads' || mode === 'futebol') return res.status(503).end();
    return sendHtml(res, renderError(options, true), 503);
  }
}
