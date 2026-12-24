// Fortschritt: Geld, Tag, Skillpunkte, gekaufte Skill-Stufen. Speichern im Browser (localStorage).
import { CONFIG, SKILLS, ACHIEVEMENTS, FINDS, PATENTS } from './config.js';
import { cleanGoals } from './goals-logic.js';
import { cleanCut } from './cutting.js';

const KEY = 'schrottwerk-save-v1';
const AUDIO_KEY = 'schrottwerk_audio_v1';
const DEFAULT_AUDIO_PREFS = Object.freeze({ muted: false, volume: 0.7 });

export const progress = {
  money: 0,
  day: 1,
  points: 0,
  tier: 1,
  totalEarned: 0,
  tierEarned: 0,          // Ertrag seit der letzten Werk-Stufe (für das Prestige-Ziel)
  levels: { k0: 1 },
  owned: new Set(['k0']), // Kompatibilität
  stats: emptyStats(),    // Lebenszeit-Statistik (bleibt bei Werk-Stufe)
  ach: [],                // freigeschaltete Erfolge (IDs)
  blade: 1,               // Schärfe der Schneidwerkzeuge (1 = scharf, 0 = stumpf)
  goals: cleanGoals(null), // Tagesaufträge, Zähler, Tutorial erledigt
  cut: {},                // Schnittwerte pro Material: { blech: [n, f] } (bleibt bei Werk-Stufe)
  finds: [],              // gefundene Fundstücke (IDs, bleiben für immer)
  dry: 0,                 // Wracks ohne Fund in Folge
  patents: [],            // gewählte Patente (IDs, bleiben für immer)
  titan: 0,               // fertige Bauteile des Riesenroboters (0 bis 6, bleiben für immer)
  pick: null,             // gewählte Lieferung: { day, tier, id, type }
};

function emptyStats() {
  // fastestDay = Sekunden bis die Halle nach der letzten Lieferung leer war (0 = noch keine Zeit)
  return { scrap: 0, bitcoins: 0, days: 0, bestDay: 0, fastestDay: 0, wrecks: 0 };
}

function cleanStats(raw) {
  const out = emptyStats();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const k of Object.keys(out)) {
    const n = Number(raw[k]);
    if (Number.isFinite(n) && n > 0) out[k] = k === 'fastestDay' ? Math.round(n * 10) / 10 : Math.floor(n);
  }
  return out;
}

function cleanAch(raw) {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter((id) => typeof id === 'string' && ACHIEVEMENTS.some((a) => a.id === id)))];
}

const cleanIds = (raw, list) => (Array.isArray(raw) ? list.map((x) => x.id).filter((id) => raw.includes(id)) : []);
const cleanInt = (raw, max) => Math.max(0, Math.min(max, Math.floor(Number(raw) || 0)));

function cleanPick(raw) {
  if (!raw || typeof raw !== 'object' || !Object.hasOwn(CONFIG.events, String(raw.id))) return null;
  const out = { day: Math.max(1, cleanInt(raw.day, 1e9)), tier: Math.max(1, cleanInt(raw.tier, 1e6)), id: raw.id };
  if (typeof raw.type === 'string' && Object.hasOwn(CONFIG.scrap, raw.type)) out.type = raw.type;
  return out;
}

/** Optionale Felder ab dem Abriss-Update. Fehlen sie (alte Speicherstände), gelten Startwerte. */
function cleanExtras(d) {
  return {
    finds: cleanIds(d.finds, FINDS),
    dry: cleanInt(d.dry, 99),
    patents: cleanIds(d.patents, PATENTS),
    titan: cleanInt(d.titan, CONFIG.titan.stages.length),
    pick: cleanPick(d.pick),
  };
}

function cleanBlade(raw) {
  const n = Number(raw);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, Math.round(n * 1000) / 1000)) : 1;
}

function syncOwned() {
  progress.owned = new Set(Object.keys(progress.levels).filter((id) => progress.levels[id] > 0));
}

