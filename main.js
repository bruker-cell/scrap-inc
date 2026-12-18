// Schrottwerk – Meilenstein 1: ein Raum, Tor mit Lieferton, Eimer, ein Schredder.
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { progress, load, save, stat } from './progress.js';
import { showTree, hideTree } from './tree.js';
import { setupLook, concreteTexture, panelTexture, buildProps, createLightShaft, createDust, Particles } from './visuals.js';

load();   // Speicherstand holen

// ---------- Hilfsfunktionen ----------
const $ = (id) => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const fmtClock = (s) => {
  s = Math.max(0, Math.ceil(s));
  return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
};

// ---------- Szene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf2a35a);
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 200);
camera.rotation.order = 'YXZ';
scene.add(camera);

scene.add(new THREE.HemisphereLight(0xfff1dd, 0x5a4a3a, 1.1));
const sun = new THREE.DirectionalLight(0xffe2b8, 1.6);
sun.position.set(6, 14, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(CONFIG.graphics.shadowMap, CONFIG.graphics.shadowMap);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
setupLook(renderer, scene);
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 18, bottom: -18, near: 1, far: 40 });
scene.add(sun);

const PANEL = panelTexture();
function panelMap(w, h, d) {                    // Paneel-Textur passend zur Wandgröße kacheln
  const t = PANEL.clone();
  t.needsUpdate = true;
  t.repeat.set((w < d ? d : w) / 3, h / 3);
  return t;
}
function box(w, h, d, color, x, y, z, opts = {}) {
  const panel = opts.panel ?? (color === 0xe8791d || color === 0x1f7a45);   // Wandfarben bekommen Paneele
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: opts.metal ?? 0.05, emissive: opts.emissive ?? 0x000000, map: panel ? panelMap(w, h, d) : null })
  );
  m.position.set(x, y, z);
  m.castShadow = opts.noShadow ? false : true;
  m.receiveShadow = true;
  scene.add(m);
  return m;
}

function hazardTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#f5c518';
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#1c1c1c';
  for (let i = -128; i < 256; i += 64) {
    g.beginPath();
    g.moveTo(i, 128); g.lineTo(i + 32, 128); g.lineTo(i + 96, 0); g.lineTo(i + 64, 0);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------- Raum ----------
const ROOM = { x: 12, z: 15, h: 10 };
const GATE = { w: 6, h: 4.5 };
const EL = { w: 3.2, h: 3.4 };   // Aufzug in der Westwand

(function buildRoom() {
  // Boden: Beton mit Flecken
  const tex = concreteTexture();
  tex.repeat.set(ROOM.x / 2, ROOM.z / 2);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.x * 2, ROOM.z * 2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const ORANGE = 0xe8791d, GREEN = 0x1f7a45;
  // Seitenwände: unten grün, oben orange
  for (const sx of [1]) {
    box(0.6, 2, ROOM.z * 2, GREEN, sx * (ROOM.x + 0.3), 1, 0);
    box(0.6, ROOM.h - 2, ROOM.z * 2, ORANGE, sx * (ROOM.x + 0.3), 2 + (ROOM.h - 2) / 2, 0);
  }
  // Westwand mit Aufzug-Öffnung
  const segLen = ROOM.z - EL.w / 2;
  for (const sz of [-1, 1]) {
    const cz = sz * (EL.w / 2 + segLen / 2);
    box(0.6, 2, segLen, GREEN, -(ROOM.x + 0.3), 1, cz);
    box(0.6, ROOM.h - 2, segLen, ORANGE, -(ROOM.x + 0.3), 2 + (ROOM.h - 2) / 2, cz);
  }
  box(0.6, ROOM.h - EL.h, EL.w, ORANGE, -(ROOM.x + 0.3), EL.h + (ROOM.h - EL.h) / 2, 0);
  // Rückwand (Süd)
  box(ROOM.x * 2 + 1.2, 2, 0.6, GREEN, 0, 1, ROOM.z + 0.3);
  box(ROOM.x * 2 + 1.2, ROOM.h - 2, 0.6, ORANGE, 0, 2 + (ROOM.h - 2) / 2, ROOM.z + 0.3);
  // Nordwand mit Toröffnung
  const sideW = (ROOM.x * 2 - GATE.w) / 2;
  for (const sx of [-1, 1]) {
    const cx = sx * (GATE.w / 2 + sideW / 2);
    box(sideW + 0.6, 2, 0.6, GREEN, cx, 1, -ROOM.z - 0.3);
    box(sideW + 0.6, ROOM.h - 2, 0.6, ORANGE, cx, 2 + (ROOM.h - 2) / 2, -ROOM.z - 0.3);
  }
  box(GATE.w, ROOM.h - GATE.h, 0.6, ORANGE, 0, GATE.h + (ROOM.h - GATE.h) / 2, -ROOM.z - 0.3);
  // Warnstreifen am Tor
  const hz = hazardTexture();
  hz.repeat.set(1, 4);
  for (const sx of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.4, GATE.h, 0.7), new THREE.MeshStandardMaterial({ map: hz }));
    m.position.set(sx * (GATE.w / 2 + 0.2), GATE.h / 2, -ROOM.z - 0.3);
    scene.add(m);
  }
  // Decke und Lichtbänder
  const ceil = box(ROOM.x * 2 + 1.2, 0.4, ROOM.z * 2 + 1.2, 0x666d78, 0, ROOM.h + 0.2, 0, { noShadow: true });
  for (let z = -10; z <= 10; z += 10) box(ROOM.x * 2 - 4, 0.1, 0.8, 0xffffff, 0, ROOM.h - 0.05, z, { emissive: 0xffffff, noShadow: true });
})();

