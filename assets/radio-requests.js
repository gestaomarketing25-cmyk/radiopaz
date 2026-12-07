const form = document.querySelector('#radio-request');
const songFields = form.querySelector('[data-song-fields]');
const youtube = form.querySelector('[data-youtube-search]');
const status = form.querySelector('[data-request-status]');
const record = form.querySelector('[data-record]');
const recordHint = form.querySelector('[data-record-hint]');
const remove = form.querySelector('[data-remove-recording]');
const preview = form.querySelector('[data-recording-preview]');
const submit = form.querySelector('[type=submit]');
let capture;
let pointerReleasedAt = -Infinity;
let clip;
let previewUrl;
let id;

const announce = (value) => { status.textContent = value; };

function updateFields() {
  const isSong = form.elements.type.value === 'musica';
  songFields.hidden = !isSong;
  for (const field of songFields.querySelectorAll('input')) field.disabled = !isSong;
  form.elements.title.required = isSong;
  form.elements.message.required = !isSong && !clip;
  const query = [form.elements.title.value, form.elements.artist.value].map((v) => v.trim()).filter(Boolean).join(' ');
  youtube.hidden = !query;
  youtube.href = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(query);
}

function clearAudio() {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  clip = null;
  previewUrl = '';
  preview.removeAttribute('src');
  preview.hidden = true;
  remove.hidden = true;
  updateFields();
}

function encodeAudio(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function finishCapture(session) {
  clearTimeout(session.timer);
  session.microphone?.getTracks().forEach((track) => track.stop());
  if (capture !== session) return;
  capture = null;
  submit.disabled = false;
  remove.disabled = false;
  record.removeAttribute('data-recording');
  record.setAttribute('aria-label', 'Gravar áudio');
  recordHint.textContent = 'Segure para gravar';
}

function releaseCapture(session) {
  if (!session || !session.held) return;
  session.held = false;
  if (session.recorder?.state === 'recording') session.recorder.stop();
}

async function startCapture(input, key) {
  if (capture || record.disabled) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    return announce('A gravação está indisponível neste navegador. Envie sua mensagem escrita.');
  }
  const session = { input, key, held: true };
  capture = session;
  submit.disabled = true;
  remove.disabled = true;
  announce('Preparando o microfone…');
  try {
    session.microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (!session.held) {
      finishCapture(session);
      return announce('Microfone liberado. Segure novamente para gravar.');
    }

    const format = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus']
      .find((type) => MediaRecorder.isTypeSupported(type));
    const recorder = new MediaRecorder(session.microphone, { ...(format ? { mimeType: format } : {}), audioBitsPerSecond: 48000 });
    session.recorder = recorder;
    const chunks = [];
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    recorder.onerror = () => {
      finishCapture(session);
      announce('A gravação foi interrompida. Tente novamente.');
    };
    recorder.onstop = () => {
      if (capture !== session) return;
      finishCapture(session);
      if (!chunks.length || performance.now() - session.started < 250) {
        return announce('Segure o microfone por mais tempo para gravar.');
      }
      const blob = new Blob(chunks, { type: (chunks[0].type || recorder.mimeType).split(';')[0] });
      if (blob.size > 1_340_000) return announce('O áudio ficou muito grande. Grave um trecho mais curto.');
      clearAudio();
      clip = blob;
      previewUrl = URL.createObjectURL(blob);
      preview.src = previewUrl;
      preview.hidden = false;
      remove.hidden = false;
      updateFields();
      announce('Áudio pronto para ouvir ou enviar.');
    };
    preview.pause();
    recorder.start();
    session.started = performance.now();
    session.timer = setTimeout(() => releaseCapture(session), 40_000);
    record.setAttribute('data-recording', '');
    if (input === 'assistive') record.setAttribute('aria-label', 'Parar gravação');
    recordHint.textContent = input === 'assistive' ? 'Toque para parar' : 'Solte para parar';
    announce('Gravando. Limite de 40 segundos.');
  } catch {
    finishCapture(session);
    announce('Não foi possível acessar o microfone. Verifique a permissão ou escreva sua mensagem.');
  }
}

record.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary || event.button !== 0 || capture || record.disabled) return;
  event.preventDefault();
  record.focus({ preventScroll: true });
  record.setPointerCapture(event.pointerId);
  startCapture('pointer', event.pointerId);
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  record.addEventListener(type, (event) => {
    if (event.type === 'pointerup') pointerReleasedAt = performance.now();
    if (capture?.input === 'pointer' && capture.key === event.pointerId) releaseCapture(capture);
  });
}
record.addEventListener('contextmenu', (event) => event.preventDefault());
record.addEventListener('keydown', (event) => {
  if (event.key !== ' ' && event.key !== 'Enter') return;
  event.preventDefault();
  if (!event.repeat) startCapture('keyboard', event.key);
});
record.addEventListener('keyup', (event) => {
  if (event.key !== ' ' && event.key !== 'Enter') return;
  event.preventDefault();
  if (capture?.input === 'keyboard' && capture.key === event.key) releaseCapture(capture);
});
record.addEventListener('blur', () => {
  if (capture?.input === 'keyboard') releaseCapture(capture);
});
window.addEventListener('blur', () => releaseCapture(capture));
record.addEventListener('click', (event) => {
  if (event.detail !== 0 || event.pointerType || performance.now() - pointerReleasedAt < 500) return;
  if (capture?.input === 'assistive') releaseCapture(capture);
  else if (!capture) startCapture('assistive');
});

remove.addEventListener('click', () => { clearAudio(); announce('Áudio removido.'); });
form.addEventListener('input', updateFields);
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (submit.disabled) return;
  submit.disabled = true;
  record.disabled = true;
  remove.disabled = true;
  announce('Enviando ao estúdio…');
  try {
    id ||= crypto.randomUUID();
    const data = Object.fromEntries(new FormData(form));
    const audio = clip ? await encodeAudio(clip) : '';
    const response = await fetch('/api/requests', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...data, id, audio })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    id = null;
    form.reset();
    clearAudio();
    announce('Recebido! Sua participação já chegou ao estúdio.');
    loadRanking();
  } catch (error) {
    announce(error.message || 'Não foi possível enviar. Tente novamente.');
  } finally {
    submit.disabled = false;
    record.disabled = false;
    remove.disabled = false;
  }
});

async function loadRanking() {
  try {
    const response = await fetch('/api/requests');
    if (!response.ok) return;
    const { songs } = await response.json();
    const list = document.querySelector('[data-request-ranking]');
    list.replaceChildren(...songs.map(({ title, artist, n }) => {
      const item = document.createElement('li');
      const name = document.createElement('strong');
      const count = document.createElement('span');
      name.textContent = title;
      count.textContent = n + (n === 1 ? ' pedido' : ' pedidos');
      item.append(name, count);
      if (artist) {
        const author = document.createElement('small');
        author.textContent = artist;
        item.append(author);
      }
      return item;
    }));
    document.querySelector('[data-ranking-empty]').hidden = songs.length > 0;
  } catch {}
}

updateFields();
loadRanking();
