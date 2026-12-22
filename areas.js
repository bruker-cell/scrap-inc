// Abwechslung: neue Schrott-Modelle (scrap_extra.glb) und die Anbauten hinter der Südwand
// (Kabelhalle, Akku-Labor, Titan-Schmiede). Modelle: tools/blender/build_variety_pack.py, Werte: CONFIG.areas.
import * as THREE from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';
import { CONFIG } from './config.js';
import { applyStylizedRim } from './visuals.js';
import { areaStars, areaMult } from './scrap.js';

const loader = new GLTFLoader();

// ---------- Bausteine für den Ersatz ohne .glb (alles in 1 Mesh mit Vertex-Farben) ----------
function painted(geo, hex, x = 0, y = 0, z = 0, rx = 0, rz = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  if (rx) g.rotateX(rx);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  const c = new THREE.Color(hex), n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const pBox = (w, h, d, hex, x, y, z) => painted(new THREE.BoxGeometry(w, h, d), hex, x, y, z);
const pCyl = (r, h, hex, x, y, z, rx = 0, rz = 0, n = 12) => painted(new THREE.CylinderGeometry(r, r, h, n), hex, x, y, z, rx, rz);

// ---------- Neue Schrottarten ----------
/** Werte für SCRAP_GLB_SPECS in main.js. half = halbe Höhe am Boden, fixedHue = Farbe wird nicht gedreht. */
export const EXTRA_SCRAP_SPECS = {
  reifen:  { node: 'ScrapTire',    scale: 1, half: 0.10, extra: true },
  fass:    { node: 'ScrapBarrel',  scale: 1, half: 0.26, extra: true },
  kabel:   { node: 'ScrapCable',   scale: 1, half: 0.24, extra: true, fixedHue: true },
  akku:    { node: 'ScrapBattery', scale: 1, half: 0.15, extra: true, fixedHue: true },
  turbine: { node: 'ScrapTurbine', scale: 1, half: 0.12, extra: true, fixedHue: true },
};
const PROC_SCRAP = {
  reifen: () => [pCyl(0.3, 0.18, 0x2b2f38, 0, 0, 0, 0, 0, 16), pCyl(0.17, 0.2, 0xf27d1a, 0, 0, 0)],
  fass: () => [pCyl(0.19, 0.5, 0x1f7fdc, 0, 0, 0), pCyl(0.2, 0.05, 0xffc21f, 0, 0.1, 0), pCyl(0.2, 0.05, 0xffc21f, 0, -0.1, 0)],
  kabel: () => [pCyl(0.17, 0.28, 0xd9772f, 0, 0, 0, 0, Math.PI / 2), pCyl(0.235, 0.035, 0xe9b872, 0.15, 0, 0, 0, Math.PI / 2), pCyl(0.235, 0.035, 0xe9b872, -0.15, 0, 0, 0, Math.PI / 2)],
  akku: () => [pBox(0.42, 0.28, 0.26, 0x2558c9, 0, -0.01, 0), pCyl(0.04, 0.08, 0xe23d2b, 0.13, 0.15, 0), pCyl(0.04, 0.08, 0x2a2a30, -0.13, 0.15, 0)],
  turbine: () => [pCyl(0.31, 0.06, 0xa9b4c6, 0, 0, 0, 0, 0, 14), pCyl(0.15, 0.2, 0xff8a2b, 0, 0, 0)],
};
const extraMeshes = {}, extraWaiting = [];
/** Mesh einer neuen Schrottart (Blender-Modell, sonst einfacher Ersatz). null bei den alten Arten. */
export function extraScrapMesh(kind) {
  if (!EXTRA_SCRAP_SPECS[kind]) return null;
  extraMeshes[kind] ||= new THREE.Mesh(
    mergeGeometries(PROC_SCRAP[kind]()),
    new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.45, metalness: 0.25 }),
  );
  return extraMeshes[kind];
}
/** fn(kind, mesh), sobald scrap_extra.glb da ist. Fehlt die Datei, bleibt der Ersatz. */
export function onExtraScrap(fn) { extraWaiting.push(fn); }
loader.load('./assets/models/scrap_extra.glb', (gltf) => {
  for (const kind of Object.keys(EXTRA_SCRAP_SPECS)) {
    const mesh = gltf.scene.getObjectByName(EXTRA_SCRAP_SPECS[kind].node);
    if (!mesh?.isMesh) continue;
    extraMeshes[kind] = mesh;
    for (const fn of extraWaiting) fn(kind, mesh);
  }
}, undefined, () => { /* Ersatz bleibt */ });

