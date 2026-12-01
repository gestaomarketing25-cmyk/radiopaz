import { adIsOnAir } from './news-ad-schedule.js';

const slots = [...document.querySelectorAll('[data-ad-position]')]
  .sort((a, b) => Number(a.dataset.adPosition) - Number(b.dataset.adPosition))
  .map((element) => ({ element, visual: element.querySelector('.news-ad-visual'), current: null, change: 0, pending: '' }));

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const rotationMs = 10_000;
let campaigns = [];
let clockOffset = Date.now() - performance.now();
let offset = Math.floor(Math.random() * 1_000_000);
let nextRotation = 0;
let fetching = false;

function put(slot, campaign) {
  const format = slot.element.dataset.adFormat;
  const src = campaign && (campaign.art[format] || campaign.art.large || campaign.art.side || campaign.art.strip);
  const signature = campaign ? [campaign.id, src, campaign.name, campaign.link].join('\n') : '';
  if (signature === slot.pending) return;
  slot.pending = signature;
  const change = ++slot.change;
  slot.visual.classList.remove('is-fading');
  if (!campaign) {
    slot.element.hidden = true;
    slot.visual.replaceChildren();
    slot.current = null;
    return;
  }
  const img = new Image();
  img.alt = campaign.name;
  img.decoding = 'async';
  img.src = src;
  img.decode().then(async () => {
    if (change !== slot.change) return;
    if (!slot.element.hidden && !reducedMotion.matches) {
      slot.visual.classList.add('is-fading');
      await new Promise((resolve) => setTimeout(resolve, 290));
    }
    if (change !== slot.change) return;
    if (!adIsOnAir(campaign, new Date(clockOffset + performance.now()))) {
      put(slot, null);
      return;
    }
    let creative = img;
    if (campaign.link) {
      creative = document.createElement('a');
      creative.href = campaign.link;
      creative.target = '_blank';
      creative.rel = 'sponsored noopener';
      creative.append(img);
    }
    slot.visual.replaceChildren(creative);
    slot.current = campaign;
    slot.element.hidden = false;
    slot.visual.classList.remove('is-fading');
  }).catch(() => {
    if (change !== slot.change) return;
    slot.pending = '';
  });
}

function render() {
  const now = new Date(clockOffset + performance.now());
  const active = campaigns.filter((campaign) => adIsOnAir(campaign, now));
  const tick = performance.now();
  if (tick >= nextRotation) {
    if (document.visibilityState === 'visible' && !slots.some(({ element }) => element.matches(':hover') || element.contains(document.activeElement))) {
      offset += 1;
    }
    nextRotation = tick + rotationMs;
  }
  const activeIds = new Set(active.map(({ id }) => id));
  slots.forEach((slot, index) => {
    if (slot.current && !activeIds.has(slot.current.id)) put(slot, null);
    const campaign = index < active.length ? active[(offset + index) % active.length] : null;
    put(slot, campaign);
  });
}

async function refresh() {
  if (fetching) return;
  fetching = true;
  try {
    const response = await fetch('/api/news-ads');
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
    if (document.visibilityState === 'visible') refresh();
  });
}
