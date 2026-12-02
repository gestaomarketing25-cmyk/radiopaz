import { applicationMethods, jobModes, jobTypes } from './news-job-fields.js';

export async function viewNewsJobs(marker, { admin, escape: e, upload, toast }) {
  marker.innerHTML = '<p class="hint">Carregando vagas…</p>';
  let jobs;
  try {
    ({ jobs } = await admin('newsJobsList'));
  } catch (error) {
    marker.textContent = error.message;
    return;
  }
  if (!marker.isConnected) return;

  marker.innerHTML = `<div class="head"><div><h1>Vagas de emprego</h1>
    <p>Cadastre oportunidades e programe o período para receber currículos.</p></div>
    <a class="btn" href="/noticias/vagas" target="_blank" rel="noopener">Ver vagas no portal</a></div>
    <div class="card"><div class="head"><h2>Vagas cadastradas</h2><button type="button" class="btn pri" data-new-job>Nova vaga</button></div>
    <div class="tbl-wrap" data-job-list></div></div><div data-job-editor></div>`;

  const list = marker.querySelector('[data-job-list]');
  const editor = marker.querySelector('[data-job-editor]');
  let busy = false;

  function renderList() {
    list.innerHTML = jobs.length ? `<table><thead><tr><th>Cargo</th><th>Empresa</th><th>Recebe currículos até</th><th>Situação</th><th>Ações</th></tr></thead>
      <tbody>${jobs.map((job) => `<tr><td><strong>${e(job.title)}</strong></td><td>${e(job.company)}</td>
        <td>${e(job.deadline.split('-').reverse().join('/'))}</td><td>${e(job.status)}</td>
        <td><button type="button" class="btn" data-job-edit="${e(job.slug)}">Editar</button></td></tr>`).join('')}
      </tbody></table>` : '<p class="hint">Nenhuma vaga cadastrada.</p>';
  }

  const options = (choices, current) => '<option value="">Selecione</option>' +
    Object.entries(choices).map(([value, label]) => `<option value="${value}"${current === value ? ' selected' : ''}>${label}</option>`).join('');

  function edit(job = {}) {
    let art = job.art || '';
    editor.innerHTML = `<form class="card" data-job-form>
      <h2>${job.slug ? 'Editar vaga' : 'Nova vaga'}</h2>
      <div class="news-ad-dates">
        <label class="f">Cargo<input class="inp" name="title" maxlength="120" required value="${e(job.title)}"></label>
        <label class="f">Empresa<input class="inp" name="company" maxlength="120" required value="${e(job.company)}"></label>
        <label class="f">Cidade, estado ou região<input class="inp" name="city" maxlength="120" required value="${e(job.city)}"></label>
        <label class="f">Tipo de contrato<select class="inp" name="type" required>${options(jobTypes, job.type)}</select></label>
        <label class="f">Modalidade<select class="inp" name="mode" required>${options(jobModes, job.mode)}</select></label>
        <label class="f">Salário ou faixa salarial<input class="inp" name="salary" maxlength="100" value="${e(job.salary)}" placeholder="Ex.: R$ 2.200 por mês"></label>
        <label class="f">Horário de trabalho<input class="inp" name="schedule" maxlength="180" value="${e(job.schedule)}"></label>
        <label class="f">Receber currículos a partir de<input class="inp" type="date" name="startDate" value="${e(job.startDate)}"></label>
        <label class="f">Receber currículos até<input class="inp" type="date" name="deadline" required value="${e(job.deadline)}"></label>
        <label class="f">Forma de envio<select class="inp" name="method" required>${options(applicationMethods, job.method)}</select></label>
      </div>
      <label class="f">E-mail, telefone, link ou endereço para candidatura
        <input class="inp" name="contact" maxlength="1800" required value="${e(job.contact)}"></label>
      <label class="f">Descrição<textarea class="inp" name="description" rows="5" maxlength="6000" required>${e(job.description)}</textarea></label>
      <label class="f">Requisitos<textarea class="inp" name="requirements" rows="3" maxlength="3000">${e(job.requirements)}</textarea></label>
      <label class="f">Benefícios<textarea class="inp" name="benefits" rows="3" maxlength="2500">${e(job.benefits)}</textarea></label>
      <div class="news-ad-art">
        <label class="f">Foto ou arte da vaga<input class="inp" type="file" name="photo" accept="image/jpeg,image/png,image/webp"></label>
        <img data-job-preview ${art ? `src="${e(art)}"` : 'hidden'} alt="Arte atual da vaga">
        <button type="button" class="btn" data-job-remove ${art ? '' : 'hidden'}>Remover arte</button>
      </div>
      <label class="row"><input type="checkbox" name="published" ${job.published ?? true ? 'checked' : ''}> Publicar no portal</label>
      <p class="hint">Sem data de abertura, a vaga fica disponível assim que for publicada. O prazo termina à meia-noite, no horário de Brasília.</p>
      <div class="row news-ad-actions"><button type="submit" class="btn pri">Salvar vaga</button>
        <button type="button" class="btn" data-job-cancel>Fechar</button></div>
      <p class="hint" data-job-message role="status"></p>
    </form>`;

    const form = editor.querySelector('form');
    const message = form.querySelector('[data-job-message]');
    form.querySelector('[data-job-cancel]').onclick = () => { if (!busy) editor.replaceChildren(); };
    form.querySelector('[data-job-remove]').onclick = (event) => {
      art = '';
      form.elements.photo.value = '';
      form.querySelector('[data-job-preview]').hidden = true;
      event.currentTarget.hidden = true;
    };
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (busy) return;
      const values = Object.fromEntries(new FormData(form));
      if (values.startDate && values.startDate > values.deadline) {
        message.textContent = 'A abertura precisa ser anterior ou igual ao prazo final.';
        return;
      }
      const photo = form.elements.photo.files[0];
      delete values.photo;
      busy = true;
      const controls = [...form.elements];
      controls.forEach((element) => { element.disabled = true; });
      message.textContent = 'Salvando vaga…';
      try {
        if (photo) art = await upload(photo, 1400, 1400);
        const { job: saved } = await admin('newsJobSave', { ...values, slug: job.slug, revision: job.revision, art,
          published: values.published === 'on' });
        jobs = [saved, ...jobs.filter((item) => item.slug !== saved.slug)]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        if (!marker.isConnected) return;
        renderList();
        toast('Vaga salva.');
        edit(saved);
      } catch (error) {
        message.textContent = error.message || 'Não foi possível salvar a vaga.';
      } finally {
        busy = false;
        controls.forEach((element) => { element.disabled = false; });
      }
    };
  }

  marker.querySelector('[data-new-job]').onclick = () => {
    if (busy) return;
    edit();
    editor.querySelector('[name="title"]').focus();
  };
  list.onclick = ({ target }) => {
    const slug = target.closest('[data-job-edit]')?.dataset.jobEdit;
    if (!slug || busy) return;
    const job = jobs.find((item) => item.slug === slug);
    if (!job) return;
    edit(job);
    editor.querySelector('[name="title"]').focus();
  };
  renderList();
}
