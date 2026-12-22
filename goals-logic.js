// Tagesaufträge: reine Logik ohne DOM/Three (läuft auch in node, siehe tools/tests/goals.test.mjs).
// Alle Mengen werden aus dem berechnet, was an dem Tag sicher geliefert wird, damit jeder Auftrag schaffbar ist.

export const KINDS = ['type', 'total', 'combo', 'money', 'shiny', 'clear', 'press', 'shred'];

// Stellschrauben (Anteile am erwarteten Tagesertrag bzw. an der sicher gelieferten Menge)
export const GOAL_TUNING = Object.freeze({
  safeProb: 0.99,        // so sicher ist die Menge an einem Tag überhaupt geliefert
  easy: [0.45, 0.6],     // normaler Auftrag: Anteil der sicheren Menge
  hard: [0.8, 0.9],      // schwerer Auftrag
  rewardEasy: 0.06,      // Belohnung = Anteil am erwarteten Tagesertrag
  rewardHard: 0.12,
  rewardAll: 0.08,       // Volltreffer (alle Aufträge erledigt)
  hardPoints: 1,         // Skillpunkte für den schweren Auftrag
});

const NAMES = { blech: ['🥫', 'Dosen'], motor: ['⚙️', 'Motoren'], elektronik: ['💾', 'Platinen'] };
const ICONS = { total: '📦', combo: '🔥', money: '💵', shiny: '✨', clear: '⏱️', press: '🗜️', shred: '🌀' };
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const fmt = (n) => Math.round(n).toLocaleString('de-DE');
export const fmtTime = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;

/** Größtes X, das mit Wahrscheinlichkeit >= prob erreicht wird (Binomialverteilung n, p). */
export function safeCount(n, p, prob = GOAL_TUNING.safeProb) {
  if (n <= 0 || p <= 0) return 0;
  if (p >= 1) return n;
  const lr = Math.log(p / (1 - p));
  let logPmf = n * Math.log(1 - p);
  let below = 0;                                   // P(X < k)
  for (let k = 0; k <= n; k++) {
    below += Math.exp(logPmf);                     // jetzt P(X <= k)
    if (1 - below < prob) return k;
    logPmf += Math.log((n - k) / (k + 1)) + lr;
  }
  return n;
}

/** Schrottarten, die heute sicher vorkommen, mit vorsichtig (niedrig) geschätzter Chance. */
export function scrapPool(scrap, tier, day) {
  const open = Object.entries(scrap || {}).filter(([, d]) => num(d.tier, 1) <= tier && num(d.chance) > 0);
  const sum = Math.max(1, open.reduce((s, [, d]) => s + num(d.chance), 0));
  return open
    .filter(([, d]) => d.days === undefined || d.days === null
      || (Array.isArray(d.days) ? d.days.includes(day) : Number.isFinite(d.days) && day >= d.days))
    .map(([id, d]) => ({ id, p: num(d.chance) / sum, value: num(d.value, 10), weight: Math.max(1, num(d.weight, 1)) }));
}

function niceMoney(x) {
  const step = x < 100 ? 5 : x < 1000 ? 10 : x < 10000 ? 50 : 10 ** (Math.floor(Math.log10(x)) - 1);
  return Math.max(20, Math.round(x / step) * step);
}

/** Vorsichtige Vorhersage des Tages: Teile, Geld, Zeiten. */
export function forecast(ctx) {
  const pieces = Math.max(1, Math.round(num(ctx.pieces, 10)));
  const deliveries = Math.max(1, Math.round(num(ctx.deliveries, 3)));
  const total = pieces * deliveries;
  const pool = scrapPool(ctx.scrap, ctx.tier, ctx.day);
  const pSum = pool.reduce((s, t) => s + t.p, 0) || 1;
  const mean = pool.reduce((s, t) => s + t.p * t.value, 0) / pSum;
  const sq = pool.reduce((s, t) => s + t.p * t.value * t.value, 0) / pSum;
  const avgWeight = pool.reduce((s, t) => s + t.p * t.weight, 0) / pSum;
  // Messer werden im Lauf des Tages stumpfer: mit dem Zustand am Tagesende rechnen
  const wear = ctx.wear || {};
  const minV = num(wear.minValue, 0.5);
  const blade = Math.max(0, num(ctx.blade, 1) - total * num(wear.perPiece, 0.005));
  const mult = num(ctx.valueMult, 1) * (minV + (1 - minV) * blade);
  const sd = Math.sqrt(Math.max(0, sq - mean * mean) * total);
  return {
    pieces, deliveries, total, pool, avgWeight,
    btcFree: 1 - Math.min(0.9, num(ctx.bitcoinChance)),
    income: total * mean * mult,                               // erwartet
    safeIncome: Math.max(0, total * mean - 2.4 * sd) * mult,   // fast sicher
  };
}

