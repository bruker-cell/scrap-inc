// Schnittwerte: Drehzahl n und Vorschub f pro Material. Reine Rechenlogik (kein DOM, kein Three.js, in node testbar).
// Grundsatz: Schlechteste Einstellung = Faktor 1,0 (kein Ausschuss, keine Strafe). Gute Einstellung = Bonus.

export const CUT = {
  n: { min: 20, max: 2000 },                  // Drehzahl in 1/min, Raster siehe stepOf
  f: { min: 0.03, max: 0.90, step: 0.01 },    // Vorschub in mm pro Umdrehung
  bonus: { value: 0.35, speed: 0.25, wear: 0.40 },   // bei 100 %: +35 % Geld, 25 % schneller, 40 % weniger Verschleiß
  sweet: 0.95,          // ab hier "SWEET SPOT"
  sigmaN: 0.32,         // Breite der Glocke (logarithmisch: 0,32 = rund ein Drittel daneben)
  sigmaF: 0.36,
  couple: 0.25,         // zu schnell UND zu viel Vorschub ist schlimmer als nur eins davon
  floor: 0.03,          // ab diesem Glockenwert ist die Effizienz genau 0
  bluntSlow: 0.18,      // ganz stumpfes Messer will 18 % weniger Drehzahl
  startQ: 1.9,          // so weit liegt die Werkseinstellung daneben (ergibt rund 37 %)
  tipPieces: 3,         // nach so vielen Teilen verrät die Maschine die Richtung
};

// Messer-Durchmesser in mm je Werk-Stufe (danach von vorn)
const DIAMETERS = [200, 250, 160, 315, 180, 280, 225, 355, 190, 300];

// Richtwerte: vc = Schnittgeschwindigkeit in m/min, f in mm/U
const KNOWN = {
  blech:      { vc: 240, f: 0.22 },   // dünnes Stahlblech
  motor:      { vc: 130, f: 0.42 },   // Stahl und Kupferwicklung: langsam, kräftig
  elektronik: { vc: 320, f: 0.09 },   // Platinen: fein
};
const BY_NAME = [
  [/alu|dose/i,                  { vc: 520, f: 0.24 }],
  [/kupfer|kabel|messing|draht/i, { vc: 420, f: 0.20 }],
  [/platine|chip|handy|elektro/i, { vc: 300, f: 0.10 }],
  [/titan|edelstahl|panzer/i,    { vc: 100, f: 0.30 }],
  [/gummi|reifen|plast|holz/i,   { vc: 460, f: 0.34 }],
  [/guss|motor|getriebe|traeger|träger|stahl|auto/i, { vc: 140, f: 0.40 }],
];
const BY_PRODUCT = {
  stahl:  { vc: 200, f: 0.30 },
  kupfer: { vc: 380, f: 0.22 },
  gold:   { vc: 280, f: 0.10 },
};
const LABELS = { blech: 'Blech', motor: 'Motor', elektronik: 'Elektronik' };

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const pos = (x) => Number.isFinite(Number(x)) && Number(x) > 0;

/** Schrittweite an dieser Stelle: Drehzahl unten feiner, damit schwere Teile genau einstellbar bleiben. */
export function stepOf(axis, v) {
  if (axis === 'f') return CUT.f.step;
  return v < 100 ? 1 : v < 500 ? 5 : 10;
}

/** Auf das Raster des Schiebers runden und klemmen. */
export function snap(axis, v) {
  const a = CUT[axis], x = clamp(Number.isFinite(Number(v)) ? Number(v) : a.min, a.min, a.max), st = stepOf(axis, x);
  return Math.round(Math.round(x / st) * st * 100) / 100;
}

export function diameter(tier) {
  const t = Math.max(1, Math.floor(Number(tier) || 1));
  return DIAMETERS[(t - 1) % DIAMETERS.length];
}

export function labelOf(type, cfg) {
  const l = cfg?.label?.one || cfg?.label || cfg?.name;
  return (typeof l === 'string' && l) || LABELS[type] || type.charAt(0).toUpperCase() + type.slice(1);
}

/** Richtwerte eines Materials: Feld cut:{vc,f} in CONFIG.scrap, sonst bekannt, sonst aus Name/Produkt/Gewicht abgeleitet. */
export function baseOf(type, cfg) {
  let vc, f;
  const known = Object.hasOwn(KNOWN, type) ? KNOWN[type] : null;
  if (known) ({ vc, f } = known);
  else {
    const named = BY_NAME.find(([re]) => re.test(type));
    ({ vc, f } = named ? named[1] : BY_PRODUCT[cfg?.product] || BY_PRODUCT.stahl);
    if (!named) {                              // schwere Brocken: langsamer, dafür kräftiger
      const w = Math.sqrt(clamp(Number(cfg?.weight) || 1, 1, 6));
      vc /= w; f *= Math.sqrt(w);
    }
  }
  if (pos(cfg?.cut?.vc)) vc = Number(cfg.cut.vc);
  if (pos(cfg?.cut?.f)) f = Number(cfg.cut.f);
  return { vc: clamp(vc, 40, 650), f: clamp(f, 0.08, 0.60) };
}

