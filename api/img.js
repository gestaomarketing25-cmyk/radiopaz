// GET /api/img?id=... — serve as imagens enviadas pelo painel (banners, promoções, fotos)
import { dbReady, redis } from '../lib/redis.js';

export default async function handler(req, res) {
  const id = String(req.query.id || '').replace(/[^\w-]/g, '');
  if (!id || !dbReady()) return res.status(404).end();
  const v = await redis('GET', 'img:' + id);
  const m = v && v.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/);
  if (!m) return res.status(404).end();
  res.setHeader('Content-Type', m[1]);
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.status(200).send(Buffer.from(m[2], 'base64'));
}
