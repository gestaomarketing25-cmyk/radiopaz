const form = document.querySelector('#radio-request');
const songFields = form.querySelector('[data-song-fields]');
const youtube = form.querySelector('[data-youtube-search]');
const status = form.querySelector('[data-request-status]');
const record = form.querySelector('[data-record]');
const remove = form.querySelector('[data-remove-recording]');
const preview = form.querySelector('[data-recording-preview]');
const submit = form.querySelector('[type=submit]');
let recording;
let clip;
let timer;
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

record.addEventListener('click', async () => {
  if (recording?.state === 'recording') return recording.stop();
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    return announce('A gravação está indisponível neste navegador. Envie sua mensagem escrita.');
  }
  record.disabled = true;
  submit.disabled = true;
  let microphone;
  try {
    microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
    const format = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus']
      .find((type) => MediaRecorder.isTypeSupported(type));
    recording = new MediaRecorder(microphone, { ...(format ? { mimeType: format } : {}), audioBitsPerSecond: 48000 });
    const chunks = [];
    recording.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    recording.onstop = () => {
      clearTimeout(timer);
      microphone.getTracks().forEach((track) => track.stop());
      record.textContent = 'Gravar áudio';
      submit.disabled = false;
      if (!chunks.length) return announce('Nenhum áudio foi capturado. Tente novamente.');
      const blob = new Blob(chunks, { type: (chunks[0].type || recording.mimeType).split(';')[0] });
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
    recording.start();
    timer = setTimeout(() => { if (recording.state === 'recording') recording.stop(); }, 40_000);
    record.textContent = 'Parar gravação';
    announce('Gravando. Limite de 40 segundos.');
  } catch {
    microphone?.getTracks().forEach((track) => track.stop());
    submit.disabled = false;
    announce('Não foi possível acessar o microfone. Verifique a permissão ou escreva sua mensagem.');
  } finally {
    record.disabled = false;
  }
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
