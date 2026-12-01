import { categories, normalize, slugify } from './news-fields.js';

const aliases = {
  politica: /\b(politic[ao]|eleicoes|prefeitur\w*|camara|vereador\w*|governador\w*)\b/g,
  economia: /\b(economia|financas|emprego\w*|mercado|credito|imposto\w*)\b/g,
  esportes: /\b(esport\w*|futebol|campeonato\w*|atleta\w*|partida\w*)\b/g,
  policial: /\b(polici\w*|crime\w*|prisao|assalto\w*|homicidio\w*)\b/g,
  tempo: /\b(tempo|clima|meteorolog\w*|chuva\w*|temperatura\w*|inmet)\b/g,
  cultura: /\b(cultura\w*|festival|show|cinema|musica|teatro)\b/g,
  saude: /\b(saude|hospital\w*|vacin\w*|medic\w*|sus)\b/g,
  educacao: /\b(educacao|escola\w*|ensino|matricula\w*|professor\w*)\b/g,
  comunidade: /\b(comunidade|cidadania|moradores|bairro\w*|servicos|cidade)\b/g,
  transito: /\b(transito|mobilidade|rodovia\w*|interdicao|onibus)\b/g,
  brasil: /\b(brasil|nacional)\b/g
};

function categoryFor(label, title, body) {
  const clean = normalize(label);
  for (const [key, name] of Object.entries(categories)) {
    if (clean === normalize(name) || clean === key) return key;
  }
  for (const [key, re] of Object.entries(aliases)) if (clean.match(re)) return key;
  return Object.entries(aliases).map(([key, pattern]) => ({
    key, score: (normalize(title).match(pattern)?.length || 0) * 4 + (normalize(body.slice(0, 1100)).match(pattern)?.length || 0)
  })).sort((a, b) => b.score - a.score).find(({ score }) => score > 0)?.key || 'outras';
}

export function pdfLines(items, pageHeight, page) {
  const groups = [];
  const ordered = items.filter((item) => item.str?.trim())
    .sort((a, b) => b.transform[5] - a.transform[5]);
  for (const item of ordered) {
    const [, , , height, x, y] = item.transform;
    if (y < 46 || y > pageHeight - 18) continue;
    let line = groups.at(-1);
    if (!line || Math.abs(y - line.y) > 2.5) {
      line = { y, page, height: 0, items: [] };
      groups.push(line);
    }
    line.height = Math.max(line.height, Math.abs(height));
    line.items.push({ x, width: item.width, text: item.str });
  }
  return groups.map(({ items: words, ...line }) => {
    words.sort((a, b) => a.x - b.x);
    const joined = words.reduce((value, word, index) => {
      const previous = words[index - 1];
      const separate = previous && word.x - previous.x - previous.width > 1.4 && !/^[\s,.:;)]/.test(word.text);
      return value + (separate ? ' ' : '') + word.text;
    }, '').trim();
    return { ...line, text: joined };
  }).filter((line) => line.text && !/^Rádio Paz.*\|\s*Jornalismo/i.test(line.text));
}

function labeled(lines, expression, { wrapped = false } = {}) {
  const index = lines.findIndex(({ text }) => expression.test(text));
  if (index < 0) return '';
  const first = lines[index];
  const values = [first.text.replace(expression, '').trim()];
  if (wrapped) {
    for (let i = index + 1; i < lines.length; i++) {
      if (lines[i - 1].page !== lines[i].page || lines[i - 1].y - lines[i].y > 20 || /^[^:]{2,27}:/.test(lines[i].text)) break;
      values.push(lines[i].text);
    }
  }
  return values.filter(Boolean).join(' ');
}