// Tor-Rolltor
const doorTex = hazardTexture();
doorTex.repeat.set(3, 3);
const door = new THREE.Mesh(new THREE.BoxGeometry(GATE.w, GATE.h, 0.25), new THREE.MeshStandardMaterial({ map: doorTex, roughness: 0.6, metalness: 0.3 }));
door.position.set(0, GATE.h / 2, -ROOM.z + 0.2);
door.castShadow = true;
scene.add(door);
const siren = new THREE.PointLight(0xff7a00, 0, 14);
siren.position.set(0, GATE.h + 1.2, -ROOM.z + 1.5);
scene.add(siren);
const sirenLamp = box(0.5, 0.5, 0.5, 0x552200, 0, GATE.h + 1.2, -ROOM.z + 1.2, { noShadow: true });

// Aufzug: Kabine hinter der Westwand, zwei Schiebetüren
const elevDoors = [];
let elevLamp;
(function buildElevator() {
  const X0 = -ROOM.x - 0.6;                       // Außenkante der Wand
  box(3.2, 0.1, EL.w + 0.6, 0x2b2f36, X0 - 1.6, 0.05, 0);                         // Boden
  box(3.2, 0.2, EL.w + 0.6, 0x2b2f36, X0 - 1.6, EL.h + 0.1, 0);                   // Decke
  box(0.2, EL.h, EL.w + 0.6, 0x24313f, X0 - 3.2, EL.h / 2, 0);                    // Rückwand
  for (const sz of [-1, 1]) box(3.2, EL.h, 0.2, 0x24313f, X0 - 1.6, EL.h / 2, sz * (EL.w / 2 + 0.1)); // Seitenwände
  box(2.4, 0.08, 0.4, 0xffffff, X0 - 1.6, EL.h - 0.08, 0, { emissive: 0xfff2cc, noShadow: true }); // Licht
  box(0.1, 0.5, 0.9, 0x111111, X0 - 3.05, 1.5, 0);                               // Panel
  box(0.05, 0.3, 0.6, 0x000000, X0 - 3.0, 1.5, 0, { emissive: 0xffa800, noShadow: true });
  const light = new THREE.PointLight(0xffe0b0, 12, 9);
  light.position.set(X0 - 1.6, EL.h - 0.5, 0);
  scene.add(light);
  const hz = hazardTexture(); hz.repeat.set(1, 2);
  for (const sz of [-1, 1]) {
    const d = new THREE.Mesh(new THREE.BoxGeometry(0.12, EL.h, EL.w / 2), new THREE.MeshStandardMaterial({ map: hz, roughness: 0.5, metalness: 0.3 }));
    d.position.set(-ROOM.x - 0.1, EL.h / 2, sz * EL.w / 4);
    d.userData.sz = sz;
    scene.add(d);
    elevDoors.push(d);
  }
  elevLamp = box(0.5, 0.25, 0.2, 0x331100, -ROOM.x + 0.2, EL.h + 0.5, 0, { noShadow: true });
})();

// Deko, Lichtschacht, Staub, Partikel
const propColliders = buildProps(scene, { ROOM, GATE, EL });
const shaft = createLightShaft(scene, { ROOM, GATE });
const updateDust = createDust(scene, { ROOM });
const sparks = new Particles(scene, { max: 140, size: 0.16, gravity: 9 });
const puffs = new Particles(scene, { max: 100, size: 0.55, gravity: -0.4 });
const machineGlow = new THREE.PointLight(0xff7a30, 0, 7);
machineGlow.position.set(8.5, 2.4, -2);
scene.add(machineGlow);

