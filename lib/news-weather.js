import { dbReady, getJSON, redis } from './redis.js';

export const defaultWeather = { latitude: -15.45, longitude: -47.62, timezone: 'America/Sao_Paulo' };
export const defaultWeatherCity = 'Planaltina de Goiás';

const labels = [
  [/thunder/, 'Chuva e trovoadas', '⛈'],
  [/snow|sleet/, 'Neve ou chuva congelante', '❄'],
  [/heavyrain/, 'Chuva forte', '🌧'],
  [/rainshowers/, 'Pancadas de chuva', '🌦'],
  [/rain/, 'Chuva', '🌧'],
  [/fog/, 'Névoa', '🌫'],
  [/partlycloudy/, 'Parcialmente nublado', '⛅'],
  [/cloudy/, 'Nublado', '☁'],
  [/fair/, 'Poucas nuvens', '🌤'],
  [/clearsky/, 'Céu limpo', '☀']
];

function condition(symbol) {
  if (symbol === 'clearsky_night') return { label: 'Céu limpo', icon: '☾' };
  const match = labels.find(([pattern]) => pattern.test(symbol));
  return match ? { label: match[1], icon: match[2] } : { label: 'Condição indisponível', icon: '◌' };
}

export function weatherLocation(input) {
  const { latitude, longitude, timezone } = input || {};
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180 ||
      typeof timezone !== 'string' || timezone.length > 64) return null;
  try { new Intl.DateTimeFormat('pt-BR', { timeZone: timezone }); } catch { return null; }
  return { latitude: Math.round(latitude * 100) / 100, longitude: Math.round(longitude * 100) / 100, timezone };
}

export function readWeatherSeries(payload) {
  const properties = payload?.properties;
  if (!Array.isArray(properties?.timeseries)) return null;
  const rows = properties.timeseries.flatMap(({ time, data }) => {
    const instant = data?.instant?.details;
    const spot = Date.parse(time);
    if (!Number.isFinite(spot) || !Number.isFinite(instant?.air_temperature)) return [];
    const symbol = data.next_1_hours?.summary?.symbol_code || data.next_6_hours?.summary?.symbol_code;
    return [{ time: spot, temp: instant.air_temperature, symbol: typeof symbol === 'string' ? symbol : '',
      wind: instant.wind_speed, humidity: instant.relative_humidity }];
  });
  return rows.length ? { rows, updated: properties.meta?.updated_at || null } : null;
}

export function summarizeWeather(series, timezone, now = Date.now()) {
  const current = series.rows.find((row) => row.time >= now - 30 * 60_000);
  if (!current || current.time - now > 3 * 3600_000) return null;
  const local = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', hourCycle: 'h23' });
  const localDate = (time) => {
    const parts = Object.fromEntries(local.formatToParts(time).map(({ type, value }) => [type, value]));
    return { day: [parts.year, parts.month, parts.day].join('-'), hour: Number(parts.hour) };
  };
  const today = localDate(now).day;
  const days = new Map();
  for (const row of series.rows) {
    const { day, hour } = localDate(row.time);
    if (day <= today) continue;
    if (!days.has(day)) days.set(day, []);
    days.get(day).push({ ...row, hour });
  }

  return {
    current: { time: current.time, temp: Math.round(current.temp), ...condition(current.symbol),
      humidity: Number.isFinite(current.humidity) ? Math.round(current.humidity) : null,
      wind: Number.isFinite(current.wind) ? Math.round(current.wind * 3.6) : null },
    days: [...days].slice(0, 5).map(([day, values]) => {
      const daylight = values.filter(({ hour, symbol }) => hour >= 6 && hour <= 18 && symbol);
      const best = daylight.find(({ symbol }) => symbol.includes('thunder')) ||
        daylight.find(({ symbol }) => symbol.includes('heavyrain')) ||
        daylight.find(({ symbol }) => symbol.includes('rain')) ||
        [...daylight].sort((first, second) => Math.abs(first.hour - 12) - Math.abs(second.hour - 12))[0] || values[0];
      const temperatures = values.map(({ temp }) => temp);
      return { day, min: Math.round(Math.min(...temperatures)), max: Math.round(Math.max(...temperatures)), ...condition(best.symbol) };
    }), updated: Number.isFinite(Date.parse(series.updated)) ? series.updated : null, timezone
  };
}

const expiry = (response, now) => Math.max(Date.parse(response.headers.get('Expires')) || 0, now + 20 * 60_000);

export async function weatherForecast(location) {
  const now = Date.now();
  const { latitude, longitude, timezone } = location;
  const key = 'news:weather:met:' + latitude.toFixed(2) + ',' + longitude.toFixed(2);
  const cached = dbReady() ? await getJSON(key).catch(() => null) : null;
  const previous = cached?.series ? summarizeWeather(cached.series, timezone, now) : null;
  if (cached?.until > now) return previous;
  if (dbReady() && !(await redis('SET', key + ':lock', '1', 'NX', 'EX', 25).catch(() => null))) return previous;
  const save = (entry) => dbReady() ? redis('SET', key, JSON.stringify(entry), 'EX', 86400).catch(() => null) : null;
  try {
    const url = new URL('https://api.met.no/weatherapi/locationforecast/2.0/compact');
    url.search = new URLSearchParams({ lat: latitude.toFixed(2), lon: longitude.toFixed(2) });
    const headers = { Accept: 'application/json', 'User-Agent': 'RadioPazPortal/1.0 https://radiopazfm981.vercel.app' };
    if (cached?.modified) headers['If-Modified-Since'] = cached.modified;
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(5500) });
    if (response.status === 304 && cached?.series) {
      await save({ ...cached, until: expiry(response, now) });
      return previous;
    }
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const series = readWeatherSeries(await response.json());
    if (!series) throw new Error('Previsão sem registros');
    await save({ series, modified: response.headers.get('Last-Modified'), until: expiry(response, now) });
    return summarizeWeather(series, timezone, now);
  } catch (error) {
    console.warn('Previsão do tempo:', error.message);
    await save({ ...cached, until: now + 5 * 60_000 });
    return previous;
  }
}
