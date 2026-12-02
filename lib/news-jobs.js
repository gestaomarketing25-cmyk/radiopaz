import { randomUUID } from 'node:crypto';
import { dayKey, redis } from './redis.js';
import { httpUrl, validSlug } from './news.js';
import { slugify } from '../assets/news-fields.js';
import { applicationMethods, jobModes, jobTypes } from '../assets/news-job-fields.js';

export const jobsPath = '/noticias/vagas';
export const jobPath = ({ slug }) => jobsPath + '/' + slug;
const key = 'news:jobs';
const image = /^\/api\/img\?id=([\w-]{12})$/;
const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const date = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;

export class NewsJobError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function jobStatus(job, today = dayKey()) {
  if (!job.published) return 'Rascunho';
  if (job.deadline < today) return 'Encerrada';
  if (job.startDate && job.startDate > today) return 'Agendada';
  return 'Aberta';
}

function application(method, contact) {
  if (method === 'email' && /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(contact)) {
    return 'mailto:' + encodeURIComponent(contact).replace('%40', '@');
  }
  if (method === 'whatsapp' && /^[+\d ().-]+$/.test(contact)) {
    const digits = contact.replace(/\D/g, '');
    if (contact.startsWith('+') && /^[1-9]\d{9,14}$/.test(digits)) return 'https://wa.me/' + digits;
    if (/^\d{10,11}$/.test(digits)) return 'https://wa.me/55' + digits;
    if (/^55\d{10,11}$/.test(digits)) return 'https://wa.me/' + digits;
  }
  if (method === 'site') {
    const url = httpUrl(contact);
    if (url) return url;
  }
  if (method === 'presencial' && contact) return '';
  throw new NewsJobError('Confira o endereço, link, e-mail ou telefone para receber currículos.');
}

export function validateJob(input) {
  const title = text(input.title, 120);
  const company = text(input.company, 120);
  const city = text(input.city, 120);
  const description = text(input.description, 6000);
  const type = text(input.type, 24);
  const mode = text(input.mode, 24);
  const startDate = text(input.startDate, 12);
  const deadline = text(input.deadline, 12);
  const method = text(input.method, 20);
  const contact = text(input.contact, 1800);
  const art = text(input.art, 100);
  if (!title || !company || !city || !description || !Object.hasOwn(jobTypes, type) || !Object.hasOwn(jobModes, mode)) {
    throw new NewsJobError('Preencha cargo, empresa, local, descrição, contrato e modalidade.');
  }
  if (!date(deadline) || (startDate && (!date(startDate) || startDate > deadline))) {
    throw new NewsJobError('Confira a abertura e o prazo para receber currículos.');
  }
  if (!Object.hasOwn(applicationMethods, method) || !contact) throw new NewsJobError('Informe como enviar o currículo.');
  if (art && !image.test(art)) throw new NewsJobError('Envie uma arte válida para a vaga.');
  return {
    title, company, city, description, type, mode, startDate, deadline, method, contact, art,
    applyUrl: application(method, contact), salary: text(input.salary, 100), benefits: text(input.benefits, 2500),
    schedule: text(input.schedule, 180), requirements: text(input.requirements, 3000), published: input.published === true
  };
}

const save = `
local current = redis.call('HGET', KEYS[1], ARGV[1])
if ARGV[2] == '' then
  if current then return 0 end
elseif not current or cjson.decode(current).revision ~= ARGV[2] then
  return 0
end
redis.call('HSET', KEYS[1], ARGV[1], ARGV[3])
return 1
`;

export async function saveJob(input) {
  const fields = validateJob(input);
  const slug = text(input.slug, 100);
  const revision = text(input.revision, 64);
  if ((slug || revision) && (!validSlug(slug) || !revision)) throw new NewsJobError('Vaga inválida.');
  if (fields.art && Number(await redis('EXISTS', 'img:' + fields.art.match(image)[1])) !== 1) {
    throw new NewsJobError('A arte foi removida. Envie a imagem novamente.');
  }
  const previous = slug && JSON.parse(await redis('HGET', key, slug));
  const now = new Date().toISOString();
  const job = {
    ...fields, slug: slug || (slugify(fields.title).slice(0, 85).replace(/-$/, '') || 'vaga') + '-' + randomUUID().slice(0, 8),
    revision: randomUUID(), createdAt: previous?.createdAt || now, updatedAt: now
  };
  if (!(await redis('EVAL', save, 1, key, job.slug, revision, JSON.stringify(job)))) {
    throw new NewsJobError('A vaga mudou em outra sessão. Abra a versão atual antes de salvar.', 409);
  }
  return job;
}

export async function listJobs(admin = false) {
  const today = dayKey();
  return ((await redis('HVALS', key)) || []).map((value) => JSON.parse(value))
    .filter((job) => admin || jobStatus(job, today) === 'Aberta')
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function publicJob(slug) {
  if (!validSlug(slug)) return null;
  const job = JSON.parse(await redis('HGET', key, slug));
  return job && jobStatus(job) === 'Aberta' ? job : null;
}