/** vc = π · d · n / 1000 */
export function cuttingSpeed(d, n) { return Math.PI * d * n / 1000; }

/** Bestpunkt für dieses Messer. blade: 1 = scharf, 0 = stumpf (dann langsamer drehen). */
export function optimum(base, tier, blade = 1) {
  const slow = 1 - CUT.bluntSlow * (1 - clamp(Number(blade), 0, 1));
  return { n: base.vc * slow * 1000 / (Math.PI * diameter(tier)), f: base.f };
}

/** Bewertet eine Einstellung. du/dv: Abstand vom Bestpunkt in Glockenbreiten (+ = zu schnell / zu viel Vorschub). */
export function evaluate(base, tier, blade, n, f, out = {}) {
  const slow = 1 - CUT.bluntSlow * (1 - clamp(Number(blade), 0, 1));
  const nOpt = base.vc * slow * 1000 / (Math.PI * diameter(tier));
  const du = Math.log(n / nOpt) / CUT.sigmaN;
  const dv = Math.log(f / base.f) / CUT.sigmaF;
  const bell = Math.exp(-0.5 * (du * du + dv * dv + 2 * CUT.couple * du * dv));
  const eff = clamp((bell - CUT.floor) / (1 - CUT.floor), 0, 1);
  out.du = du; out.dv = dv; out.eff = eff;
  out.value = 1 + CUT.bonus.value * eff;       // Faktor auf das Geld pro Teil
  out.speed = 1 + CUT.bonus.speed * eff;       // Faktor auf das Schredder-Tempo
  out.wear = 1 - CUT.bonus.wear * eff;         // Faktor auf den Messerverschleiß
  out.shake = 1 - 0.8 * eff;                   // Laufruhe (1 = rattert wie bisher)
  out.sweet = eff >= CUT.sweet;
  return out;
}

const START_DIRS = [[1, -0.55], [-1, 0.6], [0.75, 0.8], [-0.7, -0.9]];
/** Werkseinstellung: für jedes Messer rund 37 % Effizienz, Richtung je Material anders. */
export function startSetting(base, tier, index = 0) {
  const [a, b] = START_DIRS[Math.abs(index) % START_DIRS.length];
  const k = Math.sqrt(CUT.startQ / (a * a + b * b + 2 * CUT.couple * a * b));
  const o = optimum(base, tier, 1);
  const n = o.n * Math.exp(a * k * CUT.sigmaN), f = snap('f', o.f * Math.exp(b * k * CUT.sigmaF));
  // Rundung aufs Raster ausgleichen: die Drehzahl nehmen, die am nächsten an 37 % liegt
  let best = snap('n', n), miss = 1;
  for (const w of [0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.15]) {
    const s = snap('n', n * w), m = Math.abs(evaluate(base, tier, 1, s, f).eff - 0.37);
    if (m < miss) { miss = m; best = s; }
  }
  return [best, f];
}

/** Grober Tabellenbuch-Bereich für vc (der Bestpunkt liegt drin, aber nicht in der Mitte). */
export function speedRange(base, index = 0) {
  const [lo, hi] = index % 2 ? [0.85, 1.5] : [0.65, 1.2];
  return [Math.round(base.vc * lo / 10) * 10, Math.round(base.vc * hi / 10) * 10];
}

/** Prüft gespeicherte Einstellungen: { material: [n, f] }, nur bekannte Materialien, geklemmt aufs Raster. */
export function cleanCut(raw, types) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const t of types) {
    const v = Object.hasOwn(raw, t) ? raw[t] : null;
    if (Array.isArray(v) && pos(v[0]) && pos(v[1])) out[t] = [snap('n', v[0]), snap('f', v[1])];
  }
  return out;
}

// ---------- Was der Zerspaner sieht ----------
const COLORS = [   // Anlauffarben nach Hitze (du)
  [-1.3, 0x7f858d], [-0.6, 0xb3aa92], [-0.2, 0xf0b93a], [0.2, 0xf5b22a], [0.65, 0xa8622c], [1.05, 0x7a3f96], [1.5, 0x2b62ff],
];
export function chipColor(du) {
  if (du <= COLORS[0][0]) return COLORS[0][1];
  for (let i = 1; i < COLORS.length; i++) {
    if (du > COLORS[i][0]) continue;
    const [a, ca] = COLORS[i - 1], [b, cb] = COLORS[i];
    const k = (du - a) / (b - a);
    const mix = (s) => Math.round(((ca >> s) & 255) + (((cb >> s) & 255) - ((ca >> s) & 255)) * k) << s;
    return mix(16) | mix(8) | mix(0);
  }
  return COLORS[COLORS.length - 1][1];
}