// ---------- Anbauten ----------
const WALL_Z = 15.3, SIDE_X = 6.3;   // Mitte der Südwand / der Zwischenwände
// Maße gehören zu build_variety_pack.py. door: Öffnung in der Wand (Achse x oder z), hit = Einwurf der Spezialmaschine
export const AREAS = [
  {
    key: 'cable', name: 'KABELHALLE', machine: 'Kabelschäler', type: 'kabel', tier: 2, tint: 0xf0924a, gate: 0x4fd6e0,
    x0: -6, x1: 6, z0: 15.6, z1: 26, h: 5.2, door: { x: 0, z: WALL_Z, w: 4, h: 3.4, ry: 0 },
    hit: [0, 1.25, 23.2, 2.9, 1.2, 1.9], drop: [0, 1.1, 23.2], stock: [3.9, 17.9],
    solid: [[-3.3, 3.3, 22.3, 25.9], [-5.9, -3.9, 15.9, 18.1], [-3.6, -2.4, 15.6, 17.3], [-5.9, -3.7, 23.6, 25.9], [3.6, 5.9, 23.4, 25.9], [4.9, 5.9, 22.7, 23.6]],
  },
  {
    key: 'lab', name: 'AKKU-LABOR', machine: 'Zellen-Lader', type: 'akku', tier: 3, tint: 0x4a9cf5,
    x0: -17, x1: -6.6, z0: 16.2, z1: 25.8, h: 5.0, door: { x: -SIDE_X, z: 21, w: 3.2, h: 3.2, ry: Math.PI / 2 },
    hit: [-14.0, 1.2, 21, 1.5, 1.1, 2.1], drop: [-13.95, 1.05, 21], stock: [-9.3, 17.75],
    solid: [[-16.6, -13.1, 18.9, 23.1], [-15.9, -10.9, 16.2, 17.4], [-15.9, -6.9, 24.6, 25.8], [-17, -15.2, 16.4, 18.3], [-17, -15.2, 23.7, 25.8], [-7.5, -6.6, 18.3, 19.2], [-7.5, -6.6, 22.9, 23.7]],
  },
  {
    key: 'forge', name: 'TITAN-SCHMIEDE', machine: 'Titan-Ofen', type: 'turbine', tier: 4, tint: 0xe8553a,
    x0: 6.6, x1: 17, z0: 16.2, z1: 25.8, h: 5.4, door: { x: SIDE_X, z: 21, w: 3.2, h: 3.2, ry: Math.PI / 2 },
    hit: [14.3, 1.5, 21, 0.8, 2.2, 2.5], drop: [14.3, 1.2, 21], stock: [9.3, 17.75],
    solid: [[13.2, 17, 18.7, 23.3], [12.3, 14.9, 16.4, 18.3], [10.9, 13.5, 23.2, 25.8], [7.5, 10.4, 24.4, 25.8], [15.3, 17, 23.8, 25.8]],
  },
];
const NODES = { cable: ['CableRoom', 'CableGlow', 'CableDrum', 'CableGear'], lab: ['LabRoom', 'LabGlow', 'LabRing', 'LabFan'], forge: ['ForgeRoom', 'ForgeGlow', 'ForgeTurbine', 'ForgeHammer'] };
const SPIN_POS = { cable: [[0, 2.75, 24.62], [0, 1.25, 23.18]], lab: [[-15.25, 2.2, 21], [-16.42, 3.9, 23.7]], forge: [[12.2, 1.95, 24.5], [13.6, 2.2, 17.35]] };
const STAR_TINTS = [0xffffff, 0xfff0c4, 0xd6f4ff, 0xffd9f2];

