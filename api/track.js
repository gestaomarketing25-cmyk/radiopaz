// POST /api/track — conta visualização ou clique de banner/promoção
import { dbReady, redis, readBody, dayKey, clip } from '../lib/redis.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  if (!dbReady()) return res.status(204).end();
  const b = await readBody(req);
  const kind = b.kind === 'p' ? 'p' : 'b';
  const type = b.type === 'click' ? 'click' : 'view';
  const device = b.device === 'mobile' ? 'mobile' : 'desktop';
  const id = clip(b.id, 40).replace(/[^\w-]/g, '');
  if (!id) return res.status(400).end();
  const key = 'st:' + dayKey();
  try {
    await redis('HINCRBY', key, `${kind}:${id}:${type}:${device}`, 1);
    await redis('EXPIRE', key, 60 * 60 * 24 * 400);
  } catch (e) { /* não derruba o site por causa de estatística */ }
  res.status(204).end();
}
