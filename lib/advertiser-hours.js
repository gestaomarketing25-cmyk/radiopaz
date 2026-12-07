import { clip, dayKey, pipeline, redis } from './redis.js';

const firstKey = 'st:banner-hourly:first';
const hourlyKey = (date) => 'st:banner-hourly:' + date;
const ttl = 400 * 86400;
const hourFormat = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit', hourCycle: 'h23', timeZone: 'America/Sao_Paulo'
});
const increment = `
redis.call('HINCRBY', KEYS[1], ARGV[1], 1)
redis.call('EXPIRE', KEYS[1], ARGV[4])
redis.call('SET', KEYS[3], ARGV[3], 'NX')
if ARGV[2] ~= '' then
  redis.call('HINCRBY', KEYS[2], ARGV[2], 1)
  redis.call('EXPIRE', KEYS[2], ARGV[4])
end
return 1
`;

export function recordBannerMetric({ id, type, device, program }, now) {
  const date = dayKey(now);
  const metric = ['b', id, type, device].join(':');
  const hourField = type === 'click'
    ? JSON.stringify([id, Number(hourFormat.format(now)), clip(program, 120).trim(), device])
    : '';
  return redis('EVAL', increment, 3, 'st:' + date, hourlyKey(date), firstKey, metric, hourField, date, ttl);
}

export async function advertiserHours(dates) {
  const first = await redis('GET', firstKey);
  const covered = first ? dates.filter((date) => date >= first) : [];
  const merged = new Map();
  for (let i = 0; i < covered.length; i += 30) {
    const rows = await pipeline(covered.slice(i, i + 30).map((date) => ['HGETALL', hourlyKey(date)]));
    for (const row of rows) {
      for (let field = 0; field < (row || []).length; field += 2) {
        const key = row[field];
        merged.set(key, (merged.get(key) || 0) + Number(row[field + 1]));
      }
    }
  }
  const clicks = [...merged].map(([key, count]) => {
    const [id, hour, program, device] = JSON.parse(key);
    return { id, hour, program, device, count };
  });
  return { first, days: covered.length, clicks };
}

export const advertiserHourKeys = (dates) => [firstKey, ...dates.map(hourlyKey)];
