// Fortschritt: Geld, Tag, Skillpunkte, gekaufte Skill-Stufen. Speichern im Browser (localStorage).
import { CONFIG, SKILLS } from './config.js';

const KEY = 'schrottwerk-save-v1';
export const progress = {
  money: 0,
  day: 1,
  points: 0,
  tier: 1,
  totalEarned: 0,
  levels: { k0: 1 },
  owned: new Set(['k0']), // Kompatibilität
};

function syncOwned() {
  progress.owned = new Set(Object.keys(progress.levels).filter((id) => progress.levels[id] > 0));
}

export function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && (d.v === 1 || d.v === 2 || d.v === 3)) {
      progress.money = d.money | 0;
      progress.day = Math.max(1, d.day | 0);
      progress.points = Math.max(0, d.points | 0);
      progress.tier = Math.max(1, (d.tier | 0) || 1);
      progress.totalEarned = Math.max(progress.money, Number(d.totalEarned) || 0);
      progress.levels = { k0: 1 };
      if (d.levels && typeof d.levels === 'object') {
        for (const [id, lvl] of Object.entries(d.levels)) {
          const s = SKILLS.find((k) => k.id === id);
          if (s && lvl > 0) progress.levels[id] = Math.min(s.max || 1, lvl | 0);
        }
      } else if (Array.isArray(d.owned)) {
        for (const id of d.owned) {
          if (SKILLS.some((s) => s.id === id)) progress.levels[id] = 1;
        }
      }
      syncOwned();
    }
  } catch (e) { /* kein Speicherstand oder Speicher gesperrt: neu anfangen */ }
}

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify({
      v: 3,
      money: progress.money,
      day: progress.day,
      points: progress.points,
      tier: progress.tier,
      totalEarned: progress.totalEarned,
      levels: progress.levels,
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
  magnetRadius: 0,
  vacuumPower: 0,
  vacuumCone: 1,
  critChance: 0,
  shinyChance: 0,
  comboBonus: 0,
  interestRate: 0,
  bitcoinChance: 0,
  bitcoinMult: 1,
  eventBoost: 1,
  prestigeBonus: 0,
  conveyorSpeed: 0,
  botCount: 0,
  botSpeed: 1,
  craneLevel: 0,
  craneSpeed: 1,
  craneCap: 3,
  shredderCount: 1,
  pressPower: 1,
  pressBonus: 0,
  furnaceBonus: 0,
});

function rawStat(name) {
  let add = 0, mul = 1;
  for (const s of SKILLS) {
    const lvl = levelOf(s.id);
    if (!lvl || !s.effect || s.effect.stat !== name) continue;
    if (s.effect.add) add += s.effect.add * lvl;
    if (s.effect.mul) mul *= Math.pow(s.effect.mul, lvl);
  }
  const baseVal = base()[name];
  const val = ((Number.isFinite(baseVal) ? baseVal : 0) + add) * mul;
  return Number.isFinite(val) ? val : 0;
}

export function levelOf(id) {
  return progress.levels[id] || 0;
}

export function maxLevelOf(s) {
  return s.max || 1;
}

export function costOf(s) {
  const lvl = levelOf(s.id);
  return (s.cost || 0) + lvl * (s.costStep || 0);
}

export function isUnlocked(s) {
  return s.req.every((r) => levelOf(r) > 0);
}

export function prestigeMult() {
  return 1 + Math.max(0, (progress.tier || 1) - 1) * (0.5 + rawStat('prestigeBonus') * 0.2);
}

export function prestigeTarget() {
  return 2500 * Math.max(1, progress.tier || 1);
}

export function boughtSkillCount() {
  return SKILLS.filter((s) => s.id !== 'k0' && levelOf(s.id) > 0).length;
}

export function canPrestige() {
  return (progress.totalEarned || 0) >= prestigeTarget() || boughtSkillCount() >= 10;
}

export function doPrestige() {
  progress.tier = (progress.tier || 1) + 1;
  progress.day = 1;
  progress.money = 0;
  progress.levels = { k0: 1 };
  progress.points = (progress.tier - 1) * 3;
  syncOwned();
  save();
  return progress.tier;
}

/** Aktueller Wert einer Eigenschaft = Grundwert plus alle gekauften Skill-Stufen (inkl. Prestige). */
export function stat(name) {
  const val = rawStat(name);
  return name === 'valueMult' ? val * prestigeMult() : val;
}

export function canBuy(id) {
  const s = SKILLS.find((k) => k.id === id);
  if (!s) return false;
  const lvl = levelOf(id);
  return lvl < maxLevelOf(s) && progress.points >= costOf(s) && isUnlocked(s);
}

export function buy(id) {
  if (!canBuy(id)) return false;
  const s = SKILLS.find((k) => k.id === id);
  progress.points -= costOf(s);
  progress.levels[id] = levelOf(id) + 1;
  syncOwned();
  save();
  return true;
}
