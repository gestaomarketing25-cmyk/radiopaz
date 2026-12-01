const container = document.querySelector('[data-football-data]');
let updating = false;

async function updateScoreboard() {
  if (!container || updating || document.visibilityState !== 'visible' || container.contains(document.activeElement)) return;
  updating = true;
  try {
    const response = await fetch('/api/news?mode=futebol');
    if (!response.ok) return;
    const fragment = await response.text();
    if (fragment && fragment !== container.innerHTML) {
      const scroll = container.querySelector('.football-table')?.scrollLeft;
      container.innerHTML = fragment;
      const table = container.querySelector('.football-table');
      if (table && scroll) table.scrollLeft = scroll;
    }
  } catch {
    // Leave the last successful response on screen.
  } finally {
    updating = false;
  }
}

if (container) {
  setInterval(updateScoreboard, 120_000);
  document.addEventListener('visibilitychange', updateScoreboard);
}
