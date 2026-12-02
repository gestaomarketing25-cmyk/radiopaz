import { dbReady, getJSON, redis } from './redis.js';

export const sportsPath = '/noticias/editoria/esportes';
export const footballResultsKey = (id) => 'news:football:results:' + id;

export const competitions = [
  { id: 'serie-a', name: 'Brasileirão Série A', path: 'futebol/brasileirao-serie-a', fixtures: 268 },
  { id: 'serie-b', name: 'Brasileirão Série B', path: 'futebol/brasileirao-serie-b', fixtures: 8814 },
  { id: 'serie-c', name: 'Brasileirão Série C', path: 'futebol/brasileirao-serie-c', fixtures: 8971 },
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

const matchDay = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short' });

export function readPublishedResults(html) {
  const raw = html.match(/<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i)?.[1];
  if (!raw) return null;
  const page = JSON.parse(raw).props?.pageProps;
  const fixtures = page?.fixtures?.allMatches;
  if (!Array.isArray(fixtures) || !fixtures.length) return null;

  const clubs = new Map();
  const games = [];
  const seen = new Set();
  function fixtureTeam(rawTeam) {
    const id = String(rawTeam?.id ?? '');
    const name = text(rawTeam?.name);
    if (!/^\d+$/.test(id) || !name) return null;
    const club = { id, name };
    clubs.set(id, club);
    return club;
  }

  for (const fixture of fixtures) {
    const home = fixtureTeam(fixture?.home);
    const away = fixtureTeam(fixture?.away);
    const status = fixture?.status;
    const score = status?.scoreStr?.match(/^(\d+)\s*-\s*(\d+)$/);
    const time = Date.parse(status?.utcTime);
    if (!home || !away || !fixture.id || seen.has(fixture.id) || !status?.finished || status.cancelled ||
        !score || !Number.isFinite(time)) continue;
    seen.add(fixture.id);
    games.push({
      home, away, time, date: matchDay.format(time), homeScore: Number(score[1]), awayScore: Number(score[2])
    });
  }

  games.sort((first, second) => second.time - first.time);
  const latest = new Map();
  const retained = games.flatMap((game, index) => {
    const clubIds = [game.home.id, game.away.id].filter((id) => (latest.get(id) || 0) < 5);
    for (const id of clubIds) latest.set(id, (latest.get(id) || 0) + 1);
    return index < 10 || clubIds.length ? [{ ...game, clubIds, overall: index < 10 }] : [];
  });

  return {
    year: text(page.overview?.selectedSeason || page.overview?.season).match(/\b20\d{2}\b/)?.[0] || '',
    clubs: [...clubs.values()].sort((first, second) => first.name.localeCompare(second.name, 'pt-BR')),
    games: retained
  };
}

async function publicFootballData(key, url, parse) {
  const previous = await getJSON(key);
  const now = Date.now();
  const fallback = {
    data: previous?.data ?? null, updated: previous?.updated ?? null,
    stale: !!previous?.data && (previous.until <= now || !!previous.failed)
  };
  if (previous?.until > now) return fallback;
  if (!(await redis('SET', key + ':lock', '1', 'NX', 'EX', 30))) return fallback;

  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8000), headers: { Accept: 'text/html' } });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const data = parse(await response.text());
    if (!data) throw new Error('Página sem registros reconhecidos');
    await redis('SET', key, JSON.stringify({ data, updated: now, until: now + ttl * 1000 }), 'EX', 7 * 86400);
    return { data, updated: now, stale: false };
  } catch (error) {
    console.warn('Dados públicos de futebol:', key, error.message);
    await redis('SET', key, JSON.stringify({ data: fallback.data, updated: fallback.updated, failed: true, until: now + 180_000 }), 'EX', 7 * 86400);
    return { ...fallback, stale: !!fallback.data };
  }
}

export async function footballPanel(selection) {
  const competition = competitions.find(({ id }) => id === selection) || competitions[0];
  const url = origin + '/' + competition.path + '/';
  const resultsUrl = competition.fixtures
    ? 'https://www.fotmob.com/pt-BR/leagues/' + competition.fixtures + '/fixtures/' + competition.id
    : '';
  const view = { competition, url, resultsUrl, data: null, updated: null, stale: false, results: null };
  if (!dbReady()) return view;

  const [table, results] = await Promise.all([
    publicFootballData('news:football:published:' + competition.id, url, (html) => {
      const data = readPublishedTable(html);
      return data && (data.groups.length || data.games.length) ? data : null;
    }),
    resultsUrl ? publicFootballData(footballResultsKey(competition.id), resultsUrl, readPublishedResults) : null
  ]);
  return { ...view, ...table, results };
}
