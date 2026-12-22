// Prüft Schrott-Chancen und Mittelwerte je Werk-Stufe:  node tools/tests/scrap.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Kein package.json im Projekt: Module als data-URL laden, damit node sie als ES-Module liest.
const read = (f) => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const url = (code) => 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
const cfgUrl = url(read('config.js'));
const { CONFIG } = await import(cfgUrl);
const { rollScrapType, scrapMean, chanceSum, scrapUnlocked, areaStars, areaMult } =
  await import(url(read('scrap.js').replace('./config.js', cfgUrl)));

const OLD = { value: 0.55 * 12 + 0.30 * 28 + 0.15 * 65, weight: 0.55 + 0.30 * 2 + 0.15 };   // vor den neuen Arten
const types = Object.keys(CONFIG.scrap);

for (const [k, d] of Object.entries(CONFIG.scrap)) {
  assert.ok(d.weight >= 1 && d.value > 0 && d.chance > 0 && d.tier >= 1, k);
  assert.ok(d.label.one && d.label.many && d.cut.length === 2 && d.cut.every((x) => x >= 1 && x <= 5), k);
  assert.ok(CONFIG.products[d.product], k + ': Produkt fehlt');
}

const dev = scrapMean(1) / OLD.value - 1;
assert.ok(Math.abs(dev) <= 0.05, 'Stufe 1 weicht zu stark ab: ' + dev);

for (let tier = 1; tier <= 8; tier++) {
  const N = 200000;
  const hits = Object.fromEntries(types.map((t) => [t, 0]));
  for (let i = 0; i < N; i++) hits[rollScrapType(tier, (i + 0.5) / N)]++;
  let mean = 0;
  for (const t of types) {
    const want = scrapUnlocked(t, tier) ? CONFIG.scrap[t].chance / chanceSum(tier) : 0;
    assert.ok(Math.abs(hits[t] / N - want) < 1e-4, 'Stufe ' + tier + ' ' + t);
    mean += hits[t] / N * CONFIG.scrap[t].value;
  }
  assert.ok(Math.abs(mean - scrapMean(tier)) < 0.05);
  if (tier > 1) assert.ok(scrapMean(tier) >= scrapMean(tier - 1), 'Mittelwert darf nicht sinken');
  if (tier <= 4) {
    const pct = ((scrapMean(tier) / OLD.value - 1) * 100).toFixed(1);
    console.log(`Stufe ${tier}: Ø $${scrapMean(tier).toFixed(2)} (${pct} % zu früher), Ø Platz ${scrapMean(tier, 'weight').toFixed(2)} (früher ${OLD.weight.toFixed(2)}) | `
      + types.filter((t) => hits[t]).map((t) => `${t} ${(hits[t] / N * 100).toFixed(1)}%`).join(', '));
  }
}
assert.equal(rollScrapType(1, 0), 'blech');
assert.ok(scrapUnlocked(rollScrapType(1, 1 - 1e-12), 1));
assert.deepEqual([4, 5, 6, 7, 8].map((t) => [0, 1, 2].map((i) => areaStars(i, t))), [[0, 0, 0], [1, 0, 0], [1, 1, 0], [1, 1, 1], [2, 1, 1]]);
assert.ok(Math.abs(areaMult(0, 2) - 1.6) < 1e-9);
console.log('OK');