// Draußen: Schrotthalde als Kulisse
(function buildOutside() {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 120), new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.02, -ROOM.z - 60);
  ground.receiveShadow = true;
  scene.add(ground);
  const colors = [0xe8791d, 0x2fa8d8, 0xb9c2cc, 0xd9531e, 0xf5c518, 0x3fd17a, 0x8a8f98];
  for (let i = 0; i < 160; i++) {
    const s = rand(0.6, 2.2);
    const x = rand(-40, 40), z = -ROOM.z - rand(4, 50);
    box(s, s * rand(0.5, 1.2), s * rand(0.6, 1.4), colors[(Math.random() * colors.length) | 0], x, s * 0.4, z).rotation.y = rand(0, 3);
  }
  // Kran als Silhouette
  box(0.8, 22, 0.8, 0x2b2b2b, -18, 11, -ROOM.z - 25, { noShadow: true });
  box(22, 0.6, 0.6, 0x2b2b2b, -9, 22, -ROOM.z - 25, { noShadow: true });
  const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(5, 24), new THREE.MeshBasicMaterial({ color: 0xffe9a8, fog: false }));
  sunDisc.position.set(18, 22, -ROOM.z - 90);
  scene.add(sunDisc);
})();

// ---------- Schredder + Förderband ----------
const MACHINE = { x: 8.5, z: -2, w: 3, d: 3, h: 1.5 };
const machineGroup = new THREE.Group();
machineGroup.position.set(MACHINE.x, 0, MACHINE.z);
scene.add(machineGroup);
function mbox(w, h, d, color, x, y, z, emissive = 0x000000) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.2, emissive }));
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  machineGroup.add(m);
  return m;
}
const machineBody = mbox(MACHINE.w, MACHINE.h, MACHINE.d, 0x2f6fb5, 0, MACHINE.h / 2, 0); // Gehäuse
mbox(MACHINE.w + 0.2, 0.15, MACHINE.d + 0.2, 0x1c1c1c, 0, 0.08, 0);                   // Sockel
// Trichter: vier schräge Wände
const hopper = new THREE.Group();
hopper.position.set(0, MACHINE.h, 0);
machineGroup.add(hopper);
const hopMat = new THREE.MeshStandardMaterial({ color: 0xf5c518, roughness: 0.6, metalness: 0, emissive: 0x6b5200, side: THREE.DoubleSide });
const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.1, 0.9, 4, 1, true), hopMat);
funnel.rotation.y = Math.PI / 4;
funnel.position.y = 0.45;
funnel.castShadow = true;
hopper.add(funnel);
const hopperHit = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.1, 2.8), new THREE.MeshBasicMaterial({ visible: false }));
hopperHit.position.set(0, 0.5, 0);
hopperHit.userData.hopper = true;
hopper.add(hopperHit);
// Details: Warnstreifen, Bedienpult, Rohr, Ausgabeschacht, Walzen
const stripe = new THREE.Mesh(new THREE.BoxGeometry(MACHINE.w + 0.04, 0.22, MACHINE.d + 0.04), new THREE.MeshStandardMaterial({ map: hazardTexture(), roughness: 0.6 }));
stripe.material.map.repeat.set(6, 1);
stripe.position.set(0, 0.35, 0);
machineGroup.add(stripe);
mbox(1.0, 0.7, 0.35, 0x24313f, -0.95, 1.0, MACHINE.d / 2 + 0.17);                       // Bedienpult vorn
mbox(0.8, 0.4, 0.05, 0x0c1a10, -0.95, 1.08, MACHINE.d / 2 + 0.36, 0x1fd16a);             // Bildschirm
for (let i = 0; i < 3; i++) mbox(0.16, 0.16, 0.08, [0xd63a2a, 0xf5c518, 0x3fd17a][i], -1.2 + i * 0.25, 0.77, MACHINE.d / 2 + 0.38);
mbox(0.35, 3.0, 0.35, 0x8a8f98, -MACHINE.w / 2 + 0.3, 1.5, -MACHINE.d / 2 + 0.3);     // Abluftrohr
mbox(0.55, 0.25, 0.55, 0x2b2b2b, -MACHINE.w / 2 + 0.3, 3.05, -MACHINE.d / 2 + 0.3);
mbox(0.9, 0.45, 0.7, 0x1c1c1c, 0.05, 0.8, MACHINE.d / 2 + 0.3);                        // Ausgabeschacht
mbox(0.9, 0.08, 0.7, 0x8a8f98, 0.05, 0.55, MACHINE.d / 2 + 0.55);
const rollers = [];
for (const sx of [-0.4, 0.4]) {                  // Zahnwalzen im Trichter
  const r = new THREE.Group();
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 2.2, 10), new THREE.MeshStandardMaterial({ color: 0x555b63, roughness: 0.5, metalness: 0.6 }));
  cyl.rotation.z = Math.PI / 2;
  r.add(cyl);
  for (let k = 0; k < 8; k++) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.14, 0.14), new THREE.MeshStandardMaterial({ color: 0xd6dbe0, metalness: 0.7, roughness: 0.4 }));
    t.position.set(0, Math.sin(k * Math.PI / 4) * 0.36, Math.cos(k * Math.PI / 4) * 0.36);
    t.rotation.x = k * Math.PI / 4;
    r.add(t);
  }
  r.position.set(0, 0.1, sx);
  hopper.add(r);
  rollers.push(r);
}
const statusLight = mbox(0.4, 0.4, 0.4, 0x331100, MACHINE.w / 2 - 0.4, MACHINE.h + 0.25, MACHINE.d / 2 - 0.4);
// Förderband nach Süden
const BELT = { x: MACHINE.x, z0: MACHINE.z + MACHINE.d / 2, z1: 9 };
box(1.2, 0.5, BELT.z1 - BELT.z0, 0x2b2b2b, BELT.x, 0.25, (BELT.z0 + BELT.z1) / 2);
box(1.0, 0.06, BELT.z1 - BELT.z0 - 0.1, 0x555b63, BELT.x, 0.53, (BELT.z0 + BELT.z1) / 2, { noShadow: true });
box(1.6, 0.9, 1.4, 0x3fa56a, BELT.x, 0.45, BELT.z1 + 0.9);   // Sammelbox am Ende

