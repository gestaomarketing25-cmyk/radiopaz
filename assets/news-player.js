const play = document.querySelector('[data-news-play]');
const player = document.querySelector('[data-news-audio]');
const status = document.querySelector('[data-news-play-status]');
const label = play.querySelector('[data-news-play-label]');
play.hidden = false;
let stream;
let requested = false;

function show(active, message = '') {
  play.toggleAttribute('data-active', active);
  play.setAttribute('aria-label', active ? 'Pausar a Rádio Paz' : 'Ouvir a Rádio Paz ao vivo');
  label.textContent = active ? 'Pausar rádio' : 'Ouvir a Rádio Paz';
  status.textContent = message;
}

async function loadStream() {
  play.disabled = true;
  try {
    const response = await fetch('/api/state', { signal: AbortSignal.timeout(7000) });
    if (!response.ok) throw new Error();
    const data = await response.json();
    const url = new URL(data.config?.streamUrl);
    if (url.protocol !== 'https:') throw new Error();
    stream = url;
    show(false);
  } catch {
    show(false, 'Rádio indisponível. Toque para tentar de novo.');
  } finally {
    play.disabled = false;
  }
}

function stop(message) {
  requested = false;
  player.pause();
  player.removeAttribute('src');
  player.load();
  show(false, message);
}

play.addEventListener('click', () => {
  if (requested) return stop();
  if (!stream) return loadStream();
  const url = new URL(stream);
  url.searchParams.set('nocache', Date.now());
  requested = true;
  player.src = url.href;
  show(true, 'Conectando ao vivo…');
  player.play().catch((error) => {
    if (requested && error.name !== 'AbortError') stop('Não foi possível tocar. Tente novamente.');
  });
});

player.addEventListener('playing', () => { if (requested) show(true, 'Ao vivo'); });
player.addEventListener('waiting', () => { if (requested) show(true, 'Reconectando…'); });
player.addEventListener('pause', () => { if (requested && player.paused) stop(); });
player.addEventListener('error', () => { if (requested && player.error) stop('Sinal indisponível. Tente novamente.'); });
player.addEventListener('ended', () => { if (requested) stop('Transmissão encerrada. Toque para ouvir de novo.'); });

// Deixe a aba que reproduz o áudio aberta durante a leitura de outra matéria.
function openSeparately(element) {
  if (element.target && element.target !== '_self') return;
  const original = element.getAttribute('target');
  element.target = '_blank';
  setTimeout(() => {
    if (original === null) element.removeAttribute('target');
    else element.target = original;
  }, 0);
}

document.addEventListener('click', (event) => {
  if (!requested || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest('a[href]');
  if (!link || link.hasAttribute('download') || link.getAttribute('href').startsWith('#')) return;
  const url = new URL(link.href);
  if (url.origin !== location.origin || !/^\/noticias(?:\/|$)/.test(url.pathname)) return;
  if (url.hash && url.pathname === location.pathname && url.search === location.search) return;
  openSeparately(link);
});

const search = document.querySelector('.news-search-form');
search.addEventListener('submit', (event) => {
  if (requested && !event.defaultPrevented) openSeparately(search);
});

loadStream();