function buildSnapshot() {
  return {
    v: 3,
    money: Math.max(0, progress.money | 0),
    day: Math.max(1, progress.day | 0),
    points: Math.max(0, progress.points | 0),
    tier: Math.max(1, progress.tier | 0),
    totalEarned: Math.max(Math.max(0, progress.money | 0), Math.floor(Number(progress.totalEarned) || 0)),
    tierEarned: Math.max(0, Math.floor(Number(progress.tierEarned) || 0)),
    levels: { ...progress.levels, k0: 1 },
    stats: cleanStats(progress.stats),
    ach: cleanAch(progress.ach),
    blade: cleanBlade(progress.blade),
    goals: cleanGoals(progress.goals),
    cut: cleanCut(progress.cut, Object.keys(CONFIG.scrap)),
    ...cleanExtras(progress),
  };
}

function validateAndMigrate(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) {
    return { ok: false, error: 'Speicherdaten sind kein gültiges Objekt.' };
  }
  if (d.v !== 1 && d.v !== 2 && d.v !== 3) {
    return { ok: false, error: 'Unbekannte Speicherstand-Version (erwartet v1–v3).' };
  }
  const numCheck = (val, min, label) => {
    if (val === undefined || val === null) return null;
    const n = Number(val);
    if (!Number.isFinite(n) || n < min) return `Ungültiger Wert für ${label}.`;
    return null;
  };
  const err =
    numCheck(d.money, 0, 'money') ||
    numCheck(d.day, 1, 'day') ||
    numCheck(d.points, 0, 'points') ||
    numCheck(d.tier, 1, 'tier') ||
    numCheck(d.totalEarned, 0, 'totalEarned') ||
    numCheck(d.tierEarned, 0, 'tierEarned');
  if (err) return { ok: false, error: err };

  if (d.levels !== undefined && (typeof d.levels !== 'object' || d.levels === null || Array.isArray(d.levels))) {
    return { ok: false, error: 'Ungültiges Feld levels.' };
  }
  if (d.owned !== undefined && !Array.isArray(d.owned)) {
    return { ok: false, error: 'Ungültiges Feld owned.' };
  }

  const money = Math.max(0, Math.floor(Number(d.money) || 0));
  const day = Math.max(1, Math.floor(Number(d.day) || 1));
  const points = Math.max(0, Math.floor(Number(d.points) || 0));
  const tier = Math.max(1, Math.floor(Number(d.tier) || 1));
  const totalEarned = Math.max(money, Math.floor(Number(d.totalEarned) || 0));
  // Alte Saves kennen tierEarned nicht: dann zählt wie früher der Gesamtertrag.
  const tierEarned = d.tierEarned === undefined || d.tierEarned === null
    ? totalEarned
    : Math.min(totalEarned, Math.max(0, Math.floor(Number(d.tierEarned) || 0)));
  const levels = { k0: 1 };

  if (d.levels && typeof d.levels === 'object') {
    for (const [id, rawLvl] of Object.entries(d.levels)) {
      const s = SKILLS.find((k) => k.id === id);
      const lvl = Math.floor(Number(rawLvl) || 0);
      if (s && lvl > 0) levels[id] = Math.min(s.max || 1, lvl);
    }
  } else if (Array.isArray(d.owned)) {
    for (const id of d.owned) {
      if (typeof id === 'string' && SKILLS.some((s) => s.id === id)) levels[id] = 1;
    }
  }

  return {
    ok: true,
    state: { v: 3, money, day, points, tier, totalEarned, tierEarned, levels, stats: cleanStats(d.stats), ach: cleanAch(d.ach), blade: cleanBlade(d.blade ?? 1), goals: cleanGoals(d.goals), cut: cleanCut(d.cut, Object.keys(CONFIG.scrap)), ...cleanExtras(d) },
  };
}

