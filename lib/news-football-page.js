const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]);

function team({ name, crest }) {
  return `<span class="football-team">${crest ? `<img src="${escape(crest)}" width="24" height="24" alt="" loading="lazy">` : ''}
    <span>${escape(name)}</span></span>`;
}

export function renderFootballData({ matches, updated, table }) {
  const live = matches === null ? '<p class="muted">Placares temporariamente indisponíveis.</p>'
    : matches.length ? `<ul class="football-games">${matches.map((match) => `<li>
      ${match.league ? `<p class="kicker">${escape(match.league)}</p>` : ''}
      <div class="football-score">${team(match.home)}<strong>${match.homeGoals ?? '–'} × ${match.awayGoals ?? '–'}</strong>${team(match.away)}</div>
    </li>`).join('')}</ul>` : '<p class="muted">Nenhuma partida em andamento.</p>';
  return `<div class="football-grid">
    <section class="football-card"><h3>Jogos ao vivo</h3>${live}
      ${updated ? `<p class="football-updated">Atualizado às ${escape(updated)} · horário de Brasília</p>` : ''}</section>
    <section class="football-card"><h3>Brasileirão Série A</h3>
    ${table?.length ? `<div class="football-table" tabindex="0" role="region" aria-label="Tabela de classificação">
      <table aria-label="Classificação do Brasileirão Série A"><thead><tr>
      <th scope="col" aria-label="Posição">#</th><th scope="col">Time</th><th scope="col" aria-label="Pontos">Pts</th>
      <th scope="col" aria-label="Jogos">J</th><th scope="col" aria-label="Vitórias">V</th><th scope="col" aria-label="Empates">E</th>
      <th scope="col" aria-label="Derrotas">D</th><th scope="col" aria-label="Saldo de gols">SG</th></tr></thead>
      <tbody>${table.map((row) => `<tr><td>${row.position}</td><th scope="row">${team(row.club)}</th>
        <td><strong>${row.points ?? '–'}</strong></td><td>${row.played ?? '–'}</td><td>${row.wins ?? '–'}</td>
        <td>${row.draws ?? '–'}</td><td>${row.losses ?? '–'}</td><td>${row.difference ?? '–'}</td></tr>`).join('')}</tbody>
    </table></div>` : '<p class="muted">Classificação temporariamente indisponível.</p>'}</section>
  </div>`;
}

export function renderFootball(data) {
  if (!data) return '';
  return `<section class="football-panel" aria-labelledby="football-title">
    <div class="section-heading"><h2 id="football-title">Futebol</h2>
      <a href="https://www.api-futebol.com.br/" rel="noopener" target="_blank">API Futebol</a></div>
    <div data-football-data>${renderFootballData(data)}</div>
    <script type="module" src="/assets/news-football.js"></script>
  </section>`;
}