// ---------- Schrott ----------
const scrapTypes = Object.keys(CONFIG.scrap);
function pickScrapType() {
  let r = Math.random();
  for (const t of scrapTypes) { r -= CONFIG.scrap[t].chance; if (r <= 0) return t; }
  return scrapTypes[0];
}
const scrapMats = {};
for (const t of scrapTypes) scrapMats[t] = new THREE.MeshStandardMaterial({ color: CONFIG.scrap[t].color, roughness: 0.55, metalness: t === 'blech' ? 0.7 : 0.2 });
const scrapGeo = {
  blech: new THREE.BoxGeometry(0.55, 0.12, 0.42),
  motorBody: new THREE.BoxGeometry(0.45, 0.4, 0.45),
  motorCyl: new THREE.CylinderGeometry(0.1, 0.1, 0.3, 8),
  board: new THREE.BoxGeometry(0.42, 0.1, 0.3),
  chip: new THREE.BoxGeometry(0.12, 0.08, 0.12),
};
const chipMat = new THREE.MeshStandardMaterial({ color: 0xf5c518 });
function makeScrap(type) {
  const g = new THREE.Group();
  const mk = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
  let half = 0.2;
  if (type === 'blech') { mk(scrapGeo.blech, scrapMats.blech); half = 0.06; }
  else if (type === 'motor') { mk(scrapGeo.motorBody, scrapMats.motor); mk(scrapGeo.motorCyl, scrapMats.blech, 0, 0.3, 0); half = 0.2; }
  else { mk(scrapGeo.board, scrapMats.elektronik); mk(scrapGeo.chip, chipMat, 0.1, 0.09, 0); half = 0.06; }
  g.userData = { scrap: true, type, half };
  return g;
}

// Produkte aus dem Schredder: Barren oder Münzen
const productGeo = {
  barren: new THREE.BoxGeometry(0.5, 0.16, 0.26),
  muenze: new THREE.CylinderGeometry(0.17, 0.17, 0.035, 18),
};
const productMats = {};
function makeProduct(kind) {
  const def = CONFIG.products[kind];
  productMats[kind] = productMats[kind] || new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.35, metalness: 0.4, emissive: def.color, emissiveIntensity: 0.3 });
  const g = new THREE.Group();
  if (def.shape === 'barren') {
    const m = new THREE.Mesh(productGeo.barren, productMats[kind]);
    m.castShadow = true;
    g.add(m);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.03, 0.16), productMats[kind]);   // abgesetzte Oberseite
    top.position.y = 0.09;
    g.add(top);
  } else {
    for (let i = 0; i < 3; i++) {                  // kleiner Münzstapel
      const m = new THREE.Mesh(productGeo.muenze, productMats[kind]);
      m.position.set(i * 0.02, 0.02 + i * 0.04, 0);
      m.castShadow = true;
      g.add(m);
    }
  }
  return g;
}

const floorScrap = [];   // liegt am Boden und kann aufgehoben werden
function spawnDelivery() {
  for (let i = 0; i < Math.round(stat('pieces')); i++) {
    const g = makeScrap(pickScrapType());
    g.position.set(rand(-2.2, 2.2), rand(2.5, 4.2), -ROOM.z - 1.5 - i * 0.25);   // draußen vor dem Tor
    g.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3));
    g.userData.vy = rand(0, 2);
    g.userData.vz = rand(CONFIG.delivery.throwMin, CONFIG.delivery.throwMax);
    g.userData.falling = true;
    scene.add(g);
    floorScrap.push(g);
  }
}

