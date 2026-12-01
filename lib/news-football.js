import { dbReady, getJSON, redis } from './redis.js';

export const competitions = [
  { id: 'serie-a', name: 'Brasileirão Série A', path: 'futebol/brasileirao-serie-a' },
  { id: 'serie-b', name: 'Brasileirão Série B', path: 'futebol/brasileirao-serie-b' },
  { id: 'serie-c', name: 'Brasileirão Série C', path: 'futebol/brasileirao-serie-c' },
  { id: 'copa-do-brasil', name: 'Copa do Brasil', path: 'futebol/copa-do-brasil' },
  { id: 'carioca', name: 'Carioca', path: 'rj/futebol/campeonato-carioca' },
  { id: 'paulistao', name: 'Paulistão', path: 'sp/futebol/campeonato-paulista' },
  { id: 'mineiro', name: 'Mineiro', path: 'mg/futebol/campeonato-mineiro' }
];

const origin = 'https://ge.globo.com';
const ttl = 900;
const text = (value) => typeof value === 'string' ? value.trim().slice(0, 120) : '';
const integer = (value) => Number.isSafeInteger(value) ? value : null;

function team(raw) {
  const name = text(raw?.nome_popular);
  if (!name) return null;
  let crest = '';
  try {
    const url = new URL(raw.escudo);
    if (url.origin === 'https://s.sde.globo.com' && url.pathname.startsWith('/media/organizations/')) crest = url.href;
  } catch {}
  return { name, crest };
}

function standings(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row) => {
    const club = team(row);
    const position = integer(row?.ordem);
    const points = integer(row?.pontos);
    if (!club || !position || position < 1 || points === null) return [];
    return [{
      club, position, points, played: integer(row.jogos), wins: integer(row.vitorias), draws: integer(row.empates),
      losses: integer(row.derrotas), difference: integer(row.saldo_gols)
    }];
  }).sort((a, b) => a.position - b.position).slice(0, 30);
}

function matches(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row) => {
    const home = team(row?.equipes?.mandante);
    const away = team(row?.equipes?.visitante);
    if (!home || !away) return [];
    const date = text(row.data_realizacao).match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/);
    return [{
      home, away, date: date ? date[3] + '/' + date[2] + '/' + date[1] : '',
      time: /^\d{2}:\d{2}$/.test(row.hora_realizacao) ? row.hora_realizacao : date?.[4] || '',
      homeScore: integer(row.placar_oficial_mandante), awayScore: integer(row.placar_oficial_visitante),
      homePenalties: integer(row.placar_penaltis_mandante), awayPenalties: integer(row.placar_penaltis_visitante)
    }];
  }).slice(0, 80);
}

function readTableContext(raw) {
  const context = JSON.parse(raw);
  const data = context.getStandingData?.body?.standings;
  const edition = data?.championshipEdition;
  const phases = data?.multisportStandings;
  if (!edition || !Array.isArray(phases)) return null;
  const phase = phases.find(({ phase: item }) => item?.actual) || phases[0];
  const year = text(edition.name).match(/\b20\d{2}\b/)?.[0] || '';
  const groups = [];
  for (const group of Array.isArray(phase?.standing) ? phase.standing : []) {
    const ratings = group.ratings || group.standings;
    const table = standings(Array.isArray(ratings) ? ratings.map((rating) => {
      const columns = Object.fromEntries((rating.standingColumns || []).map(({ slug, value }) => [slug, value]));
      return {
        ...columns, saldo_gols: columns['saldo-de-gols'], ordem: rating.order,
        nome_popular: rating.contestant?.contestantData?.popularName || rating.contestant?.label,
        escudo: rating.contestant?.contestantData?.badge
      };
    }) : []);
    if (table.length) groups.push({ name: text(group.name), table });
  }

  const matchLists = context.getMatchListData?.body?.matches;
  const published = Array.isArray(matchLists) ? matchLists.filter(({ phaseSlug }) => phaseSlug === phase?.phase?.slug) : [];
  const games = groups.length ? [] : matches(published.flatMap(({ items }) => (items || []).flatMap(({ match }) => {
    if (!match) return [];
    const { firstContestant: home, secondContestant: away, scoreboard } = match;
    return [{
      data_realizacao: match.startDate, hora_realizacao: match.startHour,
      equipes: {
        mandante: { nome_popular: home?.popularName, escudo: home?.badge },
        visitante: { nome_popular: away?.popularName, escudo: away?.badge }
      },
      placar_oficial_mandante: scoreboard?.home, placar_oficial_visitante: scoreboard?.away,
      placar_penaltis_mandante: scoreboard?.penalty?.home, placar_penaltis_visitante: scoreboard?.penalty?.away
    }];
  })));
  return { year, phase: text(phase?.phase?.name || edition.currentPhase?.name), groups, games };
}

export function readPublishedTable(html) {
  const script = html.match(/<script\b[^>]*\bid=["']scriptReact["'][^>]*>([\s\S]*?)<\/script>/i)?.[1] || '';
  const raw = script.match(/^\s*const classificacao\s*=\s*(\{[^\r\n]+\});\s*$/m)?.[1];
  if (!raw) {
    const context = html.match(/<script\b[^>]*\bid=["']tabela-context["'][^>]*>([\s\S]*?)<\/script>/i)?.[1];
    return context ? readTableContext(context) : null;
  }

  // The public page embeds the same JSON it uses to display its table.
  // Parse the data only, never run the page's source code.
  const data = JSON.parse(raw);
  const phase = text(data.fases_navegacao?.find?.(({ atual }) => atual)?.nome);
  const year = text(data.edicao?.nome).match(/\b20\d{2}\b/)?.[0] || '';
  const groups = [];
  const overall = standings(data.classificacao);
  if (overall.length) groups.push({ name: '', table: overall });
  const games = [];
  for (const section of Array.isArray(data.secao) ? data.secao : []) {
    const group = section.grupo || section;
    const table = standings(group.classificacao);
    if (table.length) groups.push({ name: text(group.nome), table });
    for (const bracket of Array.isArray(section.chave) ? section.chave : []) {
      games.push(...matches(bracket.jogos));
    }
  }
  if (!groups.length && !games.length && Array.isArray(data.lista_jogos)) games.push(...matches(data.lista_jogos));
  return { year, phase, groups, games: games.slice(0, 80) };
}

export async function footballPanel(selection) {
  const competition = competitions.find(({ id }) => id === selection) || competitions[0];
  const url = origin + '/' + competition.path + '/';
  const view = { competition, url, data: null, updated: null, stale: false };
  if (!dbReady()) return view;

  const key = 'news:football:published:' + competition.id;
  const previous = await getJSON(key);
  const now = Date.now();
  const fallback = previous?.data ? { ...view, data: previous.data, updated: previous.updated, stale: previous.until <= now || previous.failed } : view;
  if (previous?.until > now) return fallback;
  if (!(await redis('SET', key + ':lock', '1', 'NX', 'EX', 30))) return fallback;

  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { Accept: 'text/html' } });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const data = readPublishedTable(await response.text());
    if (!data || (!data.groups.length && !data.games.length)) throw new Error('Tabela sem registros');
    await redis('SET', key, JSON.stringify({ data, updated: now, until: now + ttl * 1000 }), 'EX', 7 * 86400);
    return { ...view, data, updated: now };
  } catch (error) {
    console.warn('Tabela pública de futebol:', competition.id, error.message);
    await redis('SET', key, JSON.stringify({ data: fallback.data, updated: fallback.updated, failed: true, until: now + 180_000 }), 'EX', 7 * 86400);
    return { ...fallback, stale: !!fallback.data };
  }
}
