// Alle Spielwerte und der Skilltree an einer Stelle. Zum Balancen nur hier etwas ändern.
export const CONFIG = {
  day: {
    firstDeliverySec: 6,   // erste Lieferung nach so vielen Sekunden
    deliveryGapSec: 25,    // Abstand zwischen zwei Lieferungen (kein Tages-Timer mehr: Tag endet nach der letzten Lieferung)
    deliveries: 3,         // Lieferungen pro Tag (später bis 10)
    announceSec: 4,        // so lange läuft der Ton, bevor das Tor aufgeht
    piecesPerDelivery: 10, // Schrottteile pro Lieferung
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
    // tier = ab dieser Werk-Stufe, label = Name (one/many), cut = beste Stufen [Drehzahl, Vorschub] von 1 bis 5
    // Chancen werden auf die freigeschalteten Arten normiert (Rechnung: tools/tests/scrap.test.mjs)
    blech:      { weight: 1, value: 12, chance: 0.55, color: 0xb9c2cc, product: 'stahl',  tier: 1, label: { one: 'Dose', many: 'Dosen' }, cut: [4, 4] },
    motor:      { weight: 2, value: 28, chance: 0.30, color: 0xd9531e, product: 'kupfer', tier: 1, label: { one: 'Motor', many: 'Motoren' }, cut: [2, 4] },
    elektronik: { weight: 1, value: 65, chance: 0.15, color: 0x2fa8d8, product: 'gold',   tier: 1, label: { one: 'Platine', many: 'Platinen' }, cut: [4, 2] },
    reifen:     { weight: 1, value: 16, chance: 0.14, color: 0x3a404c, product: 'gummi',  tier: 1, label: { one: 'Reifen', many: 'Reifen' }, cut: [1, 3] },
    fass:       { weight: 2, value: 36, chance: 0.12, color: 0x1f7fdc, product: 'stahl',  tier: 1, label: { one: 'Fass', many: 'Fässer' }, cut: [3, 5] },
    kabel:      { weight: 1, value: 70, chance: 0.10, color: 0xd9772f, product: 'kupfer', tier: 2, label: { one: 'Kabelrolle', many: 'Kabelrollen' }, cut: [5, 3] },
    akku:       { weight: 2, value: 100, chance: 0.08, color: 0x2558c9, product: 'blei',  tier: 3, label: { one: 'Akku', many: 'Akkus' }, cut: [3, 1] },
    turbine:    { weight: 3, value: 300, chance: 0.03, color: 0xa9b4c6, product: 'titan', tier: 4, label: { one: 'Titan-Turbine', many: 'Titan-Turbinen' }, cut: [2, 2] },
  },
  // Was aus dem Schredder kommt
  products: {
    stahl:  { shape: 'barren', color: 0xaeb7c2 },
    kupfer: { shape: 'barren', color: 0xc9733a },
    gold:   { shape: 'muenze', color: 0xffc83a },
    gummi:  { shape: 'granulat', color: 0x4a5263 },   // Gummi-Granulat
    blei:   { shape: 'barren', color: 0x5f7fb8 },     // Bleibarren
    titan:  { shape: 'barren', color: 0xd9c8ff },     // Titanbarren
  },
  // Anbauten (Kabelhalle ab Werk-Stufe 2, Akku-Labor ab 3, Titan-Schmiede ab 4)
  areas: {
    bonus: 0.6,            // Spezialmaschine zahlt +60 % für 'ihren' Schrott
    starTier: 5,           // ab hier bekommt pro Werk-Stufe ein Bereich einen Stern ...
    starBonus: 0.15,       // ... und zahlt pro Stern noch einmal +15 %
    stock: { kabel: 3, akku: 3, turbine: 2 },   // Teile, die jeden Tag im Bereichs-Lager liegen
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
    moneyPerPoint: 125,    // Geld-Einheit für Bonuspunkte
    pointExponent: 0.6,    // Bonuspunkte = (Tagesgeld / moneyPerPoint) ^ pointExponent (1 = linear wie früher)
  },
  // Werk-Stufe (Prestige)
  prestige: {
    baseTarget: 18000,     // Ertrag seit letzter Werk-Stufe für die nächste (Tage 4–5)
    tierScale: 2.4,        // Faktor pro weiterer Werk-Stufe
    minSkills: 14,         // alternativ ab so vielen verschiedenen Skills ...
    minSkillsPerTier: 8,   // ... und so vielen mehr pro weiterer Werk-Stufe
    bonusPerTier: 0.5,     // +50 % Basis-Multiplikator pro Werk-Stufe
    startPointsPerTier: 3, // Start-Skillpunkte nach Prestige pro Stufe
  },
  // Verschleiß der Schneidwerkzeuge (Schredder-Messer und Schacht-Walzen)
  wear: {
    perPiece: 0.005,       // so viel Schärfe kostet jedes geschnittene Teil (1 = scharf)
    minValue: 0.5,         // ganz stumpf gibt es nur noch 50 % Geld pro Teil
    minSpeed: 0.5,         // ganz stumpf schreddert nur noch halb so schnell
    sharpenCost: 400,      // Preis für volles Nachschleifen, mal Verkaufswert-Multiplikator
    warnAt: 0.35,          // ab hier warnt das HUD
  },
  // Tages-Events: am Tagesende wählt man eins aus drei Angeboten (abriss-logic.js: dayOffers).
  // pieces/gap/value = Faktoren für Teile, Abstand und Verkaufswert, wrecks = zusätzliche Wracks
  events: {
    gold:   { id: 'gold',   icon: '🌟', name: 'Gold-Lieferung',  desc: '+20 % Shiny-Chance',               color: '#ffd24a' },
    sturm:  { id: 'sturm',  icon: '🌪️', name: 'Sturm-Lieferung', desc: '+50 % Schrottteile pro Lieferung', color: '#3aa0ff' },
    krypto: { id: 'krypto', icon: '₿',  name: 'Krypto-Welle',    desc: '+4 % Lost-Bitcoin-Chance',         color: '#ff9c2a', bonus: 0.04 },
    fieber: { id: 'fieber', icon: '🔥', name: 'Schredder-Fieber',desc: 'Schredder 30 % schneller, Schacht zahlt 15 % mehr', color: '#ff5a4a' },
    wracktag: { id: 'wracktag', icon: '🔨', name: 'Abriss-Tag', desc: 'Zwei Wracks mehr, dafür 40 % weniger Kleinschrott', color: '#ff8a3a', pieces: 0.6, wrecks: 2 },
    eil:      { id: 'eil',      icon: '⏱️', name: 'Eilauftrag',  desc: 'Lieferungen doppelt so schnell, dafür 25 % mehr Geld', color: '#5fd16a', gap: 0.5, bonusValue: 0.25 },
    kunde:    { id: 'kunde',    icon: '🤝', name: 'Großkunde',   desc: 'Eine Sorte zählt doppelt, alles andere 15 % weniger', color: '#b48cff', bonusType: 1, otherValue: 0.85 },
  },
  offers: 3,               // so viele Lieferungen stehen am Tagesende zur Wahl
  // Wracks zum Zerlegen (wrecks.js). hp = Hammerschläge, loot = Teile bei normaler Ladung, day = ab diesem Tag
  wrecks: {
    reach: 3.4,            // so nah muss man für den Hammer ran
    cooldown: 0.5,         // Sekunden pro Schlag
    hit: 0.14,             // so lange holt der Hammer aus
    spotRadius: 0.45,      // wie genau man die Schwachstelle treffen muss
    lootPower: 0.7,        // Beute wächst mit (Teile pro Lieferung / 10) ^ lootPower
    slots: [{ x: -2.1, z: -8.4, ry: 0.25 }, { x: -1.0, z: -12.2, ry: -0.3 }, { x: -5.0, z: -2.8, ry: 0.9 }],
    kinds: {
      washer:  { name: 'Waschmaschine', mesh: 'WreckWasher',  hp: 5,  day: 1, weight: 4, loot: { motor: 2, blech: 5, elektronik: 1 } },
      vending: { name: 'Automat',       mesh: 'WreckVending', hp: 8,  day: 2, weight: 3, loot: { blech: 8, elektronik: 3 } },
      car:     { name: 'Schrott-Auto',  mesh: 'WreckCar',     hp: 12, day: 3, weight: 3, loot: { reifen: 4, motor: 3, blech: 6, fass: 3 }, deep: { tier: 3, fass: 'akku' } },
    },
  },
  finds: { chance: 0.6, pity: 2 },   // Fundstück pro Wrack, spätestens bei jedem zweiten
  // Riesenroboter: letztes großes Ziel fürs Geld, bleibt für immer (titan.js)
  titan: {
    bonus: 0.10,           // +10 % Geld pro Bauteil
    stages: [
      { name: 'Beine',        price: 2000 },
      { name: 'Rumpf',        price: 10000 },
      { name: 'Linker Arm',   price: 50000 },
      { name: 'Rechter Arm',  price: 250000 },
      { name: 'Kopf',         price: 1500000 },
      { name: 'Reaktorherz',  price: 10000000 },
    ],
  },
};

