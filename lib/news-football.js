import { dbReady, getJSON, redis } from './redis.js';

const origin = 'https://api.api-futebol.com.br';
const logos = 'https://cdn.api-futebol.com.br';
const clock = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });

const text = (value) => typeof value === 'string' ? value.trim().slice(0, 100) : '';
const integer = (value) => Number.isSafeInteger(value) ? value : null;

function team(raw) {
  const name = text(raw?.nome_popular);
  if (!name) return null;
  let crest = '';
  try {
    const url = new URL(raw.escudo);
    if (url.origin === logos && url.pathname.startsWith('/times/escudos/')) crest = url.href;
  } catch {}
  return { name, crest };
}

function liveMatches(rows) {
  return rows.flatMap((row) => {
    const home = team(row?.time_mandante);
    const away = team(row?.time_visitante);
    if (!home || !away || row.status !== 'andamento') return [];
    return [{
      home, away, league: text(row.campeonato?.nome),
      homeGoals: integer(row.placar_mandante), awayGoals: integer(row.placar_visitante)
    }];
  }).slice(0, 12);
}

function standings(rows) {
  return rows.flatMap((row) => {
    const club = team(row?.time);
    const position = integer(row?.posicao);
    if (!club || !position || position < 1) return [];
    return [{
      club, position, points: integer(row.pontos), played: integer(row.jogos),
      wins: integer(row.vitorias), draws: integer(row.empates), losses: integer(row.derrotas), difference: integer(row.saldo_gols)
    }];
  }).sort((a, b) => a.position - b.position).slice(0, 24);
}

async function cachedFeed(token, { name, path, ttl, normalize, fallback }) {
  const key = 'news:football:' + name;
  const previous = await getJSON(key);
  const now = Date.now();
  const stale = previous?.data && now - previous.at < fallback ? previous : null;
  if (previous?.until > now) return stale;
  if (!(await redis('SET', key + ':lock', '1', 'NX', 'EX', ttl))) return stale;

  let next = { ...(stale || { data: null, at: 0 }), until: now + ttl * 1000 };
  try {
    const response = await fetch(origin + '/v1/' + path, {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
      signal: AbortSignal.timeout(3500), redirect: 'error'
    });
    if (response.ok) {
      const data = await response.json();
      if (Array.isArray(data)) next = { data: normalize(data), at: now, until: next.until };
    } else {
      console.warn('API Futebol HTTP', response.status, name);
    }
  } catch (error) {
    console.warn('API Futebol indisponível', error.name, name);
  }
  await redis('SET', key, JSON.stringify(next), 'EX', Math.ceil(fallback / 1000) + ttl);
  return next.data ? next : null;
}

export async function footballPanel() {
  const token = process.env.API_FUTEBOL_KEY?.trim();
  if (!token || !dbReady() || (process.env.VERCEL_ENV === 'production' && token.startsWith('test_'))) return null;
  const [live, table] = await Promise.all([
    cachedFeed(token, { name: 'live', path: 'ao-vivo', ttl: 120, normalize: liveMatches, fallback: 5 * 60_000 }),
    cachedFeed(token, { name: 'serie-a', path: 'campeonatos/10/tabela', ttl: 1800, normalize: standings, fallback: 24 * 60 * 60_000 })
  ]);
  const liveFresh = live && Date.now() - live.at < 150_000;
  return {
    matches: liveFresh ? live.data : null,
    updated: liveFresh ? clock.format(new Date(live.at)) : '',
    table: table?.data || null
  };
}
