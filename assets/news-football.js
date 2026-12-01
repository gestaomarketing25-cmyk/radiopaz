const container = document.querySelector('[data-football-data]');
let updating = false;

async function updateTable() {
  if (!container || updating || document.visibilityState !== 'visible' || container.contains(document.activeElement)) return;
  updating = true;
  try {
    const response = await fetch('/api/news?mode=futebol&competicao=' + encodeURIComponent(container.dataset.footballData));
    if (!response.ok) return;
    const fragment = await response.text();
    if (fragment && fragment !== container.innerHTML) {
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
  setInterval(updateTable, 900_000);
  document.addEventListener('visibilitychange', updateTable);
}