/** Zeit (s seit Tagesbeginn), in der ein normaler Spieler die Halle leer bekommt. */
export function clearTime(ctx, f, hard) {
  const speed = Math.max(1, num(ctx.speed, 5));
  const cap = Math.max(1, num(ctx.slots, 8) / f.avgWeight);
  const perPiece = num(ctx.vacuumPower) > 0 || num(ctx.magnetRadius) > 0 ? 0.6 : 1.3;
  const load = f.pieces * (1 + 0.5 * Math.max(1, num(ctx.eventBoost, 1)));  // Sturm-Tag mitrechnen
  const work = (n) => n * perPiece + Math.ceil(n / cap) * (2 * 11 / speed);
  const first = num(ctx.firstDelivery, 6) + num(ctx.announce, 4);
  const last = first + (f.deliveries - 1) * num(ctx.deliveryGap, 25);
  const need = Math.max(last + work(load), first + work(load * f.deliveries));
  return Math.ceil((need + (hard ? 12 : 35)) / 5) * 5;
}

/** Baut einen Auftrag einer Art oder null, wenn er heute nicht sinnvoll oder nicht sicher schaffbar ist. */
function makeOrder(kind, hard, ctx, f, rng, usedTypes) {
  const T = GOAL_TUNING;
  const [a, b] = hard ? T.hard : T.easy;
  const share = a + (b - a) * rng();
  const o = { kind, hard, n: 0, cur: 0, done: false, reward: niceMoney(f.income * (hard ? T.rewardHard : T.rewardEasy)), points: hard ? T.hardPoints : 0 };
  const part = (safe, min) => { o.n = Math.min(safe, Math.max(min, Math.round(safe * share))); return safe >= min; };
  if (kind === 'type') {
    const min = hard ? 3 : 2;
    const opts = f.pool.map((t) => ({ id: t.id, safe: safeCount(f.total, t.p * f.btcFree) }))
      .filter((t) => t.safe >= min && !usedTypes.includes(t.id));
    if (!opts.length) return null;
    const t = opts[Math.min(opts.length - 1, Math.floor(rng() * opts.length))];
    o.type = t.id;
    return part(t.safe, min) ? o : null;
  }
  if (kind === 'total') return part(f.total, 5) ? o : null;
  if (kind === 'money') { o.n = niceMoney(f.safeIncome * share); return o.n <= f.safeIncome ? o : null; }
  if (kind === 'shiny') return part(safeCount(f.total, num(ctx.shinyChance) * f.btcFree), hard ? 3 : 1) ? o : null;
  if (kind === 'combo') {
    if (num(ctx.comboBonus) <= 0) return null;
    const cap = Math.min(10, f.pieces, Math.floor(num(ctx.slots, 8) / f.avgWeight));
    o.n = hard ? cap : Math.min(6, Math.max(3, Math.round(cap * 0.6)));
    return cap >= (hard ? 8 : 4) ? o : null;
  }
  if (kind === 'clear') {
    if (ctx.day < 2) return null;
    o.n = clearTime(ctx, f, hard);
    return o;
  }
  // Presse/Schredder: nur ein kleiner Teil, weil Schacht, Band und Bots auch Teile holen
  if (hard || (kind === 'press' && !ctx.hasPress)) return null;
  o.n = Math.min(40, Math.max(3, Math.round(f.total * (kind === 'press' ? 0.18 : 0.3) * (0.7 + 0.6 * rng()))));
  return o.n <= f.total * 0.45 ? o : null;
}

