import { createHash, randomUUID } from 'node:crypto';
import { redis, pipeline, lastDays, getJSON } from './redis.js';

export { categories } from '../assets/news-fields.js';
import { categories, normalize, slugify } from '../assets/news-fields.js';

const articles = 'news:articles';
const summaries = 'news:summaries';
const all = 'news:published';
const local = 'news:planaltina';
const revisions = 'news:revisions';
export const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const daily = (date) => 'news:clicks:' + date;
export const validSlug = (slug) => typeof slug === 'string' && slug.length <= 100 && slugPattern.test(slug);
const decode = (value) => value == null ? null : JSON.parse(value);
const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const digest = (value) => createHash('sha256').update(value).digest('hex');

export function httpUrl(value) {
  try {
    const u = new URL(value);
    if (['https:', 'http:'].includes(u.protocol) && !u.username && !u.password) return u.href;
  } catch {}
  return '';
}

export function validateArticle(data) {
  const title = text(data.title, 200);
  const deck = text(data.deck, 420);
  const body = text(data.body, 60_000);
  const slug = text(data.slug, 100) || slugify(title);
  if (!title || !body || !validSlug(slug) || !categories[data.category]) {
    throw new Error('Preencha o título, o texto, a editoria e um endereço válido.');
  }
  const city = text(data.city, 120);
  const isLocal = /^(?:planaltina go(?:ias)?|planaltina de goias)$/.test(normalize(city));
  return {
    title, deck, body, slug, city, isLocal, category: data.category,
    author: text(data.author, 100) || 'Redação Rádio Paz',
    seoTitle: text(data.seoTitle, 200) || title,
    description: text(data.description, 165) || (deck || body).slice(0, 155),
    tags: [...new Set(text(data.tags, 600).split(/[,;]/).map((tag) => tag.trim()).filter(Boolean))].slice(0, 20),
    sources: [...new Set(text(data.sources, 3500).split(/\s+/).map(httpUrl).filter(Boolean))].slice(0, 8)
  };
}

const saveScript = `
local value = redis.call('HGET', KEYS[1], ARGV[1])
if ARGV[2] == '' and value then return 0 end
if ARGV[2] ~= '' and (not value or cjson.decode(value).revision ~= ARGV[2]) then return 0 end
if value then
  local previous = cjson.decode(value)
  redis.call('ZREM', 'news:category:' .. previous.category, ARGV[1])
end
redis.call('ZREM', KEYS[3], ARGV[1])
redis.call('ZREM', KEYS[4], ARGV[1])
for i=9,#ARGV,2 do redis.call('SET', ARGV[i], ARGV[i+1]) end
redis.call('HSET', KEYS[1], ARGV[1], ARGV[3])
redis.call('HSET', KEYS[2], ARGV[1], ARGV[4])
redis.call('ZADD', KEYS[5], ARGV[8], ARGV[1])
if ARGV[5] ~= '' then
  redis.call('ZADD', KEYS[3], ARGV[5], ARGV[1])
  redis.call('ZADD', 'news:category:' .. ARGV[6], ARGV[5], ARGV[1])
  if ARGV[7] == '1' then redis.call('ZADD', KEYS[4], ARGV[5], ARGV[1]) end
end
return 1
`;

export async function saveArticle(data) {
  const fields = validateArticle(data);
  const expected = text(data.revision, 64);
  const previous = expected ? await getArticle(fields.slug, true) : null;
  if (expected && previous?.revision !== expected) return null;
  const now = new Date().toISOString();
  const published = data.published !== false;
  const imageWrites = [];
  const previousImages = new Set(previous?.images.map((image) => image.url) || []);
  const inputImages = Array.isArray(data.images) ? data.images.slice(0, 5) : [];
  const images = inputImages.map((image) => {
    let url = text(image.url, 200);
    if (typeof image.data === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(image.data) && image.data.length <= 550_000) {
      if (Buffer.from(image.data.split(',')[1], 'base64').subarray(0, 3).toString('hex') !== 'ffd8ff') throw new Error('Foto inválida.');
      const id = digest(image.data).slice(0, 32);
      imageWrites.push('img:' + id, image.data);
      url = '/api/img?id=' + id;
    } else if (!previousImages.has(url)) {
      throw new Error('Envie uma foto JPEG válida de até 400 KB.');
    }
    return { url, caption: text(image.caption, 280), credit: text(image.credit, 150), alt: text(image.alt, 200) };
  });
  const article = {
    ...fields, images, published, updatedAt: now, publishedAt: previous?.publishedAt || (published ? now : ''),
    revision: randomUUID()
  };
  const { body, images: photos, sources, revision, ...summary } = article;
  summary.image = photos[0] || null;
  const result = await redis('EVAL', saveScript, 5, articles, summaries, all, local, revisions,
    article.slug, expected, JSON.stringify(article), JSON.stringify(summary),
    published ? String(Date.parse(article.publishedAt)) : '', article.category, article.isLocal ? '1' : '0',
    String(Date.parse(now)), ...imageWrites);
  return result ? article : null;
}

