/* Painel do administrador — grava tudo no servidor (/api/admin).
   O site do ouvinte lê os mesmos dados, então cada alteração vale para celular e computador. */
(function () {
  'use strict';
  const R = RadioPaz;
  const { DAY_NAMES, scheduleWindow, mountFromUrl, toMin, brasiliaNow, clone } = R;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => Number(n).toLocaleString('pt-BR');
  const pct = (a, b) => (b ? ((a / b) * 100).toFixed(1).replace('.', ',') : '0,0') + '%';
  const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const work = $('#work');
  function toast(msg, bad) { const t = document.createElement('div'); t.className = 'toast'; if (bad) t.style.background = '#B3261E'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), bad ? 5000 : 2600); }

  let data = null;

  /* ---------- acesso ---------- */
  async function enter() {
    try {
      const d = await R.admin('load');
      data = {
        config: Object.assign({}, R.DEFAULT_CONFIG, d.config || {}),
        schedule: d.schedule || clone(R.DEFAULT_SCHEDULE),
        banners: d.banners || clone(R.DEFAULT_BANNERS),
        promos: d.promos || clone(R.DEFAULT_PROMOS)
      };
    } catch (e) {
      if (e.status === 401) { R.adminPass.set(''); $('#login').hidden = false; $('#app').hidden = true; $('#loginErr').textContent = 'Sessão expirada. Entre de novo.'; return; }
      $('#login').hidden = false; $('#app').hidden = true; $('#loginErr').textContent = e.message; return;
    }
    $('#login').hidden = true; $('#app').hidden = false; route();
  }
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pw = $('#pin').value; const btn = $('#loginBtn');
    if (!pw) return;
    btn.disabled = true; btn.textContent = 'Entrando…'; $('#loginErr').textContent = '';
    try { await R.admin('login', null, { password: pw }); R.adminPass.set(pw); await enter(); }
    catch (err) { $('#loginErr').textContent = err.status === 401 ? 'Senha incorreta. Confira e tente de novo.' : err.message; $('#pin').select(); }
    btn.disabled = false; btn.textContent = 'Entrar';
  });
  $('#logout').addEventListener('click', (e) => { e.preventDefault(); R.adminPass.set(''); location.hash = ''; location.reload(); });
  if (R.adminPass.get()) enter();

  const save = async (what) => {
    const map = { config: 'saveConfig', schedule: 'saveSchedule', banners: 'saveBanners', promos: 'savePromos' };
    try { await R.admin(map[what], data[what]); toast('Salvo. Já aparece no site em até 30 segundos.'); return true; }
    catch (e) { toast(e.message, true); return false; }
  };

  /* ---------- rotas ---------- */
  const views = { relatorios: viewReports, audiencia: () => R.viewAudience(work, esc), banners: viewBanners, promocoes: viewPromos, noticias: () => {
    const marker = document.createElement('p');
    marker.className = 'hint';
    marker.textContent = 'Carregando Notícias da Cidade…';
    work.append(marker);
    import('./admin-news.js').then(({ viewNews }) => {
      if (work.contains(marker)) viewNews(work, esc, toast);
    }).catch(() => { if (work.contains(marker)) marker.textContent = 'Não foi possível abrir o painel de notícias.'; });
  }, publicidade: () => {
    const marker = document.createElement('div');
    work.append(marker);
    import('./admin-news-ads.js').then(({ viewNewsAds }) => {
      if (work.contains(marker)) viewNewsAds(marker, { admin: R.admin, escape: esc, upload, toast });
    }).catch(() => { if (work.contains(marker)) marker.textContent = 'Não foi possível abrir as campanhas.'; });
  }, vagas: () => {
    const marker = document.createElement('div');
    work.append(marker);
    import('./admin-news-jobs.js').then(({ viewNewsJobs }) => {
      if (work.contains(marker)) viewNewsJobs(marker, { admin: R.admin, escape: esc, upload, toast });
    }).catch(() => { if (work.contains(marker)) marker.textContent = 'Não foi possível abrir o painel de vagas.'; });
  }, participacoes: () => {
    const marker = document.createElement('div');
    work.append(marker);
    import('./admin-radio-requests.js').then(({ mountRadioRequests }) => {
      if (work.contains(marker)) mountRadioRequests(marker, { admin: R.admin, escape: esc });
    }).catch(() => { if (work.contains(marker)) marker.textContent = 'Não foi possível abrir o histórico.'; });
  }, programacao: viewSchedule, musicas: viewMusic, ajustes: viewSettings };
  function route() {
    const v = views[location.hash.slice(1)] ? location.hash.slice(1) : 'relatorios';
    $$('.nav button').forEach((b) => b.setAttribute('aria-current', b.dataset.view === v ? 'page' : 'false'));
    work.dataset.view = v;
    work.innerHTML = ''; views[v](); window.scrollTo(0, 0);
  }
  $$('.nav button').forEach((b) => b.addEventListener('click', () => { if (location.hash === '#' + b.dataset.view) route(); else location.hash = b.dataset.view; }));
  addEventListener('hashchange', () => { if (data) route(); });

  /* ---------- imagens ---------- */
  function resizeImage(file, maxW, maxH) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => { const img = new Image(); img.onload = () => {
        const k = Math.min(1, maxW / img.width, maxH / img.height);
        const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.86));
      }; img.onerror = rej; img.src = r.result; };
      r.onerror = rej; r.readAsDataURL(file);
    });
  }
  async function upload(file, w, h) {
    toast('Enviando imagem…');
    const dataUrl = await resizeImage(file, w, h);
    const r = await R.admin('upload', dataUrl);
    return r.url;
  }

  /* ================= RELATÓRIOS ================= */
  const trafficPeriods = [['24h', '24 horas'], ['7', '7 dias'], ['28', '28 dias'], ['90', '3 meses'], ['365', '1 ano']];
  const trafficDate = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });
  const trafficHour = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
  let trafficPeriod = '24h';

  async function viewTraffic(section) {
    section.innerHTML = `
      <div class="head"><div><h2>Acessos ao site</h2><p>Cada abertura de página conta como um acesso.</p></div>
        <div class="row"><div class="seg" role="group" aria-label="Período de acessos">
          ${trafficPeriods.map(([value, label]) => `<button data-window="${value}" aria-pressed="${trafficPeriod === value}">${label}</button>`).join('')}
        </div><button class="btn" data-refresh>Atualizar</button><button class="btn" data-traffic-csv disabled>Exportar acessos</button></div></div>
      <div data-traffic-body><p class="hint" role="status">Carregando acessos…</p></div>`;
    const content = $('[data-traffic-body]', section);
    const capturedPeriod = trafficPeriod;
    $$('[data-window]', section).forEach((button) => button.onclick = () => {
      trafficPeriod = button.dataset.window;
      viewTraffic(section);
    });
    $('[data-refresh]', section).onclick = () => viewTraffic(section);
    let report;
    try { report = await R.admin('siteTraffic', { period: capturedPeriod }); }
    catch {
      if (section.contains(content)) content.innerHTML = '<p class="offline" role="status">Não foi possível carregar os acessos. Tente atualizar.</p>';
      return;
    }
    if (!section.isConnected || !section.contains(content)) return;
    const { totals, buckets, firstAt, hourly } = report;
    const labelDate = (value) => value.split('-').reverse().join('/');
    const labelHour = (value) => trafficHour.format(new Date(value));
    const sectionTotal = totals.radio + totals.news;
    const labelPeriod = trafficPeriods.find(([value]) => value === capturedPeriod)[1];
    const labelAxis = hourly ? labelHour : (value) => labelDate(value).slice(0, 5);
    content.innerHTML = `
      <div class="kpis traffic-kpis">
        <div class="kpi hi"><small>Acessos totais</small><b>${fmt(sectionTotal)}</b><span>${labelPeriod}</span></div>
        <div class="kpi"><small>Site da rádio</small><b>${fmt(totals.radio)}</b><span>Página principal e player</span></div>
        <div class="kpi"><small>Portal Notícias da Cidade</small><b>${fmt(totals.news)}</b><span>Portal, matérias e editorias</span></div>
      </div>
      <p class="hint traffic-coverage" role="status">${firstAt ? 'Primeiro acesso registrado em ' + trafficDate.format(firstAt) + ' · horário de Brasília.' : 'A coleta está ativa e aguarda o primeiro acesso registrado.'}</p>
      ${sectionTotal ? `<div class="card chart"><h2>Acessos por ${hourly ? 'hora' : 'dia'}</h2><div data-traffic-chart></div>
        <div class="legend"><span><i style="background:var(--electric)"></i>Site da rádio</span><span><i style="background:var(--amber)"></i>Portal de notícias</span></div></div>`
        : '<div class="card"><p class="hint">Nenhum acesso registrado neste período.</p></div>'}`;
    const chart = $('[data-traffic-chart]', content);
    if (chart) drawChart(chart, buckets.map(({ date, radio, news }) => ({ d: date, m: radio, c: news })), {
      labelDate: labelAxis, title: 'Acessos por ' + (hourly ? 'hora' : 'dia'), series: ['site da rádio', 'portal de notícias']
    });
    const exportButton = $('[data-traffic-csv]', section);
    exportButton.disabled = !firstAt;
    exportButton.onclick = () => downloadReport('radio-paz-acessos.csv', [
      ['período (Brasília)', 'site da rádio', 'portal de notícias', 'total'],
      ...buckets.map(({ date, radio, news }) => [
        hourly ? trafficDate.format(new Date(date)) : labelDate(date), radio, news, radio + news
      ])
    ]);
  }

  function downloadReport(filename, rows) {
    const csv = '\uFEFF' + rows.map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(';')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  let period = 7;
  let hourlyAdvertiser = '';
  const average = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
  const clockHour = (hour) => String(hour).padStart(2, '0') + ':00';
  const hourRange = (hour) => clockHour(hour) + ' a ' + clockHour(hour + 1);

  async function viewAdvertiserHours(card, days) {
    const output = $('[data-hourly-output]', card);
    let report;
    try { report = await R.admin('advertiserHours', null, { days }); }
    catch {
      if (card.isConnected) output.textContent = 'Não foi possível carregar os cliques por horário.';
      return;
    }
    if (!card.isConnected) return;
    const names = new Map(data.banners.map(({ id, name }) => [id, name]));
    for (const { id } of report.clicks) if (!names.has(id)) names.set(id, 'Anunciante removido (' + id + ')');
    if (!names.has(hourlyAdvertiser)) hourlyAdvertiser = '';
    const select = $('[data-hourly-advertiser]', card);
    for (const [id, name] of names) select.add(new Option(name, id));
    select.value = hourlyAdvertiser;
    select.disabled = names.size === 0;
    const download = $('[data-hourly-csv]', card);

    function renderHours() {
      hourlyAdvertiser = select.value;
      const buckets = Array.from({ length: 24 }, () => ({ count: 0, mobile: 0, desktop: 0, programs: new Map() }));
      for (const { id, hour, program, device, count } of report.clicks) {
        if (hourlyAdvertiser && id !== hourlyAdvertiser) continue;
        const bucket = buckets[hour];
        bucket.count += count;
        bucket[device] += count;
        const title = program || 'Sem programa identificado';
        bucket.programs.set(title, (bucket.programs.get(title) || 0) + count);
      }
      const total = buckets.reduce((sum, bucket) => sum + bucket.count, 0);
      const selectedName = names.get(hourlyAdvertiser) || 'Todos os anunciantes';
      const mean = (count) => average.format(count / report.days);
      download.disabled = !report.days;
      if (!report.days) {
        output.textContent = 'A coleta por horário começa quando o site registrar a primeira visualização ou clique de um banner.';
        return;
      }
      const date = report.first.split('-').reverse().join('/');
      output.innerHTML = `<p class="hint">${fmt(total)} cliques em ${fmt(report.days)} ${report.days === 1 ? 'dia com coleta' : 'dias com coleta'} no período. A média divide os cliques pelos dias monitorados, incluindo hoje. Histórico por horário desde ${date}.</p>
        <div class="tbl-wrap"><table>
          <thead><tr><th>Horário de Brasília</th><th>Programa previsto na grade</th><th class="num">Cliques</th><th class="num">Média diária</th><th class="num">Celular</th><th class="num">Computador</th></tr></thead>
          <tbody>${buckets.map((bucket, hour) => {
            const programs = [...bucket.programs].sort((a, b) => b[1] - a[1]);
            return `<tr><th scope="row">${hourRange(hour)}</th><td>${programs.map(([name, count]) => `${esc(name)} (${fmt(count)})`).join('<br>') || '—'}</td><td class="num"><b>${fmt(bucket.count)}</b></td><td class="num">${mean(bucket.count)}</td><td class="num">${fmt(bucket.mobile)}</td><td class="num">${fmt(bucket.desktop)}</td></tr>`;
          }).join('')}</tbody>
        </table></div>`;
      download.onclick = () => {
        const plainText = (value) => /^[\s]*[=+@-]/.test(value) ? "'" + value : value;
        downloadReport('radio-paz-cliques-por-horario.csv', [
          ['anunciante', 'horário (Brasília)', 'cliques', 'média diária', 'dias com coleta', 'celular', 'computador', 'programas previstos (cliques)'],
          ...buckets.map((bucket, hour) => [plainText(selectedName), hourRange(hour), bucket.count, mean(bucket.count),
            report.days, bucket.mobile, bucket.desktop,
            plainText([...bucket.programs].map(([name, count]) => name + ' (' + count + ')').join(' · '))])
        ]);
      };
    }
    select.onchange = renderHours;
    renderHours();
  }
  function viewReports() {
    work.innerHTML = `<div class="head"><div><h1>Relatórios</h1><p>Acompanhe os acessos ao site e o desempenho dos anúncios.</p></div></div>
      <section class="traffic-report" aria-label="Acessos ao site"></section><section class="ad-report" aria-label="Publicidade e promoções"></section>`;
    viewTraffic($('.traffic-report', work));
    viewAdReports($('.ad-report', work));
  }

  async function viewAdReports(section) {
    section.innerHTML = '<p class="hint" role="status">Carregando anúncios e promoções…</p>';
    const loading = section.firstElementChild;
    let days;
    try { days = (await R.admin('stats', null, { days: period || 365 })).days; }
    catch (e) { if (section.contains(loading)) section.innerHTML = `<div class="offline">${esc(e.message)}</div>`; return; }
    if (!section.isConnected || !section.contains(loading)) return;
    const tot = {}; // "b:id" -> {view:{mobile,desktop}, click:{...}}
    const perDay = [];
    Object.entries(days).forEach(([d, fields]) => {
      let m = 0, c = 0;
      Object.entries(fields).forEach(([k, n]) => {
        const [kind, id, type, dev] = k.split(':');
        const key = kind + ':' + id;
        tot[key] = tot[key] || { view: { mobile: 0, desktop: 0 }, click: { mobile: 0, desktop: 0 } };
        tot[key][type][dev] += n;
        if (type === 'click') { if (dev === 'mobile') m += n; else c += n; }
      });
      perDay.push({ d, m, c });
    });
    const sum = (kind, type, dev) => Object.entries(tot).filter(([k]) => k.startsWith(kind + ':')).reduce((a, [, v]) => a + (dev ? v[type][dev] : v[type].mobile + v[type].desktop), 0);
    const clicks = sum('b', 'click'), views = sum('b', 'view'), cm = sum('b', 'click', 'mobile');
    const promoClicks = sum('p', 'click');
    const row = (kind, item, label) => {
      const t = tot[kind + ':' + item.id] || { view: { mobile: 0, desktop: 0 }, click: { mobile: 0, desktop: 0 } };
      const v = t.view.mobile + t.view.desktop, c = t.click.mobile + t.click.desktop;
      return `<tr><td><div class="thumbcell"><img src="${esc(label.img)}" alt="" style="${kind === 'p' ? 'width:34px;height:34px' : ''}"><div><b>${esc(label.name)}</b>${label.off ? ' <span style="color:var(--muted);font-size:12px">(fora do ar)</span>' : ''}</div></div></td>
        <td class="num">${fmt(v)}</td><td class="num"><b>${fmt(c)}</b></td><td class="num">${fmt(t.click.mobile)}</td><td class="num">${fmt(t.click.desktop)}</td><td class="num"><span class="ctr">${pct(c, v)}</span></td></tr>`;
    };
    const thead = (first) => `<thead><tr><th>${first}</th><th class="num">Visualizações</th><th class="num">Cliques</th><th class="num">Celular</th><th class="num">Computador</th><th class="num">Taxa</th></tr></thead>`;
    section.innerHTML = `
      <div class="head"><div><h2>Publicidade e promoções</h2><p>Visualizações e cliques nos banners e nas promoções.</p></div>
        <div class="row"><div class="seg" role="group" aria-label="Período de publicidade">
          ${[[1, 'Hoje'], [7, '7 dias'], [30, '30 dias'], [0, '1 ano']].map(([v, l]) => `<button data-p="${v}" aria-pressed="${period === v}">${l}</button>`).join('')}
        </div><button class="btn" id="csv">Exportar CSV</button></div></div>
      <div class="kpis">
        <div class="kpi hi"><small>Cliques nos banners</small><b>${fmt(clicks)}</b><span>${period === 1 ? 'hoje' : period ? 'últimos ' + period + ' dias' : 'últimos 12 meses'}</span></div>
        <div class="kpi"><small>Visualizações dos banners</small><b>${fmt(views)}</b><span>vezes que apareceram</span></div>
        <div class="kpi"><small>Taxa de clique</small><b>${pct(clicks, views)}</b><span>${fmt(cm)} no celular · ${fmt(clicks - cm)} no computador</span></div>
        <div class="kpi"><small>Participações em promoções</small><b>${fmt(promoClicks)}</b><span>cliques em “Quero participar”</span></div>
      </div>
      <div class="grid">
        ${period !== 1 ? `<div class="card chart"><h2>Cliques nos banners por dia</h2><div id="chart"></div>
          <div class="legend"><span><i style="background:var(--electric)"></i>Celular</span><span><i style="background:var(--amber)"></i>Computador</span></div></div>` : ''}
        <div class="card"><h2>Por anunciante</h2><div class="tbl-wrap"><table>${thead('Banner')}
          <tbody>${data.banners.map((b) => row('b', b, { img: b.desktop || b.mobile, name: b.name, off: !b.active })).join('') || '<tr><td colspan="6">Nenhum banner cadastrado.</td></tr>'}</tbody></table></div></div>
        <section class="card" data-hourly-card aria-label="Cliques por horário">
          <div class="row hourly-head"><h2>Cliques por horário</h2>
            <div class="row"><label for="hourly-advertiser">Anunciante</label>
              <select class="inp" id="hourly-advertiser" data-hourly-advertiser disabled><option value="">Todos os anunciantes</option></select>
              <button class="btn" data-hourly-csv disabled>Exportar horários</button></div>
          </div>
          <div data-hourly-output aria-live="polite">Carregando cliques por horário…</div>
        </section>
        <div class="card"><h2>Por promoção</h2><div class="tbl-wrap"><table>${thead('Promoção')}
          <tbody>${data.promos.map((p) => row('p', p, { img: p.image, name: p.title, off: !p.active })).join('') || '<tr><td colspan="6">Nenhuma promoção cadastrada.</td></tr>'}</tbody></table></div></div>
        <div class="row" style="justify-content:flex-end"><span class="del"><button class="btn sm ghost danger" id="reset">Zerar estatísticas de publicidade</button></span></div>
      </div>`;
    viewAdvertiserHours($('[data-hourly-card]', section), period || 365);
    $$('.seg button', section).forEach((b) => b.addEventListener('click', () => { period = +b.dataset.p; viewAdReports(section); }));
    if (period !== 1) drawChart($('#chart', section), perDay.slice(-(period || 30)));
    $('#csv', section).addEventListener('click', () => {
      const names = Object.fromEntries([...data.banners.map((b) => ['b:' + b.id, 'Banner: ' + b.name]), ...data.promos.map((p) => ['p:' + p.id, 'Promoção: ' + p.title])]);
      const rows = [['data', 'item', 'tipo', 'dispositivo', 'quantidade']];
      Object.entries(days).forEach(([d, f]) => Object.entries(f).forEach(([k, n]) => { const [kind, id, type, dev] = k.split(':'); rows.push([d.split('-').reverse().join('/'), names[kind + ':' + id] || id, type === 'click' ? 'clique' : 'visualização', dev === 'mobile' ? 'celular' : 'computador', n]); }));
      downloadReport('radio-paz-relatorio.csv', rows);
    });
    $('#reset', section).addEventListener('click', () => {
      const wrap = $('#reset', section).parentNode;
      wrap.innerHTML = '<span class="confirm">Apagar as estatísticas de banners e promoções? <button class="btn sm danger" data-yes>Sim, zerar</button><button class="btn sm" data-no>Cancelar</button></span>';
      wrap.querySelector('[data-yes]').onclick = async () => { try { await R.admin('resetStats'); toast('Estatísticas zeradas.'); } catch (e) { toast(e.message, true); } viewAdReports(section); };
      wrap.querySelector('[data-no]').onclick = () => viewAdReports(section);
    });
  }
  function drawChart(element, buckets, { labelDate = (date) => date.slice(8, 10) + '/' + date.slice(5, 7),
    title = 'Cliques por dia', series = ['celular', 'computador'] } = {}) {
    const W = 900, H = 220, pad = { l: 36, r: 8, t: 12, b: 28 };
    const max = Math.max(4, ...buckets.map((b) => b.m + b.c));
    const step = Math.ceil(max / 4), top = step * 4;
    const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b, bw = iw / buckets.length;
    const y = (v) => pad.t + ih - (v / top) * ih;
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">`;
    for (let i = 0; i <= 4; i++) { const v = step * i; s += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" stroke="#E4EAF6"/><text x="${pad.l - 8}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#5D6B93">${v}</text>`; }
    buckets.forEach((b, i) => {
      const x = pad.l + i * bw + bw * 0.18, w = bw * 0.64;
      s += `<rect x="${x}" y="${y(b.m)}" width="${w}" height="${y(0) - y(b.m)}" rx="2" fill="#036FFE"><title>${esc(labelDate(b.d))}: ${b.m} · ${esc(series[0])}</title></rect>`;
      s += `<rect x="${x}" y="${y(b.m + b.c)}" width="${w}" height="${y(b.m) - y(b.m + b.c)}" rx="2" fill="#FDA019"><title>${esc(labelDate(b.d))}: ${b.c} · ${esc(series[1])}</title></rect>`;
      if ((buckets.length - 1 - i) % Math.ceil(buckets.length / 14) === 0) s += `<text x="${x + w / 2}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#5D6B93">${esc(labelDate(b.d))}</text>`;
    });
    element.innerHTML = s + '</svg>';
  }

  /* ================= BANNERS ================= */
  function viewBanners() {
    const list = data.banners;
    work.innerHTML = `
      <div class="head"><div><h1>Banners dos anunciantes</h1><p>Cada banner tem uma arte para computador e outra para celular. Eles giram a cada 7 segundos no topo do site.</p></div>
        <button class="btn pri" id="addB">+ Novo banner</button></div>
      <div class="grid" id="blist"></div>`;
    const box = $('#blist');
    if (!list.length) box.innerHTML = '<div class="card"><p class="hint">Nenhum banner ainda. Clique em <b>Novo banner</b> para cadastrar o primeiro anunciante.</p></div>';
    list.forEach((b, i) => {
      const el = document.createElement('div'); el.className = 'card';
      el.innerHTML = `<div class="bn">
        <div class="slot"><small>Computador <em>· 1600 × 420 px</em></small>
          <label class="drop d">${b.desktop ? `<img src="${esc(b.desktop)}" alt=""><span class="chg">Trocar imagem</span>` : 'Enviar imagem'}<input type="file" accept="image/*" data-k="desktop" aria-label="Imagem para computador"></label></div>
        <div class="slot"><small>Celular <em>· 800 × 800 px</em></small>
          <label class="drop m">${b.mobile ? `<img src="${esc(b.mobile)}" alt=""><span class="chg">Trocar</span>` : 'Enviar imagem'}<input type="file" accept="image/*" data-k="mobile" aria-label="Imagem para celular"></label></div>
        <div class="fields">
          <label class="f">Anunciante<input class="inp" id="bn-name-${esc(b.id)}" data-f="name" value="${esc(b.name)}"></label>
          <label class="f">Link ao clicar<input class="inp" id="bn-link-${esc(b.id)}" data-f="link" type="url" placeholder="https://" value="${esc(b.link)}"></label>
          ${b.sample ? '<p class="hint">Banner de exemplo. Troque as artes e os dados do anunciante.</p>' : ''}
          <div class="row" style="justify-content:space-between">
            <label class="switch"><input type="checkbox" data-f="active" ${b.active ? 'checked' : ''}>${b.active ? 'No ar' : 'Pausado'}</label>
            <div class="row">
              <button class="btn sm ghost" data-mv="-1" ${i === 0 ? 'disabled' : ''} aria-label="Subir">Subir</button>
              <button class="btn sm ghost" data-mv="1" ${i === list.length - 1 ? 'disabled' : ''} aria-label="Descer">Descer</button>
              <span class="del"><button class="btn sm danger" data-del>Excluir</button></span>
            </div>
          </div>
        </div></div>`;
      $$('input[type=file]', el).forEach((inp) => inp.addEventListener('change', async () => {
        const f = inp.files[0]; if (!f) return;
        const k = inp.dataset.k;
        try { b[k] = await upload(f, k === 'desktop' ? 1600 : 800, k === 'desktop' ? 600 : 800); b.sample = false; if (await save('banners')) viewBanners(); }
        catch (e) { toast(e.message || 'Não consegui ler essa imagem. Envie JPG ou PNG.', true); }
      }));
      $$('.inp[data-f]', el).forEach((inp) => inp.addEventListener('change', () => { b[inp.dataset.f] = inp.value.trim(); b.sample = false; save('banners'); }));
      $('[data-f=active]', el).addEventListener('change', async (e) => { b.active = e.target.checked; await save('banners'); viewBanners(); });
      $$('[data-mv]', el).forEach((btn) => btn.addEventListener('click', async () => { const j = i + +btn.dataset.mv; [list[i], list[j]] = [list[j], list[i]]; await save('banners'); viewBanners(); }));
      $('[data-del]', el).addEventListener('click', () => confirmDel(el, async () => { list.splice(i, 1); await save('banners'); viewBanners(); }, viewBanners));
      box.appendChild(el);
    });
    $('#addB').addEventListener('click', async () => { list.unshift({ id: uid('b'), name: 'Novo anunciante', link: '', active: false, desktop: '', mobile: '' }); await save('banners'); viewBanners(); });
  }
  function confirmDel(el, yes, no) {
    const wrap = $('.del', el);
    wrap.innerHTML = '<span class="confirm">Excluir mesmo? <button class="btn sm danger" data-yes>Sim</button><button class="btn sm" data-no>Não</button></span>';
    wrap.querySelector('[data-yes]').onclick = yes;
    wrap.querySelector('[data-no]').onclick = no;
  }

  /* ================= PROMOÇÕES ================= */
  function promoStatus(p) {
    const n = brasiliaNow(), today = n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0');
    if (!p.active) return '<span class="pill off">Pausada</span>';
    if (p.end && p.end < today) return '<span class="pill end">Encerrada</span>';
    if (p.start && p.start > today) return '<span class="pill off">Agendada</span>';
    return '<span class="pill on">No site</span>';
  }
  function viewPromos() {
    const list = data.promos;
    work.innerHTML = `
      <div class="head"><div><h1>Promoções e premiações</h1><p>As promoções ativas aparecem no site do ouvinte com o botão “Quero participar”. Elas saem do ar sozinhas depois da data final.</p></div>
        <button class="btn pri" id="addP">+ Nova promoção</button></div>
      <div class="grid" id="plist"></div>`;
    const box = $('#plist');
    if (!list.length) box.innerHTML = '<div class="card"><p class="hint">Nenhuma promoção ainda. Clique em <b>Nova promoção</b> para criar a primeira.</p></div>';
    list.forEach((p, i) => {
      const el = document.createElement('div'); el.className = 'card';
      const id = (f) => `pr-${esc(p.id)}-${f}`;
      el.innerHTML = `<div class="pm">
        <div class="slot"><small>Imagem <em>· quadrada</em></small>
          <label class="drop">${p.image ? `<img src="${esc(p.image)}" alt=""><span class="chg">Trocar</span>` : 'Enviar imagem'}<input type="file" accept="image/*" aria-label="Imagem da promoção"></label></div>
        <div class="fields">
          <div class="row" style="justify-content:space-between">${promoStatus(p)}${p.sample ? '<span class="hint">Promoção de exemplo: edite ou exclua.</span>' : ''}</div>
          <label class="f">Nome da promoção<input class="inp" id="${id('title')}" data-f="title" value="${esc(p.title)}"></label>
          <label class="f">Prêmio<input class="inp" id="${id('prize')}" data-f="prize" value="${esc(p.prize)}" placeholder="Ex.: Um par de ingressos para o show"></label>
          <label class="f">Como participar<textarea class="inp" id="${id('description')}" data-f="description" rows="3">${esc(p.description)}</textarea></label>
          <div class="two">
            <label class="f">Começa em<input class="inp" type="date" id="${id('start')}" data-f="start" value="${esc(p.start)}"></label>
            <label class="f">Termina em<input class="inp" type="date" id="${id('end')}" data-f="end" value="${esc(p.end)}"></label>
          </div>
          <div class="two">
            <label class="f">Botão “Quero participar” leva para
              <select class="inp" id="${id('cta')}" data-f="cta"><option value="whatsapp" ${p.cta !== 'link' ? 'selected' : ''}>WhatsApp da rádio</option><option value="link" ${p.cta === 'link' ? 'selected' : ''}>Um link (formulário, Instagram…)</option></select></label>
            ${p.cta === 'link'
              ? `<label class="f">Link<input class="inp" type="url" id="${id('link')}" data-f="link" value="${esc(p.link)}" placeholder="https://"></label>`
              : `<label class="f">Palavra-chave (opcional)<input class="inp" id="${id('keyword')}" data-f="keyword" value="${esc(p.keyword)}" placeholder="Ex.: PROMO SHOW"></label>`}
          </div>
          <label class="f">Regulamento<textarea class="inp" id="${id('rules')}" data-f="rules" rows="2">${esc(p.rules)}</textarea></label>
          <div class="row" style="justify-content:space-between">
            <label class="switch"><input type="checkbox" data-active ${p.active ? 'checked' : ''}>${p.active ? 'Ativa' : 'Pausada'}</label>
            <div class="row">
              <button class="btn sm ghost" data-mv="-1" ${i === 0 ? 'disabled' : ''} aria-label="Subir">Subir</button>
              <button class="btn sm ghost" data-mv="1" ${i === list.length - 1 ? 'disabled' : ''} aria-label="Descer">Descer</button>
              <span class="del"><button class="btn sm danger" data-del>Excluir</button></span>
            </div>
          </div>
        </div></div>`;
      $('input[type=file]', el).addEventListener('change', async (e) => {
        const f = e.target.files[0]; if (!f) return;
        try { p.image = await upload(f, 800, 800); p.sample = false; if (await save('promos')) viewPromos(); } catch (err) { toast(err.message, true); }
      });
      $$('.inp[data-f]', el).forEach((inp) => inp.addEventListener('change', async () => {
        p[inp.dataset.f] = inp.value.trim(); p.sample = false; await save('promos');
        if (['cta', 'start', 'end'].includes(inp.dataset.f)) viewPromos();
      }));
      $('[data-active]', el).addEventListener('change', async (e) => { p.active = e.target.checked; await save('promos'); viewPromos(); });
      $$('[data-mv]', el).forEach((btn) => btn.addEventListener('click', async () => { const j = i + +btn.dataset.mv; [list[i], list[j]] = [list[j], list[i]]; await save('promos'); viewPromos(); }));
      $('[data-del]', el).addEventListener('click', () => confirmDel(el, async () => { list.splice(i, 1); await save('promos'); viewPromos(); }, viewPromos));
      box.appendChild(el);
    });
    $('#addP').addEventListener('click', async () => {
      list.unshift({ id: uid('p'), active: false, title: 'Nova promoção', prize: '', description: '', rules: '', start: '', end: '', cta: 'whatsapp', link: '', keyword: '', image: '' });
      await save('promos'); viewPromos();
    });
  }

  /* ================= PROGRAMAÇÃO ================= */
  let schedDay = brasiliaNow().getDay();
  function viewSchedule() {
    const sch = data.schedule;
    const w = scheduleWindow(sch);
    const rows = (sch[schedDay] || []).slice().sort((a, b) => toMin(a.start) - toMin(b.start));
    sch[schedDay] = rows;
    const bn = brasiliaNow(), today = bn.getDay(), nowMin = bn.getHours() * 60 + bn.getMinutes();
    work.innerHTML = `
      <div class="head"><div><h1>Programação</h1><p>O site mostra sozinho o programa anterior, o que está no ar e o próximo, pelo horário de Brasília.</p></div>
        <div class="row"><span class="del"><button class="btn" id="reset">Restaurar grade do PDF</button></span></div></div>
      ${w ? `<div class="nowline"><span class="dot"></span><b>No ar: ${esc(w.current.title)}</b><span>${w.current.start}–${w.current.end === '24:00' ? '00:00' : w.current.end} · depois: ${esc(w.next.title)}</span></div>` : ''}
      <div class="days" role="group" aria-label="Dia da semana">
        ${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button data-d="${d}" aria-pressed="${d === schedDay}" class="${d === today ? 'today' : ''}">${DAY_NAMES[d]}</button>`).join('')}
      </div>
      <div class="card sched">
        <div class="tbl-wrap"><table>
          <thead><tr><th>Início</th><th>Fim</th><th>Programa</th><th>Locutor</th><th>Gênero</th><th></th></tr></thead>
          <tbody id="srows">${rows.map((r, i) => {
            const live = schedDay === today && nowMin >= toMin(r.start) && nowMin < toMin(r.end);
            const id = (f) => `s-${schedDay}-${i}-${f}`;
            return `<tr class="${live ? 'live' : ''}" data-i="${i}">
              <td><input class="inp" type="time" id="${id('start')}" data-f="start" value="${esc(r.start)}" aria-label="Início"></td>
              <td><input class="inp" type="time" id="${id('end')}" data-f="end" value="${esc(r.end === '24:00' ? '00:00' : r.end)}" aria-label="Fim"></td>
              <td><input class="inp" id="${id('title')}" data-f="title" value="${esc(r.title)}" aria-label="Programa" style="min-width:200px"></td>
              <td><input class="inp" id="${id('host')}" data-f="host" value="${esc(r.host)}" placeholder="Sem locutor" aria-label="Locutor" style="min-width:140px"></td>
              <td><input class="inp" id="${id('genre')}" data-f="genre" value="${esc(r.genre)}" aria-label="Gênero" style="min-width:140px"></td>
              <td><button class="btn sm ghost danger" data-rm aria-label="Remover">✕</button></td></tr>`;
          }).join('')}</tbody></table></div>
        <div class="row" style="justify-content:space-between;margin-top:14px">
          <button class="btn" id="addRow">+ Adicionar horário</button>
          <div class="row"><button class="btn" id="copyWk">Copiar este dia para segunda a sexta</button><button class="btn" id="copyWe">Copiar para sábado e domingo</button></div>
        </div>
      </div>
      <p class="hint" style="margin-top:12px">Cada campo é salvo quando você sai dele. Um programa que vai até meia-noite termina em 00:00.</p>`;
    $$('.days button', work).forEach((b) => b.addEventListener('click', () => { schedDay = +b.dataset.d; viewSchedule(); }));
    $$('#srows tr').forEach((tr) => {
      const r = rows[+tr.dataset.i];
      $$('.inp', tr).forEach((inp) => inp.addEventListener('change', async () => {
        let v = inp.value.trim(); if (inp.dataset.f === 'end' && v === '00:00') v = '24:00';
        r[inp.dataset.f] = v; await save('schedule');
        if (inp.dataset.f === 'start') viewSchedule();
      }));
      $('[data-rm]', tr).addEventListener('click', async () => { rows.splice(+tr.dataset.i, 1); await save('schedule'); viewSchedule(); });
    });
    $('#addRow').addEventListener('click', async () => { const last = rows[rows.length - 1]; const st = last ? (last.end === '24:00' ? '23:00' : last.end) : '00:00'; rows.push({ start: st, end: '24:00', title: 'Novo programa', host: '', genre: '' }); await save('schedule'); viewSchedule(); });
    const copyTo = async (days) => { days.forEach((d) => { if (d !== schedDay) sch[d] = clone(rows); }); await save('schedule'); };
    $('#copyWk').addEventListener('click', () => copyTo([1, 2, 3, 4, 5]));
    $('#copyWe').addEventListener('click', () => copyTo([6, 0]));
    $('#reset').addEventListener('click', () => {
      const wrap = $('#reset').parentNode;
      wrap.innerHTML = '<span class="confirm">Voltar à grade do PDF? <button class="btn sm danger" data-yes>Sim</button><button class="btn sm" data-no>Não</button></span>';
      wrap.querySelector('[data-yes]').onclick = async () => { data.schedule = clone(R.DEFAULT_SCHEDULE); await save('schedule'); viewSchedule(); };
      wrap.querySelector('[data-no]').onclick = viewSchedule;
    });
  }

  /* ================= MÚSICAS ================= */
  async function viewMusic() {
    work.innerHTML = '<div class="head"><div><h1>Músicas e artistas</h1><p>Carregando…</p></div></div>';
    let m;
    try { m = await R.admin('music'); } catch (e) { if (work.dataset.view === 'musicas') work.innerHTML = `<div class="offline">${esc(e.message)}</div>`; return; }
    if (work.dataset.view !== 'musicas') return;
    const { recent, ranking } = m;
    work.innerHTML = `
      <div class="head"><div><h1>Músicas e artistas</h1><p>Vem dos metadados do stream: cada música que toca na rádio entra no ranking sozinha.</p></div></div>
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr))">
        <div class="card"><h2>Tocaram por último</h2>
          ${recent.length ? `<ol class="plays">${recent.slice(0, 12).map((p) => `<li><img src="${esc(p.cover || 'assets/logo.png')}" alt=""><div style="min-width:0"><b>${esc(p.title)}</b><span>${esc(p.artist)}</span></div><time>${new Date(p.t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}</time></li>`).join('')}</ol>`
            : '<p class="hint">Ainda não chegou nenhum metadado. Configure o link do stream em <b>Stream e contato</b>. As músicas aparecem aqui assim que alguém estiver ouvindo pelo site.</p>'}
        </div>
        <div class="card"><h2>Mais tocadas · 7 dias</h2>
          ${ranking.songs.length ? `<ol class="plays">${ranking.songs.slice(0, 10).map((s, i) => `<li><img src="${esc(s.cover || 'assets/logo.png')}" alt=""><div style="min-width:0"><b>${i + 1}. ${esc(s.title)}</b><span>${esc(s.artist)}</span></div><time>${s.n}×</time></li>`).join('')}</ol>` : '<p class="hint">O ranking aparece assim que as primeiras músicas tocarem.</p>'}
        </div>
      </div>
      <div class="card" style="margin-top:16px"><h2>Fotos dos artistas</h2>
        <p class="hint" style="margin-bottom:14px">Por padrão o site usa a capa do disco como foto do artista. Clique no círculo para enviar uma foto própria.</p>
        <div class="artistlist">${ranking.artists.slice(0, 12).map((a, i) => `<div class="ap"><label class="drop">${a.cover ? `<img src="${esc(a.cover)}" alt="">` : 'Enviar'}<input type="file" accept="image/*" data-a="${i}" aria-label="Foto de ${esc(a.name)}"></label>${esc(a.name)}<span>${a.n} execuções</span></div>`).join('') || '<p class="hint">Nenhum artista ainda.</p>'}</div>
      </div>`;
    $$('[data-a]', work).forEach((inp) => inp.addEventListener('change', async () => {
      const f = inp.files[0]; if (!f) return;
      const a = ranking.artists[+inp.dataset.a];
      try { const url = await upload(f, 400, 400); await R.admin('artistPhoto', null, { name: a.name, url }); toast('Foto de ' + a.name + ' atualizada.'); viewMusic(); }
      catch (e) { toast(e.message, true); }
    }));
  }

  /* ================= AJUSTES ================= */
  function viewSettings() {
    const c = data.config;
    work.innerHTML = `
      <div class="head"><div><h1>Stream e contato</h1><p>Link do player da Zeno, cidade, telefone, WhatsApp e redes sociais que aparecem no site.</p></div></div>
      <form class="grid" id="cfg" style="max-width:760px">
        <div class="card"><h2>Player ao vivo (Zeno)</h2>
          <label class="f">Link do stream<input class="inp" id="streamUrl" type="url" placeholder="https://stream.zeno.fm/xxxxxxxxxxxx" value="${esc(c.streamUrl)}"></label>
          <div class="mount" id="mountInfo"></div>
          <p class="hint" style="margin-top:8px">No painel da Zeno, abra <b>Stations</b>, selecione <b>Rádio Paz FM</b> e copie a <b>Stream URL</b>. O mesmo código alimenta os metadados (música, artista e capa) em tempo real.</p>
          <div class="row" style="margin-top:12px"><button class="btn" type="button" id="test">▶ Testar o áudio</button><span class="hint" id="testMsg"></span></div>
        </div>
        <div class="card"><h2>Contato</h2>
          <div class="two">
            <label class="f">Cidade<input class="inp" id="city" value="${esc(c.city)}"></label>
            <label class="f">Número exibido no site<input class="inp" id="phoneDisplay" value="${esc(c.phoneDisplay)}" placeholder="(61) 99999-9999"></label>
            <label class="f">WhatsApp (com 55 e DDD)<input class="inp" id="whatsapp" inputmode="numeric" value="${esc(c.whatsapp)}" placeholder="5561999999999"></label>
          </div>
          <label class="f" style="margin-top:12px">Mensagem que já vem escrita no WhatsApp<input class="inp" id="whatsappMsg" value="${esc(c.whatsappMsg)}"></label>
        </div>
        <div class="card"><h2>Redes sociais</h2>
          <div class="two">
            <label class="f">Instagram<input class="inp" id="instagram" type="url" value="${esc(c.instagram)}" placeholder="https://www.instagram.com/..."></label>
            <label class="f">TikTok<input class="inp" id="tiktok" type="url" value="${esc(c.tiktok)}" placeholder="https://www.tiktok.com/@..."></label>
          </div>
          <p class="hint" style="margin-top:8px">Deixe em branco para esconder do site.</p>
        </div>
        <div><button class="btn pri" type="submit">Salvar alterações</button></div>
        <p class="hint">Na Vercel, abra Settings e encontre <b>ADMIN_PASSWORD</b> em Environment Variables.</p>
      </form>`;
    const mi = () => { const v = $('#streamUrl').value, m = mountFromUrl(v), el = $('#mountInfo'); el.className = 'mount ' + (m ? 'ok' : v ? 'bad' : ''); el.textContent = m ? '✓ Código da estação: ' + m + ' (metadados ativos)' : v ? 'Esse link não parece ser da Zeno. Ele deve começar com https://stream.zeno.fm/' : ''; };
    $('#streamUrl').addEventListener('input', mi); mi();
    let testAudio = null;
    $('#test').addEventListener('click', () => {
      const url = $('#streamUrl').value.trim(), msg = $('#testMsg');
      if (testAudio) { testAudio.pause(); testAudio = null; $('#test').textContent = '▶ Testar o áudio'; msg.textContent = ''; return; }
      if (!url) { msg.textContent = 'Cole o link primeiro.'; return; }
      testAudio = new Audio(url + (url.includes('?') ? '&' : '?') + 'nocache=' + Date.now());
      msg.textContent = 'Conectando…';
      testAudio.addEventListener('playing', () => (msg.textContent = 'Tocando. O stream está funcionando.'));
      testAudio.addEventListener('error', () => { msg.textContent = 'Não consegui tocar esse link. Confira se está correto.'; testAudio = null; $('#test').textContent = '▶ Testar o áudio'; });
      testAudio.play().catch(() => {});
      $('#test').textContent = '■ Parar teste';
    });
    $('#cfg').addEventListener('submit', (e) => {
      e.preventDefault();
      Object.assign(c, {
        streamUrl: $('#streamUrl').value.trim(), city: $('#city').value.trim(), phoneDisplay: $('#phoneDisplay').value.trim(),
        whatsapp: $('#whatsapp').value.replace(/\D/g, ''), whatsappMsg: $('#whatsappMsg').value.trim(),
        instagram: $('#instagram').value.trim(), tiktok: $('#tiktok').value.trim()
      });
      save('config');
    });
  }
})();
