(() => {
  const section = document.querySelector('#city-news');
  if (!section) return;
  const cards = section.querySelector('.news-widget-cards');
  const link = section.querySelector('.news-widget-link');
  fetch('/api/news-widget', { cache: 'no-store' }).then((response) => {
    if (!response.ok) throw new Error();
    return response.json();
  }).then(({ items, url }) => {
    if (url) link.href = url;
    if (!items?.length) return;
    cards.replaceChildren(...items.map((item) => {
      const a = document.createElement('a');
      a.href = item.url;
      a.target = '_blank';
      a.rel = 'noopener';
      const category = document.createElement('small');
      category.textContent = item.category;
      const title = document.createElement('strong');
      title.textContent = item.title;
      if (item.image?.url) {
        const image = document.createElement('img');
        image.src = new URL(item.image.url, a.href);
        image.alt = item.image.alt || item.image.caption || '';
        image.loading = 'lazy';
        a.append(image);
      }
      a.append(category, title);
      return a;
    }));
  }).catch(() => {});
})();