// Erfolge: stat = Statistik-Feld, min = ab diesem Wert, max = höchstens (für Bestzeiten in Sekunden).
export const ACHIEVEMENTS = [
  { id: 'a_day1',    icon: '🏁', name: 'Erste Schicht',      desc: '1 Tag geschafft',                    stat: 'days',       min: 1 },
  { id: 'a_days10',  icon: '📅', name: 'Stammbelegschaft',   desc: '10 Tage geschafft',                  stat: 'days',       min: 10 },
  { id: 'a_scrap1',  icon: '🔩', name: 'Schrottsammler',     desc: '100 Teile verarbeitet',              stat: 'scrap',      min: 100 },
  { id: 'a_scrap2',  icon: '🏗️', name: 'Schrottbaron',       desc: '1.000 Teile verarbeitet',            stat: 'scrap',      min: 1000 },
  { id: 'a_scrap3',  icon: '👑', name: 'Schrottkönig',       desc: '10.000 Teile verarbeitet',           stat: 'scrap',      min: 10000 },
  { id: 'a_btc1',    icon: '₿',  name: 'Erster Bitcoin',     desc: '1 Lost-Bitcoin gefunden',            stat: 'bitcoins',   min: 1 },
  { id: 'a_btc2',    icon: '💾', name: 'Krypto-Jäger',       desc: '25 Lost-Bitcoins gefunden',          stat: 'bitcoins',   min: 25 },
  { id: 'a_fast1',   icon: '⏱️', name: 'Pünktlich',          desc: 'Halle in unter 90 s leer geräumt',   stat: 'fastestDay', max: 90 },
  { id: 'a_fast2',   icon: '⚡', name: 'Blitz-Schicht',      desc: 'Halle in unter 75 s leer geräumt',   stat: 'fastestDay', max: 75 },
  { id: 'a_pay',     icon: '💰', name: 'Großer Zahltag',     desc: '$10.000 an einem Tag verdient',      stat: 'bestDay',    min: 10000 },
  { id: 'a_tier2',   icon: '🏭', name: 'Werk-Ausbau',        desc: 'Werk-Stufe 2 erreicht',              stat: 'tier',       min: 2 },
  { id: 'a_wreck1',  icon: '🔨', name: 'Abrissbirne',        desc: '10 Wracks zerlegt',                  stat: 'wrecks',     min: 10 },
  { id: 'a_finds',   icon: '🦆', name: 'Kuriositäten-Regal', desc: 'Alle 12 Fundstücke gefunden',        stat: 'finds',      min: 12 },
  { id: 'a_titan',   icon: '🤖', name: 'Er lebt!',           desc: 'Riesenroboter fertig gebaut',        stat: 'titan',      min: 6 },
];

