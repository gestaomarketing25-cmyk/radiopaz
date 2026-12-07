const date = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short'
});

export async function mountRadioRequests(root, { admin, escape }) {
  root.innerHTML = `<div class="head"><h1>Pedidos e alôs</h1></div>
    <div class="card"><div class="row">
      <label>Tipo <select class="inp" data-request-type><option value="all">Todos</option><option value="musica">Pedidos de música</option><option value="alo">Alôs na rádio</option></select></label>
      <button type="button" class="btn sm" data-reload-requests>Atualizar histórico</button>
    </div><p class="hint" role="status" data-history-status></p><div data-history></div></div>`;
  const list = root.querySelector('[data-history]');
  const status = root.querySelector('[data-history-status]');
  const filter = root.querySelector('[data-request-type]');
  let page = 1;
  let generation = 0;
  let worker;
  let transcription;

  function infer(samples, feedback) {
    if (transcription) throw new Error('Já existe um áudio em transcrição.');
    worker ||= new Worker('/assets/radio-transcription-worker.js', { type: 'module' });
    transcription = new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => {
        if (data.status) feedback.textContent = data.status;
        else if (data.error) reject(new Error(data.error));
        else resolve(data.text);
      };
      worker.onerror = () => {
        worker.terminate();
        worker = null;
        reject(new Error('A transcrição está indisponível neste navegador.'));
      };
      worker.postMessage(samples, [samples.buffer]);
    }).finally(() => { transcription = null; });
    return transcription;
  }

  async function transcript(audio, feedback) {
    const Context = window.AudioContext || window.webkitAudioContext;
    const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Context || !Offline || !window.Worker) throw new Error('Use um navegador com suporte a processamento de áudio.');
    const context = new Context();
    let decoded;
    try {
      const response = await fetch(audio);
      decoded = await context.decodeAudioData(await response.arrayBuffer());
    } finally {
      await context.close();
    }
    const sampleRate = 16000;
    const offline = new Offline(1, Math.ceil(decoded.duration * sampleRate), sampleRate);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start();
    const samples = (await offline.startRendering()).getChannelData(0);
    return infer(samples, feedback);
  }

  function entry(item) {
    return `<article class="request-entry" data-request-id="${escape(item.id)}">
      <header><strong>${escape(item.name)}</strong><time datetime="${escape(item.at)}">${date.format(new Date(item.at))}</time></header>
      <p class="hint">${item.type === 'musica' ? 'Pedido de música' : 'Alô na rádio'}</p>
      ${item.title ? `<p><strong>${escape(item.title)}</strong>${item.artist ? ' · ' + escape(item.artist) : ''}</p>` : ''}
      ${item.video ? `<a href="${escape(item.video)}" target="_blank" rel="noopener">Abrir vídeo no YouTube</a>` :
        item.youtube ? `<a href="${escape(item.youtube)}" target="_blank" rel="noopener">Procurar no YouTube</a>` : ''}
      ${item.message ? `<p class="request-copy">${escape(item.message)}</p>` : ''}
      ${item.hasAudio ? `<div class="row request-entry-actions">
        <button type="button" class="btn sm" data-listen>Carregar áudio</button>
        <button type="button" class="btn sm" data-transcribe>Transcrever</button>
      </div><audio controls preload="none" hidden aria-label="Áudio de ${escape(item.name)}"></audio>
      <p class="hint" role="status" data-audio-feedback></p><p class="request-copy" data-transcript></p>` : ''}
    </article>`;
  }

  async function load() {
    const serial = ++generation;
    status.textContent = 'Carregando…';
    try {
      const { items, hasMore } = await admin('radioRequests', { type: filter.value, page });
      if (!root.isConnected || serial !== generation) return;
      list.innerHTML = items.map(entry).join('') || '<p class="hint">Sem participações nesta seleção.</p>';
      const navigation = document.createElement('nav');
      navigation.className = 'row request-entry-actions';
      navigation.setAttribute('aria-label', 'Páginas do histórico');
      navigation.innerHTML = (page > 1 ? '<button class="btn sm" data-page="-1">Anterior</button>' : '') +
        (hasMore ? '<button class="btn sm" data-page="1">Próxima</button>' : '');
      if (navigation.childElementCount) list.append(navigation);
      status.textContent = '';
    } catch (error) {
      if (serial === generation) status.textContent = error.message || 'Histórico indisponível.';
    }
  }

  filter.addEventListener('change', () => { page = 1; load(); });
  root.querySelector('[data-reload-requests]').addEventListener('click', load);
  list.addEventListener('click', async (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.page) { page += Number(button.dataset.page); return load(); }
    const article = button.closest('[data-request-id]');
    if (!article) return;
    const id = article.dataset.requestId;
    const audio = article.querySelector('audio');
    const feedback = article.querySelector('[data-audio-feedback]');
    const output = article.querySelector('[data-transcript]');
    const controls = article.querySelectorAll('button');
    controls.forEach((control) => { control.disabled = true; });
    try {
      if (!audio.getAttribute('src')) {
        feedback.textContent = 'Carregando áudio…';
        const result = await admin('radioRequestAudio', { id });
        audio.src = result.audio;
        audio.hidden = false;
        output.textContent = result.transcript || '';
      }
      feedback.textContent = '';
      if (button.hasAttribute('data-listen')) {
        audio.focus();
      } else if (!output.textContent) {
        feedback.textContent = 'Preparando o modelo de transcrição. A primeira vez pode demorar.';
        const text = await transcript(audio.src, feedback);
        if (!text) { feedback.textContent = 'Nenhuma fala foi identificada.'; return; }
        output.textContent = text;
        await admin('radioRequestTranscript', { id, text });
        feedback.textContent = 'Transcrição salva.';
      }
    } catch (error) {
      feedback.textContent = error.message || 'Não foi possível processar o áudio.';
    } finally {
      controls.forEach((control) => { control.disabled = false; });
    }
  });

  await load();
}
