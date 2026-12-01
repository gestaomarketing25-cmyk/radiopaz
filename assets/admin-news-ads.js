import { adIsOnAir } from './news-ad-schedule.js';

const formats = [
  ['large', 'Topo', 971, 250],
  ['strip', 'Faixas horizontais', 970, 90],
  ['side', 'Laterais', 800, 600]
];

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
      <a class="btn" href="/noticias" target="_blank" rel="noopener">Ver portal ↗</a>
    </div>
    <div class="card"><div class="head"><h2>Campanhas</h2><button type="button" data-new-ad class="btn pri">Nova campanha</button></div>
      <div data-ad-list class="tbl-wrap"></div></div>
    <div data-ad-editor></div>`;

  const list = marker.querySelector('[data-ad-list]');
  const editor = marker.querySelector('[data-ad-editor]');
  let busy = false;

  function renderList() {
    if (!campaigns.length) {
      list.innerHTML = '<p class="hint">Nenhuma campanha cadastrada.</p>';
      return;
    }
    list.innerHTML = `<table><thead><tr><th>Anunciante</th><th>Horário de Brasília</th><th>Situação</th><th></th></tr></thead>
      <tbody>${campaigns.map((item) => `<tr>
        <td><strong>${e(item.name)}</strong></td>
        <td>${item.fromTime ? e(item.fromTime + '–' + item.untilTime) : 'Dia todo'}</td>
        <td>${adIsOnAir(item) ? 'No ar' : item.enabled ? 'Fora do horário' : 'Pausada'}</td>
        <td><button type="button" class="btn" data-edit-ad="${e(item.id)}">Editar</button></td>
      </tr>`).join('')}</tbody></table>`;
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
    const id = target.closest('[data-edit-ad]')?.dataset.editAd;
    if (busy || !id) return;
    const campaign = campaigns.find((item) => item.id === id);
    if (!campaign) return;
    edit(campaign);
    editor.querySelector('[name="name"]').focus();
  };
  renderList();
}
