import { competitions } from './news-football.js';

const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]);

const localTime = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });

function team({ name, crest, id }) {
  const logo = crest || (/^\d+$/.test(id) ? 'https://images.fotmob.com/image_resources/logo/teamlogo/' + id + '.png' : '');
  return `<span class="football-team">${logo ? `<img src="${escape(logo)}" width="24" height="24" alt="" loading="lazy">` : ''}
    <span>${escape(name)}</span></span>`;
}

function table({ name, table: rows }) {
  return `${name ? `<h4>${escape(name)}</h4>` : ''}
    <div class="football-table" tabindex="0" role="region" aria-label="Tabela de classificação">
    <table><thead><tr><th scope="col" aria-label="Posição">#</th><th scope="col">Time</th>
      <th scope="col" aria-label="Pontos">Pts</th><th scope="col" aria-label="Jogos">J</th>
      <th scope="col" aria-label="Vitórias">V</th><th scope="col" aria-label="Empates">E</th>
      <th scope="col" aria-label="Derrotas">D</th><th scope="col" aria-label="Saldo de gols">SG</th>
    </tr></thead><tbody>${rows.map((row) => `<tr><td>${row.position}</td><th scope="row">${team(row.club)}</th>
      <td><strong>${row.points}</strong></td><td>${row.played ?? '–'}</td><td>${row.wins ?? '–'}</td>
      <td>${row.draws ?? '–'}</td><td>${row.losses ?? '–'}</td><td>${row.difference ?? '–'}</td></tr>`).join('')}
    </tbody></table></div>`;
}

function matchTable(games, filterable = false, selected = '') {
  return `<ol class="football-fixtures">${games.map((game) => `<li${filterable ? ` data-clubs="${escape(game.clubIds.join(" "))}" data-overall="${game.overall}"${(selected ? game.clubIds.includes(selected) : game.overall) ? "" : " hidden"}` : ""}>
    <p class="muted">${[game.date, typeof game.time === 'string' ? game.time : ''].filter(Boolean).map(escape).join(' · ')}</p>
    <div class="football-score">${team(game.home)}<strong>${game.homeScore === null || game.awayScore === null ? '×' : game.homeScore + ' × ' + game.awayScore}</strong>${team(game.away)}</div>
    ${Number.isInteger(game.homePenalties) && Number.isInteger(game.awayPenalties) ? `<p class="muted">Pênaltis ${game.homePenalties} × ${game.awayPenalties}</p>` : ''}
  </li>`).join('')}</ol>`;
}

function resultsSection(url, results, requestedTeam) {
  const data = results?.data;
  const selected = data?.clubs.some(({ id }) => id === requestedTeam) ? requestedTeam : '';
  const count = data?.games.filter((game) => selected ? game.clubIds.includes(selected) : game.overall).length;
  const summary = count === 0 ? 'Sem jogos encerrados para este time.' : count === 1 ? '1 jogo encerrado'
    : 'Últimos ' + count + ' jogos encerrados';
  return `<section class="football-results" aria-labelledby="football-results-title">
    <h4 id="football-results-title">Últimos jogos${data?.year ? ' · ' + escape(data.year) : ''}</h4>
    ${data?.games.length ? `<label class="football-filter" hidden>Filtrar por time
      <select data-football-team><option value="">Todos os times</option>${data.clubs.map(({ id, name }) =>
      `<option value="${escape(id)}"${selected === id ? ' selected' : ''}>${escape(name)}</option>`).join('')}</select></label>
      <p class="muted football-result-count" data-football-count aria-live="polite">${summary}</p>
      ${matchTable(data.games, true, selected)}` :
      `<p class="muted">${data ? 'Ainda não há jogos encerrados nesta temporada.' : 'Os resultados estão indisponíveis no momento.'}</p>`}
    <p class="football-updated"><a href="${escape(url)}" rel="noopener" target="_blank">Resultados no FotMob ↗</a>
      ${results?.updated ? ` · ${results.stale ? 'Última consulta bem-sucedida' : 'Consultado em'} ${escape(localTime.format(new Date(results.updated)))} · horário de Brasília` : ''}</p>
  </section>`;
}

export function renderFootballData({ competition, url, data, updated, stale, resultsUrl, results, selectedTeam }) {
  return `<div class="football-card"><h3>${escape(competition.name)}${data?.year ? ' · ' + escape(data.year) : ''}</h3>
    <div class="${resultsUrl ? 'football-overview' : 'football-standings'}">
      <div>
        ${data?.phase ? `<p class="kicker football-phase">${escape(data.phase)}</p>` : ''}
        ${data?.groups.length ? data.groups.map(table).join('') : data?.games.length ? matchTable(data.games) :
          '<p class="muted">A tabela desta competição está indisponível no momento.</p>'}
        <p class="football-updated"><a href="${escape(url)}" rel="noopener" target="_blank">Fonte: ge ↗</a>
          ${updated ? ` · ${stale ? 'Última consulta bem-sucedida' : 'Consultado em'} ${escape(localTime.format(new Date(updated)))} · horário de Brasília` : ''}</p>
      </div>
      ${resultsUrl ? resultsSection(resultsUrl, results, selectedTeam) : ''}
    </div>
  </div>`;
}

export function renderFootball(view) {
  if (!view) return '';
  return `<section class="football-panel" aria-labelledby="football-title">
    <div class="section-heading"><h2 id="football-title">Tabelas do futebol</h2></div>
    <nav class="football-tabs" aria-label="Campeonatos de futebol">${competitions.map(({ id, name }) =>
      `<a href="?competicao=${id}#football-title"${id === view.competition.id ? ' aria-current="page"' : ''}>${escape(name)}</a>`).join('')}</nav>
    <div data-football-data="${escape(view.competition.id)}">${renderFootballData(view)}</div>
    <script type="module" src="/assets/news-football.js"></script>
  </section>`;
}