const percent = (i, tier) => Math.round((areaMult(i, tier) - 1) * 100);
const many = (a) => CONFIG.scrap[a.type].label.many;

/** Einfacher Raum aus Kästen, falls das .glb fehlt */
function fallbackRoom(a) {
  const { x0, x1, z0, z1, h } = a, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, W = x1 - x0, D = z1 - z0;
  const parts = [pBox(W, 0.1, D, 0x8a7f78, cx, -0.05, cz), pBox(W, 0.1, D, 0x3a3f4a, cx, h, cz), pBox(W, h, 0.1, a.tint, cx, h / 2, z1)];
  if (a.key === 'cable') {
    parts.push(pBox(4, 0.1, 0.7, 0x8a7f78, 0, -0.05, WALL_Z));
    for (const s of [-1, 1]) {
      parts.push(pBox(4, h, 0.1, a.tint, s * 4, h / 2, z0), pBox(0.1, h, 3.8, a.tint, s * 6, h / 2, 17.5), pBox(0.1, h, 3.4, a.tint, s * 6, h / 2, 24.3), pBox(0.1, h - 3.2, 3.2, a.tint, s * 6, (h + 3.2) / 2, 21));
    }
    parts.push(pBox(4, h - 3.4, 0.1, a.tint, 0, (h + 3.4) / 2, z0));
  } else {
    const xi = a.key === 'lab' ? x1 : x0, xo = a.key === 'lab' ? x0 : x1;
    parts.push(pBox(W, h, 0.1, a.tint, cx, h / 2, z0), pBox(0.1, h, D, a.tint, xo, h / 2, cz), pBox(0.7, 0.1, 3.2, 0x8a7f78, a.door.x, -0.05, 21));
    for (const s of [-1, 1]) parts.push(pBox(0.1, h, 3.2, a.tint, xi, h / 2, 21 + s * 3.2));
    parts.push(pBox(0.1, h - 3.2, 3.2, a.tint, xi, (h + 3.2) / 2, 21));
  }
  const [x, y, z, w, hh, d] = a.hit;
  parts.push(pBox(w, y + hh / 2 - 0.2, d, 0x2b3442, x, (y + hh / 2 - 0.2) / 2, z));
  return mergeGeometries(parts);
}

