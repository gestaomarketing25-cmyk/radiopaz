import { dayKey, redis } from './redis.js';

const minuteMs = 60_000;
const dayMs = 86_400_000;
const firstKey = 'traffic:first';
const dailyKey = 'traffic:daily';
const surfaces = ['radio', 'news'];
const minuteKey = (time) => 'traffic:minute:' + new Date(time).toISOString().slice(0, 10);
const windows = new Set([7, 28, 90, 365]);
const recordScript = `
redis.call('HINCRBY', KEYS[1], ARGV[1], 1)
redis.call('HINCRBY', KEYS[2], ARGV[2], 1)
redis.call('EXPIRE', KEYS[2], 345600)
redis.call('SET', KEYS[3], ARGV[3], 'NX')
`;

export async function recordPageView(surface, now = new Date()) {
  if (!surfaces.includes(surface)) return;
  const time = now.getTime();
  await redis('EVAL', recordScript, 3, dailyKey, minuteKey(time), firstKey,
    dayKey(now) + ':' + surface, Math.floor(time / minuteMs) + ':' + surface, time);
}

export async function siteTraffic(period, now = new Date()) {
  const hourly = period === '24h';
  const days = windows.has(Number(period)) ? Number(period) : 7;
  const minute = Math.floor(now.getTime() / minuteMs);
  const start = minute - 1439;
  const dates = hourly ? [] : Array.from({ length: days }, (_, i) =>
    dayKey(new Date(now.getTime() - (days - i - 1) * dayMs)));
  const minuteKeys = [...new Set([minuteKey(start * minuteMs), minuteKey(now.getTime())])];
  const [first, ...rows] = await Promise.all([redis('GET', firstKey), ...(hourly
    ? minuteKeys.map((key) => redis('HGETALL', key))
    : [redis('HMGET', dailyKey, ...dates.flatMap((date) => surfaces.map((surface) => date + ':' + surface)))])]);
  let buckets;
  if (hourly) {
    buckets = Array.from({ length: 24 }, (_, i) => ({
      date: new Date((start + i * 60) * minuteMs).toISOString(), radio: 0, news: 0
    }));
    for (const row of rows) {
      for (let i = 0; i < (row || []).length; i += 2) {
        const [time, surface] = row[i].split(':');
        const offset = Number(time) - start;
        if (offset >= 0 && offset < 1440 && surfaces.includes(surface)) {
          buckets[Math.floor(offset / 60)][surface] += Number(row[i + 1]) || 0;
        }
      }
    }
  } else {
    const [values] = rows;
    buckets = dates.map((date, i) => ({
      date, radio: Number(values?.[i * 2]) || 0, news: Number(values?.[i * 2 + 1]) || 0
    }));
  }
  const totals = buckets.reduce((sum, bucket) => ({
    radio: sum.radio + bucket.radio, news: sum.news + bucket.news
  }), { radio: 0, news: 0 });
  return { firstAt: Number(first) || null, hourly, totals, buckets };
}
