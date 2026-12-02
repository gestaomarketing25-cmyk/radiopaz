const container = document.querySelector('[data-football-data]');
let updating = false;

function applyTeamFilter(selected = '') {
  const select = container.querySelector('[data-football-team]');
  if (!select) return;
  if (Array.from(select.options).some((option) => option.value === selected)) select.value = selected;
  select.closest('label').hidden = false;
  let count = 0;
  for (const match of container.querySelectorAll('[data-clubs]')) {
    match.hidden = select.value ? !match.dataset.clubs.split(' ').includes(select.value) : match.dataset.overall !== 'true';
    if (!match.hidden) count++;
  }
  container.querySelector('[data-football-count]').textContent = count === 0 ? 'Sem jogos encerrados para este time.'
    : count === 1 ? '1 jogo encerrado' : 'Últimos ' + count + ' jogos encerrados';
}

async function updateTable() {
  if (!container || updating || document.visibilityState !== 'visible' || container.contains(document.activeElement)) return;
  updating = true;
  try {
    const response = await fetch('/api/news?mode=futebol&competicao=' + encodeURIComponent(container.dataset.footballData));
    if (!response.ok) return;
    const fragment = await response.text();
    if (fragment && !container.contains(document.activeElement)) {
      const selected = container.querySelector('[data-football-team]')?.value;
      const previous = container.querySelector('.football-table');
      container.innerHTML = fragment;
      applyTeamFilter(selected);
      const table = container.querySelector('.football-table');
      if (table && previous) table.scrollTo(previous.scrollLeft, previous.scrollTop);
    }
  } catch {
    // Leave the last successful response on screen.
  } finally {
    updating = false;
  }
}

if (container) {
  applyTeamFilter(container.querySelector('[data-football-team]')?.value);
  container.addEventListener('change', (event) => {
    if (event.target.matches('[data-football-team]')) applyTeamFilter(event.target.value);
  });
  setInterval(updateTable, 900_000);
  document.addEventListener('visibilitychange', updateTable);
}