export function createAreas(scene, { rim, sparks }) {
  const root = new THREE.Group();
  root.name = 'areas';
  scene.add(root);
  const areas = { root, list: AREAS, tier: 0, ready: {}, annexSeen: true };
  let time = 0, news = null, firstSync = true;
  const roomMat = (opts) => applyStylizedRim(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1, ...opts }), rim);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });

  // Schilder: ein Bild für alle drei Tore
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 768;
  const signTex = new THREE.CanvasTexture(cv);
  signTex.colorSpace = THREE.SRGBColorSpace;
  signTex.anisotropy = 4;
  const signMat = new THREE.MeshBasicMaterial({ map: signTex });

  const rooms = AREAS.map((a, i) => {
    const group = new THREE.Group();          // Raum-Inhalt
    group.visible = false;
    const gate = new THREE.Group();           // Tor und Schild
    gate.position.set(a.door.x, 0, a.door.z);
    gate.rotation.y = a.door.ry;
    gate.scale.set(a.door.w / 4, a.door.h / 3.4, i ? 0.95 : 1);
    if (i) gate.visible = false;
    root.add(group, gate);
    const geo = new THREE.PlaneGeometry(3.5, 0.875);
    const uv = geo.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (i + 1 - uv.getY(k)) / 3);
    const sign = new THREE.Mesh(geo, signMat);
    sign.position.set(0, 4.32, i === 2 ? -0.5 : i === 1 ? 0.5 : -0.42);
    sign.rotation.y = i === 1 ? 0 : Math.PI;  // zeigt immer in den Raum davor
    gate.add(sign);
    const [x, y, z, w, h, d] = a.hit;
    const hit = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), hitMat);
    hit.position.set(x, y, z);
    hit.userData.area = i;
    root.add(hit);
    hit.updateMatrixWorld(true);
    const hw = a.door.w / 2, corners = [[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([s, t]) => (i
      ? new THREE.Vector3(a.door.x, t * a.door.h, a.door.z + s * hw)
      : new THREE.Vector3(a.door.x + s * hw, t * a.door.h, a.door.z)));
    return {
      a, i, group, gate, hit, corners, open: false, doorT: 0, wait: 0, loading: false, ready: false, boost: 0,
      door: null, room: null, glow: null, spinA: null, spinB: null,
      planes: [new THREE.Plane(), new THREE.Plane(), new THREE.Plane(), new THREE.Plane()],
      mid: corners[0].clone().add(corners[2]).multiplyScalar(0.5),
      drop: new THREE.Vector3(...a.drop),
    };
  });

  // ---------- Tor-Modell ----------
  const setGate = (frameGeo, doorGeo, opts) => {
    const frameMat = roomMat(opts);
    for (const r of rooms) {
      const door = new THREE.Mesh(doorGeo, roomMat({ ...opts, color: r.a.gate || r.a.tint }));
      door.receiveShadow = true;
      const frame = new THREE.Mesh(frameGeo, frameMat);
      frame.receiveShadow = true;
      r.gate.add(frame, door);
      r.door = door;
    }
  };
  loader.load('./assets/models/area_gate.glb', (g) => {
    setGate(g.scene.getObjectByName('GateFrame').geometry, g.scene.getObjectByName('GateDoor').geometry, {});
    areas.ready.gate = true;
  }, undefined, () => {
    setGate(mergeGeometries([pBox(0.4, 3.75, 0.9, 0xffc21f, -2.1, 1.87, 0), pBox(0.4, 3.75, 0.9, 0xffc21f, 2.1, 1.87, 0), pBox(4.6, 0.4, 0.9, 0x2b3442, 0, 3.6, 0)]),
      mergeGeometries([0, 1, 2, 3, 4, 5].map((k) => pBox(3.9, 0.54, 0.16, k % 2 ? 0xffffff : 0xc9ced8, 0, 0.28 + k * 0.57, 0))), {});
    areas.ready.gate = false;
  });

  // ---------- Räume: erst laden, wenn sie freigeschaltet sind ----------
  function loadRoom(r) {
    if (r.loading) return;
    r.loading = true;
    const k = r.a.key;
    loader.load(`./assets/models/area_${k}.glb`, (g) => {
      const [room, glow, a, b] = NODES[k].map((n) => g.scene.getObjectByName(n));
      for (const m of [room, a, b]) {
        m.material = applyStylizedRim(m.material.clone(), rim);
        m.receiveShadow = true;
      }
      glow.material = new THREE.MeshBasicMaterial({ vertexColors: true });
      a.position.set(...SPIN_POS[k][0]);
      b.position.set(...SPIN_POS[k][1]);
      Object.assign(r, { room, glow, spinA: a, spinB: b, ready: true });
      r.group.add(room, glow, a, b);
      areas.ready[k] = true;
      paintRoom(r);
    }, undefined, () => {
      r.room = new THREE.Mesh(fallbackRoom(r.a), roomMat({ side: THREE.DoubleSide }));
      r.spinA = new THREE.Mesh(pCyl(0.4, 1.4, 0xffc21f, 0, 0, 0, 0, Math.PI / 2, 8), roomMat({ flatShading: true }));
      r.spinA.position.set(r.a.hit[0], r.a.hit[1] + r.a.hit[4] / 2 + 0.6, r.a.hit[2]);
      r.group.add(r.room, r.spinA);
      r.ready = true;
      areas.ready[k] = false;
      paintRoom(r);
    });
  }
  function paintRoom(r) {
    const stars = areaStars(r.i, areas.tier);
    if (r.room) r.room.material.color.setHex(stars ? STAR_TINTS[1 + (stars - 1) % 3] : 0xffffff);
  }

  function drawSigns() {
    const c = cv.getContext('2d');
    rooms.forEach((r, i) => {
      const y = i * 256, stars = areaStars(i, areas.tier), tint = '#' + new THREE.Color(r.a.tint).getHexString();
      c.fillStyle = '#161a21'; c.fillRect(0, y, 1024, 256);
      c.strokeStyle = r.open ? (stars ? '#ffd24a' : tint) : '#ffd24a'; c.lineWidth = 16; c.strokeRect(14, y + 14, 996, 228);
      c.textAlign = 'center'; c.textBaseline = 'middle';
      const line = (text, yy, size, color) => { c.fillStyle = color; c.font = `900 ${size}px "Trebuchet MS", Arial, sans-serif`; c.fillText(text, 512, y + yy, 940); };
      if (r.open) {
        line(r.a.name + (stars ? ' ' + '★'.repeat(Math.min(3, stars)) : ''), 98, 104, '#f5f2e8');
        line(`${many(r.a)} +${percent(i, areas.tier)} %`, 192, 62, '#ffd24a');
      } else {
        line(`AB WERK-STUFE ${r.a.tier}`, 100, 98, '#ffd24a');
        line(r.a.name, 194, 58, '#f5f2e8');
      }
    });
    signTex.needsUpdate = true;
  }

  /** Werk-Stufe übernehmen: Räume öffnen/schließen, Schilder und Farben. */
  areas.sync = (tier) => {
    if (tier === areas.tier) return;
    const old = areas.tier;
    areas.tier = tier;
    rooms.forEach((r, i) => {
      const was = r.open;
      r.open = tier >= r.a.tier;
      if (r.open) loadRoom(r);
      else r.doorT = 0;
      if (firstSync) r.doorT = r.open ? 1 : 0;
      else if (r.open && !was) { r.doorT = 0; r.wait = 2.5; news = { banner: `NEUER BEREICH: ${r.a.name}`, feed: `🏭 TOR IM SÜDEN OFFEN: ${many(r.a)} +${percent(i, tier)} %` }; }
      else if (r.open && tier > old && areaStars(i, tier) > areaStars(i, old)) news = { banner: `AUFWERTUNG: ${r.a.name} ★`, feed: `🏭 ${many(r.a)} jetzt +${percent(i, tier)} %` };
      paintRoom(r);
    });
    firstSync = false;
    drawSigns();
  };
  /** Neuigkeit zum Tagesstart (einmalig): { banner, feed }, sonst null */
  areas.takeNews = () => { const n = news; news = null; return n; };

  /** Lager auffüllen: jeden Tag liegen ein paar passende Teile bereit. */
  areas.fillStock = (floorScrap, makeScrap) => {
    for (const r of rooms) {
      if (!r.open) continue;
      const want = CONFIG.areas.stock[r.a.type] || 0;
      let have = 0;
      for (const g of floorScrap) if (g.userData.stock === r.a.key) have++;
      for (let k = have; k < want; k++) {
        const g = makeScrap(r.a.type), ang = k / want * Math.PI * 2 + 0.6;
        g.position.set(r.a.stock[0] + Math.cos(ang) * 0.6, g.userData.half + 0.03, r.a.stock[1] + Math.sin(ang) * 0.6);
        g.rotation.y = ang * 1.7;
        g.userData.falling = false;
        g.userData.stock = r.a.key;
        scene.add(g);
        floorScrap.push(g);
      }
    }
  };

  // ---------- Raumlogik ----------
  const passable = (r) => r.open && r.ready && r.doorT > 0.7;
  /** Liegt das Teil in einem Anbau? Solche Teile gehen Bots, Kran und den Feierabend nichts an. */
  areas.inAnnex = (g) => g.position.z > WALL_Z;
  areas.isHallScrap = (g) => g.position.z <= WALL_Z;
  /** Kollision: null = Haupthalle entscheidet, sonst true/false */
  areas.blocks = (x, z) => {
    if (z < 14.5 || !passable(rooms[0])) return null;
    if (z < 16.1) return Math.abs(x) > 1.45;
    for (let i = 1; i < 3; i++) if (Math.abs(x - rooms[i].a.door.x) < 0.8 && passable(rooms[i])) return Math.abs(z - 21) > 1.1;
    for (const r of rooms) {
      const a = r.a;
      if (x < a.x0 + 0.45 || x > a.x1 - 0.45 || z < a.z0 + 0.45 || z > a.z1 - 0.45) continue;
      if (!passable(r)) return true;
      for (const b of a.solid) if (x > b[0] - 0.3 && x < b[1] + 0.3 && z > b[2] - 0.3 && z < b[3] + 0.3) return true;
      return false;
    }
    return true;
  };
  /** Trennt eine Wand die beiden Punkte? (kein Saugen und Zielen durch Wände) */
  areas.separated = (ax, az, bx, bz) => {
    if (az < WALL_Z && bz < WALL_Z) return false;
    if ((az < WALL_Z) !== (bz < WALL_Z)) {
      if (!passable(rooms[0]) || Math.abs(ax + (bx - ax) * (WALL_Z - az) / (bz - az)) > 2) return true;
    }
    for (let i = 1; i < 3; i++) {
      const wx = rooms[i].a.door.x;
      if ((ax < wx) === (bx < wx)) continue;
      const z = az + (bz - az) * (wx - ax) / (bx - ax);
      if (z > WALL_Z && (!passable(rooms[i]) || Math.abs(z - 21) > 1.6)) return true;
    }
    return false;
  };

  // ---------- Spezialmaschinen ----------
  /** Ziel-Flächen für den Raycaster anhängen */
  areas.addTargets = (targets) => { for (const r of rooms) if (passable(r)) targets.push(r.hit); };
  areas.multOf = (i) => areaMult(i, areas.tier);
  areas.dropPos = (i) => rooms[i].drop;
  /** Letztes passendes Teil im Tank (-1 = keins) */
  areas.matchIndex = (i, bucket) => {
    for (let k = bucket.length - 1; k >= 0; k--) if (!bucket[k].bitcoin && bucket[k].type === AREAS[i].type) return k;
    return -1;
  };
  areas.label = (i) => CONFIG.scrap[AREAS[i].type].label.one;
  areas.pulse = (i) => { rooms[i].boost = Math.min(3, rooms[i].boost + 1); };
  areas.hintFor = (i, bucket, vacuum) => {
    const a = AREAS[i];
    if (areas.matchIndex(i, bucket) < 0) return `${a.machine} – nimmt nur ${many(a)} (+${percent(i, areas.tier)} %)`;
    return `${vacuum ? 'Linksklick halten' : 'Klick'}: ${many(a)} in den ${a.machine} (+${percent(i, areas.tier)} %)`;
  };
  /** Hinweis vor einem geschlossenen Tor, sonst '' */
  areas.gateHint = (p) => {
    for (const r of rooms) {
      if (r.open || (r.i && !passable(rooms[0]))) continue;
      const dx = r.a.door.x - p.x, dz = r.a.door.z - p.z, d = Math.hypot(dx, dz);
      if (d < 4 && (-Math.sin(p.yaw) * dx - Math.cos(p.yaw) * dz) / d > 0.6) return `🔒 ${r.a.name}: ab Werk-Stufe ${r.a.tier}`;
    }
    return '';
  };

  // ---------- Bewegung ----------
  let sparkT = 0, hammerDown = false;
  areas.update = (dt, player) => {
    time += dt;
    for (const r of rooms) {
      if (r.wait > 0) r.wait -= dt;
      else if (r.open && r.ready && r.doorT < 1) r.doorT = Math.min(1, r.doorT + dt / 2.2);
      if (r.door) { r.door.position.y = r.doorT * 3.35; r.door.visible = r.doorT < 0.99; }
      r.boost = Math.max(0, r.boost - dt * 1.5);
    }
    if (player.z > WALL_Z && !passable(rooms[0])) { player.x = 0; player.z = 13; }   // Stufe gesunken (Import): zurück in die Halle
    if (player.z < 6) return;
    const [cab, lab, forge] = rooms;
    if (cab.open && cab.spinA) {
      cab.spinA.rotation.x += dt * (0.7 + cab.boost * 3);
      if (cab.spinB) cab.spinB.rotation.x -= dt * (1.6 + cab.boost * 5);
    }
    if (lab.open && lab.spinA) {
      lab.spinA.rotation.y += dt * (0.9 + lab.boost * 3);
      if (lab.spinB) lab.spinB.rotation.x += dt * 5;
      lab.glow?.material.color.setScalar(0.88 + Math.sin(time * 3) * 0.1 + lab.boost * 0.05);
    }
    if (forge.open && forge.spinA) {
      forge.spinA.rotation.x += dt * (2.2 + forge.boost * 3);
      forge.glow?.material.color.setScalar(0.9 + Math.sin(time * 9) * 0.05 + Math.sin(time * 5.3) * 0.05 + forge.boost * 0.06);
      if (forge.spinB) {                                  // Hammer: langsam hoch, schnell runter
        const f = (time * 0.7) % 1;
        const lift = f < 0.7 ? Math.sin(f / 0.7 * Math.PI / 2) : Math.max(0, 1 - ((f - 0.7) / 0.1) ** 2);
        forge.spinB.position.y = 1.0 + lift * 0.95;
        const down = f > 0.8;
        if (down && !hammerDown && player.x > 5 && player.z > 15) sparks.burst(13.6, 1.0, 17.35, 9, 2.6, 0.5, 0xffa033);
        hammerDown = down;
      }
    }
    sparkT -= dt;
    if (sparkT <= 0 && player.z > 12) {
      sparkT = 0.22;
      if (lab.open && player.x < -3) {
        const s = Math.random() < 0.5 ? -1.75 : 1.75;
        for (let k = 0; k < 3; k++) sparks.emit(-15.1, 2.55, 21 + s, (Math.random() - 0.5) * 2.4, Math.random() * 1.8, (Math.random() - 0.5) * 2.4, 0.35, 0x7defff);
      } else if (forge.open && player.x > 3) {
        sparks.emit(14.2, 0.9, 20.2 + Math.random() * 1.6, -0.8 - Math.random(), 2.4 + Math.random() * 1.5, (Math.random() - 0.5), 0.8, 0xff7a1c);
      } else if (cab.open) {
        sparks.emit((Math.random() - 0.5) * 1.8, 1.45, 23.1, (Math.random() - 0.5) * 1.2, 1.6 + Math.random(), -0.4 - Math.random() * 0.6, 0.45, 0xffa050);
      }
    }
  };

  // ---------- Sichtbarkeit pro Bild: nur zeichnen, was man durch die Türen sehen kann ----------
  const view = new THREE.Frustum(), viewMat = new THREE.Matrix4(), camPos = new THREE.Vector3(), sph = new THREE.Sphere();
  const portals = [[], [], []], active = [], hidden = [];
  const outside = (corners, planes) => {
    for (const p of planes) {
      let out = 0;
      for (const c of corners) if (p.distanceToPoint(c) < 0) out++;
      if (out === 4) return true;
    }
    return false;
  };
  /** Ist Tür r von der Kamera aus zu sehen (optional durch Tür via)? Setzt nebenbei ihre Portal-Ebenen. */
  function seen(r, via) {
    if (!r.open || !r.ready || r.doorT < 0.02) return false;
    const near = r.i ? Math.abs(camPos.x - r.a.door.x) < 0.7 : Math.abs(camPos.z - WALL_Z) < 0.7;
    portals[r.i].length = 0;
    if (near) return true;                                // Kamera steht in der Tür: nicht einschränken
    if (outside(r.corners, view.planes) || (via && outside(r.corners, portals[via.i]))) return false;
    for (let k = 0; k < 4; k++) {
      const p = r.planes[k];
      p.setFromCoplanarPoints(camPos, r.corners[k], r.corners[(k + 1) % 4]);
      if (p.distanceToPoint(r.mid) < 0) p.negate();
      portals[r.i].push(p);
    }
    return true;
  }
  const hide = (o) => { o.visible = false; hidden.push(o); };
  let hallSeen = true;
  const cullLeaf = (o) => {
    if (!o.visible || o.children.length || !(o.isMesh || o.isSprite) || o.userData.scrapKind) return;
    if (!o.frustumCulled) {                               // Figuren, Kräne, Lüfter: nur ganz weglassen; Effekte (ohne Schatten) bleiben
      if (!hallSeen && (o.isSkinnedMesh || o.receiveShadow)) hide(o);
      return;
    }
    if (o.isSprite) { sph.center.setFromMatrixPosition(o.matrixWorld); sph.radius = o.scale.x; }
    else {
      if (o.isInstancedMesh) { if (!o.boundingSphere) o.computeBoundingSphere(); sph.copy(o.boundingSphere); }
      else { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); sph.copy(o.geometry.boundingSphere); }
      sph.applyMatrix4(o.matrixWorld);
    }
    if (sph.center.z > WALL_Z) return;                    // liegt selbst im Anbau
    if (!hallSeen) { hide(o); return; }
    for (const p of active) if (p.distanceToPoint(sph.center) < -sph.radius) { hide(o); return; }
  };
  /** Vor dem Zeichnen aufrufen, danach endCull(). Ändert die Sichtbarkeit nur für dieses eine Bild. */
  areas.beginCull = (camera) => {
    const [cab, lab, forge] = rooms;
    camera.updateMatrixWorld();
    camPos.setFromMatrixPosition(camera.matrixWorld);
    view.setFromProjectionMatrix(viewMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const inHall = camPos.z < WALL_Z;
    const side = inHall ? null : camPos.x < -SIDE_X ? lab : camPos.x > SIDE_X ? forge : null;
    let cabVis, labVis, forgeVis;
    if (side) {
      cabVis = seen(side);
      const other = side === lab ? forge : lab, o = cabVis && seen(other, side);
      hallSeen = cabVis && seen(cab, side);
      labVis = side === lab || o; forgeVis = side === forge || o;
    } else {
      const g = seen(cab);
      hallSeen = inHall || g;
      cabVis = !inHall || g;
      labVis = cabVis && seen(lab, inHall ? cab : null);
      forgeVis = cabVis && seen(forge, inHall ? cab : null);
    }
    cab.group.visible = cabVis; lab.group.visible = labVis; forge.group.visible = forgeVis;
    areas.annexSeen = !inHall || cabVis;
    lab.gate.visible = cabVis || labVis; forge.gate.visible = cabVis || forgeVis;
    if (inHall) return;
    active.length = 0;
    if (side) for (const p of portals[side.i]) active.push(p);
    for (const p of portals[0]) active.push(p);
    for (const o of scene.children) if (o !== root && !o.isCamera && o.visible) o.traverseVisible(cullLeaf);
  };
  areas.endCull = () => {
    for (const o of hidden) o.visible = true;
    hidden.length = 0;
  };
  return areas;
}
