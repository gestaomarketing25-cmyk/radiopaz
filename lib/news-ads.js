import { randomUUID } from 'node:crypto';
import { redis } from './redis.js';
import { httpUrl } from './news.js';
import { adIsOnAir } from '../assets/news-ad-schedule.js';

export const newsAdKey = 'news:advertising:campaigns';
const uuid = /^[a-f0-9-]{36}$/;
const image = /^\/api\/img\?id=([\w-]{12})$/;
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const dateRegexp = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (date) => dateRegexp.test(date) && Number.isFinite(Date.parse(date))
  && new Date(date).toISOString().slice(0, 10) === date;
const trimmed = (value) => typeof value === 'string' ? value.trim() : '';

export async function listNewsAds() {
  return ((await redis('HVALS', newsAdKey)) || []).map((value) => JSON.parse(value))
    .sort((a, b) => a.id.localeCompare(b.id));
}

export async function activeNewsAds(now = new Date()) {
  return (await listNewsAds()).filter((item) => adIsOnAir(item, now)).map(
    ({ id, name, link, art, startDate, endDate, fromTime, untilTime }) =>
      ({ id, name, link, art, startDate, endDate, fromTime, untilTime, enabled: true })
  );
}

const saveCampaign = `
local current = redis.call('HGET', KEYS[1], ARGV[1])
if ARGV[2] == '' then
  if current then return 0 end
elseif not current or cjson.decode(current).revision ~= ARGV[2] then
  return 0
end
redis.call('HSET', KEYS[1], ARGV[1], ARGV[3])
return 1
`;

export class NewsAdError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export async function putNewsAd(data) {
  const id = trimmed(data.id);
  const revision = trimmed(data.revision);
  if ((id || revision) && (!uuid.test(id) || !uuid.test(revision))) throw new NewsAdError('Campanha inválida.');
  const name = trimmed(data.name);
  const rawLink = trimmed(data.link);
  const link = rawLink ? httpUrl(rawLink) : '';
  if (!name || name.length > 120) throw new NewsAdError('Informe um nome de até 120 caracteres.');
  if (rawLink && (!link || link.length > 1500)) throw new NewsAdError('Informe um link válido iniciado por https:// ou http://.');
  const startDate = trimmed(data.startDate);
  const endDate = trimmed(data.endDate);
  if ((startDate && !validDate(startDate)) || (endDate && !validDate(endDate)) || (startDate && endDate && startDate > endDate)) {
    throw new NewsAdError('Confira as datas de início e término.');
  }
  const fromTime = trimmed(data.fromTime);
  const untilTime = trimmed(data.untilTime);
  if ((fromTime || untilTime) && (!clock.test(fromTime) || !clock.test(untilTime) || fromTime === untilTime)) {
    throw new NewsAdError('Informe dois horários diferentes ou deixe ambos em branco para exibir o dia todo.');
  }
  const art = Object.fromEntries(['large', 'strip', 'side'].map((format) => [format, trimmed(data.art?.[format])]));
  const images = Object.values(art).filter(Boolean);
  if (!images.length || images.some((url) => !image.test(url))) throw new NewsAdError('Envie pelo menos uma arte para a campanha.');
  const exists = await Promise.all([...new Set(images)].map((url) => redis('EXISTS', 'img:' + url.match(image)[1])));
  if (exists.some((value) => Number(value) !== 1)) throw new NewsAdError('Uma das artes está indisponível. Envie a imagem novamente.');
  const campaign = {
    id: id || randomUUID(), revision: randomUUID(), name, link, startDate, endDate, fromTime, untilTime,
    art, enabled: data.enabled === true
  };
  if (!(await redis('EVAL', saveCampaign, 1, newsAdKey, campaign.id, revision, JSON.stringify(campaign)))) {
    throw new NewsAdError('A campanha foi alterada em outra sessão. Reabra a versão atual antes de salvar.', 409);
  }
  return campaign;
}