// ---------- Ton (jede Lieferung klingt anders) ----------
const TONES = [
  { wave: 'sine',     notes: [0, 4, 7, 12] },
  { wave: 'square',   notes: [0, 0, 7, 7] },
  { wave: 'triangle', notes: [12, 7, 4, 0] },
  { wave: 'sawtooth', notes: [0, 5, 0, 5] },
  { wave: 'sine',     notes: [0, 3, 7, 3] },
  { wave: 'square',   notes: [7, 4, 0, 4] },
  { wave: 'triangle', notes: [0, 7, 12, 7] },
  { wave: 'sawtooth', notes: [12, 12, 7, 0] },
  { wave: 'sine',     notes: [0, 2, 4, 2] },
  { wave: 'square',   notes: [0, 12, 0, 12] },
];
let audio = null;
function playDeliveryTone(index) {
  if (!audio) return;
  const t = TONES[index % TONES.length];
  const step = 0.28;
  const n = Math.floor(CONFIG.day.announceSec / step);
  for (let i = 0; i < n; i++) {
    const o = audio.createOscillator(), gn = audio.createGain();
    o.type = t.wave;
    o.frequency.value = 220 * Math.pow(2, t.notes[i % t.notes.length] / 12);
    const at = audio.currentTime + i * step;
    gn.gain.setValueAtTime(0.0001, at);
    gn.gain.exponentialRampToValueAtTime(0.18, at + 0.02);
    gn.gain.exponentialRampToValueAtTime(0.0001, at + step * 0.9);
    o.connect(gn).connect(audio.destination);
    o.start(at); o.stop(at + step);
  }
}
function blip(freq, dur = 0.08, vol = 0.12) {
  if (!audio) return;
  const o = audio.createOscillator(), gn = audio.createGain();
  o.type = 'triangle'; o.frequency.value = freq;
  gn.gain.setValueAtTime(vol, audio.currentTime);
  gn.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
  o.connect(gn).connect(audio.destination);
  o.start(); o.stop(audio.currentTime + dur);
}

// ---------- Spielzustand ----------
const state = {
  money: progress.money, day: progress.day, time: 0,
  phase: 'day',                     // day, evening (Aufzug offen), riding, tree
  elevOpen: false, elevDoor: 0, rideT: 0, dayStartMoney: progress.money,
  nextDelivery: 0, announcing: 0, gateOpen: 0, gateTimer: 0, announceLeft: 0,
  bucket: [],                       // Liste von Typen
  queue: [], current: null, busy: 0,
  belt: [],                         // Teile auf dem Förderband
  deliveryTimes: [],
};
function bucketSlots() { return state.bucket.reduce((s, t) => s + CONFIG.scrap[t].weight, 0); }

function startDay() {
  state.time = 0; state.nextDelivery = 0;
  const n = Math.round(stat('deliveries'));
  state.deliveryTimes = [];
  for (let i = 0; i < n; i++) state.deliveryTimes.push(((i + 0.4) / n) * stat('dayLength') * 0.8);
}
startDay();

function banner(text, sec = 3) {
  const b = $('banner');
  b.textContent = text; b.style.opacity = 1;
  clearTimeout(banner.t);
  banner.t = setTimeout(() => (b.style.opacity = 0), sec * 1000);
}
function popup(worldPos, text) {
  const v = worldPos.clone().project(camera);
  if (v.z > 1) return;
  const el = document.createElement('div');
  el.className = 'pop'; el.textContent = text;
  el.style.left = ((v.x + 1) / 2) * innerWidth + 'px';
  el.style.top = ((1 - v.y) / 2) * innerHeight + 'px';
  document.body.appendChild(el);
  requestAnimationFrame(() => { el.style.transform = 'translateY(-50px)'; el.style.opacity = 0; });
  setTimeout(() => el.remove(), 1100);
}

// ---------- Eimer in der Hand ----------
const bucketModel = new THREE.Group();
const bMat = new THREE.MeshStandardMaterial({ color: 0xc9d1d9, roughness: 0.4, metalness: 0.6, side: THREE.DoubleSide });
const bBody = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.3, 14, 1, true), bMat);
const bBottom = new THREE.Mesh(new THREE.CircleGeometry(0.15, 14), bMat);
bBottom.rotation.x = Math.PI / 2; bBottom.position.y = -0.15;
const bRim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.015, 6, 14), new THREE.MeshStandardMaterial({ color: 0xf08a24 }));
bRim.rotation.x = Math.PI / 2; bRim.position.y = 0.15;
const bFill = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 0.25, 12), new THREE.MeshStandardMaterial({ color: 0x8a8f98 }));
bFill.position.y = -0.2;
bucketModel.add(bBody, bBottom, bRim, bFill);
bucketModel.scale.setScalar(0.8);
bucketModel.position.set(0.42, -0.36, -0.75);
bucketModel.rotation.set(0.2, 0, 0.1);
camera.add(bucketModel);
function updateBucketModel() {
  const f = Math.min(1, bucketSlots() / stat('slots'));
  bFill.visible = f > 0;
  bFill.scale.y = Math.max(0.05, f);
  bFill.position.y = -0.15 + 0.125 * bFill.scale.y;
}

