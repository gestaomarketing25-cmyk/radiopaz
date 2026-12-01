import { adIsOnAir } from './news-ad-schedule.js';

const slots = [...document.querySelectorAll('[data-ad-position]')]
  .sort((a, b) => Number(a.dataset.adPosition) - Number(b.dataset.adPosition))
  .map((element) => ({ element, visual: element.querySelector('.news-ad-visual'), current: null }));

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const rotationMs = 10_000;
const topCampaignKey = 'radio-paz:last-news-top-ad';
let campaigns = [];
let clockOffset = Date.now() - performance.now();
let round = 0;
let startingCampaign = null;
let nextRotation = 0;
let fetching = false;
let requested = '';
let revision = 0;

const currentTime = () => new Date(clockOffset + performance.now());
const activeCampaigns = () => campaigns.filter((campaign) => adIsOnAir(campaign, currentTime()));

function orderCampaigns(active) {
  if (!active.length) return active;
  if (startingCampaign === null) {
    let previous;
    try { previous = localStorage.getItem(topCampaignKey); } catch {}
    const index = active.findIndex(({ id }) => id === previous);
    startingCampaign = active[(index + 1) % active.length].id;
  }
  const start = active.findIndex(({ id }) => id === startingCampaign);
  return start > 0 ? [...active.slice(start), ...active.slice(0, start)] : active;
}

function planRotation(active) {
  const plan = Array(slots.length).fill(null);
  for (let index = 0; index < Math.min(active.length, slots.length); index++) {
    if (active.length <= slots.length) plan[(index + round) % slots.length] = active[index];
    else plan[index] = active[(index + round) % active.length];
  }

  return plan.map((campaign, index) => {
    if (!campaign) return null;
    const { art } = campaign;
    const src = art[slots[index].element.dataset.adFormat] || art.large || art.side || art.strip;
    return { campaign, src, key: JSON.stringify([campaign.id, src, campaign.name, campaign.link]) };
  });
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
    changes.forEach(({ slot }) => slot.visual.classList.add('is-fading'));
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
    slot.current = next;
    if (canFade && hasOutgoing) slot.visual.classList.add('is-fading');
    slot.element.hidden = false;
    if (slot === slots[0]) {
      try { localStorage.setItem(topCampaignKey, next.campaign.id); } catch {}
    }
  });

  if (canFade && hasOutgoing) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (version === revision) changes.forEach(({ slot }) => slot.visual.classList.remove('is-fading'));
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

  const plan = planRotation(orderCampaigns(active));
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
    if (document.visibilityState === 'visible') refresh();
  });
}