function prose(lines, size) {
  const paragraphs = [];
  let current = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const previous = lines[i - 1];
    const heading = size > 0 && line.height >= size + 1.3 && line.text.length < 95;
    if (previous && (heading || (line.page === previous.page && previous.y - line.y > size * 1.75)) && current.length) {
      paragraphs.push(current.join(' '));
      current = [];
    }
    if (heading) paragraphs.push('## ' + line.text);
    else current.push(line.text);
  }
  if (current.length) paragraphs.push(current.join(' '));
  return paragraphs.join('\n\n');
}

function sourcesFrom(notes, annotated) {
  const sources = [...annotated];
  for (let i = 0; i < notes.length; i++) {
    const value = notes[i].text.match(/https?:\/\/[^\s]+/i)?.[0];
    if (!value) continue;
    let url = value;
    let next = notes[i + 1];
    while (next && notes[i].page === next.page && notes[i].y - next.y <= 16 && /^[-_a-z0-9./?&=%]+$/i.test(next.text)) {
      url += next.text;
      next = notes[++i + 1];
    }
    sources.push(url);
  }
  return [...new Set(sources)].join('\n');
}

export function parseEditorial(lines, annotated = []) {
  const boundary = lines.findIndex(({ text }) => /^(?:notas? editoriais\b|nao publicar\b|metadados para o portal\b|bloco editorial\b)/.test(normalize(text)));
  const editorial = boundary < 0 ? lines : lines.slice(0, boundary);
  const notes = boundary < 0 ? [] : lines.slice(boundary);
  const pageOne = editorial.filter((line) => line.page === editorial[0]?.page);
  const banner = pageOne[0]?.text.split(/\s*[•·|]\s*/) || [];
  const bylineIndex = editorial.findIndex(({ text }) => /\|\s*[^|]+\|/.test(text) || /^por\s+.+\s+\|/i.test(text));
  const byline = editorial[bylineIndex]?.text.split(/\s*\|\s*/) || [];
  const headingSize = Math.max(0, ...pageOne.slice(0, 14).map(({ height }) => height));
  const titleIndex = pageOne.findIndex(({ height }) => headingSize >= 17 && height >= headingSize - 1.4);
  const titleLines = [];
  for (const line of titleIndex < 0 ? [] : pageOne.slice(titleIndex)) {
    if (line.height < headingSize - 1.4) break;
    titleLines.push(line.text);
  }
  const title = labeled(editorial, /^título\s*:\s*/i) || titleLines.join(' ') || pageOne[0]?.text || '';
  const titleEnd = titleIndex + titleLines.length;
  const deck = labeled(editorial, /^(?:linha fina|subtítulo|resumo)\s*:\s*/i, { wrapped: true }) ||
    (titleLines.length && bylineIndex > titleEnd ? editorial.slice(titleEnd, bylineIndex).map((line) => line.text).join(' ') : '');
  const cityLabel = labeled(editorial, /^(?:local|cidade)\s*:\s*/i);
  const bodyIndex = editorial.findIndex(({ text }) => /^(?:texto(?: da matéria| integral)?|corpo(?: da matéria)?)\s*:\s*/i.test(text));
  const afterHeader = bylineIndex >= 0 ? bylineIndex + 1 : Math.max(1, titleEnd);
  const candidates = editorial.slice(bodyIndex >= 0 ? bodyIndex : afterHeader);
  let caption = '';
  let credit = '';
  const bodyLines = [];
  for (const line of candidates) {
    const photo = line.text.match(/^(legenda|crédito(?: da foto)?|foto|imagem)\s*:\s*(.+)/i);
    if (photo) {
      if (/legenda/i.test(photo[1])) caption ||= photo[2];
      else credit ||= photo[2];
      continue;
    }
    if (/^(?:categoria|editoria|local|cidade|autor(?:ia)?|linha fina|subtítulo|resumo|título|título seo|meta descrição|slug|tags(?: de seo)?)\s*:/i.test(line.text)) continue;
    const content = line.text.replace(/^(?:texto(?: da matéria| integral)?|corpo(?: da matéria)?)\s*:\s*/i, '');
    if (content) bodyLines.push({ ...line, text: content });
  }
  const frequencies = new Map();
  for (const line of bodyLines) {
    const size = Math.round(line.height);
    frequencies.set(size, (frequencies.get(size) || 0) + 1);
  }
  const size = [...frequencies].sort((a, b) => b[1] - a[1])[0]?.[0] || 12;
  const body = prose(bodyLines, size);
  const city = [cityLabel, byline[1], banner.slice(1).join(' ')].find((value) =>
    /^planaltina(?: de)? go(?:ias)?$/.test(normalize(value))) ? 'Planaltina-GO' : cityLabel || byline[1] || banner[1] || '';
  const exactLocal = /\bplanaltina\s*(?:(?:[-–—,]|\()\s*(?:go(?:iás)?\b)|de goiás\b)/i;
  const localEvidence = exactLocal.test(title + ' ' + body.slice(0, 500));
  const meta = notes.length ? notes : editorial;
  const category = categoryFor(labeled(editorial, /^(?:categoria|editoria)\s*:\s*/i) || (banner.length > 1 ? banner[0] : ''), title, body);
  return {
    article: {
      title, deck, body, category,
      city: city || (localEvidence ? 'Planaltina-GO' : ''),
      author: labeled(editorial, /^autor(?:ia)?\s*:\s*/i) || (byline[0] || '').replace(/^por\s+/i, ''),
      slug: slugify(labeled(meta, /^slug\s*:\s*/i) || title),
      seoTitle: labeled(meta, /^título seo\s*:\s*/i, { wrapped: true }),
      description: labeled(meta, /^meta(?:[- ])descrição\s*:\s*/i, { wrapped: true }),
      tags: labeled(meta, /^tags(?: de seo)?\s*:\s*/i, { wrapped: true }),
      sources: sourcesFrom(notes, annotated)
    },
    caption, credit,
    canPublish: Boolean(title && body.length >= 45 && (titleLines.length || labeled(editorial, /^título\s*:\s*/i)))
  };
}

function imageObject(page, id) {
  const pool = id.startsWith('g_') ? page.commonObjs : page.objs;
  return new Promise((resolve) => pool.get(id, resolve));
}

async function jpeg(image) {
  const { width, height } = image;
  if (!width || !height || width < 180 || height < 110 || width * height > 12_000_000) return '';
  const output = document.createElement('canvas');
  const scale = Math.min(1, 1440 / width, 1050 / height);
  output.width = Math.round(width * scale);
  output.height = Math.round(height * scale);
  const target = output.getContext('2d');
  target.fillStyle = 'white';
  target.fillRect(0, 0, output.width, output.height);
  if (image.bitmap) target.drawImage(image.bitmap, 0, 0, output.width, output.height);
  else {
    if (!image.data || ![2, 3].includes(image.kind)) return '';
    const source = document.createElement('canvas');
    source.width = width;
    source.height = height;
    const ctx = source.getContext('2d');
    const colors = ctx.createImageData(width, height);
    const channels = image.kind === 2 ? 3 : 4;
    for (let from = 0, to = 0; to < colors.data.length; from += channels, to += 4) {
      colors.data[to] = image.data[from];
      colors.data[to + 1] = image.data[from + 1];
      colors.data[to + 2] = image.data[from + 2];
      colors.data[to + 3] = channels === 4 ? image.data[from + 3] : 255;
    }
    ctx.putImageData(colors, 0, 0);
    target.drawImage(source, 0, 0, output.width, output.height);
  }
  for (const quality of [0.86, 0.72, 0.58, 0.42]) {
    const url = output.toDataURL('image/jpeg', quality);
    if (url.length <= 550_000) return url;
  }
  return '';
}

export async function compressNewsPhoto(file) {
  const bitmap = await createImageBitmap(file);
  try {
    const data = await jpeg({ width: bitmap.width, height: bitmap.height, bitmap });
    if (!data) throw new Error('Use uma foto entre 180 × 110 px e 12 megapixels.');
    return data;
  } finally {
    bitmap.close();
  }
}

export async function importNewsPdf(file) {
  if (!file.size || file.size > 30_000_000) throw new Error('Envie um PDF de até 30 MB.');
  const { getDocument, GlobalWorkerOptions, OPS } = await import('/assets/pdf/pdf.min.mjs');
  GlobalWorkerOptions.workerSrc = '/assets/pdf/pdf.worker.min.mjs';
  const loading = getDocument({
    data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, stopAtErrors: true,
    maxImageSize: 12_000_000, standardFontDataUrl: '/assets/pdf/standard_fonts/',
    cMapUrl: '/assets/pdf/cmaps/', cMapPacked: true, wasmUrl: '/assets/pdf/wasm/'
  });
  try {
    const pdf = await loading.promise;
    if (pdf.numPages > 35) throw new Error('Envie um PDF de até 35 páginas.');
    const lines = [];
    const pages = [];
    const links = [];
    let editorialCount = 0;
    let insideNotes = false;
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 1 });
      const items = await page.getTextContent();
      const pageLines = pdfLines(items.items, viewport.height, i);
      const startsNotes = pageLines.findIndex((line) => /^(?:notas? editoriais\b|nao publicar\b|metadados para o portal\b|bloco editorial\b)/.test(normalize(line.text)));
      if (!insideNotes && startsNotes !== 0) pages.push({ page, cutoff: startsNotes < 0 ? 0 : pageLines[startsNotes].y });
      if (startsNotes >= 0) insideNotes = true;
      if (insideNotes) {
        const annotations = await page.getAnnotations();
        links.push(...annotations.filter((annotation) => annotation.url && (startsNotes <= 0 ||
          (annotation.rect?.[3] ?? Infinity) <= pageLines[startsNotes].y)).map((annotation) => annotation.url));
      } else editorialCount += pageLines.length;
      lines.push(...pageLines);
    }
    if (!lines.length) throw new Error('O PDF não tem texto selecionável. Use o PDF editorial original ou preencha a matéria manualmente.');
    const { article, caption, credit, canPublish } = parseEditorial(lines, links);
    const photos = new Set();
    let imageReview = false;
    for (const { page, cutoff } of pages) {
      if (photos.size >= 5) break;
      const operators = await page.getOperatorList();
      const stack = [];
      let scaleY = 1;
      let offsetY = 0;
      let straightforward = true;
      for (let j = 0; j < operators.fnArray.length && photos.size < 5; j++) {
        const operator = operators.fnArray[j];
        const args = operators.argsArray[j];
        if (operator === OPS.save) stack.push([scaleY, offsetY, straightforward]);
        if (operator === OPS.restore && stack.length) [scaleY, offsetY, straightforward] = stack.pop();
        if (operator === OPS.transform) {
          straightforward &&= args[1] === 0 && args[2] === 0;
          offsetY += scaleY * args[5];
          scaleY *= args[3];
        }
        if (operator !== OPS.paintImageXObject && operator !== OPS.paintInlineImageXObject) continue;
        if (cutoff && (!straightforward || Math.min(offsetY, offsetY + scaleY) <= cutoff)) continue;
        const image = operator === OPS.paintImageXObject ? await imageObject(page, args[0]) : args[0];
        if (!image || image.width < 180 || image.height < 110) continue;
        const data = await jpeg(image);
        if (data) photos.add(data);
        else imageReview = true;
      }
    }
    article.images = [...photos].map((data, index) => ({
      data, caption: index === 0 ? caption : '', credit: index === 0 ? credit : '', alt: ''
    }));
    return { article, canPublish: canPublish && !imageReview && (editorialCount > 0 || pages.length > 0) };
  } finally {
    await loading.destroy();
  }
}
