// Grafik-Stufen: misst die Bildzeit beim Spielen und schaltet auf langsamen Rechnern selbst herunter.
// Modi: auto (Standard), schoen (immer voll), schnell (immer sparsam). Gespeichert im Browser, nicht im Spielstand.
const KEY = 'schrottwerk_gfx_v1';
export const MODES = { auto: 'Auto', schoen: 'Schön', schnell: 'Schnell' };
// Stufe 0 = voll. ratio = höchste Pixeldichte, bloom = Leuchteffekt, shadows = Schattenkarte
export const LEVELS = [
  { ratio: 2, bloom: true, shadows: 2048 },
  { ratio: 1.25, bloom: true, shadows: 1024 },
  { ratio: 1, bloom: false, shadows: 1024 },
  { ratio: 0.8, bloom: false, shadows: 0 },
];
const FAST = 3;
const WINDOW = 90;         // so viele Bilder pro Messung
const TOO_SLOW = 1 / 38;   // langsamer als 38 Bilder pro Sekunde: eine Stufe runter

function read() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY)) || {};
    return {
      mode: Object.hasOwn(MODES, String(d.mode)) ? d.mode : 'auto',
      shake: d.shake !== false,
      level: Math.max(0, Math.min(FAST, Math.floor(Number(d.level) || 0))),
    };
  } catch (e) { return { mode: 'auto', shake: true, level: 0 }; }
}

export function createQuality({ apply, persist = true }) {
  const q = read();
  let n = 0, sum = 0, skip = 60;
  const save = () => { if (persist) try { localStorage.setItem(KEY, JSON.stringify(q)); } catch (e) { /* Speichern nicht möglich */ } };
  const level = () => (q.mode === 'schoen' ? 0 : q.mode === 'schnell' ? FAST : q.level);
  const set = () => { n = 0; sum = 0; skip = 60; apply(LEVELS[level()]); };
  set();
  return {
    get mode() { return q.mode; },
    get shake() { return q.shake; },
    get level() { return level(); },
    next() { const k = Object.keys(MODES); q.mode = k[(k.indexOf(q.mode) + 1) % k.length]; if (q.mode === 'auto') q.level = 0; save(); set(); },
    toggleShake() { q.shake = !q.shake; save(); },
    /** Echte Zeit seit dem letzten Bild. Ausreißer (Tab gewechselt, Laden) zählen nicht. */
    frame(sec) {
      if (q.mode !== 'auto' || q.level >= FAST) return;
      if (sec > 0.35) { skip = 30; return; }
      if (skip > 0) { skip--; return; }
      sum += sec;
      if (++n < WINDOW) return;
      const avg = sum / n;
      n = 0; sum = 0;
      if (avg > TOO_SLOW) { q.level++; save(); set(); }
    },
  };
}
