import { adIsOnAir } from './news-ad-schedule.js';

const slots = [...document.querySelectorAll('[data-ad-position]')]
  .sort((a, b) => Number(a.dataset.adPosition) - Number(b.dataset.adPosition))
  .map((element) => ({ element, visual: element.querySelector('.news-ad-visual'), current: null }));

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const rotationMs = 7_000;
const topCampaignKey = 'radio-paz:last-news-top-ad';
let campaigns = [];
let clockOffset = Date.now() - performance.now();
let round = 0;
let nextRotation = 0;
let fetching = false;
let requested = '';
let lastDraw = '';
let revision = 0;

function recordAd(event, display) {
  const exposure = event === 'clicks' ? globalThis.crypto?.randomUUID?.() : display?.exposure;
  if (!exposure) return;
  fetch('/api/news?mode=ad-event', {
    method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ campaign: display.campaign.id, exposure, event })
  }).catch(() => {});
}

function measureExposure(slot) {
  clearTimeout(slot.timer);
  slot.timer = null;
  const display = slot.current;
  if (!display || display.counted || !slot.inView || document.visibilityState !== 'visible' ||
      slot.visual.classList.contains('is-fading')) return;
  slot.timer = setTimeout(() => {
    if (slot.current !== display || !slot.inView || document.visibilityState !== 'visible' ||
        slot.visual.classList.contains('is-fading')) return;
    display.counted = true;
    recordAd('impressions', display);
  }, 1000);
}

const observer = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
  for (const entry of entries) {
    const slot = slots.find(({ visual }) => visual === entry.target);
    slot.inView = entry.isIntersecting && entry.intersectionRatio >= 0.5;
    measureExposure(slot);
  }
}, { threshold: [0, 0.5] }) : null;

const currentTime = () => new Date(clockOffset + performance.now());
const activeCampaigns = () => campaigns.filter((campaign) => adIsOnAir(campaign, currentTime()));

function shuffle(items) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const selected = Math.floor(Math.random() * (index + 1));
    [result[index], result[selected]] = [result[selected], result[index]];
  }
  return result;
}

function planRotation(active) {
  const plan = Array(slots.length).fill(null);
  const groups = new Map();
  const used = new Set();
  for (const slot of slots) {
    const format = slot.element.dataset.adFormat;
    if (!groups.has(format)) groups.set(format, []);
    groups.get(format).push(slot);
  }

  for (const [format, positions] of groups) {
    const byArt = new Map(active.filter(({ art }) => art[format] && !used.has(art[format]))
      .map((campaign) => [campaign.art[format], campaign]));
    const candidates = shuffle(byArt.values());
    if (!candidates.length) continue;

    // A single artwork can reach both positions of the same format over
    // successive rounds without being shown twice at once.
    const first = candidates.length < positions.length ? round % positions.length : 0;
    for (let i = 0; i < positions.length && candidates.length; i++) {
      const slot = positions[(first + i) % positions.length];
      let previousTop;
      if (format === 'large' && !slot.current) {
        try { previousTop = localStorage.getItem(topCampaignKey); } catch {}
      }
      const alternate = candidates.findIndex((campaign) => campaign.id !== previousTop
        && campaign.art[format] !== slot.current?.src);
      const [campaign] = candidates.splice(Math.max(0, alternate), 1);
      const src = campaign.art[format];
      used.add(src);
      plan[slots.indexOf(slot)] = { campaign, src, key: JSON.stringify([campaign.id, src, campaign.name, campaign.link]) };
    }
  }
  return plan;
}

