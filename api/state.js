// GET /api/state — tudo que o site do ouvinte precisa, numa chamada só.
import { dbReady, pipeline, ranking, dayKey } from '../lib/redis.js';

export default async function handler(req, res) {
  if (!dbReady()) return res.status(503).json({ error: 'Banco de dados não conectado' });
  try {
    const [config, schedule, banners, promos, now, recent] = await pipeline([
      ['GET', 'config'], ['GET', 'schedule'], ['GET', 'banners'], ['GET', 'promos'], ['GET', 'np:meta'], ['LRANGE', 'recent', 0, 9]
    ]);
    const p = (v) => { try { return v == null ? null : JSON.parse(v); } catch { return null; } };
    const cfg = p(config) || {};
    delete cfg.adminPassword;
    const today = dayKey();
    const rank = await ranking(7);
    res.setHeader('Cache-Control', 'public, s-maxage=10, stale-while-revalidate=30');
    res.status(200).json({
      config: cfg,
      schedule: p(schedule),
      banners: p(banners) && p(banners).filter((b) => b.active),
      promos: p(promos) && p(promos).filter((x) => x.active && (!x.end || x.end >= today) && (!x.start || x.start <= today)),
      nowPlaying: p(now),
      recent: (recent || []).map(p).filter(Boolean),
      ranking: rank
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
}
