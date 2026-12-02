import { adIsOnAir } from './news-ad-schedule.js';

const formats = [
  ['large', 'Topo', 971, 250],
  ['strip', 'Faixas horizontais', 970, 90],
  ['side', 'Laterais', 800, 600]
];

const number = new Intl.NumberFormat('pt-BR');
const formatDate = (date) => date ? date.split('-').reverse().join('/') : '';
const ctr = (clicks, impressions) => impressions
  ? new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 2 }).format(clicks / impressions) : '—';

function downloadCampaign(campaign, report, start, end) {
  const csvCell = (value) => {
    const text = String(value);
    const safe = /^[\s]*[=+@-]/.test(text) ? "'" + text : text;
    return '"' + safe.replace(/"/g, '""') + '"';
  };
  const rows = [
    ['Campanha', campaign.name],
    ['Período', formatDate(start) + ' a ' + formatDate(end)],
    ['Data (Brasília)', 'Exibições visíveis', 'Cliques', 'Taxa de cliques'],
    ...report.daily.map(({ date, impressions, clicks }) => [formatDate(date), impressions, clicks, ctr(clicks, impressions)]),
    ['Total', report.impressions, report.clicks, ctr(report.clicks, report.impressions)]
  ];
  const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map((row) => row.map(csvCell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'radio-paz-campanha-' + campaign.id + '-' + end + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function viewNewsAds(marker, { admin, escape: e, upload, toast }) {
  marker.innerHTML = '<p class="hint">Carregando campanhas…</p>';
  let campaigns;
  try {
    ({ campaigns } = await admin('newsAdsList'));
  } catch (error) {
    marker.textContent = error.message;
    return;
  }
  if (!marker.isConnected) return;

  marker.innerHTML = `
    <div class="head"><div><h1>Publicidade nas notícias</h1>
      <p>Programe anúncios para a página inicial de Notícias, as editorias e as matérias.</p></div>
      <a class="btn" href="/noticias" target="_blank" rel="noopener">Ver portal</a>
    </div>
    <div class="card"><div class="head"><div><h2>Desempenho das campanhas</h2>
      <p>Compare exibições e cliques. Abra o relatório para ver os resultados por dia.</p></div>
      <label class="f">Período<select class="inp" data-ad-days><option value="7">Últimos 7 dias</option>
        <option value="30" selected>Últimos 30 dias</option><option value="90">Últimos 90 dias</option></select></label>
      <button type="button" data-new-ad class="btn pri">Nova campanha</button></div>
      <p class="hint">Uma exibição conta quando pelo menos metade da arte fica visível por um segundo. A medição começa com esta atualização.</p>
      <p class="hint" data-ad-metric-status role="status"></p>
      <div data-ad-list class="tbl-wrap"></div></div>
    <div data-ad-report></div><div data-ad-editor></div>`;

  const list = marker.querySelector('[data-ad-list]');
  const editor = marker.querySelector('[data-ad-editor]');
  const reports = marker.querySelector('[data-ad-report]');
  const range = marker.querySelector('[data-ad-days]');
  const status = marker.querySelector('[data-ad-metric-status]');
  let performance = null;
  let request = 0;
  let activeReport = '';
  let busy = false;

  function reportFor(id) {
    return performance?.reports.find((item) => item.id === id);
  }

  function showReport(id, focus = false) {
    const campaign = campaigns.find((item) => item.id === id);
    const data = reportFor(id);
    if (!campaign || !data) {
      reports.replaceChildren();
      return;
    }
    activeReport = id;
    const maximum = Math.max(1, ...data.daily.map(({ clicks }) => clicks));
    const peak = data.daily.filter(({ clicks }) => clicks > 0 && clicks === maximum).map(({ date }) => formatDate(date));
    reports.innerHTML = `<section class="card">
      <div class="head"><div><h2 tabindex="-1">${e(campaign.name)}</h2>
      <p>${formatDate(performance.start)} a ${formatDate(performance.end)} · horário de Brasília</p></div>
      <div class="row"><button type="button" data-ad-export class="btn pri">Baixar CSV</button>
      <button type="button" data-ad-close class="btn">Fechar relatório</button></div></div>
      <dl class="campaign-metrics">
        <div><dt>Exibições visíveis</dt><dd>${number.format(data.impressions)}</dd></div>
        <div><dt>Cliques</dt><dd>${number.format(data.clicks)}</dd></div>
        <div><dt>Taxa de cliques</dt><dd>${ctr(data.clicks, data.impressions)}</dd></div>
      </dl>
      <p class="hint">${peak.length ? 'Mais cliques em ' + peak.join(', ') + ' (' + number.format(maximum) + ' por dia).' : 'Nenhum clique neste período.'}</p>
      <div class="tbl-wrap"><table><thead><tr><th scope="col">Dia</th><th scope="col">Exibições</th><th scope="col">Cliques</th></tr></thead>
      <tbody>${[...data.daily].reverse().map(({ date, impressions, clicks }) => `<tr>
        <th scope="row">${formatDate(date)}</th><td>${number.format(impressions)}</td>
        <td><span class="campaign-chart" aria-hidden="true" style="--campaign-progress:${clicks / maximum * 100}%"></span>${number.format(clicks)}</td>
      </tr>`).join('')}</tbody></table></div>
    </section>`;
    reports.querySelector('[data-ad-export]').onclick = () => downloadCampaign(campaign, data, performance.start, performance.end);
    reports.querySelector('[data-ad-close]').onclick = () => {
      activeReport = '';
      reports.replaceChildren();
      [...list.querySelectorAll('[data-report-ad]')].find((button) => button.dataset.reportAd === id)?.focus();
    };
    if (focus) reports.querySelector('h2').focus();
  }

  async function loadPerformance() {
    const revision = ++request;
    status.textContent = 'Carregando desempenho…';
    try {
      const next = await admin('newsAdStats', { days: Number(range.value) });
      if (revision !== request || !marker.isConnected) return;
      performance = next;
      status.textContent = '';
      renderList();
      if (activeReport) showReport(activeReport);
    } catch (error) {
      if (revision !== request || !marker.isConnected) return;
      performance = null;
      reports.replaceChildren();
      renderList();
      status.textContent = error.message || 'Não foi possível consultar o desempenho.';
    }
  }

  function renderList() {
    if (!campaigns.length) {
      list.innerHTML = '<p class="hint">Nenhuma campanha cadastrada.</p>';
      return;
    }
    const sorted = [...campaigns].sort((a, b) => (reportFor(b.id)?.clicks || 0) - (reportFor(a.id)?.clicks || 0) ||
      (reportFor(b.id)?.impressions || 0) - (reportFor(a.id)?.impressions || 0) || a.name.localeCompare(b.name, 'pt-BR'));
    list.innerHTML = `<table><thead><tr><th>Anunciante</th><th>Exibições</th><th>Cliques</th><th>Taxa de cliques</th><th>Horário de Brasília</th><th>Situação</th><th>Ações</th></tr></thead>
      <tbody>${sorted.map((item) => {
        const report = reportFor(item.id);
        return `<tr>
        <td><strong>${e(item.name)}</strong></td>
        <td>${report ? number.format(report.impressions) : '—'}</td>
        <td>${report ? number.format(report.clicks) : '—'}</td>
        <td>${report ? ctr(report.clicks, report.impressions) : '—'}</td>
        <td>${item.fromTime ? e(item.fromTime + '–' + item.untilTime) : 'Dia todo'}</td>
        <td>${adIsOnAir(item) ? 'No ar' : item.enabled ? 'Fora do horário' : 'Pausada'}</td>
        <td><button type="button" class="btn" data-edit-ad="${e(item.id)}">Editar</button>
        <button type="button" class="btn" data-report-ad="${e(item.id)}" ${report ? '' : 'disabled'}>Relatório</button></td>
      </tr>`;
      }).join('')}</tbody></table>`;
  }

  function edit(campaign = {}) {
    const art = { ...campaign.art };
    editor.innerHTML = `<form class="card" data-campaign-form>
      <h2>${campaign.id ? 'Editar campanha' : 'Nova campanha'}</h2>
      <label class="f">Nome do anunciante ou campanha<input name="name" class="inp" maxlength="120" required value="${e(campaign.name)}"></label>
      <label class="f">Link de destino (opcional)<input name="link" class="inp" type="url" maxlength="1500" value="${e(campaign.link)}" placeholder="https://"></label>
      <div class="news-ad-dates">
        <label class="f">Primeiro dia (opcional)<input name="startDate" class="inp" type="date" value="${e(campaign.startDate)}"></label>
        <label class="f">Último dia (opcional)<input name="endDate" class="inp" type="date" value="${e(campaign.endDate)}"></label>
        <label class="f">Começa às<input name="fromTime" class="inp" type="time" value="${e(campaign.fromTime)}"></label>
        <label class="f">Termina às<input name="untilTime" class="inp" type="time" value="${e(campaign.untilTime)}"></label>
      </div>
      <p class="hint">Horário de Brasília. Deixe os dois horários em branco para exibir o dia todo. Um intervalo como 22h–6h continua após a meia-noite.</p>
      <h3>Artes</h3><p class="hint">Envie os formatos em que deseja aparecer. Cada arte entra no sorteio dos espaços do próprio formato. Uma campanha pode aparecer em mais de um formato ao mesmo tempo.</p>
      ${formats.map(([key, label, width, height]) => `<div class="news-ad-art">
        <label class="f">${label} · ${width} × ${height} px
          <input class="inp" type="file" name="${key}" accept="image/jpeg,image/png,image/webp">
        </label>
        <img data-preview="${key}" ${art[key] ? `src="${e(art[key])}"` : 'hidden'} alt="Arte atual de ${label.toLowerCase()}">
        <button type="button" class="btn" data-clear-art="${key}" ${art[key] ? '' : 'hidden'}>Remover arte</button>
      </div>`).join('')}
      <label class="row"><input type="checkbox" name="enabled" ${campaign.enabled ?? true ? 'checked' : ''}> Ativar campanha</label>
      <div class="row news-ad-actions"><button type="submit" class="btn pri">Salvar campanha</button><button type="button" class="btn" data-cancel-ad>Fechar</button></div>
      <p data-ad-message class="hint" role="status"></p>
    </form>`;
    const form = editor.querySelector('form');
    form.querySelector('[data-cancel-ad]').onclick = () => { if (!busy) editor.replaceChildren(); };
    for (const [key] of formats) {
      form.querySelector('[data-clear-art="' + key + '"]').onclick = (event) => {
        if (busy) return;
        art[key] = '';
        form.elements[key].value = '';
        form.querySelector('[data-preview="' + key + '"]').hidden = true;
        event.currentTarget.hidden = true;
      };
    }
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (busy) return;
      busy = true;
      const data = new FormData(form);
      const fields = [...form.querySelectorAll('input, button')];
      fields.forEach((field) => { field.disabled = true; });
      const message = form.querySelector('[data-ad-message]');
      message.textContent = 'Salvando campanha…';
      try {
        for (const [key, , width, height] of formats) {
          const file = form.elements[key].files[0];
          if (file) art[key] = await upload(file, width, height);
        }
        const { campaign: saved } = await admin('newsAdSave', {
          id: campaign.id, revision: campaign.revision, name: data.get('name'), link: data.get('link'),
          startDate: data.get('startDate'), endDate: data.get('endDate'), fromTime: data.get('fromTime'),
          untilTime: data.get('untilTime'), enabled: data.has('enabled'), art
        });
        campaigns = [...campaigns.filter((item) => item.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
        if (marker.isConnected) {
          renderList();
          loadPerformance();
          edit(saved);
          toast('Campanha salva.');
        }
      } catch (error) {
        message.textContent = error.message || 'Não foi possível salvar a campanha.';
      } finally {
        busy = false;
        fields.forEach((field) => { field.disabled = false; });
      }
    };
  }

  marker.querySelector('[data-new-ad]').onclick = () => {
    if (busy) return;
    edit();
    editor.querySelector('[name="name"]').focus();
  };
  list.onclick = ({ target }) => {
    const report = target.closest('[data-report-ad]')?.dataset.reportAd;
    if (report) return showReport(report, true);
    const id = target.closest('[data-edit-ad]')?.dataset.editAd;
    if (busy || !id) return;
    const campaign = campaigns.find((item) => item.id === id);
    if (!campaign) return;
    edit(campaign);
    editor.querySelector('[name="name"]').focus();
  };
  range.onchange = loadPerformance;
  renderList();
  loadPerformance();
}
