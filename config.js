// Alle Spielwerte und der Skilltree an einer Stelle. Zum Balancen nur hier etwas ändern.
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
    throwMin: 10,          // Wurfgeschwindigkeit durchs Tor (m/s)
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
  // Tages-Events (ab Tag 2 aktiv)
  events: {
    gold:   { id: 'gold',   icon: '🌟', name: 'Gold-Lieferung',  desc: '+20 % Shiny-Chance',               color: '#ffd24a' },
    sturm:  { id: 'sturm',  icon: '🌪️', name: 'Sturm-Lieferung', desc: '+50 % Schrottteile pro Lieferung', color: '#3aa0ff' },
    krypto: { id: 'krypto', icon: '₿',  name: 'Krypto-Welle',    desc: '+8 % Lost-Bitcoin-Chance',         color: '#ff9c2a' },
    fieber: { id: 'fieber', icon: '🔥', name: 'Schredder-Fieber',desc: 'Schredder 30 % schneller',         color: '#ff5a4a' },
  },
};

export const TREE_SIZE = { width: 2000, height: 1400 };

export const BRANCHES = {
  kern:  { name: 'Werk',                  color: '#f5b82e' },
  blau:  { name: 'Logistik & Sauger',     color: '#3aa0ff' },
  rot:   { name: 'Schredder & Ofen',      color: '#ff5a4a' },
  gruen: { name: 'Lieferung & Automatik', color: '#5fd16a' },
  gelb:  { name: 'Geld, Glück & Bitcoin', color: '#ffd24a' },
};