// ---------- Eingabe ----------
const keys = {};
const player = { x: 0, z: 10, yaw: 0, pitch: 0 };
addEventListener('keydown', (e) => (keys[e.code] = true));
addEventListener('keyup', (e) => (keys[e.code] = false));
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });   // keine hängenden Tasten
$('overlay').addEventListener('click', () => {
  audio = audio || new (window.AudioContext || window.webkitAudioContext)();
  audio.resume();
  renderer.domElement.requestPointerLock?.();
  $('overlay').style.display = 'none';
});
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && (state.phase === 'day' || state.phase === 'evening')) $('overlay').style.display = 'flex';
});
addEventListener('mousemove', (e) => {
  if (!document.pointerLockElement) return;
  player.yaw -= e.movementX * 0.0022;
  player.pitch = Math.max(-1.45, Math.min(1.45, player.pitch - e.movementY * 0.0022));
});
addEventListener('mousedown', (e) => { if (e.button === 0 && document.pointerLockElement) useBucket(); });
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

// ---------- Zielen und Benutzen ----------
const ray = new THREE.Raycaster();
ray.far = CONFIG.player.reach;
function lookTarget() {
  camera.updateMatrixWorld();
  ray.far = stat('reach');
  ray.setFromCamera(new THREE.Vector2(0, 0), camera);
  const hits = ray.intersectObjects([...floorScrap, hopperHit, machineBody], true);
  for (const h of hits) {
    if (h.object === machineBody) return null;
    if (h.object.userData.hopper) return { kind: 'hopper' };
    let o = h.object;
    while (o && !o.userData.scrap) o = o.parent;
    if (o && !o.userData.falling) return { kind: 'scrap', obj: o };
  }
  return null;
}
function useBucket() {
  const tg = lookTarget();
  if (!tg) return;
  if (tg.kind === 'scrap') {
    const w = CONFIG.scrap[tg.obj.userData.type].weight;
    if (bucketSlots() + w > stat('slots')) { blip(140, 0.15); return; }
    state.bucket.push(tg.obj.userData.type);
    scene.remove(tg.obj);
    floorScrap.splice(floorScrap.indexOf(tg.obj), 1);
    blip(520);
  } else if (tg.kind === 'hopper' && state.bucket.length) {
    state.queue.push(...state.bucket);
    state.bucket.length = 0;
    blip(220, 0.2);
  }
  updateBucketModel();
}

// ---------- Update ----------
const BEAMS = [...propColliders, { x0: BELT.x - 0.9, x1: BELT.x + 0.9, z0: BELT.z0, z1: BELT.z1 + 1.8 }, { x0: MACHINE.x - MACHINE.w / 2 - 0.5, x1: MACHINE.x + MACHINE.w / 2 + 0.5, z0: MACHINE.z - MACHINE.d / 2 - 0.5, z1: MACHINE.z + MACHINE.d / 2 + 0.5 }];
function blocked(x, z) {
  const cab = state.elevOpen && Math.abs(z) < EL.w / 2 - 0.4 && x < -ROOM.x + 0.5 && x > -ROOM.x - 2.8;
  if (cab) return false;
  if (x < -ROOM.x + 0.5 || x > ROOM.x - 0.5 || z < -ROOM.z + 0.5 || z > ROOM.z - 0.5) return true;
  return BEAMS.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1);
}