function applyState(state) {
  progress.money = state.money;
  progress.day = state.day;
  progress.points = state.points;
  progress.tier = state.tier;
  progress.totalEarned = state.totalEarned;
  progress.tierEarned = state.tierEarned;
  progress.stats = cleanStats(state.stats);
  progress.ach = cleanAch(state.ach);
  progress.blade = cleanBlade(state.blade ?? 1);
  progress.goals = cleanGoals(state.goals);
  progress.cut = cleanCut(state.cut, Object.keys(CONFIG.scrap));
  Object.assign(progress, cleanExtras(state));
  progress.levels = { ...state.levels, k0: 1 };
  syncOwned();
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return;
    const d = JSON.parse(raw);
    const res = validateAndMigrate(d);
    if (res.ok) applyState(res.state);
  } catch (e) { /* kein Speicherstand oder Speicher gesperrt: neu anfangen */ }
}

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(buildSnapshot()));
  } catch (e) { /* Speichern nicht möglich, Spiel läuft trotzdem */ }
}

/** Speichert nur die Schnittwerte in den vorhandenen Spielstand (mitten am Tag, ohne Geld und Tag anzufassen). */
export function saveCut() {
  try {
    const raw = localStorage.getItem(KEY);
    const d = raw ? JSON.parse(raw) : { ...buildSnapshot(), money: 0, totalEarned: 0, tierEarned: 0 };
    d.cut = cleanCut(progress.cut, Object.keys(CONFIG.scrap));
    localStorage.setItem(KEY, JSON.stringify(d));
  } catch (e) { /* Speichern nicht möglich, Spiel läuft trotzdem */ }
}

export function resetSave() {
  try { localStorage.removeItem(KEY); } catch (e) { /* egal */ }
}

/** Exportiert den aktuellen Speicherstand als kompakten JSON-String inkl. Version & Zeitstempel. */
export function exportSaveString() {
  const snap = buildSnapshot();
  return JSON.stringify({
    ...snap,
    exportedAt: new Date().toISOString(),
  });
}

/** Validiert & migriert einen exportierten JSON-String (v1/v2/v3), übernimmt ihn und speichert ihn. */
export function importSaveString(raw) {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { ok: false, error: 'Bitte zuerst einen Speicherstand-Text einfügen.' };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw.trim());
  } catch (e) {
    return { ok: false, error: 'Ungültiges JSON-Format.' };
  }
  const res = validateAndMigrate(parsed);
  if (!res.ok) return res;
  applyState(res.state);
  save();
  return { ok: true, state: buildSnapshot() };
}

function clampVolume(v, fallback = DEFAULT_AUDIO_PREFS.volume) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, Math.round(n * 1000) / 1000));
}

/** Lädt Audio-Einstellungen (Stummschaltung & Lautstärke 0..1) aus localStorage. */
export function loadAudioPrefs() {
  try {
    const raw = localStorage.getItem(AUDIO_KEY);
    if (!raw) return { ...DEFAULT_AUDIO_PREFS };
    const d = JSON.parse(raw);
    if (!d || typeof d !== 'object') return { ...DEFAULT_AUDIO_PREFS };
    return {
      muted: Boolean(d.muted),
      volume: clampVolume(d.volume, DEFAULT_AUDIO_PREFS.volume),
    };
  } catch (e) {
    return { ...DEFAULT_AUDIO_PREFS };
  }
}

/** Speichert Audio-Einstellungen ({ muted, volume }) in localStorage und gibt die bereinigten Werte zurück. */
export function saveAudioPrefs(prefs = {}) {
  const prev = loadAudioPrefs();
  const next = {
    muted: prefs && typeof prefs.muted === 'boolean' ? prefs.muted : prev.muted,
    volume: prefs && prefs.volume !== undefined ? clampVolume(prefs.volume, prev.volume) : prev.volume,
  };
  try {
    localStorage.setItem(AUDIO_KEY, JSON.stringify(next));
  } catch (e) { /* Speichern nicht möglich, Spiel läuft trotzdem */ }
  return next;
}

