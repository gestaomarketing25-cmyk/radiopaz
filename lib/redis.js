// Acesso ao Upstash Redis pela API REST (sem dependências).
// A integração "Upstash for Redis" da Vercel cria estas variáveis sozinha.
const URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

export const dbReady = () => Boolean(URL && TOKEN);

export async function redis(...cmd) {
  const r = await fetch(URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd)
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

export async function pipeline(cmds) {
  if (!cmds.length) return [];
  const r = await fetch(URL + '/pipeline', {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds)
  });
  const j = await r.json();
  if (!Array.isArray(j)) throw new Error(j.error || 'Falha no banco de dados');
  return j.map((x) => x.result);
}

export const getJSON = async (key, fallback = null) => {
  const v = await redis('GET', key);
  if (v == null) return fallback;
  try { return JSON.parse(v); } catch { return fallback; }
};
export const setJSON = (key, value) => redis('SET', key, JSON.stringify(value));

// data no fuso de Brasília/Goiás: AAAA-MM-DD
export function dayKey(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
export function lastDays(n) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(dayKey(new Date(Date.now() - i * 864e5)));
  return out;
}

export async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') { try { return JSON.parse(req.body); } catch { return {}; } }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return {}; }
}

export const clip = (s, n = 200) => String(s ?? '').slice(0, n);

// ranking dos últimos N dias (músicas e artistas)
export async function ranking(days = 7) {
  const ds = lastDays(days);
  const [songs, artists] = await pipeline([
    ['ZUNION', ds.length, ...ds.map((d) => 'rk:s:' + d), 'WITHSCORES'],
    ['ZUNION', ds.length, ...ds.map((d) => 'rk:a:' + d), 'WITHSCORES']
  ]);
  const pairs = (arr) => { const o = []; for (let i = 0; i < (arr || []).length; i += 2) o.push([arr[i], Number(arr[i + 1])]); return o.sort((a, b) => b[1] - a[1]); };
  const s = pairs(songs).slice(0, 20), a = pairs(artists).slice(0, 20);
  const [sm, am, ph] = await pipeline([
    s.length ? ['HMGET', 'meta:s', ...s.map((x) => x[0])] : ['ECHO', '[]'],
    a.length ? ['HMGET', 'meta:a', ...a.map((x) => x[0])] : ['ECHO', '[]'],
    ['HGETALL', 'artistphoto']
  ]);
  const photos = {};
  for (let i = 0; i < (ph || []).length; i += 2) photos[ph[i]] = ph[i + 1];
  const parse = (v) => { try { return JSON.parse(v); } catch { return null; } };
  return {
    songs: s.map(([k, n], i) => Object.assign({ n }, parse(sm && sm[i]) || { title: k })),
    artists: a.map(([k, n], i) => { const m = parse(am && am[i]) || { name: k }; return { name: m.name, cover: photos[k] || m.cover || '', n }; })
  };
}
