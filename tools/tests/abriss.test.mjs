// Prüft Wracks, Fundstücke, Lieferungs-Wahl und die neuen Speicherfelder:  node tools/tests/abriss.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const url = (code) => 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
const store = {};
globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
const cfg = url(read('config.js'));
const C = await import(cfg);
const L = await import(url(read('abriss-logic.js').replace('./config.js', cfg)));
const P = await import(url(read('progress.js').replace('./config.js', cfg)
  .replace('./goals-logic.js', url(read('goals-logic.js'))).replace('./cutting.js', url(read('cutting.js')))));
const { CONFIG, FINDS, PATENTS, MASTERY, SKILLS } = C;

// Angebote: gleicher Tag = gleiche Karten, keine doppelt, Tag 1 ohne Wahl
assert.deepEqual(L.dayOffers({ day: 1, tier: 1 }), []);
const seen = new Set();
for (let day = 2; day < 200; day++) {
  const a = L.dayOffers({ day, tier: 1 + (day % 5), days: day });
  assert.deepEqual(a, L.dayOffers({ day, tier: 1 + (day % 5), days: day }));
  assert.equal(new Set(a.map((o) => o.id)).size, CONFIG.offers);
  for (const o of a) { seen.add(o.id); if (o.type) assert.ok(CONFIG.scrap[o.type].tier <= 1 + (day % 5)); assert.ok(L.resolveEvent(o).desc); }
}
assert.equal(seen.size, Object.keys(CONFIG.events).length);
const kunde = L.dayFx(L.resolveEvent({ id: 'kunde', type: 'motor' }));
assert.equal(kunde.value('motor'), 2); assert.equal(kunde.value('blech'), 0.85);
assert.equal(L.dayFx(null).value('motor'), 1);

// Wracks: Beute vollständig, wächst mit der Ladung, Verteilung liegt in den Lieferungen
for (const k of Object.keys(CONFIG.wrecks.kinds)) {
  const n = L.wreckLoot(k, {}).length;
  assert.equal(n, Object.values(CONFIG.wrecks.kinds[k].loot).reduce((a, b) => a + b));
  assert.ok(L.wreckLoot(k, { pieces: 40 }).length > n * 2);
}
assert.ok(L.wreckLoot('car', { tier: 3 }).includes('akku') && !L.wreckLoot('car', { tier: 1 }).includes('akku'));
assert.equal(L.pickWreckKind(1, 1, () => 0.99), 'washer');
for (const w of [1, 2, 3, 4]) assert.ok(L.wreckDeliveries(3, w).every((d) => d >= 0 && d < 3));
assert.ok(CONFIG.wrecks.slots.length >= 3);

// Fundstücke: spätestens jedes zweite Wrack, nie doppelt, danach Bitcoin
assert.equal(L.rollFind({ finds: [], dry: 0, rng: () => 0.99 }), null);
assert.ok(L.rollFind({ finds: [], dry: 1, rng: () => 0.99 }).id);
const all = FINDS.map((f) => f.id);
assert.equal(L.rollFind({ finds: all.slice(1), dry: 1, rng: () => 0.5 }).id, all[0]);
assert.equal(L.rollFind({ finds: all, dry: 1, rng: () => 0.5 }), 'bitcoin');
assert.ok(Object.keys(MASTERY).every((id) => SKILLS.some((s) => s.id === id)));

// Alte Spielstände laden, neue Felder werden bereinigt und bleiben erhalten
for (const v of [1, 2, 3]) assert.ok(P.importSaveString(JSON.stringify({ v, money: 50, day: 4, levels: { b1: 2 } })).ok);
assert.deepEqual([P.progress.finds, P.progress.patents, P.progress.titan, P.progress.pick], [[], [], 0, null]);
P.importSaveString(JSON.stringify({ v: 3, finds: ['ente', 'quatsch', 'ente'], titan: 99, patents: 'x', pick: { id: '__proto__' }, tier: 3, money: 9e4 }));
assert.deepEqual([P.progress.finds, P.progress.patents, P.progress.titan, P.progress.pick], [['ente'], [], 6, null]);
const back = JSON.parse(P.exportSaveString());
assert.deepEqual([back.finds, back.titan], [['ente'], 6]);
assert.ok(Math.abs(P.stat('speed') - CONFIG.player.speed * 1.05) < 1e-9);

// Patente: eins pro Ausbau, wirken sofort und nach dem nächsten Ausbau
assert.equal(P.patentsOpen(), 2);
assert.ok(P.choosePatent('vac') && !P.choosePatent('vac') && P.choosePatent('kasse') && !P.choosePatent('bot'));
assert.ok(P.stat('vacuumPower') > 0);
P.doPrestige();
assert.equal(P.levelOf('b7'), 1);
assert.equal(P.progress.money, PATENTS.find((p) => p.id === 'kasse').money);
assert.deepEqual([P.progress.finds, P.progress.titan, P.patentsOpen()], [['ente'], 6, 1]);
assert.equal(P.buyTitan(), false);
console.log('OK');
