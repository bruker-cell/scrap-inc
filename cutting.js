// Schredder einstellen: Drehzahl und Vorschub pro Material, je 5 grobe Stufen. Reine Logik (in node testbar).
// Pauls Vorgabe: leicht und simpel, keine Formel. Schlechteste Einstellung = Faktor 1,0 (kein Ausschuss, keine Strafe).

export const CUT = {
  steps: 5,             // Stufen pro Regler (1 = langsam/wenig, 5 = schnell/viel)
  start: 3,             // beide Regler stehen anfangs in der Mitte
  effByMiss: [1, 0.7, 0.35],   // Effizienz bei 0, 1, 2 Stufen daneben; ab 3 kein Bonus
  bonus: { value: 0.35, speed: 0.25, wear: 0.40 },   // bei 100 %: +35 % Geld, 25 % schneller, 40 % weniger Verschleiß
};

const isStep = (x) => Number.isInteger(x) && x >= 1 && x <= CUT.steps;
const toStep = (x) => Math.max(1, Math.min(CUT.steps, Math.round(Number(x)) || CUT.start));

export function labelOf(type, cfg) {
  const l = cfg?.label?.one || cfg?.label;
  return (typeof l === 'string' && l) || type.charAt(0).toUpperCase() + type.slice(1);
}

/** Beste Stufen [Drehzahl, Vorschub] aus CONFIG.scrap (Feld cut). */
export function bestOf(cfg) {
  const c = cfg?.cut;
  return Array.isArray(c) && isStep(c[0]) && isStep(c[1]) ? c : [4, 4];
}

/** dn/df: Stufen daneben (+ = zu schnell / zu viel Vorschub). */
export function evaluate(best, n, f, out = {}) {
  out.dn = n - best[0]; out.df = f - best[1];
  const eff = CUT.effByMiss[Math.abs(out.dn) + Math.abs(out.df)] || 0;
  out.eff = eff;
  out.value = 1 + CUT.bonus.value * eff;       // Faktor auf das Geld pro Teil
  out.speed = 1 + CUT.bonus.speed * eff;       // Faktor auf das Schredder-Tempo
  out.wear = 1 - CUT.bonus.wear * eff;         // Faktor auf den Messerverschleiß
  out.shake = 1 - 0.8 * eff;                   // Laufruhe (1 = rattert)
  out.sweet = eff === 1;
  return out;
}

/** Ein einfacher Satz, was zu tun ist. */
export function tipOf({ dn, df }) {
  if (!dn && !df) return 'Perfekt! Genau so lassen.';
  if (Math.abs(dn) >= Math.abs(df)) return dn > 0 ? 'Zu schnell: Drehzahl runter.' : 'Zu langsam: Drehzahl rauf.';
  return df > 0 ? 'Zu viel auf einmal: Vorschub runter.' : 'Da geht mehr: Vorschub rauf.';
}

/** Spanfarbe: grau = zu langsam, gold = passt, blau = zu schnell. */
export function chipColor(dn) { return dn > 0 ? (dn > 1 ? 0x2b62ff : 0x7a3f96) : dn < 0 ? 0x8d9299 : 0xf5b22a; }

/** Prüft gespeicherte Einstellungen: { material: [n, f] }, nur bekannte Materialien und gültige Stufen. */
export function cleanCut(raw, types) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const t of types) {
    const v = Object.hasOwn(raw, t) ? raw[t] : null;
    if (Array.isArray(v) && isStep(v[0]) && isStep(v[1])) out[t] = [v[0], v[1]];
  }
  return out;
}

/** Verbindet Rechnung und Spielstand. getStore = Objekt { material: [n, f] } (progress.cut). */
export function createCutting({ scrap, getTier, getStore }) {
  const all = Object.keys(scrap), start = [CUT.start, CUT.start], info = {};
  for (const t of all) info[t] = { best: bestOf(scrap[t]), label: labelOf(t, scrap[t]), color: scrap[t].color, fx: {} };
  const infoOf = (type) => info[type] || info[all[0]];
  let shown = all, shownTier = 0;
  const get = (type) => getStore()[type] || start;
  return {
    /** Materialien, die es auf dieser Werk-Stufe schon gibt. */
    types() {
      const tier = getTier();
      if (tier !== shownTier) { shownTier = tier; shown = all.filter((t) => (scrap[t].tier || 1) <= tier); }
      return shown;
    },
    info: infoOf,
    store: getStore,
    get,
    set(type, n, f) { if (info[type]) getStore()[type] = [toStep(n), toStep(f)]; },
    /** Wirkung auf ein Teil dieses Materials (wiederverwendetes Objekt, nicht festhalten). */
    effect(type) { const i = infoOf(type), s = get(type); return evaluate(i.best, s[0], s[1], i.fx); },
  };
}
