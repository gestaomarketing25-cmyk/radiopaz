(() => {
  document.addEventListener('error', (event) => {
    if (event.target.matches?.('[data-headline-image]')) event.target.remove();
  }, true);
  document.querySelectorAll('[data-headline-image]').forEach((image) => {
    if (image.complete && !image.naturalWidth) image.remove();
  });

  function count(id) {
    let visitor;
    try {
      visitor = localStorage.getItem('radio-paz-news-visitor');
      if (!visitor) {
        visitor = crypto.randomUUID();
        localStorage.setItem('radio-paz-news-visitor', visitor);
      }
    } catch {
      return;
    }
    const body = JSON.stringify({ id, visitor });
    const payload = new Blob([body], { type: 'application/json' });
    if (navigator.sendBeacon?.('/api/news-click', payload)) return;
    fetch('/api/news-click', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
  }

  const article = document.querySelector('[data-news-article]');
  if (article) {
    const register = () => {
      if (document.visibilityState !== 'visible') return;
      document.removeEventListener('visibilitychange', register);
      count(article.dataset.newsArticle);
    };
    document.addEventListener('visibilitychange', register);
    register();
  }
  function external(event) {
    if (event.type === 'auxclick' && event.button !== 1) return;
    const link = event.target.closest('[data-news-click]');
    if (link) count(link.dataset.newsClick);
  }
  document.addEventListener('click', external);
  document.addEventListener('auxclick', external);
})();