function tick(dt) {
  if (state.phase === 'tree') return;
  // Laufen
  const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  const s = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  const canMove = state.phase === 'day' || state.phase === 'evening';
  if (canMove && (f || s)) {
    const len = Math.hypot(f, s);
    const dx = (-Math.sin(player.yaw) * f + Math.cos(player.yaw) * s) / len * stat('speed') * dt;
    const dz = (-Math.cos(player.yaw) * f - Math.sin(player.yaw) * s) / len * stat('speed') * dt;
    if (!blocked(player.x + dx, player.z)) player.x += dx;
    if (!blocked(player.x, player.z + dz)) player.z += dz;
  }
  const moving = canMove && (f || s);
  state.bob = (state.bob || 0) + (moving ? dt * stat('speed') * 1.9 : 0);
  camera.position.set(player.x, CONFIG.player.eyeHeight + (moving ? Math.sin(state.bob * 2) * CONFIG.graphics.headBob : 0), player.z);
  camera.rotation.set(player.pitch, player.yaw, 0);

  // Tag und Lieferungen
  if (state.phase === 'day') {
    state.time += dt;
    if (state.time >= stat('dayLength')) {
      state.phase = 'evening';
      state.elevOpen = true;
      banner('Tag vorbei! Füll noch Maschinen auf, dann nimm den Aufzug links.', 8);
      blip(330, 0.4);
    }
    const i = state.nextDelivery;
    if (i < state.deliveryTimes.length && state.time >= state.deliveryTimes[i]) {
      state.nextDelivery++;
      state.announceLeft = CONFIG.day.announceSec;
      playDeliveryTone(i);
      banner('Lieferung ' + (i + 1) + ' von ' + state.deliveryTimes.length + ' kündigt sich an …', CONFIG.day.announceSec);
    }
  }
  if (state.announceLeft > 0) {
    state.announceLeft -= dt;
    const on = Math.floor(state.announceLeft * 4) % 2 === 0;
    siren.intensity = on ? 30 : 4;
    sirenLamp.material.emissive.setHex(on ? 0xff6a00 : 0x220a00);
    if (state.announceLeft <= 0) { state.gateTimer = CONFIG.day.gateOpenSec; spawnDelivery(); siren.intensity = 0; sirenLamp.material.emissive.setHex(0); }
  }
  if (state.gateTimer > 0) state.gateTimer -= dt;
  const gateTarget = state.gateTimer > 0 || (state.announceLeft > 0 && state.announceLeft < 1.5) ? 1 : 0;
  state.gateOpen += (gateTarget - state.gateOpen) * Math.min(1, dt * 3);
  door.position.y = GATE.h / 2 + state.gateOpen * (GATE.h - 0.1);

  // Schrott fällt
  for (const g of floorScrap) {
    if (!g.userData.falling) continue;
    g.userData.vy -= CONFIG.delivery.gravity * dt;
    g.position.y += g.userData.vy * dt;
    g.position.z += g.userData.vz * dt;
    g.position.x = Math.max(-ROOM.x + 1, Math.min(ROOM.x - 1, g.position.x));
    g.position.z = Math.min(g.position.z, ROOM.z - 1);
    if (g.position.y <= g.userData.half) {
      g.position.y = g.userData.half;
      g.userData.falling = false;
      puffs.burst(g.position.x, 0.1, g.position.z, 4, 0.7, 0.9, 0x8a7358);
      g.userData.vz = 0;
      g.rotation.x = g.rotation.z = 0;
    }
  }

  // Schredder
  if (!state.current && state.queue.length) { state.current = state.queue.shift(); state.busy = stat('secondsPerPiece'); }
  if (state.current) {
    state.busy -= dt;
    machineGroup.position.x = MACHINE.x + Math.sin(performance.now() * 0.05) * 0.015;
    statusLight.material.emissive.setHex(0xff3300);
    machineGlow.intensity = 14 + Math.sin(performance.now() * 0.03) * 4;
    if (Math.random() < 0.7) sparks.burst(MACHINE.x, MACHINE.h + 0.6, MACHINE.z, 1, 2.4, 0.55, 0xffb347);
    rollers[0].rotation.x += dt * 6; rollers[1].rotation.x -= dt * 6;
    if (state.busy <= 0) {
      const g = makeProduct(CONFIG.scrap[state.current].product);
      g.position.set(BELT.x, 0.62, BELT.z0 + 0.6);
      g.userData.value = Math.round(CONFIG.scrap[state.current].value * stat('valueMult'));
      scene.add(g);
      state.belt.push(g);
      state.current = null;
    }
  } else {
    machineGroup.position.x = MACHINE.x;
    machineGlow.intensity = 0;
    statusLight.material.emissive.setHex(state.queue.length ? 0xff3300 : 0x113300);
  }
  for (const g of [...state.belt]) {
    g.position.z += 1.6 * dt;
    if (g.position.z >= BELT.z1 - 0.2) {
      state.money += g.userData.value;
      popup(g.position, '+$' + g.userData.value);
      blip(880, 0.1, 0.1);
      sparks.burst(g.position.x, 0.9, g.position.z, 10, 2.2, 0.7, 0xffd24a);
      scene.remove(g);
      state.belt.splice(state.belt.indexOf(g), 1);
    }
  }

  shaft.material.opacity = 0.14 * state.gateOpen;
  sparks.update(dt); puffs.update(dt); updateDust(dt);

  // Aufzug: Türen, Lampe, Einsteigen, Fahrt
  state.elevDoor += ((state.elevOpen ? 1 : 0) - state.elevDoor) * Math.min(1, dt * 4);
  for (const d of elevDoors) d.position.z = d.userData.sz * (EL.w / 4 + state.elevDoor * EL.w / 2);
  elevLamp.material.emissive.setHex(state.elevOpen ? 0x22ff66 : 0x331100);
  if (state.phase === 'evening' && player.x < -ROOM.x - 0.3 && Math.abs(player.z) < EL.w / 2) {
    state.phase = 'riding'; state.elevOpen = false; state.rideT = 2.2;
    $('fade').style.opacity = 1;
    blip(110, 1.2, 0.2);
  }
  if (state.phase === 'riding') {
    state.rideT -= dt;
    if (state.rideT <= 0) openTree();
  }

  // HUD
  $('money').textContent = '$' + state.money.toLocaleString('de-DE');
  $('clock').textContent = fmtClock(stat('dayLength') - state.time);
  $('day').firstChild.textContent = 'Tag ' + state.day;
  const slots = bucketSlots();
  $('bcount').textContent = slots + '/' + stat('slots');
  $('barfill').style.width = (slots / stat('slots')) * 100 + '%';
  const tg = lookTarget();
  $('hint').textContent = !tg ? (state.phase === 'evening' ? 'Aufzug links: fahr zum Skilltree' : '') : tg.kind === 'scrap' ? 'Klick: Schrott aufnehmen' : state.bucket.length ? 'Klick: Eimer in den Schredder kippen' : 'Schredder – erst Schrott im Eimer sammeln';
}