export async function getArticle(slug, admin = false) {
  if (!validSlug(slug)) return null;
  const article = decode(await redis('HGET', articles, slug));
  return article && (admin || article.published) ? article : null;
}

function scores(rows) {
  const counts = new Map();
  if (!Array.isArray(rows)) return counts;
  if (Array.isArray(rows[0])) {
    for (const [id, score] of rows) counts.set(String(id), Number(score));
  } else {
    for (let i = 0; i + 1 < rows.length; i += 2) counts.set(String(rows[i]), Number(rows[i + 1]));
  }
  return counts;
}

async function readSummaries(keys) {
  if (!keys.length) return [];
  return ((await redis('HMGET', summaries, ...keys)) || []).map(decode).filter(Boolean);
}

export async function editorialList({ category, cityOnly = false, page = 1, limit = 18 } = {}) {
  const index = cityOnly ? local : category ? 'news:category:' + category : all;
  const start = (page - 1) * limit;
  const ids = (await redis('ZREVRANGE', index, start, start + limit)) || [];
  const items = (await readSummaries(ids.slice(0, limit))).filter((item) => item.published);
  return { items, hasMore: ids.length > limit };
}

export async function popularNews(days = 7, limit = 6, cityOnly = false) {
  const daysKeys = lastDays(days).map(daily);
  const ranked = scores(await redis('ZUNION', daysKeys.length, ...daysKeys, 'WITHSCORES'));
  const ids = [...ranked].filter(([id]) => !id.startsWith('api-')).sort((a, b) => b[1] - a[1]);
  const list = [];
  for (let i = 0; i < ids.length && list.length < limit; i += 60) {
    const items = await readSummaries(ids.slice(i, i + 60).map(([id]) => id));
    list.push(...items.filter((item) => item.published && (!cityOnly || item.isLocal)));
  }
  return list.slice(0, limit);
}

const countScript = `
if redis.call('ZSCORE', KEYS[1], ARGV[1]) == false and redis.call('HEXISTS', KEYS[2], ARGV[1]) == 0 then return 0 end
if not redis.call('SET', KEYS[3], '1', 'NX', 'EX', 1800) then return 0 end
redis.call('ZINCRBY', KEYS[4], 1, ARGV[1])
redis.call('EXPIRE', KEYS[4], 2678400)
redis.call('HINCRBY', KEYS[5], ARGV[1], 1)
return 1
`;

const headlinesKey = 'news:headlines:items';
const headlinesCacheKey = 'news:headlines:thenewsapi:cache';
const editionFilters = {
  politica: { categories: 'politics' },
  economia: { categories: 'business' },
  esportes: { categories: 'sports' },
  saude: { categories: 'health' },
  cultura: { categories: 'entertainment', search: 'cultura | cinema | teatro | música | exposição | festival' },
  policial: { search: 'polícia | "polícia civil" | prisão | homicídio | investigação criminal' },
  educacao: { search: 'educação | escola | universidade | enem | vestibular' },
  tempo: { search: '"previsão do tempo" | inmet | "alerta meteorológico" | chuvas | temporal' }
};
export async function countClick(id, visitor) {
  const date = lastDays(1)[0];
  return redis('EVAL', countScript, 5, all, headlinesKey, 'news:visit:' + digest(id + '/' + visitor),
    daily(date), 'news:clicks:total', id);
}

export async function newsroom(days, page) {
  const dates = lastDays(days);
  const [ids, count, ...rows] = await pipeline([
    ['ZREVRANGE', revisions, (page - 1) * 25, page * 25 - 1],
    ['ZCARD', revisions],
    ...dates.map((date) => ['ZREVRANGE', daily(date), 0, -1, 'WITHSCORES'])
  ]);
  const period = new Map();
  const timeline = dates.map((date, i) => {
    const row = scores(rows[i]);
    for (const [id, number] of row) period.set(id, (period.get(id) || 0) + number);
    return { date, clicks: [...row.values()].reduce((sum, number) => sum + number, 0) };
  });
  const items = await readSummaries(ids || []);
  const topIds = [...period].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id]) => id);
  const top = await readSummaries(topIds.filter((id) => !id.startsWith('api-')));
  const externalIds = topIds.filter((id) => id.startsWith('api-'));
  if (externalIds.length) {
    const external = (await redis('HMGET', headlinesKey, ...externalIds)) || [];
    top.push(...external.map(decode).filter(Boolean).map((item) => ({ ...item, slug: item.id, category: 'brasil' })));
  }
  const combinedIds = [...new Set([...items, ...top].map((item) => item.slug))];
  const totals = combinedIds.length ? await redis('HMGET', 'news:clicks:total', ...combinedIds) : [];
  const totalsById = new Map(combinedIds.map((id, i) => [id, Number(totals?.[i] || 0)]));
  const withClicks = (item) => ({ ...item, clicks: period.get(item.slug) || 0, total: totalsById.get(item.slug) });
  return {
    items: items.map(withClicks), top: top.map(withClicks).sort((a, b) => b.clicks - a.clicks),
    timeline, hasMore: Number(count) > page * 25, articleCount: Number(count)
  };
}

