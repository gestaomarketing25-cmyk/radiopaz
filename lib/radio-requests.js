import { createHash } from 'node:crypto';
import { redis, lastDays, dayKey } from './redis.js';

export const requestId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const types = new Set(['musica', 'alo']);
const hash = 'radio:requests:items';
const index = 'radio:requests:index:';
const audioKey = (id) => 'radio:requests:audio:' + id;
const transcriptKey = (id) => 'radio:requests:transcript:' + id;
const rank = (day) => 'radio:requests:songs:' + day;
const meta = 'radio:requests:song-meta';
const digest = (value) => createHash('sha256').update(value).digest('hex');
const text = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const normalize = (value) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const parse = (raw) => raw ? JSON.parse(raw) : null;

function youtubeVideo(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) return '';
    let id;
    if (url.hostname === 'youtu.be') id = url.pathname.slice(1);
    if (['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com'].includes(url.hostname)) {
      id = url.pathname === '/watch' ? url.searchParams.get('v') : url.pathname.match(/^\/(?:shorts|live)\/([\w-]+)$/)?.[1];
    }
    if (/^[\w-]{11}$/.test(id || '')) return 'https://www.youtube.com/watch?v=' + id;
  } catch {}
  return '';
}

function validAudio(value) {
  const match = typeof value === 'string' && value.length <= 1_800_000 &&
    value.match(/^data:(audio\/(?:webm|ogg|mp4|mpeg|wav));base64,([A-Za-z0-9+/]+=*)$/);
  if (!match) return false;
  const bytes = Buffer.from(match[2].slice(0, 20), 'base64');
  const signature = {
    'audio/webm': bytes.subarray(0, 4).toString('hex') === '1a45dfa3',
    'audio/ogg': bytes.toString('ascii', 0, 4) === 'OggS',
    'audio/mp4': bytes.toString('ascii', 4, 8) === 'ftyp',
    'audio/mpeg': bytes.toString('ascii', 0, 3) === 'ID3' || bytes[0] === 255 && (bytes[1] & 224) === 224,
    'audio/wav': bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WAVE'
  };
  return signature[match[1]];
}

export function prepareRequest(body, now = new Date()) {
  const { id, type } = body || {};
  const name = text(body?.name, 80);
  if (typeof id !== 'string' || !requestId.test(id) || !types.has(type) || !name) return { error: 'Informe seu nome e o tipo de participação.' };
  const message = text(body.message, 700);
  const title = type === 'musica' ? text(body.title, 120) : '';
  const artist = type === 'musica' ? text(body.artist, 100) : '';
  const audio = body.audio || '';
  if (audio && !validAudio(audio)) return { error: 'Grave novamente. O áudio deve ter até 40 segundos e 1,3 MB.' };
  if (type === 'musica' && !normalize(title)) return { error: 'Informe o nome da música.' };
  if (type === 'alo' && !message && !audio) return { error: 'Escreva ou grave seu alô.' };
  const shared = type === 'musica' ? text(body.youtube, 400) : '';
  const video = shared ? youtubeVideo(shared) : '';
  if (shared && !video) return { error: 'Informe um link válido de vídeo do YouTube ou deixe o campo em branco.' };
  const youtube = title ? 'https://www.youtube.com/results?search_query=' + encodeURIComponent([title, artist].filter(Boolean).join(' ')) : '';
  return {
    item: { id, type, name, message, title, artist, video, youtube, hasAudio: !!audio, at: now.toISOString() },
    song: title ? digest(normalize(title) + '|' + normalize(artist)) : '', audio
  };
}

const save = `
if redis.call('HEXISTS', KEYS[1], ARGV[1]) == 1 then return 1 end
local sent = redis.call('INCR', KEYS[2])
if sent == 1 then redis.call('EXPIRE', KEYS[2], 3600) end
if sent > 8 then return 0 end
redis.call('HSET', KEYS[1], ARGV[1], ARGV[2])
redis.call('ZADD', KEYS[3], ARGV[3], ARGV[1])
redis.call('ZADD', KEYS[4], ARGV[3], ARGV[1])
if ARGV[4] ~= '' then redis.call('SET', KEYS[5], ARGV[4]) end
if ARGV[5] ~= '' then
  redis.call('ZINCRBY', KEYS[6], 1, ARGV[5])
  redis.call('EXPIRE', KEYS[6], 691200)
  redis.call('HSET', KEYS[7], ARGV[5], ARGV[6])
end
return 1
`;

export async function saveRequest(prepared, client) {
  const { item, song, audio } = prepared;
  return redis('EVAL', save, 7, hash, 'radio:requests:limit:' + digest(client), index + 'all', index + item.type,
    audioKey(item.id), rank(dayKey(new Date(item.at))), meta, item.id, JSON.stringify(item), new Date(item.at).getTime(),
    audio, song, JSON.stringify({ title: item.title, artist: item.artist }));
}

export async function requestedSongs() {
  const keys = lastDays(7).map(rank);
  const result = await redis('ZUNION', keys.length, ...keys, 'WITHSCORES') || [];
  const ordered = Array.isArray(result[0]) ? result : result.flatMap((v, i) => i % 2 ? [] : [[v, result[i + 1]]]);
  const top = ordered.slice(-5).reverse();
  if (!top.length) return [];
  const details = await redis('HMGET', meta, ...top.map(([id]) => id));
  return top.flatMap(([, n], i) => {
    const song = parse(details[i]);
    return song ? [{ ...song, n: Number(n) }] : [];
  });
}

export async function listRequests(type, page) {
  const start = (page - 1) * 15;
  const ids = await redis('ZREVRANGE', index + (types.has(type) ? type : 'all'), start, start + 15) || [];
  const items = ids.length ? (await redis('HMGET', hash, ...ids.slice(0, 15))).map(parse).filter(Boolean) : [];
  return { items, hasMore: ids.length > 15 };
}

export async function getRequestAudio(id) {
  return typeof id === 'string' && requestId.test(id)
    ? { audio: await redis('GET', audioKey(id)), transcript: await redis('GET', transcriptKey(id)) } : { audio: null };
}

export async function storeTranscript(id, value) {
  const transcript = text(value, 8000);
  if (typeof id !== 'string' || !requestId.test(id) || !transcript || !(await redis('EXISTS', audioKey(id)))) return false;
  await redis('SET', transcriptKey(id), transcript);
  return true;
}
