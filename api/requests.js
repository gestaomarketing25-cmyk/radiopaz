import { dbReady, readBody } from '../lib/redis.js';
import { prepareRequest, requestedSongs, saveRequest } from '../lib/radio-requests.js';

export const config = { api: { bodyParser: { sizeLimit: '2mb' } } };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!dbReady()) return res.status(503).json({ error: 'O estúdio está temporariamente indisponível.' });
  try {
    if (req.method === 'GET') return res.json({ songs: await requestedSongs() });
    if (req.method !== 'POST') return res.status(405).end();
    if (req.headers['sec-fetch-site'] === 'cross-site' || !req.headers['content-type']?.startsWith('application/json')) return res.status(403).end();
    const prepared = prepareRequest(await readBody(req));
    if (prepared.error) return res.status(400).json({ error: prepared.error });
    const client = String(req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'local').split(',')[0].trim();
    if (!(await saveRequest(prepared, client))) return res.status(429).json({ error: 'Muitos envios em pouco tempo. Tente novamente mais tarde.' });
    return res.status(201).json({ ok: true });
  } catch {
    return res.status(503).json({ error: 'Não foi possível falar com o estúdio. Tente novamente.' });
  }
}