async function prepareCreative({ campaign, src }) {
  const img = new Image();
  img.alt = campaign.name;
  img.decoding = 'async';
  img.src = src;
  let timer;
  try {
    await Promise.race([
      img.decode(),
      new Promise((_, reject) => { timer = setTimeout(reject, 3000); })
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }

  if (!campaign.link) return img;
  const link = document.createElement('a');
  link.href = campaign.link;
  link.target = '_blank';
  link.rel = 'sponsored noopener';
  link.append(img);
  return link;
}

function clearSlot(slot) {
  slot.element.hidden = true;
  slot.visual.replaceChildren();
  slot.visual.classList.remove('is-fading');
  slot.current = null;
  slot.inView = false;
  clearTimeout(slot.timer);
  observer?.unobserve(slot.visual);
}

async function showPlan(plan, version) {
  const changes = slots.map((slot, index) => ({ slot, next: plan[index] }))
    .filter(({ slot, next }) => slot.current?.key !== next?.key);
  if (!changes.length) return;
  const creatives = await Promise.all(changes.map(({ next }) => next && prepareCreative(next)));
  if (version !== revision) return;

  const canFade = !reducedMotion.matches;
  const hasOutgoing = changes.some(({ slot }) => slot.current);
  if (canFade && hasOutgoing) {
    changes.forEach(({ slot }) => {
      slot.visual.classList.add('is-fading');
      measureExposure(slot);
    });
    await new Promise((resolve) => setTimeout(resolve, 290));
  }
  if (version !== revision) return;

  // Clear every outgoing creative before placing the new ones, so an ad never
  // appears in its old and new positions at the same time.
  changes.forEach(({ slot }) => clearSlot(slot));
  const activeIds = new Set(activeCampaigns().map(({ id }) => id));
  changes.forEach(({ slot, next }, index) => {
    const creative = creatives[index];
    if (!creative || !activeIds.has(next.campaign.id)) return;
    slot.visual.replaceChildren(creative);
    const display = { ...next, exposure: globalThis.crypto?.randomUUID?.() };
    slot.current = display;
    if (creative instanceof HTMLAnchorElement) {
      creative.addEventListener('click', () => recordAd('clicks', display));
      creative.addEventListener('auxclick', (event) => {
        if (event.button === 1) recordAd('clicks', display);
      });
    }
    if (canFade && hasOutgoing) slot.visual.classList.add('is-fading');
    slot.element.hidden = false;
    observer?.observe(slot.visual);
    if (slot === slots[0]) {
      try { localStorage.setItem(topCampaignKey, next.campaign.id); } catch {}
    }
  });

  if (canFade && hasOutgoing) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (version === revision) changes.forEach(({ slot }) => {
        slot.visual.classList.remove('is-fading');
        measureExposure(slot);
      });
    }));
  }
}

function render() {
  const active = activeCampaigns();
  if (!active.length) {
    round = 0;
    nextRotation = 0;
  } else if (!nextRotation) {
    nextRotation = performance.now() + rotationMs;
  } else if (performance.now() >= nextRotation) {
    const interacting = slots.some(({ element }) => element.contains(document.activeElement));
    if (document.visibilityState === 'visible' && !interacting) round += 1;
    nextRotation = performance.now() + rotationMs;
  }

  const activeIds = new Set(active.map(({ id }) => id));
  slots.forEach((slot) => {
    if (slot.current && !activeIds.has(slot.current.campaign.id)) clearSlot(slot);
  });

  const draw = JSON.stringify([round, active.map(({ id, art, name, link }) => [id, art, name, link])]);
  if (draw === lastDraw) return;
  lastDraw = draw;
  const plan = planRotation(active);
  const signature = JSON.stringify(plan.map((item) => item?.key));
  if (signature === requested) return;
  requested = signature;
  slots.forEach(({ visual }) => visual.classList.remove('is-fading'));
  showPlan(plan, ++revision);
}

async function refresh() {
  if (fetching) return;
  fetching = true;
  try {
    const response = await fetch('/api/news-ads', { cache: 'no-store' });
    if (!response.ok) return;
    const data = await response.json();
    campaigns = data.campaigns;
    clockOffset = data.now + (Number(response.headers.get('age')) || 0) * 1000 - performance.now();
  } catch {
    // The local schedule still ends campaigns at the configured time.
  } finally {
    fetching = false;
    render();
  }
}

if (slots.length) {
  refresh();
  setInterval(refresh, 15_000);
  setInterval(render, 1000);
  document.addEventListener('visibilitychange', () => {
    slots.forEach(measureExposure);
    if (document.visibilityState === 'visible') refresh();
  });
}