const base = () => ({
  slots: CONFIG.bucket.slots,
  speed: CONFIG.player.speed,
  reach: CONFIG.player.reach,
  secondsPerPiece: CONFIG.machine.secondsPerPiece,
  valueMult: 1,
  deliveries: CONFIG.day.deliveries,
  pieces: CONFIG.day.piecesPerDelivery,
  deliveryGap: CONFIG.day.deliveryGapSec,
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
  for (const f of FINDS) {
    if (f.stat !== name || !progress.finds.includes(f.id)) continue;
    if (f.add) add += f.add;
    if (f.mul) mul *= f.mul;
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

/** Skill voll ausgebaut? Dann gilt seine Extra-Fähigkeit (MASTERY in config.js). */
export function mastered(id) {
  const s = SKILLS.find((k) => k.id === id);
  return Boolean(s) && levelOf(id) >= maxLevelOf(s);
}

export function hasPatent(id) {
  return progress.patents.includes(id);
}

/** So viele Patente darf man noch wählen (eins pro Werk-Ausbau). */
export function patentsOpen() {
  return Math.max(0, Math.min(PATENTS.length, (progress.tier || 1) - 1) - progress.patents.length);
}

function applyPatent(p) {
  if (p.level) progress.levels[p.level] = Math.max(1, levelOf(p.level));
  progress.money += p.money || 0;
  progress.points += p.points || 0;
}

/** Patent wählen: gilt sofort und nach jedem weiteren Werk-Ausbau. */
export function choosePatent(id) {
  const p = PATENTS.find((x) => x.id === id);
  if (!p || hasPatent(id) || patentsOpen() < 1) return false;
  progress.patents.push(id);
  applyPatent(p);
  syncOwned();
  save();
  return true;
}

/** Nächstes Bauteil des Riesenroboters oder null, wenn er fertig ist. */
export function titanNext() {
  return CONFIG.titan.stages[progress.titan] || null;
}

export function titanMult() {
  return 1 + CONFIG.titan.bonus * progress.titan;
}

export function buyTitan() {
  const next = titanNext();
  if (!next || progress.money < next.price) return false;
  progress.money -= next.price;
  progress.titan += 1;
  save();
  return true;
}

export function costOf(s) {
  const lvl = levelOf(s.id);
  return (s.cost || 0) + lvl * (s.costStep || 0);
}

export function isUnlocked(s) {
  return s.req.every((r) => levelOf(r) > 0);
}

/** Maschinen-Knoten kosten Geld statt Punkte. */
export function isMoneyNode(s) {
  return Number(s.price) > 0;
}

export function priceOf(s) {
  return (s.price || 0) + levelOf(s.id) * (s.priceStep || 0);
}

/** Prestige-Sperre: Knoten mit tier > Werk-Stufe sind noch zu. */
export function tierLocked(s) {
  return (s.tier || 1) > (progress.tier || 1);
}

/** Preis fürs volle Nachschleifen (wächst mit dem Verkaufswert, damit es später nicht zu billig wird). */
export function sharpenCost() {
  const blunt = 1 - cleanBlade(progress.blade);
  if (blunt < 0.005) return 0;
  return Math.max(1, Math.ceil(blunt * (CONFIG.wear?.sharpenCost ?? 400) * Math.max(1, stat('valueMult'))));
}

export function sharpen() {
  const cost = sharpenCost();
  if (!cost || progress.money < cost) return false;
  progress.money -= cost;
  progress.blade = 1;
  save();
  return true;
}

/** Gibt es im Baum noch etwas, das man sich gerade leisten kann? */
export function anyBuyable() {
  return SKILLS.some((s) => canBuy(s.id));
}

function prestigeTargetForTier(tier) {
  const cfg = CONFIG.prestige || {};
  const baseTarget = Number.isFinite(cfg.baseTarget) ? cfg.baseTarget : 4000;
  const tierScale = Number.isFinite(cfg.tierScale) ? cfg.tierScale : 1.8;
  const t = Math.max(1, Math.floor(Number(tier) || 1));
  return Math.round(baseTarget * Math.pow(tierScale, t - 1));
}

export function prestigeMult() {
  const bonusPerTier = Number.isFinite(CONFIG.prestige?.bonusPerTier) ? CONFIG.prestige.bonusPerTier : 0.5;
  return 1 + Math.max(0, (progress.tier || 1) - 1) * (bonusPerTier + rawStat('prestigeBonus') * 0.2);
}

export function prestigeTarget() {
  return prestigeTargetForTier(progress.tier || 1);
}

export function boughtSkillCount() {
  return SKILLS.filter((s) => s.id !== 'k0' && levelOf(s.id) > 0).length;
}

export function canPrestige() {
  return (progress.tierEarned || 0) >= prestigeTarget() || boughtSkillCount() >= minSkillsForPrestige();
}

export function doPrestige() {
  const startPts = Number.isFinite(CONFIG.prestige?.startPointsPerTier) ? CONFIG.prestige.startPointsPerTier : 3;
  progress.tier = (progress.tier || 1) + 1;
  progress.day = 1;
  progress.money = 0;
  progress.tierEarned = 0;
  progress.levels = { k0: 1 };
  progress.blade = 1;
  progress.goals.today = null;   // neue Werk-Stufe: neue Aufträge, Zähler bleiben
  progress.points = (progress.tier - 1) * startPts;
  progress.pick = null;
  for (const p of PATENTS) if (hasPatent(p.id)) applyPatent(p);
  syncOwned();
  save();
  return progress.tier;
}

const MILESTONE_ORDER = ['b1', 'g5', 'b7', 'g8', 'r8', 'r7', 'r18', 'g11'];

/**
 * Findet den nächsten noch nicht gekauften Schlüssel-Meilenstein in sinnvoller Reihenfolge
 * (Eimer → Förderband → Sauger-Kanone → Sammel-Bot → Schmelzofen → 2. Schredder → Presse → Überkopf-Kran → Prestige).
 * @param {typeof progress} [prog=progress]
 * @returns {{ id: string, name: string, icon: string, cost: number, remaining: number, pct: number, unit: 'Pkt'|'$' } | null}
 */
export function getNextMilestone(prog = progress) {
  const p = prog || progress;
  const levels = p && typeof p.levels === 'object' && p.levels ? p.levels : {};
  const owned = p && p.owned instanceof Set ? p.owned : null;
  const pts = Math.max(0, Number(p?.points) || 0);
  const cash = Math.max(0, Number(p?.money) || 0);
  const tierNow = Math.max(1, Math.floor(Number(p?.tier) || 1));

  for (const id of MILESTONE_ORDER) {
    const s = SKILLS.find((k) => k.id === id);
    if (!s) continue;
    const isBought = (Number(levels[id]) || 0) > 0 || (owned ? owned.has(id) : false);
    if (!isBought && (s.tier || 1) <= tierNow) {
      const money = Number(s.price) > 0;
      const cost = Math.max(0, Number(money ? s.price : s.cost) || 0);
      const have = money ? cash : pts;
      const remaining = Math.max(0, cost - have);
      const pct = cost > 0 ? Math.max(0, Math.min(100, Math.round((have / cost) * 100))) : 100;
      return {
        id: s.id,
        name: s.name,
        icon: s.icon || '',
        cost,
        remaining,
        pct,
        unit: money ? '$' : 'Pkt',
      };
    }
  }

  const tier = Math.max(1, Math.floor(Number(p?.tier) || 1));
  const target = prestigeTargetForTier(tier);
  const earned = Math.max(0, Number(p?.tierEarned) || 0);
  if (earned < target) {
    const remaining = Math.max(0, target - earned);
    const pct = target > 0 ? Math.max(0, Math.min(100, Math.round((earned / target) * 100))) : 100;
    return {
      id: 'prestige',
      name: `Werk-Stufe ${tier + 1}`,
      icon: '🏆',
      cost: target,
      remaining,
      pct,
      unit: '$',
    };
  }

  const stage = CONFIG.titan.stages[p?.titan || 0];
  if (stage) {
    return {
      id: 'titan',
      name: `Riesenroboter: ${stage.name}`,
      icon: '🤖',
      cost: stage.price,
      remaining: Math.max(0, stage.price - cash),
      pct: Math.min(100, Math.round((cash / stage.price) * 100)),
      unit: '$',
    };
  }
  return null;
}

/** Zählt ein fertig verarbeitetes Schrottteil (und ob es ein Lost-Bitcoin war). */
export function recordScrap(item) {
  const st = progress.stats || (progress.stats = emptyStats());
  st.scrap += 1;
  if (item && typeof item === 'object' && item.bitcoin) st.bitcoins += 1;
}

/** Trägt einen geschafften Tag ein: Tagesgeld und ggf. Zeit bis die Halle leer war (Sekunden). */
export function recordDay(earned, clearSec) {
  const st = progress.stats || (progress.stats = emptyStats());
  st.days += 1;
  st.bestDay = Math.max(st.bestDay, Math.floor(Math.max(0, Number(earned) || 0)));
  const sec = Number(clearSec);
  if (Number.isFinite(sec) && sec > 0 && (!st.fastestDay || sec < st.fastestDay)) st.fastestDay = Math.round(sec * 10) / 10;
}

function achValue(a) {
  if (a.stat === 'tier') return progress.tier || 1;
  if (a.stat === 'finds') return progress.finds.length;
  if (a.stat === 'titan') return progress.titan;
  return Number(progress.stats?.[a.stat]) || 0;
}

/** Fortschritt eines Erfolgs: { done, cur, goal }. */
export function achievementState(a) {
  const cur = achValue(a);
  const done = (progress.ach || []).includes(a.id);
  return { done, cur, goal: a.max !== undefined ? a.max : a.min };
}

/** Prüft alle Erfolge und gibt die neu freigeschalteten zurück. */
export function checkAchievements() {
  if (!Array.isArray(progress.ach)) progress.ach = [];
  const fresh = [];
  for (const a of ACHIEVEMENTS) {
    if (progress.ach.includes(a.id)) continue;
    const v = achValue(a);
    const ok = a.max !== undefined ? (v > 0 && v < a.max) : v >= a.min;
    if (ok) { progress.ach.push(a.id); fresh.push(a); }
  }
  return fresh;
}

/** Bucht verdientes Geld: zählt für den Gesamtertrag und für das Ziel der nächsten Werk-Stufe. */
export function addEarned(amount) {
  const n = Math.max(0, Number(amount) || 0);
  progress.totalEarned = (progress.totalEarned || 0) + n;
  progress.tierEarned = (progress.tierEarned || 0) + n;
}

export function minSkillsForPrestige() {
  const { minSkills = 14, minSkillsPerTier = 0 } = CONFIG.prestige || {};
  return Math.min(SKILLS.length - 1, minSkills + minSkillsPerTier * ((progress.tier || 1) - 1));
}

/** Aktueller Wert einer Eigenschaft = Grundwert plus alle gekauften Skill-Stufen (inkl. Prestige). */
export function stat(name) {
  const val = rawStat(name);
  return name === 'valueMult' ? val * prestigeMult() * titanMult() : val;
}

export function canBuy(id) {
  const s = SKILLS.find((k) => k.id === id);
  if (!s) return false;
  const lvl = levelOf(id);
  if (lvl >= maxLevelOf(s) || !isUnlocked(s) || tierLocked(s)) return false;
  return isMoneyNode(s) ? progress.money >= priceOf(s) : progress.points >= costOf(s);
}

export function buy(id) {
  if (!canBuy(id)) return false;
  const s = SKILLS.find((k) => k.id === id);
  if (isMoneyNode(s)) progress.money -= priceOf(s);
  else progress.points -= costOf(s);
  progress.levels[id] = levelOf(id) + 1;
  syncOwned();
  save();
  return true;
}
