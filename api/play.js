// POST /api/play — registra a música que está tocando (vinda dos metadados da Zeno).
// Vários ouvintes mandam a mesma música: o SET ... GET garante que ela conte uma vez só.
import { dbReady, redis, pipeline, readBody, dayKey, clip } from '../lib/redis.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  if (!dbReady()) return res.status(204).end();
  const b = await readBody(req);
  const artist = clip(b.artist, 120).trim(), title = clip(b.title, 160).trim();
  let cover = clip(b.cover, 400);
  if (cover && !/^https:\/\/[a-z0-9.-]+\.mzstatic\.com\//i.test(cover)) cover = '';
  if (!artist || !title) return res.status(400).end();
  const sk = (artist + '|' + title).toLowerCase(), ak = artist.toLowerCase();
  try {
    const prev = await redis('SET', 'np:last', sk, 'EX', 1800, 'GET');
    const meta = JSON.stringify({ artist, title, cover, t: Date.now() });
    await redis('SET', 'np:meta', meta, 'EX', 1800);
    if (prev === sk) { // mesma música: só completa a capa se faltava
      if (cover) await redis('HSET', 'meta:s', sk, JSON.stringify({ artist, title, cover }));
      return res.status(204).end();
    }
    const d = dayKey(), ttl = 60 * 60 * 24 * 40;
    await pipeline([
      ['ZINCRBY', 'rk:s:' + d, 1, sk], ['ZINCRBY', 'rk:a:' + d, 1, ak],
      ['EXPIRE', 'rk:s:' + d, ttl], ['EXPIRE', 'rk:a:' + d, ttl],
      ['HSET', 'meta:s', sk, JSON.stringify({ artist, title, cover })],
      ['HSET', 'meta:a', ak, JSON.stringify({ name: artist, cover })],
      ['LPUSH', 'recent', meta], ['LTRIM', 'recent', 0, 49]
    ]);
  } catch (e) { /* ignora */ }
  res.status(204).end();
}