// Skilltree-Netz (Koordinaten x/y auf 2000x1400 Canvas, Zentrum bei 1000, 700).
// max = max. Stufen (Standard 1), costStep = Aufpreis pro Stufe, shape = 'diamond' für Meilensteine.
export const SKILLS = [
  // ---------- ZENTRUM ----------
  { id: 'k0', branch: 'kern', icon: '🏭', name: 'Schrottwerk-Lizenz', desc: 'Dein Werk ist eröffnet. Von hier wachsen alle 4 Zweige.', cost: 0, max: 1, req: [], shape: 'diamond', x: 1000, y: 700, effect: { stat: 'valueMult', add: 0 } },

  // ---------- BLAU: LOGISTIK & SAUGER (Links & Oben-Links) ----------
  { id: 'b1',  branch: 'blau', icon: '🪣', name: 'Größerer Eimer',   desc: '+2 Plätze im Eimer pro Stufe',           cost: 1, costStep: 1, max: 4, req: ['k0'],       x: 840, y: 630, effect: { stat: 'slots', add: 2 } },
  { id: 'b2',  branch: 'blau', icon: '👟', name: 'Sicherheitsschuhe',desc: '+10 % Lauftempo pro Stufe',              cost: 1, costStep: 1, max: 4, req: ['b1'],       x: 700, y: 560, effect: { stat: 'speed', mul: 1.1 } },
  { id: 'b3',  branch: 'blau', icon: '🦾', name: 'Langer Arm',       desc: '+0,6 m Reichweite pro Stufe',            cost: 1, costStep: 1, max: 3, req: ['b1'],       x: 700, y: 710, effect: { stat: 'reach', add: 0.6 } },
  { id: 'b4',  branch: 'blau', icon: '🛢️', name: 'Riesen-Eimer',     desc: '+5 Plätze im Eimer pro Stufe',           cost: 2, costStep: 2, max: 3, req: ['b2'],       x: 540, y: 470, effect: { stat: 'slots', add: 5 } },
  { id: 'b5',  branch: 'blau', icon: '🧲', name: 'Magnet-Handschuh', desc: 'Schrott fliegt aus 2 m Entfernung an',   cost: 2, costStep: 2, max: 3, req: ['b3'],       x: 540, y: 710, effect: { stat: 'magnetRadius', add: 2.0 } },
  { id: 'b6',  branch: 'blau', icon: '💨', name: 'Werkstatt-Sprint', desc: '+15 % Lauftempo pro Stufe',              cost: 2, costStep: 2, max: 3, req: ['b2','b3'],  x: 560, y: 590, effect: { stat: 'speed', mul: 1.15 } },
  { id: 'b7',  branch: 'blau', icon: '🔫', name: 'Sauger-Kanone',    desc: 'MEILENSTEIN: Schrott per Strahl einsaugen & schießen', cost: 4, max: 1, req: ['b4','b6'], shape: 'diamond', x: 370, y: 530, effect: { stat: 'vacuumPower', add: 1 } },
  { id: 'b8',  branch: 'blau', icon: '🌀', name: 'Turbinen-Sog',     desc: 'Sauger-Strahl wirkt weiter & schneller', cost: 3, costStep: 2, max: 3, req: ['b7'],       x: 220, y: 450, effect: { stat: 'vacuumPower', add: 0.5 } },
  { id: 'b9',  branch: 'blau', icon: '🧺', name: 'Container-Tank',   desc: '+12 Plätze im Eimer pro Stufe',          cost: 3, costStep: 3, max: 3, req: ['b4'],       x: 370, y: 360, effect: { stat: 'slots', add: 12 } },
  { id: 'b10', branch: 'blau', icon: '⚡', name: 'Hyper-Magnet',     desc: '+3 m Magnet-Radius pro Stufe',           cost: 3, costStep: 2, max: 3, req: ['b5','b7'],  x: 240, y: 660, effect: { stat: 'magnetRadius', add: 3.0 } },
  { id: 'b11', branch: 'blau', icon: '🚀', name: 'Exoskelett',       desc: 'MEILENSTEIN: +25 % Tempo & +10 Eimer-Plätze', cost: 6, max: 1, req: ['b8','b10'], shape: 'diamond', x: 120, y: 550, effect: { stat: 'slots', add: 10 } },

  // ---------- ROT: SCHREDDER & OFEN (Rechts & Oben-Rechts) ----------
  { id: 'r1',  branch: 'rot',  icon: '⚙️', name: 'Schärfere Zähne',  desc: 'Schredder 15 % schneller pro Stufe',     cost: 1, costStep: 1, max: 4, req: ['k0'],       x: 1160, y: 630, effect: { stat: 'secondsPerPiece', mul: 0.85 } },
  { id: 'r2',  branch: 'rot',  icon: '🔩', name: 'Bessere Legierung',desc: '+15 % Verkaufswert pro Stufe',           cost: 1, costStep: 1, max: 4, req: ['r1'],       x: 1300, y: 560, effect: { stat: 'valueMult', add: 0.15 } },
  { id: 'r3',  branch: 'rot',  icon: '🛠️', name: 'Ölkreislauf',      desc: 'Schredder nochmal 15 % schneller',       cost: 1, costStep: 1, max: 3, req: ['r1'],       x: 1300, y: 710, effect: { stat: 'secondsPerPiece', mul: 0.85 } },
  { id: 'r4',  branch: 'rot',  icon: '💎', name: 'Präzisionsguss',   desc: '+25 % Verkaufswert pro Stufe',           cost: 2, costStep: 2, max: 3, req: ['r2'],       x: 1460, y: 470, effect: { stat: 'valueMult', add: 0.25 } },
  { id: 'r5',  branch: 'rot',  icon: '🔥', name: 'Schredder-Turbo',  desc: '20 % schnelleres Schreddern pro Stufe',  cost: 2, costStep: 2, max: 3, req: ['r2','r3'],  x: 1450, y: 590, effect: { stat: 'secondsPerPiece', mul: 0.8 } },
  { id: 'r6',  branch: 'rot',  icon: '💥', name: 'Doppel-Auswurf',   desc: '+10 % Chance auf doppelten Barren',     cost: 2, costStep: 2, max: 4, req: ['r3'],       x: 1460, y: 720, effect: { stat: 'critChance', add: 0.10 } },
  { id: 'r7',  branch: 'rot',  icon: '🏭', name: 'Zweiter Schredder',desc: 'MEILENSTEIN: zweiter Schredder in der Halle', cost: 5, max: 1, req: ['r4','r5'], shape: 'diamond', x: 1640, y: 530, effect: { stat: 'shredderCount', add: 1 } },
  { id: 'r8',  branch: 'rot',  icon: '🌋', name: 'Schmelzofen',      desc: '+40 % Verkaufswert pro Stufe',           cost: 3, costStep: 3, max: 3, req: ['r4'],       x: 1630, y: 360, effect: { stat: 'valueMult', add: 0.40 } },
  { id: 'r9',  branch: 'rot',  icon: '⚡', name: 'Starkstrom-Motor', desc: 'Schredder 25 % schneller pro Stufe',     cost: 3, costStep: 2, max: 3, req: ['r7'],       x: 1790, y: 460, effect: { stat: 'secondsPerPiece', mul: 0.75 } },
  { id: 'r10', branch: 'rot',  icon: '✨', name: 'Reinstmetall',     desc: '+15 % Crit-Chance auf Doppel-Auswurf',   cost: 3, costStep: 2, max: 3, req: ['r6','r7'],  x: 1780, y: 660, effect: { stat: 'critChance', add: 0.15 } },
  { id: 'r11', branch: 'rot',  icon: '👑', name: 'Mega-Zerkleinerer',desc: 'MEILENSTEIN: +100 % Wert & Turbo-Schredder', cost: 7, max: 1, req: ['r9','r10'], shape: 'diamond', x: 1890, y: 560, effect: { stat: 'valueMult', add: 1.0 } },

  // ---------- GRÜN: LIEFERUNG & AUTOMATIK (Oben) ----------
  { id: 'g1',  branch: 'gruen', icon: '🚚', name: 'Zweite Schicht',  desc: '+1 Lieferung pro Tag',                   cost: 1, costStep: 1, max: 3, req: ['k0'],       x: 1000, y: 520, effect: { stat: 'deliveries', add: 1 } },
  { id: 'g2',  branch: 'gruen', icon: '📦', name: 'Größere Ladung',  desc: '+3 Schrottteile pro Lieferung',          cost: 1, costStep: 1, max: 4, req: ['g1'],       x: 860, y: 410, effect: { stat: 'pieces', add: 3 } },
  { id: 'g3',  branch: 'gruen', icon: '⏱️', name: 'Längerer Tag',    desc: '+25 Sekunden pro Tag',                   cost: 1, costStep: 1, max: 4, req: ['g1'],       x: 1140, y: 410, effect: { stat: 'dayLength', add: 25 } },
  { id: 'g4',  branch: 'gruen', icon: '🚛', name: 'Nachtlieferung',  desc: '+2 Lieferungen pro Tag',                 cost: 2, costStep: 2, max: 3, req: ['g2'],       x: 740, y: 290, effect: { stat: 'deliveries', add: 2 } },
  { id: 'g5',  branch: 'gruen', icon: '🛤️', name: 'Förderband',      desc: 'MEILENSTEIN: Band rollt Schrott Richtung Schredder', cost: 4, max: 1, req: ['g2','g3'], shape: 'diamond', x: 1000, y: 310, effect: { stat: 'conveyorSpeed', add: 1 } },
  { id: 'g6',  branch: 'gruen', icon: '🏗️', name: 'Schwerlast-LKW',  desc: '+6 Schrottteile pro Lieferung',          cost: 2, costStep: 2, max: 3, req: ['g3'],       x: 1260, y: 290, effect: { stat: 'pieces', add: 6 } },
  { id: 'g7',  branch: 'gruen', icon: '⏩', name: 'Band-Antrieb',    desc: 'Förderband läuft schneller',             cost: 2, costStep: 2, max: 3, req: ['g5'],       x: 880, y: 180, effect: { stat: 'conveyorSpeed', add: 0.6 } },
  { id: 'g8',  branch: 'gruen', icon: '🤖', name: 'Sammel-Bot',      desc: 'MEILENSTEIN: Roboter sammelt selbst Schrott', cost: 5, max: 1, req: ['g5'], shape: 'diamond', x: 1120, y: 180, effect: { stat: 'botCount', add: 1 } },
  { id: 'g9',  branch: 'gruen', icon: '🤖', name: 'Zweiter Bot',     desc: 'Noch ein Sammel-Roboter in der Halle',   cost: 5, costStep: 4, max: 2, req: ['g8'],       x: 1280, y: 130, effect: { stat: 'botCount', add: 1 } },
  { id: 'g10', branch: 'gruen', icon: '🚢', name: 'Fracht-Konvoi',   desc: 'MEILENSTEIN: +10 Teile & +2 Lieferungen',cost: 6, max: 1, req: ['g4','g7'], shape: 'diamond', x: 700, y: 130, effect: { stat: 'pieces', add: 10 } },

  // ---------- GELB: GELD, GLÜCK & BITCOIN (Unten) ----------
  { id: 'y1',  branch: 'gelb', icon: '💵', name: 'Stammkunden',      desc: '+15 % Geld auf alles pro Stufe',         cost: 1, costStep: 1, max: 4, req: ['k0'],       x: 1000, y: 880, effect: { stat: 'valueMult', add: 0.15 } },
  { id: 'y2',  branch: 'gelb', icon: '🌟', name: 'Shiny-Schrott',    desc: '+8 % Chance auf glänzenden Doppel-Schrott', cost: 1, costStep: 1, max: 4, req: ['y1'],    x: 840, y: 980, effect: { stat: 'shinyChance', add: 0.08 } },
  { id: 'y3',  branch: 'gelb', icon: '🔥', name: 'Einwurf-Kombo',    desc: 'Schnelles Einwerfen gibt Kombo-Bonus',   cost: 1, costStep: 1, max: 3, req: ['y1'],       x: 1160, y: 980, effect: { stat: 'comboBonus', add: 0.15 } },
  { id: 'y4',  branch: 'gelb', icon: '🏦', name: 'Tageszinsen',      desc: '+5 % Zinsen auf dein Geld am Tagesende', cost: 2, costStep: 2, max: 3, req: ['y2'],       x: 680, y: 1070, effect: { stat: 'interestRate', add: 0.05 } },
  { id: 'y5',  branch: 'gelb', icon: '✨', name: 'Goldrausch',       desc: 'MEILENSTEIN: +15 % Shiny-Chance & +25 % Wert', cost: 4, max: 1, req: ['y2','y3'], shape: 'diamond', x: 1000, y: 1090, effect: { stat: 'shinyChance', add: 0.15 } },
  { id: 'y6',  branch: 'gelb', icon: '📈', name: 'Börsen-Kurs',      desc: '+30 % Verkaufswert pro Stufe',           cost: 2, costStep: 2, max: 3, req: ['y3'],       x: 1320, y: 1070, effect: { stat: 'valueMult', add: 0.30 } },
  { id: 'y7',  branch: 'gelb', icon: '💾', name: 'Bitcoin-Scanner',  desc: 'MEILENSTEIN: Findet Lost-Bitcoin-Platten im Schrott!', cost: 5, max: 1, req: ['y5'], shape: 'diamond', x: 1000, y: 1250, effect: { stat: 'bitcoinChance', add: 0.04 } },
  { id: 'y8',  branch: 'gelb', icon: '🪙', name: 'Krypto-Spürsinn',  desc: 'Mehr Lost-Bitcoins in Lieferungen',      cost: 3, costStep: 3, max: 3, req: ['y7'],       x: 820, y: 1290, effect: { stat: 'bitcoinChance', add: 0.03 } },
  { id: 'y9',  branch: 'gelb', icon: '🎰', name: 'Jackpot-Fieber',   desc: 'Kombo-Bonus & Shiny-Wert steigen stark', cost: 3, costStep: 2, max: 3, req: ['y7','y6'],  x: 1180, y: 1290, effect: { stat: 'comboBonus', add: 0.25 } },

  // ---------- QUERVERBINDUNGEN / HYBRID-KNOTEN ----------
  { id: 'x1',  branch: 'blau', icon: '🧤', name: 'Greifer-Training', desc: '+0,8 m Reichweite & +10 % Tempo',        cost: 2, costStep: 2, max: 2, req: ['b1','g2'],  x: 720, y: 410, effect: { stat: 'reach', add: 0.8 } },
  { id: 'x2',  branch: 'rot',  icon: '🔌', name: 'Industrie-Netz',   desc: 'Schredder schneller & +15 % Wert',       cost: 2, costStep: 2, max: 2, req: ['r1','g3'],  x: 1280, y: 410, effect: { stat: 'valueMult', add: 0.15 } },
  { id: 'x3',  branch: 'gelb', icon: '💳', name: 'Schrott-Rabatt',   desc: '+20 % Verkaufswert pro Stufe',           cost: 2, costStep: 2, max: 2, req: ['b3','y2'],  x: 690, y: 860, effect: { stat: 'valueMult', add: 0.20 } },
  { id: 'x4',  branch: 'rot',  icon: '🔋', name: 'Reststrom-Akku',   desc: '+20 s Tageslänge & +10 % Schreddertempo',cost: 2, costStep: 2, max: 2, req: ['r3','y3'],  x: 1310, y: 860, effect: { stat: 'dayLength', add: 20 } },
];