// Fundstücke aus Wracks: kleine Boni, die für immer bleiben. Reihenfolge = Plätze im Regal.
export const FINDS = [
  { id: 'dose',      icon: '🥫', name: 'Goldene Dose',       desc: '+4 % Geld',                stat: 'valueMult', mul: 1.04 },
  { id: 'ente',      icon: '🦆', name: 'Quietscheente',      desc: '+5 % Lauftempo',           stat: 'speed', mul: 1.05 },
  { id: 'zwerg',     icon: '🧙', name: 'Gartenzwerg',        desc: '+1 Teil pro Lieferung',    stat: 'pieces', add: 1 },
  { id: 'uhr',       icon: '🕰️', name: 'Kuckucksuhr',        desc: 'Lieferungen 5 % schneller', stat: 'deliveryGap', mul: 0.95 },
  { id: 'robo',      icon: '🤖', name: 'Blechroboter',       desc: 'Bots 10 % schneller',      stat: 'botSpeed', mul: 1.1 },
  { id: 'pokal',     icon: '🏆', name: 'Kegel-Pokal',        desc: '+5 % Geld',                stat: 'valueMult', mul: 1.05 },
  { id: 'grammofon', icon: '📯', name: 'Grammofon',          desc: '+4 % Chance auf doppeltes Geld', stat: 'critChance', add: 0.04 },
  { id: 'tasse',     icon: '☕', name: 'Chef-Tasse',         desc: 'Schredder 7 % schneller',  stat: 'secondsPerPiece', mul: 0.93 },
  { id: 'wuerfel',   icon: '🎲', name: 'Glückswürfel',       desc: '+3 % Shiny-Chance',        stat: 'shinyChance', add: 0.03 },
  { id: 'birne',     icon: '💡', name: 'Ewige Glühbirne',    desc: 'Tages-Boni 10 % stärker',  stat: 'eventBoost', add: 0.1 },
  { id: 'schieber',  icon: '📏', name: 'Opas Messschieber',  desc: '+2 Plätze im Tank',        stat: 'slots', add: 2 },
  { id: 'zahnrad',   icon: '⚙️', name: 'Titan-Zahnrad',      desc: '+6 % Geld',                stat: 'valueMult', mul: 1.06 },
];

// Extra-Fähigkeit, sobald ein Skill voll ausgebaut ist (abfragen mit mastered(id) aus progress.js)
export const MASTERY = {
  b1:  'Ein Klick packt alles im Umkreis von 1,4 m',
  b2:  'Mit Umschalt sprinten (+45 % Tempo)',
  b3:  'Hammer schlägt doppelt so hart zu',
  b8:  'Sauger schießt 3 Teile auf einmal',
  r1:  'Jedes 10. Teil zahlt dreifach',
  r3:  'Messer werden nur halb so schnell stumpf',
  g2:  'Jeden Tag ein zweites Wrack',
  g6:  'Wracks spucken 50 % mehr Schrott aus',
  y1:  'Eine Lieferung mehr zur Auswahl',
  y2:  'Glanz steckt an: das nächste Teil glänzt auch',
  y3:  'Kombo fällt nur Stufe für Stufe ab',
};

// Patente: bei jedem Werk-Ausbau eins von drei aussuchen, bleibt für immer.
export const PATENTS = [
  { id: 'vac',    icon: '🔫', name: 'Sauger ab Werk',    desc: 'Du startest mit der Sauger-Kanone.',            level: 'b7' },
  { id: 'bot',    icon: '🤖', name: 'Bot ab Werk',       desc: 'Ein Sammel-Bot ist von Anfang an dabei.',       level: 'g8' },
  { id: 'kasse',  icon: '💼', name: 'Startkapital',      desc: 'Jedes neue Werk beginnt mit $1.500 und 3 Extrapunkten.', money: 1500, points: 3 },
  { id: 'hammer', icon: '🔨', name: 'Abrisshammer',      desc: 'Dein Hammer schlägt doppelt so hart zu.' },
  { id: 'messer', icon: '🛡️', name: 'Keramik-Messer',    desc: 'Messer werden nie stumpfer als 60 %.' },
  { id: 'nase',   icon: '👃', name: 'Goldnase',          desc: 'In jedem Wrack steckt ein Fundstück oder ein Bitcoin.' },
];

export const TREE_SIZE = { width: 2600, height: 1800 };

export const BRANCHES = {
  kern:  { name: 'Werk',                        color: '#f5b82e' },
  blau:  { name: 'Logistik & Sauger',           color: '#3aa0ff' },
  rot:   { name: 'Schredder, Presse & Ofen',    color: '#ff5a4a' },
  gruen: { name: 'Lieferung, Automatik & Kran', color: '#5fd16a' },
  gelb:  { name: 'Geld, Events & Prestige',     color: '#ffd24a' },
};