/** Befund in Worten: Spanfarbe, Spanform, Lauf und Richtungstipp. */
export function diagnose(ev) {
  const { du, dv, eff } = ev;
  const color = du > 1.25 ? 'blau, zu heiß' : du > 0.85 ? 'violett, heiß' : du > 0.35 ? 'bräunlich, warm'
    : du < -0.95 ? 'grau, stumpf' : du < -0.35 ? 'blass, zu kalt' : 'goldgelb';
  const form = dv > 0.95 ? 'grobe Brocken' : dv > 0.35 ? 'Bröckelspan'
    : dv < -0.95 ? 'langer Wirrspan' : dv < -0.35 ? 'Fließspan' : 'kurze Locken';
  const run = eff >= CUT.sweet ? 'läuft seidenweich' : eff > 0.75 ? 'läuft ruhig' : eff > 0.4 ? 'brummt' : 'rattert';
  let tip;
  if (eff >= CUT.sweet) tip = 'Passt! Genau so laufen lassen.';
  else if (Math.abs(du) >= Math.abs(dv)) {
    const much = Math.abs(du) > 0.95 ? 'deutlich' : 'etwas';
    tip = du > 0 ? `Der Span wird zu heiß: Drehzahl ${much} runter.` : `Das Messer drückt statt zu schneiden: Drehzahl ${much} rauf.`;
  } else {
    const much = Math.abs(dv) > 0.95 ? 'deutlich' : 'etwas';
    tip = dv > 0 ? `Der Span bricht zu grob: Vorschub ${much} runter.` : `Der Span wird zu lang und dünn: Vorschub ${much} rauf.`;
  }
  return { color, form, run, tip };
}

/**
 * Verbindet Rechnung und Spielstand.
 * scrap = CONFIG.scrap, getTier/getBlade = aktueller Stand, getStore = Objekt { material: [n, f] } (progress.cut).
 */
export function createCutting({ scrap, getTier, getBlade, getStore }) {
  const types = Object.keys(scrap);
  const info = {};
  types.forEach((t, index) => {
    info[t] = { index, base: baseOf(t, scrap[t]), label: labelOf(t, scrap[t]), color: scrap[t].color, fx: {}, tested: '', count: 0, startTier: 0, start: null };
  });
  let shown = null, shownTier = 0;
  const infoOf = (type) => info[type] || info[types[0]];
  const keyOf = (type) => { const s = api.get(type); return `${s[0]}|${s[1]}|${diameter(getTier())}`; };

  const api = {
    /** Materialien, die es auf dieser Werk-Stufe schon gibt (optionales Feld tier in CONFIG.scrap). */
    types() {
      const tier = getTier();
      if (tier !== shownTier) {
        shownTier = tier;
        shown = types.filter((t) => (Number(scrap[t].tier) || 1) <= tier);
        if (!shown.length) shown = types;
      }
      return shown;
    },
    info: infoOf,
    store: getStore,
    diameter: () => diameter(getTier()),
    /** Aktuelle Einstellung [n, f] (gespeichert oder Werkseinstellung). */
    get(type) {
      const saved = getStore()[type];
      if (saved) return saved;
      const i = infoOf(type), tier = getTier();
      if (i.startTier !== tier) { i.start = startSetting(i.base, tier, i.index); i.startTier = tier; }
      return i.start;
    },
    set(type, n, f) {
      if (!info[type]) return;
      const cur = api.get(type), nn = snap('n', n), ff = snap('f', f);
      if (nn === cur[0] && ff === cur[1]) return;
      getStore()[type] = [nn, ff];
      info[type].count = 0; info[type].tested = '';
    },
    /** Wirkung auf ein Teil dieses Materials (wiederverwendetes Objekt, nicht festhalten). */
    effect(type) {
      const i = infoOf(type), s = api.get(type);
      return evaluate(i.base, getTier(), getBlade(), s[0], s[1], i.fx);
    },
    range(type) { const i = infoOf(type); return speedRange(i.base, i.index); },
    /** Ein Teil wurde geschnitten: nach ein paar Teilen gilt die Einstellung als erprobt. */
    piece(type) {
      const i = infoOf(type);
      if (i.tested === '' && ++i.count >= CUT.tipPieces) i.tested = keyOf(type);
    },
    probe(type) { infoOf(type).tested = keyOf(type); },
    isTested(type) { const i = infoOf(type); return i.tested !== '' && i.tested === keyOf(type); },
  };
  return api;
}
