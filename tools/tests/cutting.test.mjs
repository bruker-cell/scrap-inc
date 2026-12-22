// Aufruf: node tools/tests/cutting.test.mjs
import assert from 'node:assert/strict';
import { CONFIG } from '../../config.js';
import {
  CUT, snap, stepOf, labelOf, baseOf, optimum, evaluate, startSetting, speedRange, cleanCut, createCutting, diagnose, chipColor, cuttingSpeed, diameter,
} from '../../cutting.js';

// Echte Materialien + erfundene (andere Zweige fügen Arten hinzu, mit und ohne Feld cut)
const scrap = {
  ...CONFIG.scrap,
  kabel: { weight: 1, value: 40, product: 'kupfer' },
  alufelge: { weight: 2, value: 50, product: 'stahl' },
  irgendwas: { weight: 6, value: 90, product: 'stahl' },
  ohneAlles: {},
  mitFeld: { weight: 1, cut: { vc: 610, f: 0.12 } },
  // Werte aus dem Zweig mit den neuen Schrottarten
  reifen: { weight: 1, label: { one: 'Reifen', many: 'Reifen' }, tier: 1, cut: { vc: 60, f: 0.40 } },
  akku: { weight: 2, tier: 3, cut: { vc: 80, f: 0.12 } },
  turbine: { weight: 3, tier: 4, label: { one: 'Titan-Turbine', many: 'Titan-Turbinen' }, cut: { vc: 45, f: 0.10 } },
  extrem: { weight: 1, cut: { vc: 99999, f: 0.0001 } },
};
const types = Object.keys(scrap);
const grid = (axis) => {
  const a = CUT[axis], out = [];
  for (let v = a.min; v <= a.max + 1e-9; v = snap(axis, v + stepOf(axis, v))) { out.push(v); if (v >= a.max) break; }
  return out;
};
const N = grid('n'), F = grid('f');
let checks = 0;

types.forEach((type, index) => {
  const base = baseOf(type, scrap[type]);
  for (let tier = 1; tier <= 10; tier++) for (const blade of [1, 0.5, 0]) {
    let best = 0, worst = 1, worstFx = null;
    for (const n of N) for (const f of F) {
      const e = evaluate(base, tier, blade, n, f);
      assert.ok(e.eff >= 0 && e.eff <= 1);
      assert.ok(e.value >= 1 && e.value <= 1.35 + 1e-9);
      assert.ok(e.speed >= 1 && e.speed <= 1.25 + 1e-9);
      assert.ok(e.wear <= 1 && e.wear >= 0.6 - 1e-9);
      if (e.eff > best) best = e.eff;
      if (e.eff < worst || !worstFx) { worst = e.eff; worstFx = { ...e }; }
      checks++;
    }
    assert.ok(best >= 0.98, `${type} Stufe ${tier}: nur ${best}`);
    assert.deepEqual([worstFx.eff, worstFx.value, worstFx.speed, worstFx.wear], [0, 1, 1, 1], `${type}: schlechteste Einstellung muss genau 1,0 sein`);

    // Auf jedem Strahl zum Bestpunkt hin wird es nie schlechter
    const o = optimum(base, tier, blade);
    for (let a = 0; a < 16; a++) {
      let prev = Infinity;
      for (let r = 0; r <= 3; r += 0.1) {
        const e = evaluate(base, tier, blade, o.n * Math.exp(r * Math.cos(a * Math.PI / 8)), o.f * Math.exp(r * Math.sin(a * Math.PI / 8)));
        assert.ok(e.eff <= prev + 1e-12); prev = e.eff;
      }
    }
    // Auf jeder Schieber-Zeile gibt es genau einen Gipfel (keine Nebenmaxima)
    for (const f of F) {
      let down = false, prev = -1;
      for (const n of N) { const e = evaluate(base, tier, blade, n, f).eff; if (e < prev - 1e-12) down = true; else if (e > prev + 1e-12) assert.ok(!down, 'zweiter Gipfel'); prev = e; }
    }
  }
  for (let tier = 1; tier <= 10; tier++) {
    const [n, f] = startSetting(base, tier, index);
    const e = evaluate(base, tier, 1, n, f).eff;
    assert.ok(e >= 0.30 && e <= 0.45, `Start ${type} Stufe ${tier}: ${e}`);
    const [lo, hi] = speedRange(base, index), vc = cuttingSpeed(diameter(tier), optimum(base, tier).n);
    assert.ok(lo < vc && vc < hi);
    // Wer nur den Tipps folgt, kommt an
    let s = [n, f], steps = 0;
    while (steps++ < 60) {
      const ev = evaluate(base, tier, 1, s[0], s[1]);
      if (ev.sweet) break;
      const t = diagnose(ev).tip, k = t.includes('deutlich') ? 1.25 : 1.08, up = t.includes('rauf');
      const move = (axis, v) => { const w = snap(axis, up ? v * k : v / k); return w === v ? snap(axis, v + (up ? 1 : -1) * stepOf(axis, v)) : w; };
      s = t.includes('Drehzahl') ? [move('n', s[0]), s[1]] : [s[0], move('f', s[1])];
    }
    assert.ok(steps <= 20, `${type} Stufe ${tier}: Tipps führen nicht zum Ziel (${steps})`);
  }
});

