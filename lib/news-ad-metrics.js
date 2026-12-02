import { adIsOnAir } from '../assets/news-ad-schedule.js';
import { newsAdKey, listNewsAds } from './news-ads.js';
import { dayKey, lastDays, pipeline, redis } from './redis.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const metricKey = (id) => 'news:advertising:metrics:' + id;
const count = `
if redis.call('HEXISTS', KEYS[1], ARGV[1]) == 0 then return 0 end
if not redis.call('SET', KEYS[2], '1', 'NX', 'EX', 86400) then return 0 end
redis.call('HINCRBY', KEYS[3], ARGV[2], 1)
return 1
`;

export async function countAdEvent({ campaign, event, exposure } = {}, now = new Date()) {
  if (typeof campaign !== 'string' || !uuid.test(campaign) || typeof exposure !== 'string' || !uuid.test(exposure) ||
      !['impressions', 'clicks'].includes(event)) return false;
  const item = await redis('HGET', newsAdKey, campaign);
  if (!item) return false;
  const ad = JSON.parse(item);
  if (!adIsOnAir(ad, now) || (event === 'clicks' && !ad.link)) return false;
  return !!(await redis('EVAL', count, 3, newsAdKey, 'news:advertising:exposure:' + campaign + ':' + exposure + ':' + event,
    metricKey(campaign), campaign, dayKey(now) + ':' + event));
}

export async function adPerformance(days) {
  const period = lastDays([7, 30, 90].includes(days) ? days : 30);
  const campaigns = await listNewsAds();
  const fields = period.flatMap((date) => [date + ':impressions', date + ':clicks']);
  const reports = [];
  for (let index = 0; index < campaigns.length; index += 40) {
    const group = campaigns.slice(index, index + 40);
    const results = await pipeline(group.map(({ id }) => ['HMGET', metricKey(id), ...fields]));
    group.forEach(({ id }, offset) => {
      const values = results[offset] || [];
      const daily = period.map((date, day) => ({
        date, impressions: Number(values[day * 2]) || 0, clicks: Number(values[day * 2 + 1]) || 0
      }));
      const impressions = daily.reduce((sum, item) => sum + item.impressions, 0);
      const clicks = daily.reduce((sum, item) => sum + item.clicks, 0);
      reports.push({ id, impressions, clicks, daily });
    });
  }
  return { start: period[0], end: period.at(-1), reports };
}
