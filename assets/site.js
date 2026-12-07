/* Site do ouvinte — tudo vem de /api/state e é atualizado a cada 30 s,
   então o que o administrador muda aparece sozinho no celular e no computador. */
(function () {
  'use strict';
  const { DAY_NAMES, brasiliaNow, scheduleWindow, mountFromUrl, parseStreamTitle, lookupCover, loadState, track, reportPlay } = RadioPaz;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isMobile = () => matchMedia('(max-width:900px)').matches;
  const device = () => (isMobile() ? 'mobile' : 'desktop');
  const WA_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .3C5.5.3.3 5.5.3 12c0 2.1.5 4.1 1.6 5.9L.2 23.8l6.1-1.6c1.7.9 3.7 1.4 5.6 1.4 6.5 0 11.7-5.2 11.7-11.7S18.5.3 12 .3zm5.5 14.1c-.3-.1-1.8-.9-2-1-.3-.1-.5-.1-.7.1-.2.3-.8 1-.9 1.2-.2.2-.3.2-.6.1-.3-.1-1.3-.5-2.4-1.5-.9-.8-1.5-1.8-1.7-2.1-.2-.3 0-.5.1-.6l.4-.5c.2-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.1.2 2.1 3.2 5.1 4.5 2.5 1 3 .8 3.6.7.6-.1 1.8-.7 2-1.4.2-.7.2-1.3.2-1.4-.1-.1-.3-.2-.6-.3z"/></svg>';

  let state = null, cfg = null;
  $('#yr').textContent = new Date().getFullYear();

  /* ---------- contato, cidade e redes ---------- */
  function renderContact() {
    $$('.js-phone').forEach((a) => { a.textContent = cfg.phoneDisplay; a.href = 'tel:+' + cfg.phoneDisplay.replace(/\D/g, '').replace(/^(?!55)/, '55'); });
    $$('.js-wa').forEach((a) => { a.href = 'https://wa.me/' + cfg.whatsapp + '?text=' + encodeURIComponent(cfg.whatsappMsg); });
    $$('.js-city').forEach((el) => { el.textContent = cfg.city; });
    $$('.js-ig').forEach((a) => { a.href = cfg.instagram; a.hidden = !cfg.instagram; });
    $$('.js-tt').forEach((a) => { a.href = cfg.tiktok; a.hidden = !cfg.tiktok; });
    const handle = (u) => { const m = String(u || '').match(/(?:instagram\.com|tiktok\.com)\/(@?[\w.]+)/i); return m ? '@' + m[1].replace(/^@/, '') : ''; };
    const ig = $('.soc.js-ig span:last-child'), tt = $('.soc.js-tt span:last-child');
    if (ig) ig.textContent = handle(cfg.instagram); if (tt) tt.textContent = handle(cfg.tiktok);
    $('.follow').hidden = !cfg.instagram && !cfg.tiktok;
  }

  /* ---------- banners (arte de computador e de celular) ---------- */
  const ad = $('#ad'), dots = $('#adDots');
  let banners = [], slideIdx = 0, slideTimer = null, bannerSig = '';
  const seen = new Set();
  function scheduledBannerProgram() {
    const now = brasiliaNow();
    const program = scheduleWindow(state.schedule, now)?.current;
    const minute = now.getDay() * 1440 + now.getHours() * 60 + now.getMinutes();
    return program && minute >= program.s && minute < program.e ? program.title : '';
  }
  function renderBanners() {
    const list = (state.banners || []).filter((b) => b.active && (b.desktop || b.mobile));
    const sig = JSON.stringify(list.map((b) => [b.id, b.desktop, b.mobile, b.link]));
    if (sig === bannerSig) return; bannerSig = sig; banners = list;
    $$('.slide,.ad-empty', ad).forEach((n) => n.remove());
    dots.innerHTML = '';
    if (!banners.length) { ad.insertAdjacentHTML('beforeend', '<div class="ad-empty">Anuncie aqui · fale com a rádio</div>'); return; }
    banners.forEach((b, i) => {
      const el = document.createElement('div');
      el.className = 'slide';
      el.innerHTML = `<a href="${esc(b.link || '#')}" target="_blank" rel="noopener sponsored" aria-label="${esc(b.name)}">
        <picture><source media="(max-width:900px)" srcset="${esc(b.mobile || b.desktop)}">
        <img src="${esc(b.desktop || b.mobile)}" alt="${esc(b.name)}" loading="${i ? 'lazy' : 'eager'}"></picture></a>`;
      el.querySelector('a').addEventListener('click', (e) => { if (!b.link) e.preventDefault(); if (!b.sample) track('b', b.id, 'click', device(), scheduledBannerProgram()); });
      ad.insertBefore(el, dots);
      if (banners.length > 1) {
        const d = document.createElement('button');
        d.setAttribute('aria-label', 'Anúncio ' + (i + 1));
        d.addEventListener('click', () => { show(i); restart(); });
        dots.appendChild(d);
      }
    });
    show(0); restart();
  }
  function show(i) {
    slideIdx = (i + banners.length) % banners.length;
    $$('.slide', ad).forEach((s, k) => s.classList.toggle('on', k === slideIdx));
    $$('button', dots).forEach((d, k) => d.setAttribute('aria-current', k === slideIdx));
    const b = banners[slideIdx], key = b.id + device();
    if (!b.sample && !seen.has(key) && !document.hidden) { seen.add(key); track('b', b.id, 'view', device()); }
  }
  function restart() { clearInterval(slideTimer); if (banners.length > 1) slideTimer = setInterval(() => show(slideIdx + 1), 7000); }

  /* ---------- promoções ---------- */
  const fmtDate = (iso) => { const [y, m, d] = iso.split('-'); return `${d}/${m}`; };
  let promoSig = '';
  function renderPromos() {
    const list = state.promos || [];
    const sig = JSON.stringify(list);
    if (sig === promoSig) return; promoSig = sig;
    $('#promoSec').hidden = !list.length;
    $('#promoTag').innerHTML = list.some((p) => p.sample) ? '<span class="chip ex">exemplo</span>' : '';
    $('#promos').innerHTML = list.map((p) => {
      const wa = p.cta !== 'link';
      const msg = `Quero participar da promoção "${p.title}"` + (p.keyword ? ` — ${p.keyword}` : '');
      const href = wa ? 'https://wa.me/' + cfg.whatsapp + '?text=' + encodeURIComponent(msg) : (p.link || '#');
      return `<article class="promo">
        ${p.image ? `<img class="pimg" src="${esc(p.image)}" alt="" loading="lazy">` : '<img class="pimg ph" src="assets/logo.png" alt="">'}
        <div class="pbody">
          <span class="until">${p.end ? 'Participe até ' + fmtDate(p.end) : 'Participe agora'}</span>
          <h3>${esc(p.title)}</h3>
          ${p.prize ? `<div class="prize"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 12v9H4v-9M2 7h20v5H2zM12 21V7M12 7H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7z"/></svg>${esc(p.prize)}</div>` : ''}
          ${p.description ? `<p>${esc(p.description)}</p>` : ''}
          ${wa && p.keyword ? `<span class="kw">Mande a palavra <b>${esc(p.keyword)}</b> no WhatsApp</span>` : ''}
          <a class="go ${wa ? 'wa-go' : ''}" href="${esc(href)}" target="_blank" rel="noopener" data-id="${esc(p.id)}" data-sample="${p.sample ? 1 : ''}">${wa ? WA_ICON : ''}Quero participar</a>
          ${p.rules ? `<details><summary>Regulamento</summary><p>${esc(p.rules)}</p></details>` : ''}
        </div></article>`;
    }).join('');
    $$('#promos .go').forEach((a) => a.addEventListener('click', () => { if (!a.dataset.sample) track('p', a.dataset.id, 'click', device()); }));
    list.forEach((p) => { if (!p.sample && !seen.has('p' + p.id)) { seen.add('p' + p.id); track('p', p.id, 'view', device()); } });
  }

  /* ---------- programação ---------- */
  const initials = (t) => t.replace(/·.*/, '').split(/\s+/).filter((w) => w.length > 2 || /\d/.test(w)).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const hh = (t) => (t === '24:00' ? '00h' : t.replace(/^(\d\d):00$/, '$1h').replace(/^(\d\d):(\d\d)$/, '$1h$2'));
  function renderSchedule() {
    const w = scheduleWindow(state.schedule);
    const now = brasiliaNow();
    $('#progDay').textContent = DAY_NAMES[now.getDay()] + ', ' + now.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long' });
    if (!w) { $('#progs').innerHTML = '<div class="prog"><span>Programação em atualização.</span></div>'; return; }
    const row = (p, cls, label) => `
      <div class="prog ${cls}">
        <div class="who">
          <div class="thumb">${p.image ? `<img src="${esc(p.image)}" alt="">` : esc(initials(p.title))}</div>
          <div class="ttl"><div class="lbl">${label}${p.day !== now.getDay() ? ' · ' + DAY_NAMES[p.day] : ''}</div>
            <h3>${esc(p.title)}</h3>${p.host ? `<div class="host">com ${esc(p.host)}</div>` : ''}</div>
        </div>
        <div class="gen">${esc(p.genre || '')}</div>
        <div class="hr">${hh(p.start)}<small>até ${hh(p.end)}</small></div>
        ${cls === 'now' ? `<span class="bar" style="width:${(w.progress * 100).toFixed(1)}%"></span>` : ''}
      </div>`;
    $('#progs').innerHTML = row(w.prev, 'prev', 'Antes') + row(w.current, 'now', 'No ar agora') + row(w.next, 'next', 'A seguir');
  }

  /* ---------- rankings (metadados de todos os ouvintes) ---------- */
  const SAMPLE = [
    ['Ana Castela', 'Nosso Quadro', 9], ['Henrique & Juliano', 'Traumatizei', 8], ['Gusttavo Lima', 'Desejo Imortal', 7],
    ['Marília Mendonça', 'Leão', 6], ['Jorge & Mateus', 'Sosseguei', 5], ['Luan Santana', 'Meia Noite (Você Tem Meu Whatsapp)', 4]
  ];
  const coverMem = {};
  let sampleCoversLoading = false;
  async function fillSampleCovers() {
    if (sampleCoversLoading) return; sampleCoversLoading = true;
    for (const [a, t] of SAMPLE) { const r = await lookupCover(a, t); if (r) coverMem[a + '|' + t] = r.cover; }
    renderRanks();
  }
  const mono = (n) => esc(n.split(/\s+|&/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase());
  function renderRanks() {
    let { songs, artists } = state.ranking;
    const sample = songs.length < 4;
    if (sample) {
      songs = SAMPLE.map(([artist, title, n]) => ({ artist, title, n, cover: coverMem[artist + '|' + title] }));
      artists = SAMPLE.map(([name, title, n]) => ({ name, n, cover: coverMem[name + '|' + title] }));
      fillSampleCovers();
    }
    $('#artists').innerHTML = artists.slice(0, 6).map((a, i) => `<li class="artist"><div class="ph">${a.cover ? `<img src="${esc(a.cover)}" alt="" loading="lazy">` : `<div class="mono">${mono(a.name)}</div>`}<span class="rk">${i + 1}</span></div>
        <b title="${esc(a.name)}">${esc(a.name)}</b><span>${a.n} ${a.n === 1 ? 'execução' : 'execuções'}</span></li>`).join('');
    $('#topSongs').innerHTML = songs.slice(0, 5).map((s, i) => `
      <li class="song"><span class="n">${i + 1}</span><img class="cv" src="${esc(s.cover || 'assets/logo.png')}" alt="" loading="lazy">
        <div style="min-width:0"><b title="${esc(s.title)}">${esc(s.title)}</b><span>${esc(s.artist)}</span></div></li>`).join('');
    $('#topTag').innerHTML = sample ? '' : '<span class="meta">7 dias</span>';
  }

  /* ---------- carga e atualização automática ---------- */
  async function refresh() {
    const s = await loadState();
    const streamChanged = cfg && cfg.streamUrl !== s.config.streamUrl;
    state = s; cfg = s.config;
    renderContact(); renderBanners(); renderPromos(); renderSchedule(); renderRanks();
    if (!lastKey && s.nowPlaying) showTrack(s.nowPlaying.artist, s.nowPlaying.title, s.nowPlaying.cover);
    if (streamChanged || !metaStarted) connectMeta();
  }
  setInterval(refresh, 30000);
  setInterval(() => state && renderSchedule(), 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });

  /* ---------- player ao vivo (Zeno) ---------- */
  const player = $('#player'), btn = $('#playBtn'), liveTag = $('#liveTag'), wave = $('#wave');
  for (let i = 0; i < 56; i++) wave.appendChild(document.createElement('i'));
  const bars = [...wave.children];
  let audio = null, startedAt = 0, retry = 0, animating = false;
  function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 3500); }

  function play() {
    if (!cfg || !cfg.streamUrl) { toast('A transmissão ainda não foi configurada.'); return; }
    stop(true);
    audio = new Audio();
    audio.preload = 'none';
    audio.volume = +$('#vol').value;
    // cache-buster: sempre entra no ponto ao vivo, sem tocar trecho antigo
    audio.src = cfg.streamUrl + (cfg.streamUrl.includes('?') ? '&' : '?') + 'nocache=' + Date.now();
    player.classList.add('loading');
    audio.addEventListener('playing', () => { player.classList.remove('loading'); player.classList.add('playing'); liveTag.classList.remove('off'); retry = 0; if (!startedAt) startedAt = Date.now(); if (!animating) animate(); });
    audio.addEventListener('waiting', () => player.classList.add('loading'));
    audio.addEventListener('error', reconnect);
    audio.addEventListener('stalled', reconnect);
    audio.play().catch((err) => { player.classList.remove('loading'); if (err.name !== 'AbortError') toast('Toque play novamente para ouvir.'); });
    btn.setAttribute('aria-label', 'Pausar');
  }
  function stop(silent) {
    if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); audio = null; }
    player.classList.remove('playing', 'loading'); liveTag.classList.add('off');
    bars.forEach((b) => (b.style.height = '20%'));
    if (!silent) { startedAt = 0; $('#elapsed').textContent = '00:00'; }
    btn.setAttribute('aria-label', 'Ouvir ao vivo');
  }
  function reconnect() {
    if (!audio) return;
    if (retry++ > 5) { stop(); toast('Sinal instável. Tente novamente em instantes.'); return; }
    setTimeout(() => { if (audio) play(); }, Math.min(8000, 800 * retry));
  }
  btn.addEventListener('click', () => (player.classList.contains('playing') || player.classList.contains('loading') ? stop() : play()));
  $('#vol').addEventListener('input', (e) => { if (audio) audio.volume = +e.target.value; });
  $('#muteBtn').addEventListener('click', () => { const v = $('#vol'); v.value = +v.value ? 0 : 1; v.dispatchEvent(new Event('input')); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && audio && audio.buffered.length && audio.buffered.end(0) - audio.currentTime > 4) play();
  });
  function animate() {
    if (!player.classList.contains('playing')) { animating = false; return; }
    animating = true;
    const t = performance.now() / 1000;
    bars.forEach((b, i) => { b.style.height = ((0.25 + 0.75 * Math.abs(Math.sin(t * 2.3 + i * 0.55) * Math.cos(t * 1.1 + i * 0.21))) * 100).toFixed(0) + '%'; });
    if (startedAt) {
      const s = Math.floor((Date.now() - startedAt) / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
      $('#elapsed').textContent = (h ? h + ':' : '') + String(m).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
    }
    setTimeout(() => requestAnimationFrame(animate), 110);
  }

  /* ---------- metadados em tempo real ---------- */
  let lastKey = '', es = null, metaStarted = false;
  function showTrack(artist, title, cover) {
    $('#npTitle').textContent = title || 'Rádio Paz FM 98.1';
    $('#npArtist').textContent = artist || 'Ao vivo';
    $('#npCover').src = cover || 'assets/logo.png';
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: title || 'Rádio Paz FM 98.1', artist: artist || 'Ao vivo', album: 'Rádio Paz FM 98.1',
        artwork: [{ src: cover || new URL('assets/logo.png', location.href).href, sizes: '600x600' }] });
    }
  }
  async function onTrack(raw) {
    const t = parseStreamTitle(raw); if (!t) return;
    const key = (t.artist + '|' + t.title).toLowerCase();
    if (key === lastKey) return; lastKey = key;
    showTrack(t.artist, t.title, '');
    const info = await lookupCover(t.artist, t.title);
    if (key !== lastKey) return;
    const cover = (info && info.cover) || '';
    if (cover) showTrack(t.artist, t.title, cover);
    // vinhetas e comerciais sem artista não entram no ranking
    if (t.artist && !/paz\s*fm|vinheta|comercial|intervalo/i.test(raw)) reportPlay({ artist: t.artist, title: t.title, cover });
  }
  function connectMeta() {
    if (es) { es.close(); es = null; }
    const mount = mountFromUrl(cfg && cfg.streamUrl);
    if (!mount || !window.EventSource) return;
    metaStarted = true;
    es = new EventSource('https://api.zeno.fm/mounts/metadata/subscribe/' + mount);
    es.onmessage = (e) => { try { const d = JSON.parse(e.data); onTrack(d.streamTitle || d.title || ''); } catch (_) { onTrack(e.data); } };
    es.onerror = () => { es.close(); es = null; metaStarted = false; setTimeout(connectMeta, 10000); };
  }
  if ('mediaSession' in navigator) {
    navigator.mediaSession.setActionHandler('play', play);
    navigator.mediaSession.setActionHandler('pause', () => stop());
  }

  refresh();
})();
