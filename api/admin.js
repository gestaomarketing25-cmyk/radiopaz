import { getRequestAudio, listRequests, storeTranscript } from '../lib/radio-requests.js';
// POST /api/admin — tudo que o painel faz. Senha na variável ADMIN_PASSWORD (Vercel > Settings > Environment Variables).
import crypto from 'node:crypto';
import { getArticle, newsroom, saveArticle } from '../lib/news.js';
import { jobStatus, listJobs, NewsJobError, saveJob } from '../lib/news-jobs.js';
import { advertiserHours, advertiserHourKeys } from '../lib/advertiser-hours.js';
import { adPerformance } from '../lib/news-ad-metrics.js';
import { siteTraffic } from '../lib/site-traffic.js';
import { listNewsAds, NewsAdError, putNewsAd } from '../lib/news-ads.js';
import { ZENO_REPORTS, parseZenoReport, zenoPeriodKey } from '../lib/zeno.js';
import { dbReady, redis, pipeline, getJSON, setJSON, readBody, lastDays, ranking, clip } from '../lib/redis.js';

const same = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};

export const config = { api: { bodyParser: { sizeLimit: '4mb' } } };

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  res.setHeader('Cache-Control', 'no-store');
  const pass = process.env.ADMIN_PASSWORD;
  if (!pass) return res.status(503).json({ error: 'Defina a variável ADMIN_PASSWORD na Vercel e faça um novo deploy.' });
  if (!dbReady()) return res.status(503).json({ error: 'Banco de dados não conectado. Adicione o Upstash for Redis em Vercel > Storage.' });
  if (!same(req.headers['x-admin-password'] || '', pass)) {
    await new Promise((r) => setTimeout(r, 600));
    return res.status(401).json({ error: 'Senha incorreta.' });
  }
  const b = await readBody(req);
  try {
    switch (b.action) {
      case 'login': return res.json({ ok: true });

      case 'load': {
        const [config, schedule, banners, promos] = await pipeline([['GET', 'config'], ['GET', 'schedule'], ['GET', 'banners'], ['GET', 'promos']]);
        const p = (v) => { try { return v == null ? null : JSON.parse(v); } catch { return null; } };
        return res.json({ config: p(config), schedule: p(schedule), banners: p(banners), promos: p(promos) });
      }
      case 'saveConfig': await setJSON('config', b.data || {}); return res.json({ ok: true });
      case 'saveSchedule': await setJSON('schedule', b.data); return res.json({ ok: true });
      case 'saveBanners': await setJSON('banners', Array.isArray(b.data) ? b.data : []); return res.json({ ok: true });
      case 'savePromos': await setJSON('promos', Array.isArray(b.data) ? b.data : []); return res.json({ ok: true });

      case 'upload': {
        const data = String(b.data || '');
        if (!/^data:image\/(jpeg|png|webp|gif);base64,/.test(data)) return res.status(400).json({ error: 'Formato de imagem inválido.' });
        if (data.length > 3_000_000) return res.status(413).json({ error: 'Imagem muito grande. Use um arquivo menor.' });
        const id = crypto.randomBytes(9).toString('base64url');
        await redis('SET', 'img:' + id, data);
        return res.json({ url: '/api/img?id=' + id });
      }

      case 'radioRequests':
        return res.json(await listRequests(b.data?.type, Math.min(10000, Math.max(1, Number.parseInt(b.data?.page, 10) || 1))));
      case 'radioRequestAudio': {
        const result = await getRequestAudio(b.data?.id);
        return result.audio ? res.json(result) : res.status(404).json({ error: 'Áudio indisponível.' });
      }
      case 'radioRequestTranscript':
        return (await storeTranscript(b.data?.id, b.data?.text)) ? res.json({ ok: true }) : res.status(400).json({ error: 'Não foi possível salvar a transcrição.' });

      case 'newsAdStats': return res.json(await adPerformance(b.data?.days));
      case 'newsAdsList': return res.json({ campaigns: await listNewsAds() });
      case 'newsAdSave': {
        try { return res.json({ campaign: await putNewsAd(b.data || {}) }); }
        catch (error) {
          if (error instanceof NewsAdError) return res.status(error.status).json({ error: error.message });
          throw error;
        }
      }

      case 'newsJobsList':
        return res.json({ jobs: (await listJobs(true)).map((job) => ({ ...job, status: jobStatus(job) })) });
      case 'newsJobSave': {
        try {
          const job = await saveJob(b.data || {});
          return res.json({ job: { ...job, status: jobStatus(job) } });
        } catch (error) {
          if (error instanceof NewsJobError) return res.status(error.status).json({ error: error.message });
          throw error;
        }
      }

      case 'newsList': return res.json(await newsroom(b.data?.days === 30 ? 30 : 7, Math.min(10_000, Math.max(1, Number.parseInt(b.data?.page, 10) || 1))));
      case 'newsArticle': {
        const article = await getArticle(b.data?.slug, true);
        return article ? res.json({ article }) : res.status(404).json({ error: 'Matéria não encontrada.' });
      }
      case 'saveNews': {
        let article;
        try { article = await saveArticle(b.data || {}); }
        catch (error) {
          if (/^(Preencha|Envie|Foto)/.test(error.message)) return res.status(400).json({ error: error.message });
          throw error;
        }
        if (!article) return res.status(409).json({ error: 'Este endereço já existe ou a matéria mudou. Abra a versão atual antes de salvar.' });
        return res.json({ article });
      }

      case 'zenoPeriods': {
        const periods = ((await redis('HKEYS', ZENO_REPORTS)) || []).sort((a, b) =>
          b.slice(11).localeCompare(a.slice(11)) || b.localeCompare(a)
        );
        return res.json({ periods });
      }
      case 'zenoReport': {
        const key = zenoPeriodKey(b.data?.start, b.data?.end);
        if (!key) return res.status(400).json({ error: 'Período inválido.' });
        const report = await redis('HGET', ZENO_REPORTS, key);
        return res.json({ report: report == null ? null : JSON.parse(report) });
      }
      case 'saveZenoReport': {
        let report;
        try { report = parseZenoReport(b.data); }
        catch (e) { return res.status(400).json({ error: e.message }); }
        const key = zenoPeriodKey(report.start, report.end);
        if (b.edit) {
          await redis('HSET', ZENO_REPORTS, key, JSON.stringify(report));
        } else if (!(await redis('HSETNX', ZENO_REPORTS, key, JSON.stringify(report)))) {
          return res.status(409).json({ error: 'Já existe um relatório nesse período. Abra-o para editar.' });
        }
        return res.json({ report });
      }

      case 'siteTraffic': return res.json(await siteTraffic(b.data?.period));

      case 'stats': {
        const days = lastDays(Math.min(Math.max(+b.days || 7, 1), 400));
        const rows = await pipeline(days.map((d) => ['HGETALL', 'st:' + d]));
        const out = {};
        days.forEach((d, i) => { const r = rows[i] || [], o = {}; for (let k = 0; k < r.length; k += 2) o[r[k]] = Number(r[k + 1]); out[d] = o; });
        return res.json({ days: out });
      }
      case 'advertiserHours':
        return res.json(await advertiserHours(lastDays(Math.min(Math.max(Math.floor(+b.days) || 7, 1), 365))));
      case 'resetStats': {
        const dates = lastDays(400);
        const keys = [...dates.map((d) => 'st:' + d), ...advertiserHourKeys(dates)];
        for (let i = 0; i < keys.length; i += 100) await redis('DEL', ...keys.slice(i, i + 100));
        return res.json({ ok: true });
      }

      case 'music': {
        const recent = (await redis('LRANGE', 'recent', 0, 29)) || [];
        return res.json({ recent: recent.map((x) => { try { return JSON.parse(x); } catch { return null; } }).filter(Boolean), ranking: await ranking(7) });
      }
      case 'artistPhoto': {
        const name = clip(b.name, 120).toLowerCase();
        if (!name) return res.status(400).json({ error: 'Artista inválido.' });
        if (b.url) await redis('HSET', 'artistphoto', name, clip(b.url, 300)); else await redis('HDEL', 'artistphoto', name);
        return res.json({ ok: true });
      }
      default: return res.status(400).json({ error: 'Ação desconhecida.' });
    }
  } catch (e) {
    return res.status(500).json({ error: 'Erro no banco de dados: ' + e.message });
  }
}
