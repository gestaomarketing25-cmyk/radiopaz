export const ZENO_REPORTS = 'analytics:zeno:reports';

const metrics = ['sessions', 'uniqueIPs', 'averageMinutes', 'listeningHours', 'adImpressions'];
const sections = ['devices', 'sources', 'regions', 'timeline', 'hours', 'podcasts', 'calls'];

function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

export function zenoPeriodKey(start, end) {
  return validDate(start) && validDate(end) && start <= end ? start + '/' + end : null;
}

export function parseZenoReport(input) {
  if (!input || !zenoPeriodKey(input.start, input.end)) {
    throw new Error('Informe as datas válidas de início e fim do relatório.');
  }
  const totals = {};
  for (const key of metrics) {
    const value = input.totals?.[key];
    if (value == null) continue;
    if (!Number.isFinite(value) || value < 0) throw new Error('As métricas precisam ser números positivos ou zero.');
    totals[key] = value;
  }

  const tables = {};
  let size = 0;
  for (const key of sections) {
    const rows = input.tables?.[key];
    if (rows == null) continue;
    if (!Array.isArray(rows) || rows.length < 2 || rows.length > 10001 ||
        !Array.isArray(rows[0]) || rows[0].length < 2 || rows[0].length > 25) {
      throw new Error('Cada tabela deve conter um cabeçalho e pelo menos uma linha de dados.');
    }
    const width = rows[0].length;
    if (rows.some(row => !Array.isArray(row) || row.length !== width ||
      row.some(cell => typeof cell !== 'string' || cell.length > 300))) {
      throw new Error('Confira se as linhas têm a mesma quantidade de colunas do cabeçalho.');
    }
    size += Buffer.byteLength(JSON.stringify(rows));
    if (size > 700_000) throw new Error('O relatório é muito grande. Importe um período menor.');
    tables[key] = rows;
  }
  if (!Object.keys(totals).length && !Object.keys(tables).length) {
    throw new Error('Informe pelo menos uma métrica ou tabela do Zeno.');
  }
  return { start: input.start, end: input.end, totals, tables, updatedAt: new Date().toISOString() };
}