/** Erzeugt die Aufträge eines Tages: Tag 1 zwei, sonst drei, immer genau ein schwerer (am Ende der Liste). */
export function createOrders(ctx, rng = Math.random) {
  const f = forecast(ctx);
  const count = ctx.day <= 1 ? 2 : 3;
  const orders = [];
  const usedTypes = [];
  const pick = (hard) => {
    const bag = ['type', 'type', 'type', 'total', 'money', 'combo', 'shiny', 'clear', 'press', 'shred']
      .filter((k) => k === 'type' || !orders.some((o) => o.kind === k || (['press', 'shred'].includes(k) && ['press', 'shred'].includes(o.kind))));
    while (bag.length) {
      const kind = bag.splice(Math.min(bag.length - 1, Math.floor(rng() * bag.length)), 1)[0];
      const o = makeOrder(kind, hard, ctx, f, rng, usedTypes);
      if (o) { if (o.type) usedTypes.push(o.type); orders.push(o); return; }
    }
  };
  for (let i = 0; i < count - 1; i++) pick(false);
  pick(true);
  return { day: ctx.day, tier: ctx.tier, orders, bonus: niceMoney(f.income * GOAL_TUNING.rewardAll), bonusPaid: false };
}

/** Verbucht ein Ereignis. Gibt die gerade fertig gewordenen Aufträge zurück. */
export function applyEvent(set, name, data) {
  const fresh = [];
  if (!set) return fresh;
  for (const o of set.orders) {
    if (o.done) continue;
    let hit = false;
    if (name === 'scrap') {
      const it = data?.item || {};
      if (o.kind === 'total' || (o.kind === 'shiny' && it.shiny) || (o.kind === 'type' && it.type === o.type && !it.bitcoin)
        || (o.kind === 'press' && data.via === 'press') || (o.kind === 'shred' && data.via === 'shred')) o.cur += 1;
    } else if (name === 'money' && o.kind === 'money') o.cur += Math.max(0, num(data));
    else if (name === 'combo' && o.kind === 'combo') o.cur = Math.max(o.cur, num(data));
    else if (name === 'clear' && o.kind === 'clear') hit = num(data) > 0 && data <= o.n;
    if (hit || (o.kind !== 'clear' && o.cur >= o.n)) { o.cur = o.n; o.done = true; fresh.push(o); }
  }
  return fresh;
}

export function orderIcon(o, scrap) {
  return o.kind === 'type' ? (scrap?.[o.type]?.icon || NAMES[o.type]?.[0] || '🔩') : ICONS[o.kind];
}

export function orderText(o, scrap) {
  const n = fmt(o.n);
  if (o.kind === 'type') {
    const label = scrap?.[o.type]?.label;
    if (label?.many) return `${n} ${n === 1 ? label.one : label.many} abgeben`;
    return label ? `${n}× ${label} abgeben` : `${n} ${NAMES[o.type]?.[1] || o.type} abgeben`;
  }
  if (o.kind === 'total') return `${n} Teile abgeben`;
  if (o.kind === 'combo') return `Kombo x${n} schaffen`;
  if (o.kind === 'money') return `$${n} verdienen`;
  if (o.kind === 'shiny') return o.n === 1 ? '1 Glanz-Teil abgeben' : `${n} Glanz-Teile abgeben`;
  if (o.kind === 'clear') return `Halle leer in ${fmtTime(o.n)}`;
  if (o.kind === 'press') return `${n} Teile in die Presse`;
  return `${n} Teile schreddern`;
}

/** Prüft das optionale Speicherfeld `goals`. Alte Speicherstände ohne Feld ergeben Startwerte. */
export function cleanGoals(raw) {
  const out = { tutorial: false, done: 0, full: 0, today: null };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const int = (v) => Math.max(0, Math.min(1e12, Math.floor(num(v))));
  out.tutorial = raw.tutorial === true;
  out.done = int(raw.done);
  out.full = int(raw.full);
  const t = raw.today;
  if (!t || typeof t !== 'object' || !Array.isArray(t.orders)) return out;
  const orders = t.orders.slice(0, 3)
    .filter((o) => o && typeof o === 'object' && KINDS.includes(o.kind) && int(o.n) > 0 && (o.kind !== 'type' || typeof o.type === 'string'))
    .map((o) => {
      const c = { kind: o.kind, hard: o.hard === true, n: int(o.n), cur: Math.min(int(o.n), int(o.cur)), done: o.done === true, reward: int(o.reward), points: Math.min(GOAL_TUNING.hardPoints, int(o.points)) };
      if (o.kind === 'type') c.type = o.type;
      return c;
    });
  if (orders.length && int(t.day) >= 1) out.today = { day: int(t.day), tier: Math.max(1, int(t.tier)), orders, bonus: int(t.bonus), bonusPaid: t.bonusPaid === true };
  return out;
}
