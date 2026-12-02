(function () {
  'use strict';
  const R = RadioPaz;
  const metrics = [
    ['sessions', 'Sessões concluídas', '1'],
    ['uniqueIPs', 'IPs únicos', '1'],
    ['averageMinutes', 'Minutos por sessão', '0.01'],
    ['listeningHours', 'Horas de escuta', '0.01'],
    ['adImpressions', 'Impressões de anúncios', '1']
  ];
  const sections = [
    ['devices', 'Dispositivos'],
    ['sources', 'Fontes de áudio'],
    ['regions', 'Regiões'],
    ['hours', 'Sessões por dia e faixa horária'],
    ['timeline', 'Estatísticas por dia ou hora'],
    ['podcasts', 'Podcasts'],
    ['calls', 'Audiência por telefone']
  ];
  const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
  const date = (value) => value.split('-').reverse().join('/');
  const periodLabel = (key) => key.split('/').map(date).join(' a ');

  function parseTable(text) {
    const records = [[]];
    const firstLine = text.split(/\r?\n/, 1)[0];
    const delimiter = firstLine.includes('\t') ? '\t' : firstLine.includes(';') ? ';' : ',';
    let field = '', quoted = false;
    for (let index = 0; index < text.length; index++) {
      const char = text[index];
      if (char === '"') {
        if (quoted && text[index + 1] === '"') {
          field += '"';
          index++;
        } else if (quoted || !field.trim()) {
          quoted = !quoted;
        } else {
          field += '"';
        }
      } else if (!quoted && (char === delimiter || char === '\n')) {
        records.at(-1).push(field.trim());
        field = '';
        if (char === '\n') records.push([]);
      } else {
        field += char;
      }
    }
    if (quoted) throw new Error('Uma célula do CSV está com aspas abertas.');
    records.at(-1).push(field.trim());
    return records.filter(row => row.some(Boolean));
  }

  const toTableText = (rows) => (rows || []).map(row => row.map(value => '"' + value.replaceAll('"', '""') + '"').join('\t')).join('\n');

  R.viewAudience = function viewAudience(work, esc) {
    const root = document.createElement('div');
    root.className = 'zeno';
    work.replaceChildren(root);
    root.innerHTML = `
      <div class="head">
        <div><h1>Audiência Zeno</h1><p>Relatórios importados do streaming da Rádio Paz FM 98.1.</p></div>
        <div class="row">
          <a class="btn" href="https://tools.zeno.fm/" target="_blank" rel="noopener">Abrir Zeno Tools</a>
          <button class="btn pri" type="button" data-new>Importar relatório</button>
        </div>
      </div>
      <div class="grid">
        <div class="card toolbar" data-toolbar hidden>
          <label class="f">Período salvo<select class="inp" data-period></select></label>
          <button class="btn" type="button" data-edit hidden>Editar relatório</button>
        </div>
        <div data-editor hidden></div>
        <div class="grid" data-report aria-live="polite">Carregando relatórios…</div>
      </div>`;
    const find = (selector) => root.querySelector(selector);
    const display = find('[data-report]');
    const editor = find('[data-editor]');
    const select = find('[data-period]');
    const edit = find('[data-edit]');
    let current = null, periods = [];

    function renderReport(report) {
      if (!report) {
        display.innerHTML = '<div class="card"><h2>Nenhum relatório neste período</h2><p class="hint">Importe um relatório do Zeno Tools para consultar a audiência aqui. Para ouvintes em tempo real, abra a seção Ao vivo em Análises no Zeno Tools.</p></div>';
        return;
      }
      const cards = metrics.filter(([key]) => report.totals[key] != null).map(([key, label], index) =>
        `<div class="kpi${index === 0 ? ' hi' : ''}"><small>${label}</small><b>${number.format(report.totals[key])}</b></div>`).join('');
      const updated = new Intl.DateTimeFormat('pt-BR', {
        dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo'
      }).format(new Date(report.updatedAt));
      display.innerHTML = `
        <div class="card">
          <h2>${periodLabel(report.start + '/' + report.end)}</h2>
          ${cards ? '<div class="kpis">' + cards + '</div>' : ''}
          <p class="hint form-actions">Fonte Zeno Tools. Importado em ${updated} (horário de Brasília). Para ouvintes em tempo real, consulte a seção Ao vivo em Análises no Zeno Tools.</p>
        </div>
        ${sections.map(([key, label]) => {
          if (!report.tables[key]?.length) return '';
          const [header, ...rows] = report.tables[key];
          const hourly = key === 'hours' && header.slice(1).every(value => /^\d{2}:00$/.test(value));
          const peak = hourly ? Math.max(1, ...rows.map(row => Math.max(0, ...row.slice(1).map(cell => Number(cell) || 0)))) : 1;
          const body = rows.map(row => {
            const total = /^(total\b|todos?\b|all\b)/i.test(row[0]);
            const cells = row.map((value, index) => {
              if (!index) return `<th class="row-label" scope="row">${esc(value)}</th>`;
              const heat = hourly && Number(value) > 0 ? ` style="background:rgba(3,111,254,${Math.min(0.28, 0.05 + 0.23 * Number(value) / peak)})"` : '';
              return `<td${heat}>${esc(value)}</td>`;
            }).join('');
            return `<tr${total ? ' class="total"' : ''}>${cells}</tr>`;
          }).join('');
          return `<details class="card" open><summary>${label}</summary>
            ${hourly ? '<p class="hint">Sessões por faixa horária. Células mais escuras indicam mais sessões.</p>' : ''}
            <div class="tbl-wrap" role="region" aria-label="${label}" tabindex="0">
              <table aria-label="${label}"><thead><tr>${header.map(value => `<th scope="col">${esc(value)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>
            </div></details>`;
        }).join('')}`;
    }

    async function openPeriod(key) {
      current = null;
      edit.hidden = true;
      if (!key) { renderReport(null); return; }
      display.textContent = 'Carregando relatório…';
      const [start, end] = key.split('/');
      try {
        const { report } = await R.admin('zenoReport', { start, end });
        if (select.value !== key) return;
        current = report;
        edit.hidden = !report;
        renderReport(report);
      } catch (e) {
        if (select.value === key) display.innerHTML = `<div class="offline" role="alert">${esc(e.message)}</div>`;
      }
    }

    function setPeriods(selected) {
      select.innerHTML = periods.map(key => `<option value="${esc(key)}">${esc(periodLabel(key))}</option>`).join('');
      find('[data-toolbar]').hidden = !periods.length;
      if (selected) select.value = selected;
    }

    function openEditor(report) {
      editor.hidden = false;
      editor.innerHTML = `
        <form class="card grid">
          <div><h2>${report ? 'Editar relatório' : 'Importar relatório'}</h2>
          <p class="hint">No Zeno Tools, selecione a Rádio Paz e o período na seção Streaming em Análises. Use o CSV exportado ou cole as colunas com cabeçalho. As métricas do resumo podem ser preenchidas diretamente.</p></div>
          <div class="two">
            <label class="f">Início<input class="inp" name="start" type="date" required ${report ? 'readonly' : ''}></label>
            <label class="f">Fim<input class="inp" name="end" type="date" required ${report ? 'readonly' : ''}></label>
          </div>
          <div class="two">${metrics.map(([key, label, step]) => `<label class="f">${label}<input class="inp" name="${key}" type="number" min="0" step="${step}"></label>`).join('')}</div>
          <details ${report ? '' : 'open'}><summary>Tabelas do relatório</summary>
            <div class="grid">${sections.map(([key, label]) => `<fieldset><legend>${label}</legend>
              <label class="f">CSV · ${label}<input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values" data-file="${key}"></label>
              <label class="f">Dados · ${label}<textarea class="inp" name="${key}" maxlength="700000" spellcheck="false" placeholder="Cole o cabeçalho e as linhas"></textarea></label>
            </fieldset>`).join('')}</div>
          </details>
          <p class="hint report-error" data-form-error role="alert" hidden></p>
          <div class="row"><button class="btn pri" type="submit">Salvar relatório</button><button class="btn" type="button" data-cancel>Cancelar</button></div>
        </form>`;
      const form = editor.querySelector('form');
      const field = (name) => form.elements.namedItem(name);
      const error = form.querySelector('[data-form-error]');
      if (report) {
        field('start').value = report.start;
        field('end').value = report.end;
        metrics.forEach(([key]) => { field(key).value = report.totals[key] ?? ''; });
        sections.forEach(([key]) => { field(key).value = toTableText(report.tables[key]); });
      }
      form.querySelector('[data-cancel]').onclick = () => { editor.hidden = true; editor.replaceChildren(); find('[data-new]').focus(); };
      form.querySelectorAll('[data-file]').forEach(input => {
        input.onchange = async () => {
          const [file] = input.files;
          if (!file) return;
          try {
            if (file.size > 700_000) throw new Error('O arquivo é muito grande. Exporte um período menor.');
            field(input.dataset.file).value = await file.text();
            error.hidden = true;
          } catch (e) {
            error.textContent = e.message;
            error.hidden = false;
          } finally {
            input.value = '';
          }
        };
      });
      form.onsubmit = async (event) => {
        event.preventDefault();
        const button = form.querySelector('button[type="submit"]');
        button.disabled = true;
        error.hidden = true;
        try {
          const start = field('start').value, end = field('end').value;
          const key = start + '/' + end;
          if (!report && periods.includes(key)) throw new Error('Já existe um relatório para esse período. Selecione o período e use Editar relatório.');
          const totals = {}, tables = {};
          metrics.forEach(([id]) => { if (field(id).value) totals[id] = field(id).valueAsNumber; });
          sections.forEach(([id]) => { if (field(id).value.trim()) tables[id] = parseTable(field(id).value.trim()); });
          const saved = (await R.admin('saveZenoReport', { start, end, totals, tables }, { edit: Boolean(report) })).report;
          periods = [...new Set([...periods, key])].sort((a, b) => b.slice(11).localeCompare(a.slice(11)) || b.localeCompare(a));
          setPeriods(key);
          current = saved;
          edit.hidden = false;
          editor.hidden = true;
          editor.replaceChildren();
          renderReport(saved);
          select.focus();
        } catch (e) {
          error.textContent = e.message;
          error.hidden = false;
        } finally {
          button.disabled = false;
        }
      };
      (report ? field('sessions') : field('start')).focus();
    }

    find('[data-new]').onclick = () => openEditor(null);
    edit.onclick = () => openEditor(current);
    select.onchange = () => {
      editor.hidden = true;
      editor.replaceChildren();
      openPeriod(select.value);
    };
    R.admin('zenoPeriods').then((result) => {
      periods = result.periods;
      setPeriods(periods[0]);
      openPeriod(select.value);
    }).catch((e) => { display.innerHTML = `<div class="offline" role="alert">${esc(e.message)}</div>`; });
  };
})();
