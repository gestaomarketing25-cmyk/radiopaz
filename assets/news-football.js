const container = document.querySelector('[data-football-data]');
let updating = false;

function readingPanel() {
  return container.contains(document.activeElement) || container.querySelector('.football-filter[open]');
}

async function updateTable() {
  if (updating || document.visibilityState !== 'visible' || readingPanel()) return;
  updating = true;
  try {
    const params = new URLSearchParams({ mode: 'futebol', competicao: container.dataset.footballData });
    const selected = container.querySelector('[data-football-team]')?.dataset.footballTeam;
    if (selected) params.set('time', selected);
    const response = await fetch('/api/news?' + params);
    if (!response.ok) return;
    const fragment = await response.text();
    if (fragment && !readingPanel()) {
      const previous = container.querySelector('.football-table');
      container.innerHTML = fragment;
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
  container.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const picker = event.target.closest('.football-filter[open]');
    if (!picker) return;
    picker.open = false;
    picker.querySelector('summary').focus();
  });
  setInterval(updateTable, 900_000);
  document.addEventListener('visibilitychange', updateTable);
}
