// Alle Spielwerte an einer Stelle. Zum Balancen nur hier etwas ändern.
export const CONFIG = {
  day: {
    lengthSec: 90,         // Länge eines Tages in Sekunden
    deliveries: 3,         // Lieferungen pro Tag (später bis 10)
    announceSec: 4,        // so lange läuft der Ton, bevor das Tor aufgeht
    piecesPerDelivery: 9,  // Schrottteile pro Lieferung
    gateOpenSec: 8,        // so lange bleibt das Tor offen
  },
  delivery: {
    gravity: 18,           // Fallbeschleunigung der Schrottteile
    throwMin: 10,           // Wurfgeschwindigkeit durchs Tor (m/s)
    throwMax: 14,
  },
  player: {
    speed: 5,              // Meter pro Sekunde
    eyeHeight: 1.7,
    reach: 3.6,            // Reichweite der Werkzeuge
  },
  bucket: {
    slots: 8,              // Eimer-Kapazität
  },
  machine: {
    secondsPerPiece: 1.6,  // Dauer pro Teil im Schredder
  },
  scrap: {
    // weight = belegte Eimer-Plätze, value = Geld pro Teil, chance = Anteil an Lieferung
    blech:      { weight: 1, value: 10, chance: 0.55, color: 0xb9c2cc, product: 'stahl' },
    motor:      { weight: 2, value: 25, chance: 0.30, color: 0xd9531e, product: 'kupfer' },
    elektronik: { weight: 1, value: 60, chance: 0.15, color: 0x2fa8d8, product: 'gold' },
  },
  // Was aus dem Schredder kommt
  products: {
    stahl:  { shape: 'barren', color: 0xaeb7c2 },
    kupfer: { shape: 'barren', color: 0xc9733a },
    gold:   { shape: 'muenze', color: 0xffc83a },
  },
  // Optik
  graphics: {
    exposure: 1.0,         // Gesamthelligkeit
    envIntensity: 0.7,     // Metall-Spiegelung
    shadowMap: 2048,       // Schattenqualität (1024 für schwache Handys)
    dustMotes: 160,        // schwebender Staub
    headBob: 0.035,        // Kopfwippen beim Laufen (0 = aus)
  },
  // Skillpunkte nach jedem Tag
  tree: {
    pointsPerDay: 2,       // Grundpunkte
    moneyPerPoint: 150,    // zusätzlich 1 Punkt pro so viel verdientes Geld
  },
};

// Skilltree. Effekte: add = addieren, mul = multiplizieren.
// Werte (stat): slots, speed, reach, secondsPerPiece, valueMult, deliveries, pieces, dayLength
// x/y = Position im Baum in Prozent.
export const BRANCHES = {
  blau: { name: 'Logistik',   color: '#3aa0ff' },
  rot:  { name: 'Maschinen',  color: '#ff5a4a' },
  gruen:{ name: 'Lieferungen',color: '#5fd16a' },
};
export const SKILLS = [
  { id: 'b1', branch: 'blau', icon: '🪣', name: 'Größerer Eimer',  desc: '+2 Plätze im Eimer',          cost: 1, req: [],     effect: { stat: 'slots', add: 2 },            x: 20, y: 20 },
  { id: 'b2', branch: 'blau', icon: '👟', name: 'Sicherheitsschuhe', desc: '10 % schneller laufen',      cost: 1, req: ['b1'], effect: { stat: 'speed', mul: 1.1 },          x: 10, y: 46 },
  { id: 'b3', branch: 'blau', icon: '🦾', name: 'Langer Arm',      desc: '+0,6 m Reichweite',           cost: 1, req: ['b1'], effect: { stat: 'reach', add: 0.6 },          x: 30, y: 46 },
  { id: 'b4', branch: 'blau', icon: '🛢️', name: 'Riesen-Eimer',    desc: '+3 Plätze im Eimer',          cost: 2, req: ['b2'], effect: { stat: 'slots', add: 3 },            x: 10, y: 74 },
  { id: 'r1', branch: 'rot',  icon: '⚙️', name: 'Schärfere Zähne', desc: 'Schredder 15 % schneller',    cost: 1, req: [],     effect: { stat: 'secondsPerPiece', mul: 0.85 }, x: 50, y: 20 },
  { id: 'r2', branch: 'rot',  icon: '🔩', name: 'Bessere Legierung', desc: '+15 % Verkaufswert',        cost: 1, req: ['r1'], effect: { stat: 'valueMult', add: 0.15 },     x: 42, y: 46 },
  { id: 'r3', branch: 'rot',  icon: '🛠️', name: 'Ölkreislauf',     desc: 'Schredder nochmal 15 % schneller', cost: 1, req: ['r1'], effect: { stat: 'secondsPerPiece', mul: 0.85 }, x: 58, y: 46 },
  { id: 'r4', branch: 'rot',  icon: '💎', name: 'Präzisionsfertigung', desc: '+25 % Verkaufswert',      cost: 2, req: ['r2'], effect: { stat: 'valueMult', add: 0.25 },     x: 42, y: 74 },
  { id: 'g1', branch: 'gruen',icon: '🚚', name: 'Zweite Schicht',  desc: '+1 Lieferung pro Tag',         cost: 1, req: [],     effect: { stat: 'deliveries', add: 1 },        x: 80, y: 20 },
  { id: 'g2', branch: 'gruen',icon: '📦', name: 'Größere Ladung',  desc: '+3 Teile pro Lieferung',       cost: 1, req: ['g1'], effect: { stat: 'pieces', add: 3 },            x: 72, y: 46 },
  { id: 'g3', branch: 'gruen',icon: '⏱️', name: 'Längerer Tag',    desc: '+30 Sekunden pro Tag',         cost: 1, req: ['g1'], effect: { stat: 'dayLength', add: 30 },        x: 88, y: 46 },
  { id: 'g4', branch: 'gruen',icon: '🚛', name: 'Nachtlieferung',  desc: '+1 Lieferung pro Tag',         cost: 2, req: ['g2'], effect: { stat: 'deliveries', add: 1 },        x: 72, y: 74 },
];
