// Aufruf: node tools/tests/cutting.test.mjs
import assert from 'node:assert/strict';
import { CONFIG } from '../../config.js';
import { CUT, bestOf, evaluate, tipOf, cleanCut, createCutting } from '../../cutting.js';

const scrap = CONFIG.scrap, types = Object.keys(scrap);
for (const t of types) {
  const best = bestOf(scrap[t]);
  assert.equal(best, scrap[t].cut, `${t}: cut ungültig`);
  let sweet = 0;
  for (let n = 1; n <= CUT.steps; n++) for (let f = 1; f <= CUT.steps; f++) {
    const e = evaluate(best, n, f);
    assert.ok(e.value >= 1 && e.value <= 1.35 && e.speed >= 1 && e.wear <= 1, 'nie schlechter als ohne Einstellung');
    if (e.sweet) sweet++;
    // Wer nur den Tipps folgt, kommt an
    let s = [n, f], k = 0;
    while (!evaluate(best, s[0], s[1]).sweet && k++ < 9) {
      const tip = tipOf(evaluate(best, s[0], s[1])), d = tip.includes('rauf') ? 1 : -1;
      s = tip.includes('Drehzahl') ? [s[0] + d, s[1]] : [s[0], s[1] + d];
    }
    assert.ok(k <= 8, `${t}: Tipps führen nicht zum Ziel`);
  }
  assert.equal(sweet, 1);
  assert.equal(evaluate(best, CUT.start, CUT.start).eff, 0.35, `${t}: Startwert`);
}
assert.deepEqual(cleanCut(null, types), {});
assert.deepEqual(cleanCut({ blech: [395, 0.15], motor: [2, 4], fass: [0, 6], fremd: [1, 1], reifen: 'x' }, types), { motor: [2, 4] });

let tier = 1; const store = {};
const c = createCutting({ scrap, getTier: () => tier, getStore: () => store });
assert.deepEqual(c.get('blech'), [3, 3]);
c.set('blech', 4, 4); assert.ok(c.effect('blech').sweet);
c.set('blech', 99, -5); assert.deepEqual(c.get('blech'), [5, 1]);
assert.ok(c.effect('gibtsnicht').value >= 1);
assert.ok(!c.types().includes('akku')); tier = 3; assert.ok(c.types().includes('akku'));
console.log('OK');
