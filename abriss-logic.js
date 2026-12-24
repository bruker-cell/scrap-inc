// Reine Regeln für Wracks, Fundstücke und die Wahl der nächsten Lieferung (ohne Three.js, siehe tools/tests/abriss.test.mjs).
import { CONFIG, FINDS } from './config.js';

/** Zufall mit festem Startwert: gleicher Tag = gleiche Angebote, Neuladen bringt nichts. */
export function seeded(...parts) {
  let h = 2166136261;
  for (const c of parts.join('|')) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x6d2b79f5 | 0;
    const t = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
  };
}

const typeUnlocked = (type, tier) => (CONFIG.scrap[type]?.tier || 1) <= tier;

/** Lieferungen, die für diesen Tag zur Wahl stehen: [{ id, type? }]. */
export function dayOffers({ day, tier, days = 0, count = CONFIG.offers }) {
  if (day < 2) return [];
  const rng = seeded('angebot', day, tier, days);
  const pool = Object.keys(CONFIG.events);
  const out = [];
  while (out.length < count && pool.length) {
    const id = pool.splice(Math.floor(rng() * pool.length), 1)[0];
    const o = { id };
    if (id === 'kunde') {
      const types = Object.keys(CONFIG.scrap).filter((t) => typeUnlocked(t, tier));
      o.type = types[Math.floor(rng() * types.length)];
    }
    out.push(o);
  }
  return out;
}

/** Event mit fertigem Text, bei 'kunde' samt gesuchter Sorte. */
export function resolveEvent(pick) {
  const ev = pick && CONFIG.events[pick.id];
  if (!ev) return null;
  if (ev.id !== 'kunde') return ev;
  const type = CONFIG.scrap[pick.type] ? pick.type : 'blech';
  return { ...ev, type, desc: `${CONFIG.scrap[type].label.many} zählen doppelt, alles andere 15 % weniger` };
}

/** Wirkung des Tages-Events als Faktoren. type = Sorte, für die der Wert gefragt ist. */
export function dayFx(ev, boost = 1) {
  return {
    pieces: ev?.pieces ?? 1,
    gap: ev?.gap ?? 1,
    wrecks: ev?.wrecks ?? 0,
    value: (type) => {
      if (!ev) return 1;
      if (ev.id === 'kunde') return type === ev.type ? 1 + ev.bonusType * boost : ev.otherValue;
      return 1 + (ev.bonusValue || 0) * boost;
    },
  };
}

/** In welcher Lieferung (Index) kommen Wracks? Das erste mit der zweiten Lieferung, weitere verteilt. */
export function wreckDeliveries(deliveries, wrecks) {
  const order = [1, deliveries - 1, 0, 2];
  const out = [];
  for (let i = 0; i < wrecks; i++) out.push(Math.max(0, Math.min(deliveries - 1, order[i % order.length])));
  return out;
}

export function pickWreckKind(day, tier, rng = Math.random) {
  const list = Object.entries(CONFIG.wrecks.kinds).filter(([, k]) => day >= k.day || tier > 1);
  const sum = list.reduce((s, [, k]) => s + k.weight, 0);
  let r = rng() * sum;
  for (const [id, k] of list) if ((r -= k.weight) < 0) return id;
  return list[0][0];
}

/** Schrott, der in einem Wrack steckt, gemischt. mult = Bonus durch Skills. */
export function wreckLoot(kind, { pieces = 10, tier = 1, mult = 1, rng = Math.random }) {
  const k = CONFIG.wrecks.kinds[kind];
  const f = Math.pow(Math.max(1, pieces / 10), CONFIG.wrecks.lootPower) * mult;
  const out = [];
  for (const [type, n] of Object.entries(k.loot)) {
    const t = k.deep && tier >= k.deep.tier && k.deep[type] ? k.deep[type] : type;
    for (let i = Math.round(n * f); i > 0; i--) out.push(t);
  }
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

/** Fundstück aus einem Wrack: Fund, 'bitcoin' (Regal voll oder Goldnase) oder null. */
export function rollFind({ finds, dry, always = false, rng = Math.random }) {
  const hit = always || dry + 1 >= CONFIG.finds.pity || rng() < CONFIG.finds.chance;
  if (!hit) return null;
  const open = FINDS.filter((f) => !finds.includes(f.id));
  return open.length ? open[Math.floor(rng() * open.length)] : 'bitcoin';
}
