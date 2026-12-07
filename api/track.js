// POST /api/track — registra acessos, visualizações e cliques.
import { dbReady, redis, readBody, dayKey, clip } from '../lib/redis.js';
import { recordBannerMetric } from '../lib/advertiser-hours.js';
import { recordPageView } from '../lib/site-traffic.js';

const publicHosts = new Set(['radiopazfm98.com.br', 'noticias.radiopazfm98.com.br']);

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  if (!dbReady()) return res.status(204).end();
  const b = await readBody(req);
  if (b?.kind === 'pageview') {
    res.setHeader('Cache-Control', 'no-store');
    const host = req.headers.host;
    const origin = req.headers.origin;
    const fetchSite = req.headers['sec-fetch-site'];
    const agent = req.headers['user-agent'];
    if (process.env.VERCEL_ENV !== 'preview' && publicHosts.has(host) &&
        (!origin || origin === 'https://' + host) && (!fetchSite || fetchSite === 'same-origin') &&
        agent && !/bot|crawler|spider|headless|lighthouse|preview|curl|wget/i.test(agent)) {
      try { await recordPageView(b.surface); }
      catch (error) { console.error('Falha ao registrar acesso:', error.name); }
    }
    return res.status(204).end();
  }
  if (!b || typeof b !== 'object') return res.status(400).end();
  const kind = b.kind === 'p' ? 'p' : 'b';
  const type = b.type === 'click' ? 'click' : 'view';
  const device = b.device === 'mobile' ? 'mobile' : 'desktop';
  const id = clip(b.id, 40).replace(/[^\w-]/g, '');
  if (!id) return res.status(400).end();
  const now = new Date();
  const key = 'st:' + dayKey(now);
  try {
    if (kind === 'b' && process.env.VERCEL_ENV !== 'preview') {
      await recordBannerMetric({ id, type, device, program: typeof b.program === 'string' ? b.program : '' }, now);
    } else {
      await redis('HINCRBY', key, `${kind}:${id}:${type}:${device}`, 1);
      await redis('EXPIRE', key, 60 * 60 * 24 * 400);
    }
  } catch (e) { /* não derruba o site por causa de estatística */ }
  res.status(204).end();
}
