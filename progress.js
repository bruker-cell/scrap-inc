// Fortschritt: Geld, Tag, Skillpunkte, gekaufte Skills. Speichern im Browser (localStorage).
import { CONFIG, SKILLS } from './config.js';

const KEY = 'schrottwerk-save-v1';
export const progress = { money: 0, day: 1, points: 0, owned: new Set() };

export function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && d.v === 1) {
      progress.money = d.money | 0;
      progress.day = Math.max(1, d.day | 0);
      progress.points = Math.max(0, d.points | 0);
      progress.owned = new Set((d.owned || []).filter((id) => SKILLS.some((s) => s.id === id)));
    }
  } catch (e) { /* kein Speicherstand oder Speicher gesperrt: neu anfangen */ }
}

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify({
      v: 1, money: progress.money, day: progress.day, points: progress.points, owned: [...progress.owned],
    }));
  } catch (e) { /* Speichern nicht möglich, Spiel läuft trotzdem */ }
}

export function resetSave() {
  try { localStorage.removeItem(KEY); } catch (e) { /* egal */ }
}

const base = () => ({
  slots: CONFIG.bucket.slots,
  speed: CONFIG.player.speed,
  reach: CONFIG.player.reach,
  secondsPerPiece: CONFIG.machine.secondsPerPiece,
  valueMult: 1,
  deliveries: CONFIG.day.deliveries,
  pieces: CONFIG.day.piecesPerDelivery,
  dayLength: CONFIG.day.lengthSec,
});

/** Aktueller Wert einer Eigenschaft = Grundwert plus alle gekauften Skills. */
export function stat(name) {
  let add = 0, mul = 1;
  for (const s of SKILLS) {
    if (!progress.owned.has(s.id) || s.effect.stat !== name) continue;
    add += s.effect.add || 0;
    mul *= s.effect.mul || 1;
  }
  return (base()[name] + add) * mul;
}

export function canBuy(id) {
  const s = SKILLS.find((k) => k.id === id);
  return !!s && !progress.owned.has(id) && progress.points >= s.cost && s.req.every((r) => progress.owned.has(r));
}

export function buy(id) {
  if (!canBuy(id)) return false;
  progress.points -= SKILLS.find((k) => k.id === id).cost;
  progress.owned.add(id);
  save();
  return true;
}
