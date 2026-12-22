// Start: node --test tools/tests/goals.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrders, applyEvent, cleanGoals, safeCount, scrapPool, forecast, orderText, KINDS } from '../../goals-logic.js';
import { CONFIG } from '../../config.js';

function rngFrom(seed) {   // mulberry32
  return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const base = {
  day: 1, tier: 1, scrap: CONFIG.scrap, pieces: 10, deliveries: 3, deliveryGap: 25, firstDelivery: 6, announce: 4,
  valueMult: 1, blade: 1, wear: CONFIG.wear, slots: 8, speed: 5, shinyChance: 0, bitcoinChance: 0, comboBonus: 0,
  eventBoost: 1, vacuumPower: 0, magnetRadius: 0, hasPress: false,
};
const PROFILES = {
  'Tag 1': base,
  'Tag 2': { ...base, day: 2, pieces: 13, blade: 0.85, slots: 10, comboBonus: 0.05 },
  'Tag 3 mit Glanz': { ...base, day: 3, pieces: 16, deliveries: 4, blade: 0.4, valueMult: 1.6, slots: 14, speed: 6, shinyChance: 0.16, comboBonus: 0.05, hasPress: true },
  'Tag 5 spät': { ...base, day: 5, pieces: 28, deliveries: 8, deliveryGap: 15, blade: 0, valueMult: 5, slots: 45, speed: 9, shinyChance: 0.4, bitcoinChance: 0.12, comboBonus: 0.15, vacuumPower: 1, hasPress: true },
  'Werk 2, neue Arten': { ...base, day: 2, tier: 2, deliveries: 4, valueMult: 1.5, hasPress: true,
    scrap: { ...CONFIG.scrap, reifen: { weight: 2, value: 40, chance: 0.2, tier: 2, label: 'Reifen' }, spaeter: { weight: 1, value: 99, chance: 0.2, tier: 3 } } },
};

// Würfelt einen Tag aus wie spawnDelivery() in main.js (Arten, Glanz, Bitcoin, Messer-Verschleiß)
function rollDay(c, rng) {
  const open = Object.entries(c.scrap).filter(([, d]) => (d.tier || 1) <= c.tier);
  const sum = open.reduce((s, [, d]) => s + d.chance, 0);
  const items = [];
  for (let i = 0; i < c.pieces * c.deliveries; i++) {
    if (rng() < c.bitcoinChance) { items.push({ type: 'elektronik', bitcoin: true }); continue; }
    const shiny = rng() < c.shinyChance;
    let r = rng() * sum, type = open[0][0];
    for (const [id, d] of open) { r -= d.chance; if (r <= 0) { type = id; break; } }
    items.push({ type, shiny });
  }
  return items;
}
// Einfacher Mensch: 1 s pro Teil (mit Sauger 0,45 s), Weg Tor–Grube hin und zurück 22 m, startet mit der ersten Lieferung
function clearSeconds(c, items, rng) {
  const per = c.vacuumPower > 0 ? 0.45 : 1.0;
  let t = 0, load = 0;
  const trip = () => { t += (22 / c.speed) * (0.9 + 0.3 * rng()); load = 0; };
  items.forEach((it, i) => {
    t = Math.max(t, c.firstDelivery + c.announce + Math.floor(i / c.pieces) * c.deliveryGap + 1.5);
    const w = it.bitcoin ? 1 : c.scrap[it.type].weight;
    if (load + w > c.slots) trip();
    t += per * (0.8 + 0.4 * rng()); load += w;
  });
  trip();
  return t;
}
function feasible(o, c, items, rng) {
  if (o.kind === 'combo') return o.n <= Math.min(10, c.slots);
  if (o.kind === 'clear') return clearSeconds(c, items, rng) <= o.n;
  if (o.kind === 'money') {
    let blade = c.blade, sum = 0;
    for (const it of items) {
      const v = it.bitcoin ? 300 : c.scrap[it.type].value * (it.shiny ? 2 : 1);
      sum += Math.round(v * c.valueMult * (c.wear.minValue + (1 - c.wear.minValue) * blade));
      blade = Math.max(0, blade - c.wear.perPiece);
    }
    return sum >= o.n;
  }
  const set = { orders: [{ ...o, cur: 0, done: false }] };
  for (const item of items) applyEvent(set, 'scrap', { item, via: o.kind });
  return set.orders[0].done;
}

for (const [name, c] of Object.entries(PROFILES)) {
  test(`an mindestens 95 % der Tage sind alle Aufträge schaffbar: ${name}`, () => {
    const rng = rngFrom(4711);
    const N = 4000;
    let ok = 0;
    const seen = {}, fail = {};
    for (let i = 0; i < N; i++) {
      const set = createOrders(c, rng);
      assert.equal(set.orders.length, c.day <= 1 ? 2 : 3);
      assert.equal(set.orders.filter((o) => o.hard).length, 1);
      const items = rollDay(c, rng);
      let all = true;
      for (const o of set.orders) {
        assert.ok(KINDS.includes(o.kind) && o.n > 0 && o.reward > 0);
        assert.ok(orderText(o, c.scrap).length <= 40);
        assert.notEqual(o.type, 'spaeter');
        if (!c.hasPress) assert.notEqual(o.kind, 'press');
        if (!c.shinyChance) assert.notEqual(o.kind, 'shiny');
        if (!c.comboBonus) assert.notEqual(o.kind, 'combo');
        seen[o.kind] = (seen[o.kind] || 0) + 1;
        if (!feasible(o, c, items, rng)) { all = false; fail[o.kind] = (fail[o.kind] || 0) + 1; }
      }
      if (all) ok++;
    }
    console.log(`  ${name}: ${(ok / N * 100).toFixed(1)} % ganz schaffbar, Arten ${JSON.stringify(seen)}, verfehlt ${JSON.stringify(fail)}`);
    assert.ok(ok / N >= 0.95, `nur ${ok / N}`);
  });
}

test('safeCount ist die exakte Binomial-Grenze', () => {
  assert.equal(safeCount(30, 0), 0);
  assert.equal(safeCount(30, 1), 30);
  assert.equal(safeCount(1, 0.5), 0);
  assert.equal(safeCount(2, 0.5, 0.75), 1);
  assert.ok(safeCount(400, 0.3) > 90 && safeCount(400, 0.3) < 120);
});

test('Schrottarten: tier und days werden beachtet, Chancen über 1 werden geteilt', () => {
  const s = { a: { chance: 0.8 }, b: { chance: 0.8, tier: 2 }, c: { chance: 0.4, days: 5 } };
  assert.deepEqual(scrapPool(s, 1, 1).map((t) => t.id), ['a']);
  assert.deepEqual(scrapPool(s, 2, 5).map((t) => t.id), ['a', 'b', 'c']);
  assert.equal(scrapPool(s, 2, 5)[0].p, 0.4);
});

test('Belohnung wächst mit dem Verkaufswert', () => {
  const lo = createOrders(base, rngFrom(1)), hi = createOrders({ ...base, valueMult: 4 }, rngFrom(1));
  assert.ok(hi.bonus > lo.bonus * 3);
  assert.ok(forecast({ ...base, blade: 0 }).income < forecast(base).income);
});

test('Fortschritt, Bitcoin zählt nicht als Platine, Zeitauftrag', () => {
  const o = (x) => ({ hard: false, cur: 0, done: false, reward: 1, points: 0, ...x });
  const set = { orders: [o({ kind: 'type', type: 'elektronik', n: 1 }), o({ kind: 'clear', n: 90 }), o({ kind: 'combo', n: 5 })] };
  assert.equal(applyEvent(set, 'scrap', { item: { type: 'elektronik', bitcoin: true } }).length, 0);
  assert.equal(applyEvent(set, 'scrap', { item: { type: 'elektronik' } }).length, 1);
  assert.equal(applyEvent(set, 'scrap', { item: { type: 'elektronik' } }).length, 0);
  assert.equal(applyEvent(set, 'clear', 91).length, 0);
  assert.equal(applyEvent(set, 'clear', 88).length, 1);
  assert.equal(applyEvent(set, 'combo', 5).length, 1);
  assert.equal(applyEvent(null, 'scrap', {}).length, 0);
});

test('Speicherfeld: alt, kaputt und Rundreise', () => {
  const empty = { tutorial: false, done: 0, full: 0, today: null };
  for (const bad of [undefined, null, 5, 'x', [], { today: 3 }, { today: { day: 1, orders: [{ kind: 'boom', n: 1 }] } }, { done: -4 }]) assert.deepEqual(cleanGoals(bad), empty);
  const g = { tutorial: true, done: 7, full: 2, today: createOrders(PROFILES['Tag 3 mit Glanz'], rngFrom(9)) };
  assert.deepEqual(cleanGoals(JSON.parse(JSON.stringify(g))), g);
});
