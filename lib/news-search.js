import { categories, normalize } from '../assets/news-fields.js';
import { competitions, sportsPath, footballResultsKey } from './news-football.js';
import { horoscopePath, horoscopeSigns } from './news-horoscope.js';
import { jobPath, jobsPath, listJobs } from './news-jobs.js';
import { httpUrl, searchNewsRecords } from './news.js';

export const searchPath = '/noticias/busca';
const pageSize = 20;
const ignored = new Set(['de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas', 'sobre']);

export function searchQuery(value) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, 100) : '';
}

function section(title, url, description, keywords = '') {
  return { title, url, description, kind: 'Editoria', keywords };
}

const sections = [
  section('Notícias de Planaltina, Goiás', '/noticias/planaltina', 'Notícias da cidade e da região.', 'go planaltina de goias'),
  section('Vagas de emprego', jobsPath, 'Oportunidades abertas e como enviar seu currículo.', 'trabalho carreira oportunidade candidato curriculo'),
  section('Últimas notícias', '/noticias/ultimas', 'As publicações mais recentes da Rádio Paz.'),
  section('Horóscopo do dia', horoscopePath, 'As leituras do dia para os 12 signos.', 'astrologia signos zodiaco previsao diaria'),
  section('Tabelas do futebol', sportsPath + '#football-title', 'Classificação dos campeonatos e resultados dos últimos jogos.', 'esportes futebol placar brasileirao'),
  ...Object.entries(categories).map(([id, name]) => section(name, '/noticias/editoria/' + id, 'Notícias da editoria de ' + name + '.'))
];

const signs = horoscopeSigns.map(({ id, name, period }) => ({
  title: 'Horóscopo de ' + name, url: horoscopePath + '#' + id,
  description: period + ' · Amor, trabalho, dinheiro e bem-estar.',
  kind: 'Horóscopo', keywords: 'signo zodiaco astrologia previsao diaria'
}));

const football = competitions.map(({ id, name }) => ({
  title: name, url: sportsPath + '?competicao=' + id + '#football-title',
  description: 'Tabela e fase atual em Esportes.',
  kind: 'Futebol', keywords: 'futebol esportes campeonato classificacao resultados jogos ' +
    ({ paulistao: 'paulista sao paulo', carioca: 'rio de janeiro', mineiro: 'minas gerais', 'copa-do-brasil': 'mata mata' }[id] || '')
}));

function matches(candidate, query, terms) {
  const title = normalize(candidate.title);
  const label = normalize(candidate.kind);
  const body = normalize([candidate.description, candidate.keywords].join(' '));
  const contains = (field, word) => word.length <= 2 ? field.split(' ').includes(word) : field.includes(word);
  if (!terms.every((word) => contains(title, word) || contains(label, word) || contains(body, word))) return 0;
  return (title === query ? 30 : title.includes(query) ? 16 : 0) +
    terms.reduce((score, word) => score + (contains(title, word) ? 5 : contains(label, word) ? 2 : 1), 0);
}

export async function searchPortal(rawQuery, page, available) {
  const query = normalize(rawQuery);
  const terms = query.split(' ').filter((word) => word && !ignored.has(word));
  if (!terms.length) return { items: [], total: 0, page: 1, lastPage: 1 };
  const [records, jobs] = available ? await Promise.all([
    searchNewsRecords(competitions.filter(({ fixtures }) => fixtures).map(({ id }) => footballResultsKey(id))),
    listJobs().catch(() => [])
  ]) : [{ articles: [], headlines: [], clubs: [] }, []];
  const openings = jobs.map((job) => ({
    title: job.title, url: jobPath(job), kind: 'Vaga de emprego',
    description: job.company + ' · ' + job.city, keywords: job.description + ' ' + job.requirements
  }));
  const publications = records.articles.filter((item) => item.published).map((item) => ({
    title: item.title, url: '/noticias/' + item.slug, description: item.deck || item.description,
    kind: 'Notícia', keywords: [item.description, item.city, categories[item.category], ...(item.tags || [])].join(' '),
    date: item.publishedAt
  }));
  const headlines = [...new Map(records.headlines.map((item) => [item.url, item])).values()].flatMap((item) => {
    const url = httpUrl(item.url);
    return url ? [{ title: item.title, url, kind: 'Outros veículos', description: item.source,
      keywords: 'noticias manchetes' }] : [];
  });
  const teams = competitions.filter(({ fixtures }) => fixtures).flatMap(({ id, name }, index) =>
    (records.clubs[index] || []).map((club) => ({
      title: club.name, url: sportsPath + '?' + new URLSearchParams({ competicao: id, time: club.id }) + '#football-results-title',
      kind: 'Futebol', description: 'Últimos jogos · ' + name,
      keywords: name + ' futebol esportes resultados partidas jogos time clube'
    }))
  );

  const ranked = [...sections, ...signs, ...football, ...teams, ...publications, ...headlines, ...openings]
    .map((item) => ({ item, score: matches(item, query, terms) }))
    .filter(({ score }) => score)
    .sort((first, second) => second.score - first.score ||
      (second.item.date || '').localeCompare(first.item.date || ''));
  const lastPage = Math.max(1, Math.ceil(ranked.length / pageSize));
  const selected = Math.min(page, lastPage);
  return { items: ranked.slice((selected - 1) * pageSize, selected * pageSize).map(({ item }) => item),
    total: ranked.length, page: selected, lastPage };
}
