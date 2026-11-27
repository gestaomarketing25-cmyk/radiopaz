/* Rádio Paz FM 98.1 — núcleo compartilhado (site + painel)
 * ------------------------------------------------------------
 * Toda leitura/escrita passa pelo objeto Store. Hoje ele grava no
 * localStorage do navegador (protótipo). Para produção, troque as
 * funções de Store por chamadas à sua API (ex.: /api/config, /api/banners,
 * /api/clicks, /api/plays) — o resto do código não precisa mudar.
 */
(function (global) {
  'use strict';

  const KEY = 'radiopaz:v1:';

  const safe = {
    get(k, fallback) {
      try { const v = localStorage.getItem(KEY + k); return v == null ? fallback : JSON.parse(v); }
      catch (e) { return fallback; }
    },
    set(k, v) {
      try { localStorage.setItem(KEY + k, JSON.stringify(v)); return true; }
      catch (e) { console.warn('Falha ao salvar', k, e); return false; }
    }
  };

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
  // 0 = domingo … 6 = sábado (igual a Date.getDay())
  const DEFAULT_SCHEDULE = {
    0: clone(WEEKEND), 1: clone(WEEKDAY), 2: clone(WEEKDAY), 3: clone(WEEKDAY),
    4: clone(WEEKDAY), 5: clone(WEEKDAY), 6: clone(WEEKEND)
  };
  const DAY_NAMES = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

  /* ---------- Configuração geral ---------- */
  const DEFAULT_CONFIG = {
    // Cole aqui o link de stream da Zeno (Painel Zeno > sua estação > Stream URL)
    // ex.: https://stream.zeno.fm/abcd1234efgh
    streamUrl: '',
    phoneDisplay: '(61) 99999-0981',
    whatsapp: '5561999990981',
    whatsappMsg: 'Olá, Rádio Paz FM! Estou ouvindo pelo site.',
    adminPin: '9810'
  };

  /* ---------- Banners de exemplo (gerados em SVG, troque no painel) ---------- */
  function sampleBanner(w, h, title, sub, tone) {
    const bg = tone === 'orange' ? ['#FF690F', '#FDA019'] : ['#036FFE', '#01C8FE'];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${bg[0]}"/><stop offset="1" stop-color="${bg[1]}"/></linearGradient></defs>
      <rect width="100%" height="100%" fill="url(#g)"/>
      <circle cx="${w * 0.86}" cy="${h * 0.2}" r="${h * 0.7}" fill="#012074" opacity=".18"/>
      <text x="${w * 0.06}" y="${h * 0.46}" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="${Math.round(h * (w > h ? 0.2 : 0.09))}" fill="#fff">${title}</text>
      <text x="${w * 0.06}" y="${h * 0.64}" font-family="Arial,sans-serif" font-size="${Math.round(h * (w > h ? 0.08 : 0.04))}" fill="#012074">${sub}</text>
      <text x="${w * 0.06}" y="${h * 0.88}" font-family="Arial,sans-serif" font-size="${Math.round(h * (w > h ? 0.055 : 0.028))}" fill="#fff" opacity=".85">EXEMPLO · substitua no painel</text></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  const DEFAULT_BANNERS = [
    { id: 'b1', name: 'Supermercado Planalto', link: 'https://example.com/supermercado', active: true,
      desktop: sampleBanner(1600, 420, 'Ofertas da Semana', 'Supermercado Planalto · Planaltina-DF', 'blue'),
      mobile: sampleBanner(800, 800, 'Ofertas', 'Supermercado Planalto', 'blue') },
    { id: 'b2', name: 'Auto Peças Paz', link: 'https://example.com/autopecas', active: true,
      desktop: sampleBanner(1600, 420, 'Revisão completa', 'Auto Peças Paz · parcele em 10x', 'orange'),
      mobile: sampleBanner(800, 800, 'Revisão', 'Auto Peças Paz', 'orange') }
  ];

  /* ---------- Store (troque por API em produção) ---------- */
  const Store = {
    config() { return Object.assign({}, DEFAULT_CONFIG, safe.get('config', {})); },
    saveConfig(c) { return safe.set('config', c); },

    schedule() { return safe.get('schedule', null) || clone(DEFAULT_SCHEDULE); },
    saveSchedule(s) { return safe.set('schedule', s); },
    resetSchedule() { return safe.set('schedule', clone(DEFAULT_SCHEDULE)); },

    banners() { return safe.get('banners', null) || clone(DEFAULT_BANNERS); },
    saveBanners(b) { return safe.set('banners', b); },

    // eventos: { bannerId, type: 'view'|'click', device: 'mobile'|'desktop', t }
    events() { return safe.get('events', []); },
    track(bannerId, type, device) {
      const ev = safe.get('events', []);
      ev.push({ bannerId, type, device, t: Date.now() });
      if (ev.length > 20000) ev.splice(0, ev.length - 20000);
      safe.set('events', ev);
    },
    clearEvents() { safe.set('events', []); },

    // execuções de músicas lidas dos metadados: { artist, title, cover, t }
    plays() { return safe.get('plays', []); },
    recordPlay(p) {
      const list = safe.get('plays', []);
      const last = list[list.length - 1];
      if (last && last.artist === p.artist && last.title === p.title) {
        if (!last.cover && p.cover) { last.cover = p.cover; safe.set('plays', list); }
        return;
      }
      list.push(Object.assign({ t: Date.now() }, p));
      if (list.length > 5000) list.splice(0, list.length - 5000);
      safe.set('plays', list);
    },
    artistPhotos() { return safe.get('artistPhotos', {}); },
    saveArtistPhoto(name, url) { const a = safe.get('artistPhotos', {}); a[name.toLowerCase()] = url; safe.set('artistPhotos', a); }
  };

  /* ---------- Programação: antes / agora / depois ---------- */
  const toMin = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

  // horário oficial da rádio (Brasília), independente do fuso de quem acessa
  function brasiliaNow() {
    try { return new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' })); }
    catch (e) { return new Date(); }
  }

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
    if (idx === -1) { // buraco na grade: pega o próximo
      idx = flat.findIndex((x) => x.s > nowM); if (idx === -1) idx = 0;
    }
    const at = (i) => flat[(i + flat.length) % flat.length];
    const cur = at(idx);
    const progress = Math.min(1, Math.max(0, (nowM - cur.s) / (cur.e - cur.s)));
    return { prev: at(idx - 1), current: cur, next: at(idx + 1), progress };
  }

  /* ---------- Metadados (Zeno) ---------- */
  function mountFromUrl(url) {
    if (!url) return '';
    const m = String(url).trim().match(/stream\.zeno\.fm\/([^/?#\s]+)/i);
    return m ? m[1] : '';
  }

  function parseStreamTitle(raw) {
    const s = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!s) return null;
    const parts = s.split(/\s+[-–—]\s+/);
    if (parts.length >= 2) return { artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim() };
    return { artist: '', title: s };
  }

  // capas via iTunes Search API (pública, sem chave, CORS liberado)
  const coverCache = {};
  async function lookupCover(artist, title) {
    const q = [artist, title].filter(Boolean).join(' ');
    if (!q) return null;
    if (coverCache[q] !== undefined) return coverCache[q];
    try {
      const r = await fetch('https://itunes.apple.com/search?country=BR&media=music&entity=song&limit=1&term=' + encodeURIComponent(q));
      const j = await r.json();
      const it = j.results && j.results[0];
      coverCache[q] = it ? { cover: it.artworkUrl100.replace('100x100bb', '600x600bb'), album: it.collectionName } : null;
    } catch (e) { coverCache[q] = null; }
    return coverCache[q];
  }

  function ranking(plays, days) {
    const since = Date.now() - (days || 7) * 864e5;
    const songs = {}, artists = {};
    plays.filter((p) => p.t >= since).forEach((p) => {
      const sk = (p.artist + '|' + p.title).toLowerCase();
      songs[sk] = songs[sk] || { artist: p.artist, title: p.title, cover: p.cover, n: 0 };
      songs[sk].n++; if (p.cover) songs[sk].cover = p.cover;
      if (p.artist) {
        const ak = p.artist.toLowerCase();
        artists[ak] = artists[ak] || { name: p.artist, cover: p.cover, n: 0 };
        artists[ak].n++; if (p.cover) artists[ak].cover = p.cover;
      }
    });
    const sort = (o) => Object.values(o).sort((a, b) => b.n - a.n);
    return { songs: sort(songs), artists: sort(artists) };
  }

  global.RadioPaz = { Store, DAY_NAMES, scheduleWindow, mountFromUrl, parseStreamTitle, lookupCover, ranking, toMin, brasiliaNow };
})(window);
