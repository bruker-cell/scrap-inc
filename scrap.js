// Schrott-Auswahl und Bereichs-Boni als reine Rechenfunktionen (ohne three.js, damit node sie testen kann).
import { CONFIG } from './config.js';

const TYPES = Object.keys(CONFIG.scrap);

/** Ist die Schrottart auf dieser Werk-Stufe schon freigeschaltet? */
export function scrapUnlocked(type, tier) { return (CONFIG.scrap[type]?.tier || 1) <= tier; }

/** Summe der Chancen aller freigeschalteten Arten (zum Normieren). */
export function chanceSum(tier) {
  let sum = 0;
  for (const t of TYPES) if (scrapUnlocked(t, tier)) sum += CONFIG.scrap[t].chance;
  return sum;
}

/** Zieht eine Schrottart passend zur Werk-Stufe. r = Zufallszahl 0..1 */
export function rollScrapType(tier, r = Math.random()) {
  r *= chanceSum(tier);
  let last = TYPES[0];
  for (const t of TYPES) {
    if (!scrapUnlocked(t, tier)) continue;
    last = t;
    r -= CONFIG.scrap[t].chance;
    if (r < 0) return t;
  }
  return last;
}

/** Durchschnitt pro geliefertem Teil auf dieser Werk-Stufe (key = 'value' oder 'weight'). */
export function scrapMean(tier, key = 'value') {
  let sum = 0;
  for (const t of TYPES) if (scrapUnlocked(t, tier)) sum += CONFIG.scrap[t].chance * CONFIG.scrap[t][key];
  return sum / chanceSum(tier);
}

/** Sterne eines Bereichs (0 = Kabel, 1 = Akku, 2 = Titan): ab starTier bekommt reihum pro Stufe einer einen Stern. */
export function areaStars(index, tier) {
  return Math.max(0, Math.floor((tier - CONFIG.areas.starTier - index) / 3) + 1);
}

/** Wert-Faktor der Spezialmaschine, z. B. 1.6 */
export function areaMult(index, tier) {
  return 1 + CONFIG.areas.bonus + CONFIG.areas.starBonus * areaStars(index, tier);
}
