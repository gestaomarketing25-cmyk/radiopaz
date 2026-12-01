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
let startingTop = null;
let nextRotation = 0;
let fetching = false;
let requested = '';
let revision = 0;

const currentTime = () => new Date(clockOffset + performance.now());
const activeCampaigns = () => campaigns.filter((campaign) => adIsOnAir(campaign, currentTime()));

function rotate(items, start) {
  const index = start % items.length;
  return items.length ? [...items.slice(index), ...items.slice(0, index)] : [];
}

function orderTop(eligible) {
  if (!eligible.length) return [];
  if (startingTop === null) {
    let previous;
    try { previous = localStorage.getItem(topCampaignKey); } catch {}
    const index = eligible.findIndex(({ id }) => id === previous);
    startingTop = eligible[(index + 1) % eligible.length].id;
  }
  const start = eligible.findIndex(({ id }) => id === startingTop);
  return rotate(eligible, Math.max(0, start) + round);
}

function planRotation(active) {
  const sizes = slots.map(({ element }) => element.dataset.adFormat);
  const pools = new Map([...new Set(sizes)].map((size) => {
    const eligible = active.filter(({ art }) => art[size]);
    return [size, size === 'large' ? orderTop(eligible) : rotate(eligible, round)];
  }));
  const assigned = new Map();
  const occupied = new Map();
  const top = pools.get(sizes[0])?.[0];
  if (top) {
    assigned.set(0, top);
    occupied.set(top.id, 0);
  }

  // Reassign a smaller slot if that lets another campaign fill it without
  // repeating a campaign or taking the scheduled creative away from the top.
  function assign(index, tried) {
    for (const candidate of pools.get(sizes[index])) {
      if (tried.has(candidate.id)) continue;
      tried.add(candidate.id);
      const previous = occupied.get(candidate.id);
      if (previous === 0 || (previous !== undefined && !assign(previous, tried))) continue;
      assigned.set(index, candidate);
      occupied.set(candidate.id, index);
      return true;
    }
    return false;
  }

  for (let index = 1; index < slots.length; index++) assign(index, new Set());
  return sizes.map((size, index) => {
    const campaign = assigned.get(index);
    if (!campaign) return null;
    const src = campaign.art[size];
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
    if (document.visibilityState === 'visible') refresh();
  });
}