async function fetchHeadlines(token, filters) {
  const url = new URL('https://api.thenewsapi.com/v1/news/top');
  url.search = new URLSearchParams({ api_token: token, locale: 'br', language: 'pt', ...filters }).toString();
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(4500) });
  if (!response.ok) {
    console.warn('The News API respondeu com status HTTP', response.status);
    return [];
  }
  const { data } = await response.json();
  return Array.isArray(data) ? data : [];
}

export async function newsHeadlines(category = 'brasil') {
  const national = category === 'brasil';
  if (!national && !Object.hasOwn(editionFilters, category)) return [];
  const filters = national ? {} : editionFilters[category];
  const refreshMs = (national ? 45 : 180) * 60_000;
  const cacheKey = national ? headlinesCacheKey : headlinesCacheKey + ':' + category;
  const lockKey = 'news:headlines:thenewsapi:lock:' + category;
  const token = process.env.THENEWSAPI_TOKEN?.trim();
  if (!token) return [];
  const cached = await getJSON(cacheKey);
  if (cached?.freshUntil > Date.now()) return cached.items;
  let items = cached?.expiresAt > Date.now() ? cached.items : [];
  if (!(await redis('SET', lockKey, '1', 'NX', 'EX', refreshMs / 1000))) return items;
  let expiresAt = cached?.expiresAt || 0;
  try {
    const articles = await fetchHeadlines(token, { ...filters, ...(filters.search ? { search_fields: 'title,description' } : {}) });
    const unique = new Map();
    for (const article of articles) {
      if (!article || typeof article !== 'object') continue;
      const url = httpUrl(article.url);
      const title = text(article.title, 230);
      if (!url || !title || title === '[Removed]') continue;
      const id = 'api-' + digest(url).slice(0, 32);
      const imageUrl = httpUrl(article.image_url);
      unique.set(id, {
        id, title, url, provider: 'The News API', source: text(article.source, 100) || new URL(url).hostname,
        imageUrl: imageUrl.startsWith('https://') ? imageUrl : ''
      });
    }
    if (unique.size) {
      items = [...unique.values()].slice(0, 10);
      expiresAt = Date.now() + 12 * 60 * 60_000;
      await redis('HSET', headlinesKey, ...items.flatMap((item) => [item.id, JSON.stringify(item)]));
    }
  } catch {}
  await redis('SET', cacheKey, JSON.stringify({ items, expiresAt, freshUntil: Date.now() + refreshMs }), 'EX', 43200);
  return items;
}

export async function searchNewsRecords(footballKeys) {
  const feedKeys = [headlinesCacheKey, ...Object.keys(editionFilters).map((id) => headlinesCacheKey + ':' + id)];
  const [stored, ...feeds] = await pipeline([
    ['HVALS', summaries],
    ...feedKeys.map((key) => ['GET', key]),
    ...footballKeys.map((key) => ['GET', key])
  ]);
  return {
    articles: (stored || []).map(decode).filter(Boolean),
    headlines: feeds.slice(0, feedKeys.length).map(decode)
      .flatMap((feed) => feed?.expiresAt > Date.now() ? feed.items : []),
    clubs: feeds.slice(feedKeys.length).map((cache) => decode(cache)?.data?.clubs || [])
  };
}

export async function sortHeadlines(items) {
  if (!items.length) return items;
  const dates = lastDays(7).map(daily);
  const counts = scores(await redis('ZUNION', dates.length, ...dates, 'WITHSCORES'));
  return [...items].sort((a, b) => (counts.get(b.id) || 0) - (counts.get(a.id) || 0));
}

export function portalUrl() {
  const configured = httpUrl(process.env.NEWS_PORTAL_URL);
  return configured ? configured.replace(/\/$/, '') : '/noticias';
}
