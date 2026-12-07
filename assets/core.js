/* Rádio Paz FM 98.1 — núcleo compartilhado (site do ouvinte + painel)
 * Os dados ficam no servidor (/api, Upstash Redis na Vercel). Assim o que o
 * administrador muda aparece para todo mundo, no celular e no computador.
 */
(function (global) {
  'use strict';

  /* ---------- Programação (PDF "Programação Semanal Rádio Paz") ---------- */
  const WEEKDAY = [
    { start: '00:00', end: '05:00', title: 'Programação Musical', host: '', genre: 'Seleção musical' },
    { start: '05:00', end: '08:00', title: 'Acorda Planaltina · 1ª parte', host: '', genre: 'Notícias e variedades' },
    { start: '08:00', end: '10:00', title: 'Acorda Planaltina · 2ª parte', host: '', genre: 'Notícias e variedades' },
    { start: '10:00', end: '12:00', title: 'Manhã Legal', host: 'Wesley Amaral', genre: 'Entretenimento' },
    { start: '12:00', end: '13:00', title: 'Notícias do Dia', host: '', genre: 'Jornalismo' },
    { start: '13:00', end: '15:00', title: 'Vibe Mix', host: '', genre: 'Pop e dance' },
    { start: '15:00', end: '17:00', title: 'Tarde Sertaneja', host: '', genre: 'Sertanejo' },
    { start: '17:00', end: '19:00', title: 'Radar 98', host: '', genre: 'Hits' },
    { start: '19:00', end: '20:00', title: 'A Voz do Brasil', host: '', genre: 'Jornalismo' },
    { start: '20:00', end: '22:00', title: 'Noite Nacional Paz', host: '', genre: 'MPB e nacional' },
    { start: '22:00', end: '24:00', title: 'Love Night', host: '', genre: 'Românticas' }
  ];
  const WEEKEND = [
    { start: '00:00', end: '06:00', title: 'Programação Musical', host: '', genre: 'Seleção musical' },
    { start: '06:00', end: '09:00', title: 'Acorda Planaltina', host: '', genre: 'Notícias e variedades' },
    { start: '09:00', end: '12:00', title: 'Manhã Legal', host: '', genre: 'Entretenimento' },
    { start: '12:00', end: '15:00', title: 'Pega Leve', host: '', genre: 'Flashback' },
    { start: '15:00', end: '18:00', title: 'Top 30', host: '', genre: 'Parada musical' },
    { start: '18:00', end: '21:00', title: 'Esquenta 98', host: '', genre: 'Hits' },
    { start: '21:00', end: '24:00', title: 'Balada Mix', host: '', genre: 'Dance e eletrônica' }
  ];
  const clone = (o) => JSON.parse(JSON.stringify(o));
  // 0 = domingo … 6 = sábado
  const DEFAULT_SCHEDULE = { 0: clone(WEEKEND), 1: clone(WEEKDAY), 2: clone(WEEKDAY), 3: clone(WEEKDAY), 4: clone(WEEKDAY), 5: clone(WEEKDAY), 6: clone(WEEKEND) };
  const DAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

  const DEFAULT_CONFIG = {
    streamUrl: '',
    city: 'Planaltina · GO',
    phoneDisplay: '(61) 99999-0981',
    whatsapp: '5561999990981',
    whatsappMsg: 'Olá, Rádio Paz FM! Estou ouvindo pelo site.',
    instagram: 'https://www.instagram.com/radiopaz98.1/',
    tiktok: 'https://www.tiktok.com/@radio.paz.fm.98.1'
  };

  /* ---------- exemplos (somem quando o painel salvar os reais) ---------- */
  function sampleArt(w, h, title, sub, tone) {
    const bg = tone === 'orange' ? ['#FF690F', '#FDA019'] : ['#036FFE', '#01C8FE'];
    const wide = w > h;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${bg[0]}"/><stop offset="1" stop-color="${bg[1]}"/></linearGradient></defs>
      <rect width="100%" height="100%" fill="url(#g)"/>
      <circle cx="${w * 0.86}" cy="${h * 0.2}" r="${h * 0.7}" fill="#012074" opacity=".18"/>
      <text x="${w * 0.06}" y="${h * 0.46}" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="${Math.round(h * (wide ? 0.2 : 0.09))}" fill="#fff">${title}</text>
      <text x="${w * 0.06}" y="${h * 0.64}" font-family="Arial,sans-serif" font-size="${Math.round(h * (wide ? 0.08 : 0.045))}" fill="#012074">${sub}</text>
      <text x="${w * 0.06}" y="${h * 0.88}" font-family="Arial,sans-serif" font-size="${Math.round(h * (wide ? 0.055 : 0.03))}" fill="#fff" opacity=".85">EXEMPLO · substitua no painel</text></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  const DEFAULT_BANNERS = [
    { id: 'b1', name: 'Supermercado Planalto', link: 'https://example.com/supermercado', active: true, sample: true,
      desktop: sampleArt(1600, 420, 'Ofertas da Semana', 'Supermercado Planalto · Planaltina-GO', 'blue'),
      mobile: sampleArt(800, 800, 'Ofertas', 'Supermercado Planalto', 'blue') },
    { id: 'b2', name: 'Auto Peças Paz', link: 'https://example.com/autopecas', active: true, sample: true,
      desktop: sampleArt(1600, 420, 'Revisão completa', 'Auto Peças Paz · parcele em 10x', 'orange'),
      mobile: sampleArt(800, 800, 'Revisão', 'Auto Peças Paz', 'orange') }
  ];
  const DEFAULT_PROMOS = [
    { id: 'p1', active: true, sample: true, title: 'Dia das Mães Paz FM', prize: 'Kit beleza + jantar para duas pessoas',
      description: 'Mande no WhatsApp da rádio uma mensagem para a sua mãe. As mais bonitas vão ao ar e uma delas leva o prêmio.',
      rules: 'Uma participação por pessoa. Resultado anunciado ao vivo no Manhã Legal. Retirada do prêmio no estúdio com documento.',
      start: '', end: '', cta: 'whatsapp', link: '', keyword: 'PROMO MÃES',
      image: sampleArt(800, 800, 'Promoção', 'Concorra a prêmios', 'orange') }
  ];

  /* ---------- horário oficial (Brasília / Goiás) ---------- */
  function brasiliaNow() {
    try { return new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' })); }
    catch (e) { return new Date(); }
  }
  const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

  function scheduleWindow(schedule, now) {
    now = now || brasiliaNow();
    const flat = [];
    for (let d = 0; d < 7; d++) {
      (schedule[d] || []).slice().sort((a, b) => toMin(a.start) - toMin(b.start)).forEach((s) => {
        flat.push(Object.assign({}, s, { day: d, s: d * 1440 + toMin(s.start), e: d * 1440 + toMin(s.end) }));
      });
    }
    if (!flat.length) return null;
    const nowM = now.getDay() * 1440 + now.getHours() * 60 + now.getMinutes();
    let idx = flat.findIndex((x) => nowM >= x.s && nowM < x.e);
    if (idx === -1) { idx = flat.findIndex((x) => x.s > nowM); if (idx === -1) idx = 0; }
    const at = (i) => flat[(i + flat.length) % flat.length];
    const cur = at(idx);
    return { prev: at(idx - 1), current: cur, next: at(idx + 1), progress: Math.min(1, Math.max(0, (nowM - cur.s) / (cur.e - cur.s))) };
  }

  /* ---------- metadados ---------- */
  function mountFromUrl(url) {
    const m = String(url || '').trim().match(/stream\.zeno\.fm\/([^/?#\s]+)/i);
    return m ? m[1] : '';
  }
  function parseStreamTitle(raw) {
    const s = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!s) return null;
    const parts = s.split(/\s+[-–—]\s+/);
    if (parts.length >= 2) return { artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim() };
    return { artist: '', title: s };
  }
  const coverCache = {};
  async function lookupCover(artist, title) {
    const q = [artist, title].filter(Boolean).join(' ');
    if (!q) return null;
    if (coverCache[q] !== undefined) return coverCache[q];
    try {
      const r = await fetch('https://itunes.apple.com/search?country=BR&media=music&entity=song&limit=1&term=' + encodeURIComponent(q));
      const j = await r.json();
      const it = j.results && j.results[0];
      coverCache[q] = it ? { cover: it.artworkUrl100.replace('100x100bb', '600x600bb') } : null;
    } catch (e) { coverCache[q] = null; }
    return coverCache[q];
  }

  /* ---------- servidor ---------- */
  async function loadState() {
    let s = null;
    try {
      const r = await fetch('/api/state', { cache: 'no-store' });
      if (r.ok) s = await r.json();
    } catch (e) { /* offline ou sem backend */ }
    const ok = !!s;
    s = s || {};
    return {
      online: ok,
      config: Object.assign({}, DEFAULT_CONFIG, s.config || {}),
      schedule: s.schedule || clone(DEFAULT_SCHEDULE),
      banners: s.banners || DEFAULT_BANNERS,
      promos: s.promos || DEFAULT_PROMOS,
      nowPlaying: s.nowPlaying || null,
      ranking: s.ranking || { songs: [], artists: [] }
    };
  }
  function track(kind, id, type, device, program) {
    const body = JSON.stringify({ kind, id, type, device, program });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon('/api/track', new Blob([body], { type: 'application/json' }))) return;
    } catch (e) {}
    fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
  }
  function reportPlay(p) {
    fetch('/api/play', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p), keepalive: true }).catch(() => {});
  }

  const PASS_KEY = 'radiopaz:admin';
  const adminPass = {
    get() { try { return sessionStorage.getItem(PASS_KEY) || ''; } catch (e) { return ''; } },
    set(v) { try { v ? sessionStorage.setItem(PASS_KEY, v) : sessionStorage.removeItem(PASS_KEY); } catch (e) {} }
  };
  async function admin(action, data, extra) {
    const r = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Password': (extra && extra.password) || adminPass.get() },
      body: JSON.stringify(Object.assign({}, extra || {}, { action, data, password: undefined }))
    });
    let j = {};
    try { j = await r.json(); } catch (e) {}
    if (!r.ok) { const err = new Error(j.error || 'Não foi possível falar com o servidor (' + r.status + ').'); err.status = r.status; throw err; }
    return j;
  }

  global.RadioPaz = {
    DAY_NAMES, DEFAULT_CONFIG, DEFAULT_SCHEDULE, DEFAULT_BANNERS, DEFAULT_PROMOS,
    clone, brasiliaNow, toMin, scheduleWindow, mountFromUrl, parseStreamTitle, lookupCover,
    loadState, track, reportPlay, admin, adminPass
  };
})(window);
