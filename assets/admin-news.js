import { categories, slugify } from './news-fields.js';

const fmt = new Intl.NumberFormat('pt-BR');
const radio = window.RadioPaz;
const fields = [
  ['title', 'Título', 200], ['deck', 'Linha fina', 420, 2],
  ['body', 'Texto da matéria', 60000, 10], ['city', 'Cidade e UF', 120],
  ['author', 'Autoria', 100], ['slug', 'Endereço da matéria', 100], ['seoTitle', 'Título SEO', 200],
  ['description', 'Meta descrição', 165, 2], ['tags', 'Tags separadas por vírgula', 600],
  ['sources', 'Links das fontes, um por linha', 3500, 3]
];

function isActive(root, instance) {
  return root.contains(instance);
}

export function viewNews(root, escape, toast) {
  const e = escape;
  root.innerHTML = `<div class="head"><div><h1>Notícias da Cidade</h1>
    <p>Publique matérias, edite o conteúdo e acompanhe o que os leitores mais acessam.</p></div>
    <a href="/noticias" target="_blank" rel="noopener" class="btn">Abrir portal ↗</a></div>
    <div class="card news-admin" id="news-work">
      <h2>Nova notícia</h2>
      <p class="hint">Importe um PDF editorial com texto selecionável, fotos e metadados de SEO.</p>
      <form id="news-upload">
        <label class="f">PDF da matéria<input class="inp" name="pdf" type="file" accept=".pdf,application/pdf" required></label>
        <label class="news-check"><input type="checkbox" name="auto" checked> Publicar ao concluir a importação</label>
        <div class="row"><button class="btn pri" type="submit">Importar PDF</button><button class="btn" id="news-new" type="button">Criar manualmente</button></div>
      </form>
      <p id="news-status" class="hint news-status" role="status" aria-live="polite"></p>
      <div id="news-editor"></div>
    </div>
    <div class="card news-admin" id="news-metrics">
      <div class="row news-between"><h2>Desempenho das notícias</h2>
        <label class="news-period">Período <select class="inp" id="news-period"><option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option></select></label>
      </div>
      <div id="news-results" aria-live="polite"><p class="hint">Carregando dados…</p></div>
    </div>`;
  const panel = root.querySelector('#news-work');
  const results = root.querySelector('#news-results');
  const status = panel.querySelector('#news-status');
  const upload = panel.querySelector('#news-upload');
  const editor = panel.querySelector('#news-editor');
  const period = root.querySelector('#news-period');
  let currentPage = 1;
  let loadRevision = 0;
  let busy = false;
  let renderArticle;

  const announce = (message, error = false) => {
    status.textContent = message;
    status.classList.toggle('news-error', error);
  };

  async function refresh() {
    const revision = ++loadRevision;
    try {
      const data = await radio.admin('newsList', { days: Number(period.value), page: currentPage });
      if (!isActive(root, panel) || revision !== loadRevision) return;
      const number = (n) => fmt.format(n);
      const sum = data.timeline.reduce((total, day) => total + day.clicks, 0);
      const max = Math.max(1, ...data.timeline.map((day) => day.clicks));
      const table = (items, edit) => `<div class="tbl-wrap"><table>
        <thead><tr><th>Matéria</th><th>Editoria</th>${edit ? '<th>Status</th>' : ''}<th>Cliques no período</th><th>Total</th>${edit ? '<th>Ações</th>' : ''}</tr></thead>
        <tbody>${items.map((item) => `<tr><td><b>${e(item.title)}</b></td>
          <td>${e(item.url ? item.provider || 'NewsAPI' : categories[item.category])}</td>
          ${edit ? `<td>${item.published ? 'Publicada' : 'Rascunho'}</td>` : ''}
          <td>${number(item.clicks)}</td><td>${number(item.total)}</td>
          ${edit ? `<td><button class="btn" type="button" data-news-edit="${e(item.slug)}">Editar</button>
          ${item.published ? `<a href="/noticias/${e(item.slug)}" target="_blank" rel="noopener" class="btn">Ver</a>` : ''}</td>` : ''}</tr>`).join('')}</tbody>
        </table></div>`;
      results.innerHTML = `<div class="kpis news-kpis"><div class="kpi"><small>Cliques no período</small><b>${number(sum)}</b></div>
        <div class="kpi"><small>Matérias cadastradas</small><b>${number(data.articleCount)}</b></div></div>
        <h3>Cliques por dia</h3>
        <ol class="news-chart" aria-label="Cliques por dia">${data.timeline.map(({ date, clicks }) =>
          `<li><span class="news-chart-date">${e(date.slice(8, 10) + '/' + date.slice(5, 7))}</span>
          <span class="news-chart-track" aria-hidden="true"><i style="width:${Math.round(100 * clicks / max)}%"></i></span><b>${number(clicks)}</b></li>`).join('')}</ol>
        <h3>Mais acessadas</h3>${data.top.length ? table(data.top, false) : '<p class="hint">Ainda não há cliques neste período.</p>'}
        <h3>Matérias da rádio</h3>${data.items.length ? table(data.items, true) : '<p class="hint">Nenhuma matéria cadastrada.</p>'}
        <div class="row news-pages">${currentPage > 1 ? '<button type="button" class="btn" data-news-page="-1">Anterior</button>' : ''}
        ${data.hasMore ? '<button type="button" class="btn" data-news-page="1">Próxima</button>' : ''}</div>`;
    } catch (error) {
      if (isActive(root, panel) && revision === loadRevision) results.textContent = error.message;
    }
  }

  const save = async (article, published) => {
    const { article: saved } = await radio.admin('saveNews', { ...article, published });
    announce(published ? 'Matéria publicada no portal.' : 'Matéria salva como rascunho.');
    toast(published ? 'Matéria publicada' : 'Rascunho salvo');
    if (isActive(root, panel)) renderArticle(saved);
    currentPage = 1;
    await refresh();
  };

  renderArticle = (article = {}) => {
    const photos = [...(article.images || [])];
    editor.innerHTML = `<form id="news-article-form"><h3>${article.revision ? 'Editar matéria' : 'Revisar matéria'}</h3>
      ${fields.map(([name, label, max, rows]) => `<label class="f">${label}${rows
        ? `<textarea class="inp" name="${name}" rows="${rows}" maxlength="${max}" ${name === 'body' ? 'required' : ''}>${e(article[name])}</textarea>`
        : `<input class="inp" name="${name}" maxlength="${max}" ${name === 'title' ? 'required' : ''}
          ${name === 'slug' && article.revision ? 'readonly' : ''} value="${e(Array.isArray(article[name]) ? article[name].join(', ') : article[name])}">`}</label>`).join('')}
      <label class="f">Editoria<select class="inp" name="category">${Object.entries(categories).map(([key, label]) =>
        `<option value="${key}" ${(article.category || 'outras') === key ? 'selected' : ''}>${e(label)}</option>`).join('')}</select></label>
      <label class="f">Fotos da matéria<input class="inp" type="file" name="photos" accept="image/jpeg,image/png,image/webp" multiple></label>
      <div class="news-photos"></div>
      <div class="row news-actions"><button type="submit" class="btn pri" value="publish">${article.published ? 'Atualizar publicação' : 'Publicar matéria'}</button>
        <button type="submit" class="btn" value="draft">${article.published ? 'Retirar do ar e salvar rascunho' : 'Salvar rascunho'}</button></div>
      <p class="hint" role="status" aria-live="polite" data-news-message></p></form>`;
    const form = editor.querySelector('form');
    const message = form.querySelector('[data-news-message]');
    const formStatus = (messageText) => { message.textContent = messageText; };
    if (Array.isArray(article.sources)) form.elements.sources.value = article.sources.join('\n');
    const gallery = form.querySelector('.news-photos');
    const showPhotos = () => {
      gallery.innerHTML = photos.map((photo, index) => `<div class="news-photo">
        <img src="${e(photo.data || photo.url)}" alt="" loading="lazy">
        <div><strong>${index === 0 ? 'Foto de capa' : 'Foto ' + (index + 1)}</strong>
        ${[['caption', 'Legenda'], ['credit', 'Crédito'], ['alt', 'Descrição da imagem']].map(([key, label]) =>
          `<label class="f">${label}<input class="inp" data-photo-field="${key}" data-index="${index}" value="${e(photo[key])}"></label>`).join('')}
        <div class="row">${index ? `<button type="button" class="btn" data-cover="${index}">Usar como capa</button>` : ''}
          <button type="button" class="btn" data-remove="${index}">Remover foto</button></div></div></div>`).join('');
    };
    showPhotos();
    gallery.addEventListener('input', (event) => {
      const { index, photoField } = event.target.dataset;
      if (photoField) photos[Number(index)][photoField] = event.target.value;
    });
    gallery.addEventListener('click', (event) => {
      const { cover, remove } = event.target.dataset;
      if (cover !== undefined) photos.unshift(...photos.splice(Number(cover), 1));
      if (remove !== undefined) photos.splice(Number(remove), 1);
      if (cover !== undefined || remove !== undefined) showPhotos();
    });
    form.elements.photos.addEventListener('change', async (event) => {
      if (busy) return;
      busy = true;
      try {
        const { compressNewsPhoto } = await import('./news-import.js');
        const files = [...event.target.files];
        if (files.length + photos.length > 5) throw new Error('A matéria aceita até 5 fotos.');
        for (const file of files) photos.push({ data: await compressNewsPhoto(file) });
        formStatus('');
      } catch (error) {
        formStatus(error.message);
      } finally {
        busy = false;
        event.target.value = '';
        showPhotos();
      }
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (busy) return;
      busy = true;
      const data = Object.fromEntries(new FormData(form));
      delete data.photos;
      data.slug = slugify(data.slug || data.title);
      event.submitter.disabled = true;
      try { await save({ ...data, images: photos, revision: article.revision }, event.submitter.value === 'publish'); }
      catch (error) { formStatus(error.message); }
      finally { busy = false; event.submitter.disabled = false; }
    });
  };

  upload.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    const file = upload.elements.pdf.files[0];
    if (!file) return;
    busy = true;
    event.submitter.disabled = true;
    announce('Lendo o PDF e extraindo o conteúdo…');
    try {
      const { importNewsPdf } = await import('./news-import.js');
      const { article, canPublish } = await importNewsPdf(file);
      if (!isActive(root, panel)) return;
      renderArticle(article);
      if (upload.elements.auto.checked && canPublish) await save(article, true);
      else announce(canPublish ? 'Importação pronta para revisão e publicação.' : 'Confira o título, o texto e as fotos extraídos antes de publicar.');
      upload.elements.pdf.value = '';
    } catch (error) {
      announce(error.name === 'InvalidPDFException' ? 'O arquivo não pôde ser aberto como PDF.' : error.message, true);
    } finally {
      busy = false;
      event.submitter.disabled = false;
    }
  });

  panel.querySelector('#news-new').addEventListener('click', () => { if (!busy) { renderArticle(); announce(''); } });
  period.addEventListener('change', () => { currentPage = 1; refresh(); });
  results.addEventListener('click', async (event) => {
    const { newsEdit, newsPage } = event.target.dataset;
    if (busy) return;
    if (newsPage) { currentPage += Number(newsPage); await refresh(); }
    if (!newsEdit) return;
    try {
      const { article } = await radio.admin('newsArticle', { slug: newsEdit });
      if (!isActive(root, panel)) return;
      renderArticle(article);
      announce('');
      editor.scrollIntoView({ block: 'start' });
    } catch (error) {
      toast(error.message, true);
    }
  });
  refresh();
}