// Skilltree-Netz (Koordinaten x/y auf 2600x1800 Canvas, Zentrum bei 1300, 900).
// Alle 46 Alt-IDs bleiben für Speicherstand-Kompatibilität erhalten; +30 neue Knoten = 76 gesamt.
// max = max. Stufen (Standard 1), costStep = Aufpreis pro Stufe, shape = 'diamond' für Meilensteine.
// price/priceStep = Maschine: kostet Geld statt Punkte. tier = erst ab dieser Werk-Stufe kaufbar (Prestige-Sperre).
export const SKILLS = [
  // ---------- ZENTRUM (1) ----------
  { id: 'k0', branch: 'kern', icon: '🏭', name: 'Schrottwerk-Lizenz', desc: 'Dein Werk ist eröffnet. Von hier wachsen alle 4 Zweige.', cost: 0, max: 1, req: [], shape: 'diamond', x: 1300, y: 900, effect: { stat: 'valueMult', add: 0 } },

  // ---------- BLAU: LOGISTIK & SAUGER (Links, 17 Knoten) ----------
  { id: 'b1',  branch: 'blau', icon: '🪣', name: 'Größerer Eimer',    desc: '+2 Plätze im Eimer pro Stufe',                             cost: 1, costStep: 1, max: 4, req: ['k0'],         x: 1090, y: 900,  effect: { stat: 'slots', add: 2 } },
  { id: 'b2',  branch: 'blau', icon: '👟', name: 'Sicherheitsschuhe', desc: '+10 % Lauftempo pro Stufe',                                cost: 1, costStep: 1, max: 4, req: ['b1'],         x: 930,  y: 790,  effect: { stat: 'speed', mul: 1.1 } },
  { id: 'b3',  branch: 'blau', icon: '🦾', name: 'Langer Arm',        desc: '+0,6 m Reichweite pro Stufe',                              cost: 1, costStep: 1, max: 3, req: ['b1'],         x: 930,  y: 1010, effect: { stat: 'reach', add: 0.6 } },
  { id: 'b4',  branch: 'blau', icon: '🛢️', name: 'Riesen-Eimer',      desc: '+5 Plätze im Eimer pro Stufe',                             cost: 2, costStep: 2, max: 3, req: ['b2'],         x: 740,  y: 700,  effect: { stat: 'slots', add: 5 } },
  { id: 'b6',  branch: 'blau', icon: '💨', name: 'Werkstatt-Sprint',  desc: '+15 % Lauftempo pro Stufe',                                cost: 2, costStep: 2, max: 3, req: ['b2','b3'],    x: 760,  y: 900,  effect: { stat: 'speed', mul: 1.15 } },
  { id: 'b5',  branch: 'blau', icon: '🧲', name: 'Magnet-Handschuh',  desc: 'Schrott fliegt aus 2 m Entfernung an',                     cost: 2, costStep: 2, max: 3, req: ['b3'],         x: 740,  y: 1100, effect: { stat: 'magnetRadius', add: 2.0 } },
  { id: 'b9',  branch: 'blau', icon: '🧺', name: 'Container-Tank',    desc: '+12 Plätze im Eimer pro Stufe',                            cost: 3, costStep: 3, max: 3, req: ['b4'],         x: 560,  y: 590,  effect: { stat: 'slots', add: 12 } },
  { id: 'b7',  branch: 'blau', icon: '🔫', name: 'Sauger-Kanone',     desc: 'MEILENSTEIN: Schrott per Strahl einsaugen & schießen',     cost: 3,              max: 1, req: ['b4','b6'],    shape: 'diamond', x: 540,  y: 820,  price: 1000, effect: { stat: 'vacuumPower', add: 1 } },
  { id: 'b15', branch: 'blau', icon: '🥾', name: 'Werk-Schuhe Mk.2',  desc: '+15 % Lauftempo pro Stufe',                                cost: 3, costStep: 2, max: 3, req: ['b5','b6'],    x: 560,  y: 1020, effect: { stat: 'speed', mul: 1.15 } },
  { id: 'b10', branch: 'blau', icon: '⚡', name: 'Hyper-Magnet',      desc: '+3 m Magnet-Radius pro Stufe',                             cost: 3, costStep: 2, max: 3, req: ['b5'],         x: 540,  y: 1210, effect: { stat: 'magnetRadius', add: 3.0 } },
  { id: 'b13', branch: 'blau', icon: '⛽', name: 'Turbo-Tank',        desc: '+15 Plätze im Eimer pro Stufe',                            cost: 4, costStep: 3, max: 3, req: ['b9','b7'],    x: 370,  y: 650,  effect: { stat: 'slots', add: 15 } },
  { id: 'b8',  branch: 'blau', icon: '🌀', name: 'Turbinen-Sog',      desc: 'Sauger-Strahl wirkt weiter & schneller',                   cost: 3, costStep: 2, max: 3, req: ['b7'],         x: 340,  y: 820,  effect: { stat: 'vacuumPower', add: 0.5 } },
  { id: 'b12', branch: 'blau', icon: '📡', name: 'Breitstrahl-Düse',  desc: 'Breiterer Saugkegel (+25 % pro Stufe)',                    cost: 4, costStep: 3, max: 3, req: ['b7','b15'],   x: 360,  y: 990,  effect: { stat: 'vacuumCone', add: 0.25 } },
  { id: 'b16', branch: 'blau', icon: '🕳️', name: 'Gravitations-Sog',  desc: 'MEILENSTEIN: +4 m Magnet-Radius über die halbe Halle',     cost: 7,              max: 1, req: ['b10','b15'],  shape: 'diamond', x: 350,  y: 1180, tier: 3, effect: { stat: 'magnetRadius', add: 4.0 } },
  { id: 'b14', branch: 'blau', icon: '🌪️', name: 'Saug-Overdrive',    desc: '+0,8 Sauger-Leistung pro Stufe',                           cost: 5, costStep: 3, max: 3, req: ['b13','b8'],   x: 165,  y: 720,  tier: 2, effect: { stat: 'vacuumPower', add: 0.8 } },
  { id: 'b11', branch: 'blau', icon: '🚀', name: 'Exoskelett',        desc: 'MEILENSTEIN: +25 % Tempo & +10 Eimer-Plätze',              cost: 6,              max: 1, req: ['b8','b12'],   shape: 'diamond', x: 140,  y: 900,  tier: 2, effect: { stat: 'slots', add: 10 } },
  { id: 'b17', branch: 'blau', icon: '💫', name: 'Vakuum-Zyklon',     desc: '+35 % Saugkegel-Breite pro Stufe',                         cost: 5, costStep: 3, max: 2, req: ['b12','b16'],  x: 165,  y: 1080, tier: 2, effect: { stat: 'vacuumCone', add: 0.35 } },

  // ---------- ROT: SCHREDDER, PRESSE & OFEN (Rechts, 18 Knoten) ----------
  { id: 'r1',  branch: 'rot',  icon: '⚙️', name: 'Schärfere Zähne',   desc: 'Schredder 15 % schneller pro Stufe',                       cost: 1, costStep: 1, max: 4, req: ['k0'],         x: 1510, y: 900,  effect: { stat: 'secondsPerPiece', mul: 0.85 } },
  { id: 'r2',  branch: 'rot',  icon: '🔩', name: 'Bessere Legierung', desc: '+15 % Verkaufswert pro Stufe',                             cost: 1, costStep: 1, max: 4, req: ['r1'],         x: 1670, y: 790,  effect: { stat: 'valueMult', add: 0.15 } },
  { id: 'r3',  branch: 'rot',  icon: '🛠️', name: 'Ölkreislauf',       desc: 'Schredder nochmal 15 % schneller',                         cost: 1, costStep: 1, max: 3, req: ['r1'],         x: 1670, y: 1010, effect: { stat: 'secondsPerPiece', mul: 0.85 } },
  { id: 'r4',  branch: 'rot',  icon: '💎', name: 'Präzisionsguss',    desc: '+25 % Verkaufswert pro Stufe',                             cost: 2, costStep: 2, max: 3, req: ['r2'],         x: 1860, y: 700,  effect: { stat: 'valueMult', add: 0.25 } },
  { id: 'r5',  branch: 'rot',  icon: '🔥', name: 'Schredder-Turbo',   desc: '20 % schnelleres Schreddern pro Stufe',                    cost: 2, costStep: 2, max: 3, req: ['r2','r3'],    x: 1840, y: 900,  effect: { stat: 'secondsPerPiece', mul: 0.8 } },
  { id: 'r6',  branch: 'rot',  icon: '💥', name: 'Doppel-Auswurf',    desc: '+10 % Chance auf doppelten Barren',                        cost: 2, costStep: 2, max: 4, req: ['r3'],         x: 1860, y: 1100, effect: { stat: 'critChance', add: 0.10 } },
  { id: 'r8',  branch: 'rot',  icon: '🌋', name: 'Schmelzofen',       desc: '+40 % Verkaufswert pro Stufe',                             cost: 3, costStep: 3, max: 3, req: ['r4'],         x: 2040, y: 590,  effect: { stat: 'valueMult', add: 0.40 } },
  { id: 'r7',  branch: 'rot',  icon: '🏭', name: 'Zweiter Schredder', desc: 'MEILENSTEIN: zweiter Schredder in der Halle',              cost: 4,              max: 1, req: ['r4','r5'],    shape: 'diamond', x: 2060, y: 810,  price: 5000, effect: { stat: 'shredderCount', add: 1 } },
  { id: 'r18', branch: 'rot',  icon: '🗜️', name: 'Stahl-Presse',      desc: 'Presse 20 % schneller pro Stufe',                          cost: 3, costStep: 2, max: 3, req: ['r5','r6'],    x: 2040, y: 1010, effect: { stat: 'pressPower', mul: 1.2 } },
  { id: 'r10', branch: 'rot',  icon: '✨', name: 'Reinstmetall',      desc: '+15 % Crit-Chance auf Doppel-Auswurf',                     cost: 3, costStep: 2, max: 3, req: ['r6'],         x: 2060, y: 1210, effect: { stat: 'critChance', add: 0.15 } },
  { id: 'r14', branch: 'rot',  icon: '♨️', name: 'Ofen-Gluthitze',    desc: '+25 % Schmelzofen-Wertbonus pro Stufe',                    cost: 4, costStep: 3, max: 3, req: ['r8'],         x: 2230, y: 560,  effect: { stat: 'furnaceBonus', add: 0.25 } },
  { id: 'r9',  branch: 'rot',  icon: '⚡', name: 'Starkstrom-Motor',  desc: 'Schredder 25 % schneller pro Stufe',                       cost: 3, costStep: 2, max: 3, req: ['r7','r8'],    x: 2245, y: 735,  effect: { stat: 'secondsPerPiece', mul: 0.75 } },
  { id: 'r12', branch: 'rot',  icon: '🔧', name: 'Hydraulik-Turbo',   desc: 'Presse 25 % schneller pro Stufe',                          cost: 4, costStep: 3, max: 3, req: ['r7','r18'],   x: 2255, y: 910,  effect: { stat: 'pressPower', mul: 1.25 } },
  { id: 'r13', branch: 'rot',  icon: '🧱', name: 'Hochdruck-Brikett', desc: '+25 % Brikett-Wertbonus pro Stufe',                        cost: 4, costStep: 3, max: 3, req: ['r18'],        x: 2255, y: 1085, effect: { stat: 'pressBonus', add: 0.25 } },
  { id: 'r15', branch: 'rot',  icon: '🛡️', name: 'Titan-Walzen',      desc: 'Schredder 20 % schneller pro Stufe',                       cost: 5, costStep: 3, max: 3, req: ['r10','r18'],  x: 2240, y: 1255, tier: 2, effect: { stat: 'secondsPerPiece', mul: 0.8 } },
  { id: 'r17', branch: 'rot',  icon: '🏆', name: 'Platin-Schmelze',   desc: 'MEILENSTEIN: +50 % Schmelzofen-Wertbonus',                 cost: 8,              max: 1, req: ['r14','r9'],   shape: 'diamond', x: 2445, y: 650,  tier: 3, effect: { stat: 'furnaceBonus', add: 0.5 } },
  { id: 'r11', branch: 'rot',  icon: '👑', name: 'Mega-Zerkleinerer', desc: 'MEILENSTEIN: +100 % Wert & Turbo-Schredder',               cost: 7,              max: 1, req: ['r9','r12'],   shape: 'diamond', x: 2460, y: 900,  tier: 3, effect: { stat: 'valueMult', add: 1.0 } },
  { id: 'r16', branch: 'rot',  icon: '💥', name: 'Dreifach-Crit',     desc: 'MEILENSTEIN: +18 % Crit-Chance auf Mehrfach-Auswurf',      cost: 8,              max: 1, req: ['r13','r15'],  shape: 'diamond', x: 2445, y: 1150, tier: 3, effect: { stat: 'critChance', add: 0.18 } },

  // ---------- GRÜN: LIEFERUNG, AUTOMATIK & KRAN (Oben, 17 Knoten) ----------
  { id: 'g1',  branch: 'gruen', icon: '🚚', name: 'Zweite Schicht',     desc: '+1 Lieferung pro Tag',                                   cost: 1, costStep: 1, max: 3, req: ['k0'],         x: 1300, y: 720,  effect: { stat: 'deliveries', add: 1 } },
  { id: 'g2',  branch: 'gruen', icon: '📦', name: 'Größere Ladung',     desc: '+3 Schrottteile pro Lieferung',                          cost: 1, costStep: 1, max: 4, req: ['g1'],         x: 1130, y: 610,  effect: { stat: 'pieces', add: 3 } },
  { id: 'g3',  branch: 'gruen', icon: '⏱️', name: 'Express-Lieferung',  desc: 'Lieferungen kommen 15 % schneller nacheinander',         cost: 1, costStep: 1, max: 4, req: ['g1'],         x: 1470, y: 610,  effect: { stat: 'deliveryGap', mul: 0.85 } },
  { id: 'g4',  branch: 'gruen', icon: '🚛', name: 'Nachtlieferung',     desc: '+2 Lieferungen pro Tag',                                 cost: 2, costStep: 2, max: 3, req: ['g2'],         x: 960,  y: 490,  effect: { stat: 'deliveries', add: 2 } },
  { id: 'g5',  branch: 'gruen', icon: '🛤️', name: 'Förderband',         desc: 'MEILENSTEIN: Band rollt Schrott Richtung Schredder',     cost: 3,              max: 1, req: ['g2','g3'],    shape: 'diamond', x: 1300, y: 490,  price: 2000, effect: { stat: 'conveyorSpeed', add: 1 } },
  { id: 'g6',  branch: 'gruen', icon: '🏗️', name: 'Schwerlast-LKW',     desc: '+6 Schrottteile pro Lieferung',                          cost: 2, costStep: 2, max: 3, req: ['g3'],         x: 1640, y: 490,  effect: { stat: 'pieces', add: 6 } },
  { id: 'g15', branch: 'gruen', icon: '🔁', name: 'Förderband-Netz',    desc: '+0,8 Förderband-Tempo pro Stufe',                        cost: 4, costStep: 3, max: 3, req: ['g4','g7'],    x: 930,  y: 340,  effect: { stat: 'conveyorSpeed', add: 0.8 } },
  { id: 'g7',  branch: 'gruen', icon: '⏩', name: 'Band-Antrieb',       desc: 'Förderband läuft schneller',                             cost: 2, costStep: 2, max: 3, req: ['g5'],         x: 1120, y: 355,  effect: { stat: 'conveyorSpeed', add: 0.6 } },
  { id: 'g8',  branch: 'gruen', icon: '🤖', name: 'Sammel-Bot',         desc: 'MEILENSTEIN: Roboter sammelt selbst Schrott',            cost: 4,              max: 1, req: ['g5'],         shape: 'diamond', x: 1480, y: 355,  price: 3500, effect: { stat: 'botCount', add: 1 } },
  { id: 'g14', branch: 'gruen', icon: '⚡', name: 'Bot-Turbo',          desc: 'Sammel-Bots 20 % schneller pro Stufe',                   cost: 4, costStep: 3, max: 3, req: ['g6','g8'],    x: 1670, y: 340,  effect: { stat: 'botSpeed', mul: 1.2 } },
  { id: 'g10', branch: 'gruen', icon: '🚢', name: 'Fracht-Konvoi',      desc: 'MEILENSTEIN: +10 Teile & +2 Lieferungen',                cost: 6,              max: 1, req: ['g4','g15'],   shape: 'diamond', x: 800,  y: 195,  tier: 2, effect: { stat: 'pieces', add: 10 } },
  { id: 'g11', branch: 'gruen', icon: '🏗️', name: 'Überkopf-Kran',      desc: 'MEILENSTEIN: Deckenkran greift Schrott automatisch',     cost: 5,              max: 1, req: ['g7','g8'],    shape: 'diamond', x: 1300, y: 245,  tier: 2, price: 12000, effect: { stat: 'craneLevel', add: 1 } },
  { id: 'g9',  branch: 'gruen', icon: '🤖', name: 'Zweiter Bot',        desc: 'Noch ein Sammel-Roboter in der Halle',                   cost: 5, costStep: 4, max: 2, req: ['g8','g14'],   x: 1790, y: 195,  tier: 2, price: 10000, priceStep: 8000, effect: { stat: 'botCount', add: 1 } },
  { id: 'g16', branch: 'gruen', icon: '🚂', name: 'Mega-Konvoi',        desc: '+12 Schrottteile pro Lieferung',                         cost: 5, costStep: 4, max: 2, req: ['g10','g11'],  x: 980,  y: 145,  tier: 2, effect: { stat: 'pieces', add: 12 } },
  { id: 'g12', branch: 'gruen', icon: '⏩', name: 'Kran-Tempo',         desc: 'Überkopf-Kran fährt 25 % schneller pro Stufe',           cost: 4, costStep: 3, max: 3, req: ['g11'],        x: 1160, y: 135,  effect: { stat: 'craneSpeed', mul: 1.25 } },
  { id: 'g13', branch: 'gruen', icon: '🪝', name: 'Greifer-Größe',      desc: 'Kran-Greifer fasst +2 Teile pro Stufe',                  cost: 4, costStep: 3, max: 3, req: ['g11'],        x: 1440, y: 135,  effect: { stat: 'craneCap', add: 2 } },
  { id: 'g17', branch: 'gruen', icon: '🛰️', name: 'Automatik-Zentrale', desc: 'MEILENSTEIN: Überkopf-Kran Stufe +1 (Doppel-Takt)',      cost: 9,              max: 1, req: ['g12','g13','g9'], shape: 'diamond', x: 1620, y: 145, tier: 3, price: 40000, effect: { stat: 'craneLevel', add: 1 } },

  // ---------- GELB: GELD, EVENTS & PRESTIGE (Unten, 15 Knoten) ----------
  { id: 'y1',  branch: 'gelb', icon: '💵', name: 'Stammkunden',       desc: '+15 % Geld auf alles pro Stufe',                           cost: 1, costStep: 1, max: 4, req: ['k0'],         x: 1300, y: 1090, effect: { stat: 'valueMult', add: 0.15 } },
  { id: 'y2',  branch: 'gelb', icon: '🌟', name: 'Shiny-Schrott',     desc: '+8 % Chance auf glänzenden Doppel-Schrott',                cost: 1, costStep: 1, max: 4, req: ['y1'],         x: 1130, y: 1200, effect: { stat: 'shinyChance', add: 0.08 } },
  { id: 'y3',  branch: 'gelb', icon: '🔥', name: 'Einwurf-Kombo',     desc: 'Schnelles Einwerfen gibt Kombo-Bonus',                     cost: 1, costStep: 1, max: 3, req: ['y1'],         x: 1470, y: 1200, effect: { stat: 'comboBonus', add: 0.15 } },
  { id: 'y4',  branch: 'gelb', icon: '🏦', name: 'Tageszinsen',       desc: '+5 % Zinsen auf dein Geld am Tagesende',                   cost: 2, costStep: 2, max: 3, req: ['y2'],         x: 960,  y: 1320, effect: { stat: 'interestRate', add: 0.05 } },
  { id: 'y5',  branch: 'gelb', icon: '✨', name: 'Goldrausch',        desc: 'MEILENSTEIN: +15 % Shiny-Chance & +25 % Wert',             cost: 3,              max: 1, req: ['y2','y3'],    shape: 'diamond', x: 1300, y: 1320, effect: { stat: 'shinyChance', add: 0.15 } },
  { id: 'y6',  branch: 'gelb', icon: '📈', name: 'Börsen-Kurs',       desc: '+30 % Verkaufswert pro Stufe',                             cost: 2, costStep: 2, max: 3, req: ['y3'],         x: 1640, y: 1320, effect: { stat: 'valueMult', add: 0.30 } },
  { id: 'y14', branch: 'gelb', icon: '💹', name: 'Zinseszins',        desc: '+6 % Tageszinsen zusätzlich pro Stufe',                    cost: 4, costStep: 3, max: 3, req: ['y4'],         x: 840,  y: 1475, effect: { stat: 'interestRate', add: 0.06 } },
  { id: 'y10', branch: 'gelb', icon: '🎪', name: 'Event-Verstärker',  desc: '+35 % stärkere Tages-Events pro Stufe',                    cost: 4, costStep: 3, max: 3, req: ['y4','y5'],    x: 1080, y: 1465, effect: { stat: 'eventBoost', add: 0.35 } },
  { id: 'y7',  branch: 'gelb', icon: '💾', name: 'Bitcoin-Scanner',   desc: 'MEILENSTEIN: Findet Lost-Bitcoin-Platten im Schrott!',     cost: 4,              max: 1, req: ['y5'],         shape: 'diamond', x: 1300, y: 1480, effect: { stat: 'bitcoinChance', add: 0.04 } },
  { id: 'y12', branch: 'gelb', icon: '🏅', name: 'Werk-Bonus',        desc: '+25 % stärkerer Prestige-Multiplikator pro Stufe',         cost: 5, costStep: 4, max: 3, req: ['y5','y6'],    x: 1520, y: 1465, tier: 2, effect: { stat: 'prestigeBonus', add: 0.25 } },
  { id: 'y13', branch: 'gelb', icon: '🌧️', name: 'Gold-Regen',        desc: 'MEILENSTEIN: +20 % Shiny-Chance auf alle Lieferungen',     cost: 7,              max: 1, req: ['y14','y10'],  shape: 'diamond', x: 960,  y: 1625, tier: 3, effect: { stat: 'shinyChance', add: 0.2 } },
  { id: 'y8',  branch: 'gelb', icon: '🪙', name: 'Krypto-Spürsinn',   desc: 'Mehr Lost-Bitcoins in Lieferungen',                        cost: 3, costStep: 3, max: 3, req: ['y7'],         x: 1135, y: 1630, effect: { stat: 'bitcoinChance', add: 0.03 } },
  { id: 'y11', branch: 'gelb', icon: '₿',  name: 'Krypto-Jackpot',    desc: '+50 % Wert pro gefundenem Lost-Bitcoin',                   cost: 5, costStep: 4, max: 3, req: ['y7','y8'],    x: 1300, y: 1665, tier: 2, effect: { stat: 'bitcoinMult', add: 0.5 } },
  { id: 'y9',  branch: 'gelb', icon: '🎰', name: 'Jackpot-Fieber',    desc: 'Kombo-Bonus & Shiny-Wert steigen stark',                   cost: 3, costStep: 2, max: 3, req: ['y7','y6'],    x: 1465, y: 1630, effect: { stat: 'comboBonus', add: 0.25 } },
  { id: 'y15', branch: 'gelb', icon: '🏦', name: 'Mega-Börse',        desc: 'MEILENSTEIN: +120 % Verkaufswert auf alles',               cost: 9,              max: 1, req: ['y9','y12'],   shape: 'diamond', x: 1640, y: 1625, tier: 3, effect: { stat: 'valueMult', add: 1.2 } },

  // ---------- QUERVERBINDUNGEN / HYBRID-KNOTEN (8 Knoten) ----------
  { id: 'x1',  branch: 'blau',  icon: '🧤', name: 'Greifer-Training', desc: '+0,8 m Reichweite & +10 % Tempo',                         cost: 2, costStep: 2, max: 2, req: ['b1','g2'],    x: 960,  y: 635,  effect: { stat: 'reach', add: 0.8 } },
  { id: 'x5',  branch: 'gruen', icon: '🧲', name: 'Magnet-Förderer',  desc: '+0,6 Förderband-Tempo (Blau/Grün-Brücke)',                cost: 4, costStep: 3, max: 2, req: ['b9','g4'],    x: 750,  y: 480,  effect: { stat: 'conveyorSpeed', add: 0.6 } },
  { id: 'x2',  branch: 'rot',   icon: '🔌', name: 'Industrie-Netz',   desc: 'Schredder schneller & +15 % Wert',                        cost: 2, costStep: 2, max: 2, req: ['r1','g3'],    x: 1640, y: 635,  effect: { stat: 'valueMult', add: 0.15 } },
  { id: 'x6',  branch: 'rot',   icon: '🔥', name: 'Kran-Ofen-Linie',  desc: '+20 % Schmelzofen-Wertbonus (Rot/Grün-Brücke)',           cost: 4, costStep: 3, max: 2, req: ['r8','g6'],    x: 1850, y: 480,  effect: { stat: 'furnaceBonus', add: 0.2 } },
  { id: 'x3',  branch: 'gelb',  icon: '💳', name: 'Schrott-Rabatt',   desc: '+20 % Verkaufswert pro Stufe',                            cost: 2, costStep: 2, max: 2, req: ['b3','y2'],    x: 960,  y: 1170, effect: { stat: 'valueMult', add: 0.20 } },
  { id: 'x7',  branch: 'gelb',  icon: '🧲', name: 'Schatz-Magnet',    desc: '+3 % Lost-Bitcoin-Chance (Blau/Gelb-Brücke)',             cost: 4, costStep: 3, max: 2, req: ['b10','y4'],   x: 750,  y: 1340, effect: { stat: 'bitcoinChance', add: 0.03 } },
  { id: 'x4',  branch: 'rot',   icon: '🔋', name: 'Reststrom-Akku',   desc: 'Schredder 10 % schneller pro Stufe',                       cost: 2, costStep: 2, max: 2, req: ['r3','y3'],    x: 1640, y: 1170, effect: { stat: 'secondsPerPiece', mul: 0.9 } },
  { id: 'x8',  branch: 'rot',   icon: '⚡', name: 'Krypto-Schmelze',  desc: '+25 % Event-Verstärkung (Rot/Gelb-Brücke)',               cost: 4, costStep: 3, max: 2, req: ['r10','y6'],   x: 1850, y: 1340, effect: { stat: 'eventBoost', add: 0.25 } },
];