// ---------- Skilltree und nächster Tag ----------
let autoNext = 0;
function settlePending() {
  // Alles, was noch im Schredder oder auf dem Band ist, wird sofort ausgezahlt (nichts geht verloren).
  const v = (t) => Math.round(CONFIG.scrap[t].value * stat('valueMult'));
  let sum = 0;
  for (const t of state.queue) sum += v(t);
  if (state.current) sum += v(state.current);
  for (const g of state.belt) sum += g.userData.value;
  state.money += sum;
  return sum;
}
function openTree() {
  if (state.phase !== 'riding') return;
  state.phase = 'tree';
  settlePending();
  const dayDone = progress.day;
  progress.day += 1;               // Tag zählt sofort als geschafft, damit ein Neuladen im Baum keine Punkte doppelt gibt
  progress.money = state.money;
  const earned = state.money - state.dayStartMoney;
  const gained = CONFIG.tree.pointsPerDay + Math.floor(earned / CONFIG.tree.moneyPerPoint);
  progress.points += gained;
  save();
  document.exitPointerLock?.();
  $('fade').style.opacity = 0;
  showTree({ earned, gained, dayDone }, {
    onNext: nextDay,
    onBought() {          // Alle Punkte ausgegeben = fertig gelevelt: nächster Tag startet von selbst
      clearTimeout(autoNext);
      if (progress.points === 0) autoNext = setTimeout(() => state.phase === 'tree' && nextDay(), 1500);
    },
  });
}
function nextDay() {
  if (state.phase !== 'tree') return;
  clearTimeout(autoNext);
  hideTree();
  for (const g of [...floorScrap, ...state.belt]) scene.remove(g);
  floorScrap.length = 0; state.belt.length = 0; state.queue.length = 0; state.bucket.length = 0; state.current = null;
  updateBucketModel();
  state.day = progress.day;
  Object.assign(player, { x: 0, z: 10, yaw: 0, pitch: 0 });
  Object.assign(state, { gateTimer: 0, announceLeft: 0, elevOpen: false, elevDoor: 0, phase: 'day', dayStartMoney: state.money });
  siren.intensity = 0;
  startDay();
  save();
  banner('Tag ' + state.day + ' beginnt', 3);
  try { renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); } catch (e) { /* Browser verlangt einen Klick */ }
  setTimeout(() => { if (!document.pointerLockElement && state.phase === 'day') $('overlay').style.display = 'flex'; }, 400);
}

// ---------- Hauptschleife und Test-Zugriff ----------
let last = performance.now();
let manual = false;
function frame(now) {
  requestAnimationFrame(frame);
  if (manual) return;
  if ($('overlay').style.display !== 'none') { last = now; renderer.render(scene, camera); return; }
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  tick(dt);
  renderer.render(scene, camera);
}
requestAnimationFrame(frame);

// Für automatische Tests: Schleife anhalten und von Hand steppen.
window.__game = {
  state, player, keys, floorScrap, CONFIG, progress, nextDay,
  manual(v = true) { manual = v; },
  step(dt = 0.05, n = 1) { for (let i = 0; i < n; i++) tick(dt); renderer.render(scene, camera); },
  look(yaw, pitch) { player.yaw = yaw; player.pitch = pitch; },
  use: useBucket,
  lookTarget,
};

if (new URLSearchParams(location.search).get('tree') === '1') {
  $('overlay').style.display = 'none';
  state.phase = 'tree';
  progress.points = Math.max(progress.points, 12);
  showTree({ earned: 420, gained: 4, dayDone: progress.day }, { onNext: nextDay });
}