// Stufenwechsel verschiebt den Bestpunkt spürbar, stumpf = langsamer
const b = baseOf('blech', scrap.blech);
for (let t = 1; t < 10; t++) {
  const o = optimum(b, t);
  assert.ok(!evaluate(b, t + 1, 1, o.n, o.f).sweet, `Stufe ${t} -> ${t + 1} ohne Nachstellen`);
}
assert.ok(optimum(b, 1, 0).n < optimum(b, 1, 1).n);

// Speicherfeld prüfen
assert.deepEqual(cleanCut(null, types), {});
assert.deepEqual(cleanCut([1, 2], types), {});
assert.deepEqual(cleanCut({ blech: 'x', motor: [NaN, 1], elektronik: [1e9, -3], fremd: [100, 0.1], __proto__: { blech: [100, 0.1] } }, types), {});
assert.deepEqual(cleanCut({ blech: [1e9, 1e-9], motor: ['302', 0.224] }, types), { blech: [2000, 0.03], motor: [300, 0.22] });

assert.equal(labelOf('turbine', scrap.turbine), 'Titan-Turbine'); assert.equal(labelOf('neu', {}), 'Neu');

// Spielstand-Anbindung: erprobt erst nach 3 Teilen oder Probeschnitt, Ändern setzt zurück
let tier = 1; const store = {};
const c = createCutting({ scrap, getTier: () => tier, getBlade: () => 1, getStore: () => store });
c.piece('blech'); c.piece('blech'); assert.equal(c.isTested('blech'), false);
c.piece('blech'); assert.equal(c.isTested('blech'), true);
{ const o = optimum(baseOf('blech', scrap.blech), 1, 1); c.set('blech', o.n, o.f); } assert.equal(c.isTested('blech'), false); assert.ok(c.effect('blech').sweet);
c.probe('blech'); assert.equal(c.isTested('blech'), true);
tier = 2; assert.equal(c.isTested('blech'), false); assert.equal(c.effect('blech').sweet, false); { const o = optimum(baseOf('blech', scrap.blech), 1, 1), g = c.get('blech'); assert.ok(Math.abs(g[0] - o.n) <= 10 && Math.abs(g[1] - o.f) <= 0.011); }
assert.ok(c.effect('gibtsnicht').value >= 1);
assert.ok(!c.types().includes('akku')); tier = 3; assert.ok(c.types().includes('akku') && !c.types().includes('turbine'));
for (let d = -3; d <= 3; d += 0.1) { const col = chipColor(d); assert.ok(Number.isInteger(col) && col >= 0 && col <= 0xffffff); }

console.log(`OK: ${types.length} Materialien x 10 Stufen, ${checks} Einstellungen geprüft`);
