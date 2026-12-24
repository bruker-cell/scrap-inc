// Schrottwerk – Meilenstein 2: Skilltree-Upgrades, Sauger, Magnet, Förderband, Bots, 2. Schredder, Shiny & Bitcoin.
import * as THREE from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { mergeGeometries, deinterleaveAttribute } from './vendor/BufferGeometryUtils.js';
import { EffectComposer } from './vendor/postprocessing/EffectComposer.js';
import { RenderPass } from './vendor/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './vendor/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './vendor/postprocessing/OutputPass.js';
import { CONFIG, ACHIEVEMENTS, FINDS, PATENTS } from './config.js';
import {
  progress, load, save, stat, levelOf,
  exportSaveString, importSaveString, loadAudioPrefs, saveAudioPrefs, getNextMilestone, addEarned,
  recordScrap, recordDay, checkAchievements, achievementState, anyBuyable, sharpenCost, saveCut,
  mastered, hasPatent, patentsOpen, choosePatent, titanNext, buyTitan,
} from './progress.js';
import { showTree, hideTree, refresh as refreshTree } from './tree.js';
import {
  setupLook, floorMaterial, updateInteriorEnv, applyStylizedRim, buildProps, createLightShaft, createDust, Particles,
  addGlowHalo, addContactShadow, createCanLabelTextures, conveyorBeltTexture,
  buildCraneRails, applyTierTheme,
  applyInstanceHue, batchSigns, VACUUM_RING_PRESET, tuneVacuumRingMaterial, tuneBloomPass, mergeStaticGroupByMaterial, createFactoryAmbience,
} from './visuals.js';
import { createLook, expandInstances, mergeLamps, punchColors, rollDoorTexture } from './look.js';
import { createLife, addHeapShadows, HEAP_COLLIDERS, WINDOWS } from './life.js';
import { createAreas, EXTRA_SCRAP_SPECS, extraScrapMesh, onExtraScrap } from './areas.js';
import { rollScrapType, scrapUnlocked } from './scrap.js';
import { createFeel, feelMaterial } from './feel.js';
import { createSfx } from './sfx.js';
import { createGoals } from './goals.js';
import { createCutting } from './cutting.js';
import { createCutUi, CUT_DESK } from './cutting-ui.js';
import { createWrecks } from './wrecks.js';
import { createFinds, SHELF } from './finds.js';
import { createTitan } from './titan.js';
import { openChoice, choiceOpen } from './choice.js';
import { createQuality, MODES } from './quality.js';
import { seeded, dayOffers, resolveEvent, dayFx, wreckDeliveries, pickWreckKind, wreckLoot, rollFind } from './abriss-logic.js';

const RIM_OPTS = { color: 0xfff2cc, strength: 0.24, power: 2.6 };
const BATCH_MAT_HERO = applyStylizedRim(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.30, vertexColors: true }), RIM_OPTS);

/**
 * Bündelt statische, untexturierte, nicht-emissive Meshes einer Gruppe in 1 Draw Call
 * durch Einbacken der Materialfarbe in Vertex-Farben.
 * Dynamische Subtrees (`userData.dynamic`), transparente, texturierte und emissive Meshes bleiben unberührt.
 */
function mergeFlatColorStaticGroup(group, { namePrefix = 'mergedColorBatch', castShadow = null, receiveShadow = null } = {}) {
  if (!group || !group.isObject3D) return;
  group.updateMatrixWorld(true);
  const invRoot = group.matrixWorld.clone().invert();
  const relMat = new THREE.Matrix4();
  const meshes = [];

  const isBlocked = (obj) => {
    let cur = obj;
    while (cur && cur !== group) {
      if (cur.userData?.dynamic || cur.userData?.noMerge) return true;
      cur = cur.parent;
    }
    return false;
  };

  group.traverse((obj) => {
    if (!obj.isMesh || obj.isInstancedMesh || obj.isSkinnedMesh || !obj.visible || !obj.geometry) return;
    if (obj.morphTargetInfluences && obj.morphTargetInfluences.length) return;
    if (isBlocked(obj)) return;
    const mat = obj.material;
    if (!mat || Array.isArray(mat) || !mat.isMeshStandardMaterial) return;
    if (mat.map || mat.normalMap || mat.roughnessMap || mat.metalnessMap || mat.emissiveMap || mat.alphaMap) return;
    if (mat.transparent || (mat.opacity !== undefined && mat.opacity < 0.99)) return;
    const hasEmissive = mat.emissive && (mat.emissive.r > 0.001 || mat.emissive.g > 0.001 || mat.emissive.b > 0.001) && (mat.emissiveIntensity ?? 1) > 0.001;
    if (hasEmissive) return;
    meshes.push(obj);
  });

  if (meshes.length < 2) return;

  const unpackVec = (attr, itemSize) => {
    const plain = attr.isInterleavedBufferAttribute ? deinterleaveAttribute(attr) : attr;
    const out = new Float32Array(plain.count * itemSize);
    for (let i = 0; i < plain.count; i++) {
      const b = i * itemSize;
      out[b] = plain.getX(i);
      if (itemSize > 1) out[b + 1] = plain.itemSize > 1 ? plain.getY(i) : 0;
      if (itemSize > 2) out[b + 2] = plain.itemSize > 2 ? plain.getZ(i) : 0;
    }
    return new THREE.Float32BufferAttribute(out, itemSize);
  };

  const geos = [];
  let anyCast = false;
  let anyRecv = false;
  try {
    for (const m of meshes) {
      let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      relMat.multiplyMatrices(invRoot, m.matrixWorld);
      g.applyMatrix4(relMat);
      if (relMat.determinant() < 0) {
        for (const attrName of Object.keys(g.attributes)) {
          const a = g.attributes[attrName];
          const arr = a.array, sz = a.itemSize;
          for (let i = 0; i + 2 < a.count; i += 3) {
            const b = (i + 1) * sz, c = (i + 2) * sz;
            for (let k = 0; k < sz; k++) { const tmp = arr[b + k]; arr[b + k] = arr[c + k]; arr[c + k] = tmp; }
          }
        }
      }
      if (!g.attributes.normal) g.computeVertexNormals();
      const pos = unpackVec(g.attributes.position, 3);
      const norm = unpackVec(g.attributes.normal, 3);
      const colArr = new Float32Array(pos.count * 3);
      const mc = m.material.color;
      const srcCol = g.attributes.color ? (g.attributes.color.isInterleavedBufferAttribute ? deinterleaveAttribute(g.attributes.color) : g.attributes.color) : null;
      for (let i = 0; i < pos.count; i++) {
        const r = srcCol ? srcCol.getX(i) * mc.r : mc.r;
        const gr = srcCol ? srcCol.getY(i) * mc.g : mc.g;
        const b = srcCol ? srcCol.getZ(i) * mc.b : mc.b;
        colArr[i * 3] = r; colArr[i * 3 + 1] = gr; colArr[i * 3 + 2] = b;
      }
      const clean = new THREE.BufferGeometry();
      clean.setAttribute('position', pos);
      clean.setAttribute('normal', norm);
      clean.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
      g.dispose();
      geos.push(clean);
      if (m.castShadow) anyCast = true;
      if (m.receiveShadow) anyRecv = true;
    }
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) return;
    const outMesh = new THREE.Mesh(merged, BATCH_MAT_HERO);
    outMesh.name = namePrefix;
    outMesh.castShadow = castShadow !== null ? castShadow : anyCast;
    outMesh.receiveShadow = receiveShadow !== null ? receiveShadow : anyRecv;
    for (const m of meshes) {
      if (m.children.length) {
        for (const ch of [...m.children]) group.attach(ch);
      }
      if (m.parent) m.parent.remove(m);
    }
    group.add(outMesh);
  } catch (err) {
    for (const g of geos) g.dispose();
  }
}

const gltfLoader = new GLTFLoader();
const heroTemplates = {};
function loadHeroModel(url, onLoaded) {
  try {
    gltfLoader.load(
      url,
      (gltf) => {
        try {
          gltf.scene.traverse((ch) => {
            if (ch.isMesh) {
              ch.castShadow = true;
              ch.receiveShadow = true;
              const mats = Array.isArray(ch.material) ? ch.material : [ch.material];
              for (const mat of mats) {
                if (mat && mat.isMeshStandardMaterial) {
                  applyStylizedRim(mat, RIM_OPTS);
                }
              }
            }
          });
          if (!url.includes('vacuum')) punchColors(gltf.scene);
          onLoaded(gltf);
        } catch (err) {
          /* Fallback auf prozedurales Modell bleibt erhalten */
        }
      },
      undefined,
      () => {
        /* Fehler leise fangen, Fallback bleibt aktiv */
      }
    );
  } catch (err) {
    /* Fehler leise fangen */
  }
}

const params = new URLSearchParams(location.search);
const isDemo = params.get('demo') === '1';
const tierParam = Number(params.get('tier'));
const forcedTier = Number.isFinite(tierParam) && tierParam >= 1 ? Math.floor(tierParam) : null;
const safeSave = () => { if (!isDemo) save(); };

load();   // Speicherstand holen

function activeTier() {
  return forcedTier ?? Math.max(1, Number(progress.tier) || 1);
}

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
scene.background = new THREE.Color(0xef9045);
const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 200);
camera.rotation.order = 'YXZ';
scene.add(camera);

scene.add(new THREE.HemisphereLight(0xfff3de, 0xb3a493, 1.05));
const sun = new THREE.DirectionalLight(0xffe0b0, 1.75);
sun.position.set(6, 14, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(CONFIG.graphics.shadowMap, CONFIG.graphics.shadowMap);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
setupLook(renderer, scene);
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 18, bottom: -18, near: 1, far: 40 });
scene.add(sun);

let composer = null;
let bloomPass = null;
try {
  composer = new EffectComposer(renderer);
  composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  composer.setSize(window.innerWidth, window.innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.36,   // strength
    0.50,   // radius
    0.88    // threshold
  );
  tuneBloomPass(bloomPass);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
} catch (err) {
  composer = null;
  bloomPass = null;
}
let areas = null;   // Anbauten (areas.js), entstehen nach der Halle
function renderFrame() {
  areas?.beginCull(camera);
  if (composer) composer.render();
  else renderer.render(scene, camera);
  areas?.endCull();
}

const staticHallGroup = new THREE.Group();
staticHallGroup.name = 'staticHallGroup';
scene.add(staticHallGroup);
const plainBoxMatCache = new Map();
function getPlainBoxMat(color, metal, emissive) {
  const key = `${color}_${metal}_${emissive}`;
  let mat = plainBoxMatCache.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.78,
      metalness: metal,
      emissive,
    });
    plainBoxMatCache.set(key, mat);
  }
  return mat;
}

function box(w, h, d, color, x, y, z, opts = {}) {
  const metal = opts.metal ?? 0.05;
  const emissive = opts.emissive ?? 0x000000;
  let mat;
  if (opts.uniqueMat) {
    mat = new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: metal, emissive });
  } else {
    mat = getPlainBoxMat(color, metal, emissive);
  }
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = opts.noShadow ? false : true;
  m.receiveShadow = true;
  if (opts.dynamic) m.userData.dynamic = true;
  (opts.parent || (opts.dynamic ? scene : staticHallGroup)).add(m);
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

const PIT = {
  x: 0,
  z: -2.2,
  inradius: 1.85,
  holeRadius: 1.94,      // leicht kleiner als 2.0024 m Umkreisradius, damit der innere blaue Kragen den Schnitt sauber abdeckt
  outerRadius: 2.76,
  playerColRadius: 2.25,
  suckRadius: 1.90,
  standX: 3.10,
  standZ: 0.82,
};

const look = createLook(scene, { ROOM, GATE, EL, PIT, WINDOWS, rim: RIM_OPTS });
const upperWallMats = [];
const lowerWallMats = [];
(function buildRoom() {
  // Boden: glänzende Creme-Fliesen + echtes Achteck-Loch für den Abgabe-Schacht (1 Draw Call)
  const floorShape = new THREE.Shape();
  floorShape.moveTo(-ROOM.x, -ROOM.z);
  floorShape.lineTo(ROOM.x, -ROOM.z);
  floorShape.lineTo(ROOM.x, ROOM.z);
  floorShape.lineTo(-ROOM.x, ROOM.z);
  floorShape.closePath();
  // Flachkantiges regelmäßiges Achteck (Ecken bei 22.5° + k*45°). Durch rotation.x = -PI/2 ist lokales y = -world.z.
  const pitHole = new THREE.Path();
  const hx = PIT.x;
  const hy = -PIT.z;
  for (let k = 0; k < 8; k++) {
    const a = Math.PI / 8 + (k * Math.PI) / 4;
    const vx = hx + Math.cos(a) * PIT.holeRadius;
    const vy = hy + Math.sin(a) * PIT.holeRadius;
    if (k === 0) pitHole.moveTo(vx, vy);
    else pitHole.lineTo(vx, vy);
  }
  pitHole.closePath();
  floorShape.holes.push(pitHole);
  const floorGeo = new THREE.ShapeGeometry(floorShape);
  const floorUv = floorGeo.attributes.uv;
  for (let i = 0; i < floorUv.count; i++) {
    floorUv.setXY(i, (floorUv.getX(i) + ROOM.x) / (ROOM.x * 2), (floorUv.getY(i) + ROOM.z) / (ROOM.z * 2));
  }
  const floor = new THREE.Mesh(floorGeo, floorMaterial(ROOM));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const ORANGE = 0xf27d1a, GREEN = 0x219653;
  // Wandkörper liegen 7 cm hinter der Raumgrenze, davor sitzen die Farbpaneele aus look.js
  const wallBox = (w, h, d, color, x, y, z) => {
    const sx = Math.abs(x) > ROOM.x ? Math.sign(x) * 0.07 : 0, sz = Math.abs(z) > ROOM.z ? Math.sign(z) * 0.07 : 0;
    return box(w, h, d, 0x4a3d38, x + sx, y, z + sz, { noShadow: true });
  };
  // Seitenwände: unten grün, oben orange
  for (const sx of [1]) {
    wallBox(0.6, 2, ROOM.z * 2, GREEN, sx * (ROOM.x + 0.3), 1, 0);
    wallBox(0.6, ROOM.h - 2, ROOM.z * 2, ORANGE, sx * (ROOM.x + 0.3), 2 + (ROOM.h - 2) / 2, 0);
  }
  // Westwand mit Aufzug-Öffnung
  const segLen = ROOM.z - EL.w / 2;
  for (const sz of [-1, 1]) {
    const cz = sz * (EL.w / 2 + segLen / 2);
    wallBox(0.6, 2, segLen, GREEN, -(ROOM.x + 0.3), 1, cz);
    wallBox(0.6, ROOM.h - 2, segLen, ORANGE, -(ROOM.x + 0.3), 2 + (ROOM.h - 2) / 2, cz);
  }
  wallBox(0.6, ROOM.h - EL.h, EL.w, ORANGE, -(ROOM.x + 0.3), EL.h + (ROOM.h - EL.h) / 2, 0);
  // Rückwand (Süd)
  for (const sx of [-1, 1]) {                 // Öffnung 4 x 3,4 m zum Anbau
    wallBox(10.6, 2, 0.6, GREEN, sx * 7.3, 1, ROOM.z + 0.3, true);
    wallBox(10.6, ROOM.h - 2, 0.6, ORANGE, sx * 7.3, 2 + (ROOM.h - 2) / 2, ROOM.z + 0.3, true);
  }
  wallBox(4, ROOM.h - 3.4, 0.6, ORANGE, 0, 3.4 + (ROOM.h - 3.4) / 2, ROOM.z + 0.3, true);
  // Nordwand mit Toröffnung
  const sideW = (ROOM.x * 2 - GATE.w) / 2;
  for (const sx of [-1, 1]) {
    const cx = sx * (GATE.w / 2 + sideW / 2);
    wallBox(sideW + 0.6, 2, 0.6, GREEN, cx, 1, -ROOM.z - 0.3);
    // Oberteil als Rahmen um das Fenster zum Schrottplatz
    const { x0, x1, y0, y1 } = WINDOWS;
    const outer = ROOM.x + 0.6, inner = GATE.w / 2;
    wallBox(outer - inner, y0 - 2, 0.6, ORANGE, sx * (inner + outer) / 2, (2 + y0) / 2, -ROOM.z - 0.3, true);
    wallBox(outer - inner, ROOM.h - y1, 0.6, ORANGE, sx * (inner + outer) / 2, (y1 + ROOM.h) / 2, -ROOM.z - 0.3, true);
    wallBox(x0 - inner, y1 - y0, 0.6, ORANGE, sx * (inner + x0) / 2, (y0 + y1) / 2, -ROOM.z - 0.3, true);
    wallBox(outer - x1, y1 - y0, 0.6, ORANGE, sx * (x1 + outer) / 2, (y0 + y1) / 2, -ROOM.z - 0.3, true);
  }
  wallBox(GATE.w, ROOM.h - GATE.h, 0.6, ORANGE, 0, GATE.h + (ROOM.h - GATE.h) / 2, -ROOM.z - 0.3);
  // Lichtbänder (die helle Decke steckt in look.js)
  for (let z = -10; z <= 10; z += 10) box(ROOM.x * 2 - 4, 0.1, 0.8, 0xffffff, 0, ROOM.h - 0.05, z, { emissive: 0xffffff, noShadow: true });
})();

// Tor-Rolltor
const doorTex = rollDoorTexture();
const door = new THREE.Mesh(new THREE.BoxGeometry(GATE.w, GATE.h, 0.25), new THREE.MeshStandardMaterial({ map: doorTex, roughness: 0.5, metalness: 0.05 }));
door.position.set(0, GATE.h / 2, -ROOM.z + 0.2);
door.castShadow = true;
scene.add(door);
const siren = new THREE.PointLight(0xff7a00, 0, 14);
siren.position.set(0, GATE.h + 1.2, -ROOM.z + 1.5);
scene.add(siren);
const sirenLamp = box(0.5, 0.5, 0.5, 0x552200, 0, GATE.h + 1.2, -ROOM.z + 1.2, { noShadow: true, dynamic: true, uniqueMat: true });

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
  for (const sz of [-1, 1]) {
    const hz = rollDoorTexture(sz > 0);
    const d = new THREE.Mesh(new THREE.BoxGeometry(0.12, EL.h, EL.w / 2), new THREE.MeshStandardMaterial({ map: hz, roughness: 0.5, metalness: 0.05 }));
    d.position.set(-ROOM.x - 0.1, EL.h / 2, sz * EL.w / 4);
    d.userData.sz = sz;
    scene.add(d);
    elevDoors.push(d);
  }
  elevLamp = box(0.5, 0.25, 0.2, 0x331100, -ROOM.x + 0.2, EL.h + 0.5, 0, { noShadow: true, dynamic: true, uniqueMat: true });
})();

// Deko, Lichtschacht, Staub, Partikel
const propColliders = buildProps(scene, { ROOM, GATE, EL, PIT });
batchSigns(scene);
function syncTierTheme() {
  const theme = applyTierTheme(scene, renderer, activeTier(), { upperWallMats, lowerWallMats });
  look.setTheme(theme);
  updateInteriorEnv(renderer, ROOM, theme);
  areas?.sync(activeTier());
}
syncTierTheme();

// ---------- CC0-1.0 Low-Poly Deko-Props (Kenney, per InstancedMesh für niedrige Draw Calls) ----------
const cc0Colliders = [];
const cc0Props = { loaded: [], failed: [], robotArms: [] };
const cc0Dummy = new THREE.Object3D();

function makeInstancedFromGltf(gltf, specs, { castShadow = true, receiveShadow = true, tintColors = null, emissiveBoost = null } = {}) {
  let firstMesh = null;
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((ch) => { if (!firstMesh && ch.isMesh) firstMesh = ch; });
  if (!firstMesh || !specs.length) return null;

  const geo = firstMesh.geometry.clone();
  // Lokale Node-Transformation (z. B. Rotation/Offset aus Blender-Export) einbacken
  geo.applyMatrix4(firstMesh.matrixWorld);
  const srcMat = Array.isArray(firstMesh.material) ? firstMesh.material[0] : firstMesh.material;
  const mat = srcMat && srcMat.isMeshStandardMaterial ? srcMat.clone() : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
  mat.vertexColors = Boolean(geo.attributes.color);
  if (emissiveBoost) {
    mat.emissive = new THREE.Color(emissiveBoost.color);
    mat.emissiveIntensity = emissiveBoost.intensity;
  }
  applyStylizedRim(mat, RIM_OPTS);

  const im = new THREE.InstancedMesh(geo, mat, specs.length);
  im.castShadow = castShadow;
  im.receiveShadow = receiveShadow;
  specs.forEach((s, i) => {
    cc0Dummy.position.set(s.x || 0, s.y || 0, s.z || 0);
    cc0Dummy.rotation.set(s.rx || 0, s.ry || 0, s.rz || 0);
    const sx = s.sx ?? s.s ?? 1;
    const sy = s.sy ?? s.s ?? 1;
    const sz = s.sz ?? s.s ?? 1;
    cc0Dummy.scale.set(sx, sy, sz);
    cc0Dummy.updateMatrix();
    im.setMatrixAt(i, cc0Dummy.matrix);
    if (tintColors && tintColors[i] !== undefined) {
      im.setColorAt(i, new THREE.Color(tintColors[i]));
    }
  });
  im.instanceMatrix.needsUpdate = true;
  if (im.instanceColor) im.instanceColor.needsUpdate = true;
  im.computeBoundingSphere();
  scene.add(im);
  return im;
}

function loadCc0Gltf(name, onOk) {
  const url = `./assets/models/cc0/${name}.glb`;
  try {
    gltfLoader.load(
      url,
      (gltf) => {
        try {
          onOk(gltf);
          cc0Props.loaded.push(name);
        } catch (err) {
          cc0Props.failed.push(name);
        }
      },
      undefined,
      () => {
        cc0Props.failed.push(name);
      }
    );
  } catch (err) {
    cc0Props.failed.push(name);
  }
}

(function initCc0Props() {
  const proc = scene.userData.procProps || { barrels: [], barrelSpots: [], crates: [], crateSpots: [] };

  // 1. Ölfässer (ersetzt 7 prozedurale Fässer = -20 Draw Calls + 3 extra Fässer in 1 InstancedMesh)
  const extraBarrels = [
    { x: -10.9, z: -6.2, ry: 0.4 },
    { x: 4.3, z: -13.9, ry: 1.2 },
    { x: -4.2, z: -13.9, ry: -0.7 },
  ];
  const allBarrels = [
    ...proc.barrelSpots.map((b, i) => ({ x: b.x, y: 0, z: b.z, ry: (i * 1.1) % (Math.PI * 2), s: 1.0 })),
    ...extraBarrels.map((b) => ({ x: b.x, y: 0, z: b.z, ry: b.ry, s: 1.0 })),
  ];
  loadCc0Gltf('barrel_oil', (gltf) => {
    const im = makeInstancedFromGltf(gltf, allBarrels);
    if (im) {
      for (const m of proc.barrels) m.visible = false;
      for (const b of extraBarrels) cc0Colliders.push({ x0: b.x - 0.46, x1: b.x + 0.46, z0: b.z - 0.46, z1: b.z + 0.46 });
    }
  });

  // 2. Offene Fässer (3× an Ecken gruppiert, 1 InstancedMesh)
  const openBarrels = [
    { x: -10.8, y: 0, z: 10.7, ry: 0.6 },
    { x: 10.9, y: 0, z: 10.7, ry: -0.8 },
    { x: -9.2, y: 0, z: -13.8, ry: 1.5 },
  ];
  loadCc0Gltf('barrel_open', (gltf) => {
    if (makeInstancedFromGltf(gltf, openBarrels, { castShadow: false })) {
      for (const b of openBarrels) cc0Colliders.push({ x0: b.x - 0.45, x1: b.x + 0.45, z0: b.z - 0.45, z1: b.z + 0.45 });
    }
  });

  // 3. Industrie-Kisten (ersetzt 4 prozedurale Kisten in 1 InstancedMesh)
  const crateSpecs = proc.crateSpots.map((c, i) => ({
    x: c.x, y: c.y, z: c.z, ry: (i % 2 === 0 ? 0.14 : -0.12), s: (c.s || 1.15) / 1.15,
  }));
  loadCc0Gltf('crate_industrial', (gltf) => {
    if (crateSpecs.length && makeInstancedFromGltf(gltf, crateSpecs)) {
      for (const m of proc.crates) m.visible = false;
    }
  });

  // 4. Paletten (3× als Basis unter Frachtkisten, 1 InstancedMesh)
  const pallets = [
    { x: 4.8, y: 0, z: -12.6, ry: 0.05 },
    { x: -5.3, y: 0, z: -12.6, ry: -0.06 },
    { x: 10.6, y: 0, z: 7.6, ry: -0.04 },
  ];
  loadCc0Gltf('pallet', (gltf) => {
    makeInstancedFromGltf(gltf, pallets, { castShadow: false });
  });

  // 5. Orange Frachtkisten (4× auf Paletten, 1 InstancedMesh)
  const cargoBoxes = [
    { x: 4.8, y: 0.18, z: -12.6, ry: 0.12, s: 0.72 },
    { x: -5.3, y: 0.18, z: -12.6, ry: -0.15, s: 0.74 },
    { x: -5.3, y: 0.18 + 0.78 * 0.74, z: -12.6, ry: 0.28, s: 0.64 },
    { x: 10.6, y: 0.18, z: 7.6, ry: -0.12, s: 0.70 },
  ];
  loadCc0Gltf('box_cargo', (gltf) => {
    if (makeInstancedFromGltf(gltf, cargoBoxes, { castShadow: false })) {
      for (const p of pallets) cc0Colliders.push({ x0: p.x - 0.68, x1: p.x + 0.68, z0: p.z - 0.68, z1: p.z + 0.68 });
    }
  });

  // 6. Orange Warnleuchten-Pfosten (4× am Tor, Presse & Aufzug, 1 InstancedMesh)
  const beacons = [
    { x: -3.55, y: 0, z: -14.1, ry: 0 },
    { x: 3.55, y: 0, z: -14.1, ry: 0 },
    { x: -6.45, y: 0, z: -5.6, ry: 0.3 },
    { x: -11.0, y: 0, z: 2.35, ry: 0 },
  ];
  loadCc0Gltf('warning_beacon', (gltf) => {
    makeInstancedFromGltf(gltf, beacons, { castShadow: false, emissiveBoost: { color: 0xff7b18, intensity: 0.32 } });
  });

  // 7. Gefüllte Schrott-Mulden (2× an der Westwand, 1 InstancedMesh)
  const skips = [
    { x: -10.75, y: 0, z: -4.3, ry: 0 },
    { x: -10.75, y: 0, z: 9.2, ry: 0 },
  ];
  loadCc0Gltf('skip_scrap', (gltf) => {
    if (makeInstancedFromGltf(gltf, skips)) {
      for (const sk of skips) {
        cc0Colliders.push({ x0: sk.x - 0.65, x1: sk.x + 0.65, z0: sk.z - 1.05, z1: sk.z + 1.05 });
      }
    }
  });

  // 8. Große Ventil-Rohre (3× an den Wänden bei Maschinen, 1 InstancedMesh)
  const valvePipes = [
    { x: -8.2, y: 0, z: 14.0, ry: 0, s: 0.85 },
    { x: 11.15, y: 0, z: -10.4, ry: Math.PI / 2, s: 0.85 },
    { x: 11.15, y: 0, z: 5.4, ry: Math.PI / 2, s: 0.85 },
  ];
  loadCc0Gltf('pipe_valve', (gltf) => {
    makeInstancedFromGltf(gltf, valvePipes, { castShadow: false });
  });

  // 9. Schaltpult-Terminals (2× an Nord- & Westwand, 1 InstancedMesh)
  const terminals = [
    { x: -8.0, y: 0, z: -13.9, ry: 0, s: 0.78 },
    { x: -10.85, y: 0, z: 4.3, ry: Math.PI / 2, s: 0.78 },
  ];
  loadCc0Gltf('control_terminal', (gltf) => {
    if (makeInstancedFromGltf(gltf, terminals, { castShadow: false })) {
      cc0Colliders.push({ x0: -8.9, x1: -7.1, z0: -14.6, z1: -13.2 });
      cc0Colliders.push({ x0: -11.55, x1: -10.15, z0: 3.4, z1: 5.2 });
    }
  });

  // 10. Überseecontainer Orange & Grün (im hinteren Lagerbereich)
  loadCc0Gltf('container_orange', (gltf) => {
    const obj = gltf.scene;
    obj.traverse((ch) => {
      if (ch.isMesh) {
        ch.castShadow = true;
        ch.receiveShadow = true;
        if (ch.material && ch.material.isMeshStandardMaterial) applyStylizedRim(ch.material, RIM_OPTS);
      }
    });
    mergeStaticGroupByMaterial(obj, { namePrefix: 'mergedContainerOrange' });
    obj.position.set(5.8, 0, 13.3);
    obj.rotation.y = Math.PI / 2;
    scene.add(obj);
    cc0Colliders.push({ x0: 3.2, x1: 8.4, z0: 12.1, z1: 14.6 });
  });
  loadCc0Gltf('container_green', (gltf) => {
    const obj = gltf.scene;
    obj.traverse((ch) => {
      if (ch.isMesh) {
        ch.castShadow = true;
        ch.receiveShadow = true;
        if (ch.material && ch.material.isMeshStandardMaterial) applyStylizedRim(ch.material, RIM_OPTS);
      }
    });
    mergeStaticGroupByMaterial(obj, { namePrefix: 'mergedContainerGreen' });
    obj.position.set(-5.6, 0, 13.3);
    obj.rotation.y = Math.PI / 2;
    scene.add(obj);
    cc0Colliders.push({ x0: -8.2, x1: -3.0, z0: 12.1, z1: 14.6 });
  });

  // 11. Industrie-Roboterarme (2× links & rechts im Lieferbereich)
  const armSpots = [
    { x: 6.2, z: -11.8, ry: -Math.PI * 0.72, phase: 0.0 },
    { x: -6.7, z: -11.3, ry: Math.PI * 0.25, phase: 2.1 },
  ];
  loadCc0Gltf('robot_arm', (gltf) => {
    gltf.scene.traverse((ch) => {
      if (ch.isMesh) {
        ch.castShadow = true;
        ch.receiveShadow = true;
        if (ch.material && ch.material.isMeshStandardMaterial) applyStylizedRim(ch.material, RIM_OPTS);
      }
    });
    mergeStaticGroupByMaterial(gltf.scene, { namePrefix: 'mergedRobotArm' });
    for (const sp of armSpots) {
      const arm = gltf.scene.clone(true);
      arm.position.set(sp.x, 0, sp.z);
      arm.rotation.y = sp.ry;
      arm.userData.baseYaw = sp.ry;
      arm.userData.phase = sp.phase;
      scene.add(arm);
      cc0Props.robotArms.push(arm);
      cc0Colliders.push({ x0: sp.x - 0.58, x1: sp.x + 0.58, z0: sp.z - 0.58, z1: sp.z + 0.58 });
    }
  });

  // Statische Kontakt-Schatten (Deko, Container, Schrottberge) & Boden-Pfeile bündeln
  addContactShadow(scene, -8.0, -13.9, 2.1, 1.7, 0.38);
  addContactShadow(scene, -10.85, 4.3, 1.7, 2.1, 0.38);
  addContactShadow(scene, 5.8, 13.3, 5.7, 2.9, 0.48);
  addContactShadow(scene, -5.6, 13.3, 5.7, 2.9, 0.48);
  for (const sk of skips) addContactShadow(scene, sk.x, sk.z, 1.85, 2.55, 0.42);
  for (const sp of armSpots) addContactShadow(scene, sp.x, sp.z, 1.55, 1.55, 0.42);
  addHeapShadows(scene);
  const propShadowGroup = new THREE.Group();
  propShadowGroup.name = 'mergedPropShadows';
  const toMove = [];
  for (const ch of scene.children) {
    if (ch.isMesh && ch.geometry?.type === 'PlaneGeometry' && ch.material?.transparent && ch.material?.depthWrite === false && ch.position.y < 0.05) {
      toMove.push(ch);
    }
  }
  if (toMove.length > 1) {
    scene.add(propShadowGroup);
    for (const ch of toMove) propShadowGroup.attach(ch);
    mergeStaticGroupByMaterial(propShadowGroup, { namePrefix: 'mergedFloorDecal' });
  }

  // Statische Decken-/Rohr-Glow-Sprites in staticPropsArch zu Points bündeln (spart ~12 Draw Calls)
  const archGroup = scene.getObjectByName('staticPropsArch');
  if (archGroup) {
    archGroup.traverse((ch) => { if (ch.isMesh) ch.castShadow = false; });
    const spritesByMat = new Map();
    for (const ch of [...archGroup.children]) {
      if (!ch.isSprite || !ch.material) continue;
      let list = spritesByMat.get(ch.material);
      if (!list) { list = []; spritesByMat.set(ch.material, list); }
      list.push(ch);
    }
    for (const [sMat, list] of spritesByMat.entries()) {
      if (list.length < 2) continue;
      const pos = new Float32Array(list.length * 3);
      let avgSize = 0;
      for (let i = 0; i < list.length; i++) {
        pos[i * 3] = list[i].position.x;
        pos[i * 3 + 1] = list[i].position.y;
        pos[i * 3 + 2] = list[i].position.z;
        avgSize += list[i].scale.x || 1.2;
        archGroup.remove(list[i]);
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const pMat = new THREE.PointsMaterial({
        size: avgSize / list.length,
        map: sMat.map,
        color: sMat.color.clone(),
        transparent: true,
        opacity: sMat.opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
      });
      if (scene.userData.pipeLedHaloMat === sMat) {
        scene.userData.pipeLedHaloMat = pMat;
      }
      const pts = new THREE.Points(pGeo, pMat);
      pts.name = 'batchedArchHalos';
      archGroup.add(pts);
    }
    archGroup.traverse((ch) => { if (ch.isMesh && ch.material.side === THREE.DoubleSide) ch.userData.noMerge = true; });   // Lampenschirme: innen sichtbar
    mergeFlatColorStaticGroup(archGroup, { namePrefix: 'mergedArchCol', castShadow: false });
    syncTierTheme();
  }
})();

// Überkopf-Kran-Schienen & Greifarm (g11)
const craneRails = buildCraneRails(scene, { ROOM });
for (const ch of craneRails.root.children) {
  if (ch !== craneRails.bridge) ch.castShadow = false;
}
const craneTrolleyY = 0.20;
const craneTrolleyWorldY = craneRails.railY + craneTrolleyY;
const CRANE_REST_CLAW_Y = -2.35;
const CRANE_GRAB_CLAW_Y = 1.35 - craneTrolleyWorldY;
const CRANE_DROP_CLAW_Y = 3.95 - craneTrolleyWorldY;
const CRANE_CABLE_TOP_Y = -0.42;
const CRANE_CABLE_BASE_LEN = 1.75;

const craneTrolley = new THREE.Group();
craneTrolley.name = 'craneTrolleyMount';
craneTrolley.userData.dynamic = true;
craneTrolley.position.set(0, craneTrolleyY, 0);
craneRails.bridge.position.z = -6;
craneRails.bridge.add(craneTrolley);
mergeStaticGroupByMaterial(craneRails.bridge, { splitByShadow: true, namePrefix: 'mergedCraneBridge' });
expandInstances(craneRails.bridge);
mergeFlatColorStaticGroup(craneRails.bridge, { namePrefix: 'mergedCraneBridgeCol', castShadow: false });

craneRails.bridge.userData.dynamic = true;
expandInstances(craneRails.root);
mergeStaticGroupByMaterial(craneRails.root, { namePrefix: 'mergedCraneRails' });
mergeFlatColorStaticGroup(craneRails.root, { namePrefix: 'mergedCraneRailsCol', castShadow: false });

const craneProcMeshes = [];
const craneProcBody = new THREE.Mesh(
  new THREE.BoxGeometry(2.1, 0.5, 1.5),
  new THREE.MeshStandardMaterial({ color: 0xf5b818, roughness: 0.42, metalness: 0.25 })
);
craneProcBody.castShadow = true;
craneTrolley.add(craneProcBody);
craneProcMeshes.push(craneProcBody);

const craneProcCableGeo = new THREE.CylinderGeometry(0.068, 0.068, CRANE_CABLE_BASE_LEN, 8);
craneProcCableGeo.translate(0, -CRANE_CABLE_BASE_LEN * 0.5, 0);
const craneProcCable = new THREE.Mesh(
  craneProcCableGeo,
  new THREE.MeshStandardMaterial({ color: 0x9aa4b0, roughness: 0.35, metalness: 0.75 })
);
craneProcCable.position.set(0, CRANE_CABLE_TOP_Y, 0);
craneTrolley.add(craneProcCable);
craneProcMeshes.push(craneProcCable);

const craneProcClaw = new THREE.Group();
craneProcClaw.position.set(0, CRANE_REST_CLAW_Y, 0);
const craneProcHub = new THREE.Mesh(
  new THREE.CylinderGeometry(0.42, 0.42, 0.42, 10),
  new THREE.MeshStandardMaterial({ color: 0x262c34, roughness: 0.5, metalness: 0.6 })
);
craneProcHub.castShadow = true;
craneProcClaw.add(craneProcHub);
const craneProcFingerMat = new THREE.MeshStandardMaterial({ color: 0xf27d1a, roughness: 0.4, metalness: 0.25 });
for (let i = 0; i < 3; i++) {
  const ang = i * (Math.PI * 2 / 3);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.72, 0.16), craneProcFingerMat);
  arm.position.set(Math.cos(ang) * 0.5, -0.45, Math.sin(ang) * 0.5);
  arm.rotation.y = -ang;
  arm.rotation.z = -0.35;
  craneProcClaw.add(arm);
}
craneTrolley.add(craneProcClaw);
craneProcMeshes.push(craneProcClaw);

const crane = {
  x: 5.2,             // neben der Anzeigetafel parken
  z: -6,
  clawY: CRANE_REST_CLAW_Y,
  mode: 'idle',        // idle | lowering | grabbing | lifting | carrying | dropping
  timer: 0,
  targetX: 5.2,
  targetZ: -6,
  targetObj: null,
  dropTarget: null,    // { kind: 'shredder', index } | { kind: 'press' }
  carrying: [],
  carriedMesh: null,
  grabbed: false,
  dropped: false,
  trolley: craneTrolley,
  cable: craneProcCable,
  claw: craneProcClaw,
  procMeshes: craneProcMeshes,
  heroModel: null,
};

function updateCraneCable() {
  if (crane.claw) crane.claw.position.y = crane.clawY;
  if (crane.cable) {
    const targetLen = Math.max(0.25, CRANE_CABLE_TOP_Y - (crane.clawY + 0.25));
    crane.cable.scale.y = targetLen / CRANE_CABLE_BASE_LEN;
  }
}
updateCraneCable();

function resetCrane() {
  if (crane.carriedMesh && crane.claw) crane.claw.remove(crane.carriedMesh);
  crane.carriedMesh = null;
  crane.carrying.length = 0;
  crane.targetObj = null;
  crane.dropTarget = null;
  crane.mode = 'idle';
  crane.timer = 0;
  crane.grabbed = false;
  crane.dropped = false;
  crane.x = 5.2;
  crane.z = -6;
  crane.targetX = 5.2;
  crane.targetZ = -6;
  crane.clawY = CRANE_REST_CLAW_Y;
  crane.trolley.position.x = crane.x;
  craneRails.bridge.position.z = crane.z;
  updateCraneCable();
}

loadHeroModel('./assets/models/crane_claw.glb', (gltf) => {
  const cableNode = gltf.scene.getObjectByName('CraneCable');
  const clawNode = gltf.scene.getObjectByName('CraneClaw');
  if (cableNode) {
    cableNode.userData.dynamic = true;
    cableNode.traverse((ch) => { if (ch.isMesh) ch.castShadow = false; });
  }
  if (clawNode) {
    clawNode.userData.dynamic = true;
    mergeStaticGroupByMaterial(clawNode, { namePrefix: 'mergedCraneClaw' });
    mergeFlatColorStaticGroup(clawNode, { namePrefix: 'mergedCraneClawCol', castShadow: true });
  }
  mergeStaticGroupByMaterial(gltf.scene, { namePrefix: 'mergedCraneHero' });
  mergeFlatColorStaticGroup(gltf.scene, { namePrefix: 'mergedCraneHeroCol', castShadow: false });
  heroTemplates.crane_claw = gltf.scene;
  for (const m of crane.procMeshes) m.visible = false;
  crane.trolley.add(gltf.scene);
  crane.heroModel = gltf.scene;
  if (cableNode) crane.cable = cableNode;
  if (clawNode) {
    if (crane.carriedMesh) {
      if (crane.carriedMesh.parent) crane.carriedMesh.parent.remove(crane.carriedMesh);
      clawNode.add(crane.carriedMesh);
      crane.carriedMesh.position.set(0, -0.70, 0);
    }
    crane.claw = clawNode;
  }
  updateCraneCable();
});

const shaft = createLightShaft(scene, { ROOM, GATE });
const life = createLife(scene, { ROOM, GATE, rim: RIM_OPTS });
const updateDust = createDust(scene, { ROOM });
const sparks = new Particles(scene, { max: 140, size: 0.16, gravity: 9 });
const puffs = new Particles(scene, { max: 100, size: 0.55, gravity: -0.4 });
const vacParticles = new Particles(scene, { max: 120, size: 0.14, gravity: 0 });
areas = createAreas(scene, { rim: RIM_OPTS, sparks });
areas.sync(activeTier());
const feel = createFeel({ scene, camera, PIT });
setTimeout(() => feel.prewarm(renderer, composer?.renderTarget1 || null), 1500);

// Draußen: Sonne (Schrottplatz, Kräne und Laster kommen aus life.js)
(function buildOutside() {
  // Größere warme Sonnenuntergangs-Sonne mit weichem Glow-Ring dahinter
  const glowCanvas = document.createElement('canvas');
  glowCanvas.width = glowCanvas.height = 128;
  const gg = glowCanvas.getContext('2d');
  const grad = gg.createRadialGradient(64, 64, 29, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255, 222, 130, 1)');
  grad.addColorStop(0.04, 'rgba(255, 196, 96, 0.75)');
  grad.addColorStop(0.4, 'rgba(255, 170, 70, 0.3)');
  grad.addColorStop(1, 'rgba(255, 140, 50, 0)');
  gg.fillStyle = grad;
  gg.fillRect(0, 0, 128, 128);
  const sunTex = new THREE.CanvasTexture(glowCanvas);
  sunTex.colorSpace = THREE.SRGBColorSpace;
  const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(21, 32), new THREE.MeshBasicMaterial({ map: sunTex, transparent: true, depthWrite: false, fog: false }));
  sunDisc.position.set(5, 10.5, -ROOM.z - 82);
  scene.add(sunDisc);
})();
mergeLamps(scene, [staticHallGroup, scene.getObjectByName('staticPropsArch')], (m) => m.isMeshBasicMaterial || (!m.map && m !== scene.userData.pipeLedMat && m.emissive?.r > 0.1));
mergeStaticGroupByMaterial(staticHallGroup, { splitByShadow: true, namePrefix: 'mergedHall' });
mergeFlatColorStaticGroup(staticHallGroup, { namePrefix: 'mergedHallCol', castShadow: false });

// ---------- Schredder + Förderband ----------
const MACHINE = { x: 8.5, z: -2, w: 3, d: 3, h: 1.5 };
const MACHINE2 = { x: 8.5, z: -7.5, w: 3, d: 3, h: 1.5 };
const BELT = { x: MACHINE.x, z0: MACHINE.z + MACHINE.d / 2, z1: 9 };
const hopperRimGeo = new THREE.TorusGeometry(1.9, 0.075, 8, 4);
const hopperRimMat = new THREE.MeshStandardMaterial({ color: 0xd8f8ff, emissive: 0x28e0ff, emissiveIntensity: 1.4, roughness: 0.2, metalness: 0.2 });

function createShredder(idx, x, z, beltZ1) {
  const root = new THREE.Group();
  scene.add(root);
  const w = MACHINE.w, d = MACHINE.d, h = MACHINE.h;

  const machineGroup = new THREE.Group();
  machineGroup.position.set(x, 0, z);
  root.add(machineGroup);

  const procMeshes = [];
  function mbox(bw, bh, bd, color, px, py, pz, emissive = 0x000000, trackProc = true) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.2, emissive }));
    m.position.set(px, py, pz);
    m.castShadow = m.receiveShadow = true;
    machineGroup.add(m);
    if (trackProc) procMeshes.push(m);
    return m;
  }

  const machineBody = mbox(w, h, d, 0x2f6fb5, 0, h / 2, 0);
  mbox(w + 0.2, 0.15, d + 0.2, 0x1c1c1c, 0, 0.08, 0);

  const hopper = new THREE.Group();
  hopper.position.set(0, h, 0);
  machineGroup.add(hopper);
  const hopMat = new THREE.MeshStandardMaterial({ color: 0xf5c518, roughness: 0.6, metalness: 0, emissive: 0x6b5200, side: THREE.DoubleSide });
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.1, 0.9, 4, 1, true), hopMat);
  funnel.rotation.y = Math.PI / 4;
  funnel.position.y = 0.45;
  funnel.castShadow = true;
  hopper.add(funnel);
  procMeshes.push(funnel);
  const hopperRim = new THREE.Mesh(hopperRimGeo, hopperRimMat);
  hopperRim.rotation.set(Math.PI / 2, 0, Math.PI / 4);
  hopperRim.position.y = 0.90;
  hopper.add(hopperRim);
  procMeshes.push(hopperRim);
  const hopperHalo = addGlowHalo(hopper, { color: 0x28e0ff, size: 3.7, opacity: 0.30, pos: [0, 0.92, 0] });
  const hopperHit = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.1, 2.8), new THREE.MeshBasicMaterial({ visible: false }));
  hopperHit.position.set(0, 0.5, 0);
  hopperHit.userData.hopper = true;
  hopperHit.userData.shredderIndex = idx;
  hopper.add(hopperHit);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.22, d + 0.04), new THREE.MeshStandardMaterial({ map: hazardTexture(), roughness: 0.6 }));
  stripe.material.map.repeat.set(6, 1);
  stripe.position.set(0, 0.35, 0);
  machineGroup.add(stripe);
  procMeshes.push(stripe);
  mbox(1.0, 0.7, 0.35, 0x24313f, -0.95, 1.0, d / 2 + 0.17);
  mbox(0.8, 0.4, 0.05, 0x0c1a10, -0.95, 1.08, d / 2 + 0.36, 0x1fd16a);
  for (let i = 0; i < 3; i++) mbox(0.16, 0.16, 0.08, [0xd63a2a, 0xf5c518, 0x3fd17a][i], -1.2 + i * 0.25, 0.77, d / 2 + 0.38);
  mbox(0.35, 3.0, 0.35, 0x8a8f98, -w / 2 + 0.3, 1.5, -d / 2 + 0.3);
  mbox(0.55, 0.25, 0.55, 0x2b2b2b, -w / 2 + 0.3, 3.05, -d / 2 + 0.3);
  mbox(0.9, 0.45, 0.7, 0x1c1c1c, 0.05, 0.8, d / 2 + 0.3);
  mbox(0.9, 0.08, 0.7, 0x8a8f98, 0.05, 0.55, d / 2 + 0.55);

  const rollers = [];
  const rollerCylMat = new THREE.MeshStandardMaterial({ color: 0x555b63, roughness: 0.5, metalness: 0.6 });
  const rollerToothMat = new THREE.MeshStandardMaterial({ color: 0xd6dbe0, metalness: 0.7, roughness: 0.4 });
  const rollerToothGeo = new THREE.BoxGeometry(2.0, 0.14, 0.14);
  for (const sx of [-0.4, 0.4]) {
    const r = new THREE.Group();
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 2.2, 10), rollerCylMat);
    cyl.rotation.z = Math.PI / 2;
    r.add(cyl);
    for (let k = 0; k < 8; k++) {
      const t = new THREE.Mesh(rollerToothGeo, rollerToothMat);
      t.position.set(0, Math.sin(k * Math.PI / 4) * 0.36, Math.cos(k * Math.PI / 4) * 0.36);
      t.rotation.x = k * Math.PI / 4;
      r.add(t);
    }
    mergeStaticGroupByMaterial(r, { namePrefix: 'mergedRoller' });
    mergeFlatColorStaticGroup(r, { namePrefix: 'mergedRollerCol', castShadow: false });
    r.position.set(0, 0.1, sx);
    hopper.add(r);
    rollers.push(r);
  }
  const statusLight = mbox(0.4, 0.4, 0.4, 0x331100, w / 2 - 0.4, h + 0.25, d / 2 - 0.4, 0x000000, false);

  const machineGlow = new THREE.PointLight(0xff7a30, 0, 7);
  machineGlow.position.set(x, 2.4, z);
  root.add(machineGlow);
  addContactShadow(root, x, z, w + 1.3, d + 1.3, 0.44);

  // Ausgabeband nach Süden
  const beltZ0 = z + d / 2;
  const beltLen = Math.max(0.8, beltZ1 - beltZ0);
  const rbox = (bw, bh, bd, color, px, py, pz, noShadow = false) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.15 }));
    m.position.set(px, py, pz);
    m.castShadow = !noShadow; m.receiveShadow = true;
    root.add(m);
    return m;
  };
  const beltBody = new THREE.Group();
  root.add(beltBody);
  beltBody.attach(rbox(1.2, 0.5, beltLen, 0x2b2b2b, x, 0.25, (beltZ0 + beltZ1) / 2));
  const beltDrawLen = Math.max(0.5, beltLen - 0.1);
  const beltTex = conveyorBeltTexture();
  const beltRepeatY = Math.max(1, Math.round(beltDrawLen / 1.1));
  beltTex.repeat.set(1, beltRepeatY);
  const beltTrack = new THREE.Mesh(
    new THREE.BoxGeometry(1.0, 0.06, beltDrawLen),
    new THREE.MeshStandardMaterial({ map: beltTex, roughness: 0.68, metalness: 0.12 })
  );
  beltTrack.position.set(x, 0.53, (beltZ0 + beltZ1) / 2);
  beltTrack.receiveShadow = true;
  root.add(beltTrack);
  const binD = idx === 0 ? 1.4 : 0.9;
  const binZ = idx === 0 ? beltZ1 + 0.9 : beltZ1 + 0.55;
  beltBody.attach(rbox(1.6, 0.9, binD, 0x3fa56a, x, 0.45, binZ));
  mergeFlatColorStaticGroup(beltBody, { namePrefix: 'mergedBeltBody' });

  return { idx, root, x, z, w, d, h, beltZ0, beltZ1, beltDrawLen, beltTex, beltRepeatY, machineGroup, machineBody, procMeshes, hopperHalo, hopperHit, rollers, statusLight, machineGlow };
}

const shredders = [
  createShredder(0, MACHINE.x, MACHINE.z, BELT.z1),
  createShredder(1, MACHINE2.x, MACHINE2.z, -4.6),
];
shredders[1].root.visible = false;

loadHeroModel('./assets/models/shredder.glb', (gltf) => {
  mergeStaticGroupByMaterial(gltf.scene, { namePrefix: 'mergedShredderHero' });
  mergeFlatColorStaticGroup(gltf.scene, { namePrefix: 'mergedShredderCol' });
  heroTemplates.shredder = gltf.scene;
  for (const sh of shredders) {
    for (const m of sh.procMeshes) m.visible = false;
    const model = gltf.scene.clone(true);
    sh.machineGroup.add(model);
    sh.heroModel = model;
    sh.statusLight.position.set(1.2, 1.72, 1.2);
  }
});

// ---------- Schmelzofen (r8) & Hydraulik-Schrottpresse (r4 / r11) ----------
const FURNACE = { x: 10.4, z: 2.2, w: 2.0, d: 2.6 };
const furnace = (function createFurnace() {
  const root = new THREE.Group();
  root.position.set(FURNACE.x, 0, FURNACE.z);
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x2c313a, roughness: 0.65, metalness: 0.45 });
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xf27d1a, roughness: 0.5, metalness: 0.25 });
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0x454c57, roughness: 0.55, metalness: 0.5 });
  const fireMat = new THREE.MeshStandardMaterial({ color: 0xffb32c, emissive: 0xff5a00, emissiveIntensity: 2.0, roughness: 0.25 });
  const hzMat = new THREE.MeshStandardMaterial({ map: hazardTexture(), roughness: 0.6 });
  hzMat.map.repeat.set(4, 1);

  const procMeshes = [];
  const fbox = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    root.add(m);
    procMeshes.push(m);
    return m;
  };

  // Hauptgehäuse & Sockel
  fbox(FURNACE.w + 0.18, 0.28, FURNACE.d + 0.18, darkMat, 0, 0.14, 0);
  fbox(FURNACE.w, 2.35, FURNACE.d, darkMat, 0, 1.45, 0);
  fbox(FURNACE.w + 0.06, 0.24, FURNACE.d + 0.06, hzMat, 0, 0.42, 0);
  fbox(FURNACE.w + 0.08, 0.55, FURNACE.d + 0.08, orangeMat, 0, 2.35, 0);
  // Überhängende Schmelz-Haube über dem Ausgabeband (x = 8.5, z = 2.2) – lässt Band & Barren frei durchfahren
  fbox(2.3, 0.48, 1.8, darkMat, -1.35, 1.65, 0);
  fbox(2.35, 0.16, 1.86, orangeMat, -1.35, 1.95, 0);
  const hoodGlow = fbox(1.15, 0.06, 1.35, fireMat, -1.9, 1.40, 0);
  // Glühende Feueröffnung Richtung Halle / Band
  const fireMouth = fbox(0.14, 0.92, 1.45, fireMat, -FURNACE.w / 2 - 0.02, 1.02, 0);
  // Gitter-Rahmen um Feueröffnung
  fbox(0.18, 0.14, 1.68, orangeMat, -FURNACE.w / 2 - 0.04, 1.54, 0);
  fbox(0.18, 0.14, 1.68, orangeMat, -FURNACE.w / 2 - 0.04, 0.52, 0);
  // Schornstein Richtung Decke
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 6.4, 10), pipeMat);
  stack.position.set(0.25, 5.7, -0.35);
  stack.castShadow = stack.receiveShadow = true;
  root.add(stack);
  procMeshes.push(stack);
  const stackRing = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.35, 10), orangeMat);
  stackRing.position.set(0.25, 8.75, -0.35);
  root.add(stackRing);
  procMeshes.push(stackRing);

  const fireLight = new THREE.PointLight(0xff8a35, 14, 9);
  fireLight.position.set(-1.35, 1.2, 0);
  root.add(fireLight);
  const mouthHalo = addGlowHalo(root, { color: 0xff8a24, size: 2.3, opacity: 0.55, pos: [-FURNACE.w / 2 - 0.14, 1.02, 0] });
  const hoodHalo = addGlowHalo(root, { color: 0xffaa33, size: 1.75, opacity: 0.36, pos: [-1.9, 1.30, 0] });
  addContactShadow(root, -0.2, 0, FURNACE.w + 1.3, FURNACE.d + 1.1, 0.44);

  root.visible = false;
  scene.add(root);
  return { root, procMeshes, fireLight, fireMat, fireMouth, hoodGlow, mouthHalo, hoodHalo, x: FURNACE.x, z: FURNACE.z, heroModel: null };
})();

loadHeroModel('./assets/models/furnace.glb', (gltf) => {
  gltf.scene.traverse((o) => { if (o.material?.name === 'FurnaceFire') { o.material.color.setHex(0x3a2408); o.material.emissive.setRGB(1, 1.5, 0.45); o.material.emissiveIntensity = 1.05; } });   // satt orange statt rosa
  mergeStaticGroupByMaterial(gltf.scene, { namePrefix: 'mergedFurnaceHero' });
  mergeFlatColorStaticGroup(gltf.scene, { namePrefix: 'mergedFurnaceCol' });
  heroTemplates.furnace = gltf.scene;
  for (const m of furnace.procMeshes) m.visible = false;
  furnace.root.add(gltf.scene);
  furnace.heroModel = gltf.scene;
});

const PRESS = { x: -8.5, z: -7.0, w: 2.6, d: 2.4 };
const press = (function createHydraulicPress() {
  const root = new THREE.Group();
  root.position.set(PRESS.x, 0, PRESS.z);
  const blueMat = new THREE.MeshStandardMaterial({ color: 0x1f6fd6, roughness: 0.45, metalness: 0.35 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xf5c518, roughness: 0.42, metalness: 0.2 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.6, metalness: 0.45 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdce4ec, roughness: 0.2, metalness: 0.85 });
  const hzMat = new THREE.MeshStandardMaterial({ map: hazardTexture(), roughness: 0.6 });
  hzMat.map.repeat.set(4, 1);

  const procMeshes = [];
  const pbox = (w, h, d, mat, x, y, z, parent = root, trackProc = true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    if (trackProc) procMeshes.push(m);
    return m;
  };

  // Sockel, Amboss & Warnstreifen
  pbox(PRESS.w, 0.42, PRESS.d, darkMat, 0, 0.21, 0);
  pbox(PRESS.w + 0.04, 0.20, PRESS.d + 0.04, hzMat, 0, 0.32, 0);
  pbox(1.5, 0.14, 1.5, chromeMat, 0, 0.49, 0); // Amboss
  pbox(1.6, 0.22, 0.55, yellowMat, 0, 0.38, PRESS.d / 2 + 0.22); // Zufuhr-Lippe

  // Blauer Rahmen (2 Säulen + Querträger) + gelbe Akzente
  pbox(0.45, 2.8, 0.55, blueMat, -1.02, 1.82, 0);
  pbox(0.45, 2.8, 0.55, blueMat, 1.02, 1.82, 0);
  pbox(PRESS.w, 0.52, 0.88, blueMat, 0, 3.16, 0);
  pbox(PRESS.w + 0.06, 0.18, 0.92, yellowMat, 0, 3.46, 0);

  // Hydraulikzylinder oben + beweglicher Stempel
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.95, 12), darkMat);
  cyl.position.set(0, 3.72, 0);
  cyl.castShadow = true;
  root.add(cyl);
  procMeshes.push(cyl);

  const ramGroup = new THREE.Group();
  ramGroup.position.set(0, 1.8, 0);
  root.add(ramGroup);
  procMeshes.push(ramGroup);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.85, 10), chromeMat);
  rod.position.set(0, 0.95, 0);
  rod.castShadow = true;
  ramGroup.add(rod);
  pbox(1.38, 0.42, 1.38, yellowMat, 0, 0.0, 0, ramGroup, false);
  pbox(1.42, 0.14, 1.42, darkMat, 0, -0.24, 0, ramGroup, false);

  // Verdichtetes Schrott-Paket auf dem Amboss
  const baleMat = new THREE.MeshStandardMaterial({ color: 0x9aa4b0, roughness: 0.45, metalness: 0.65 });
  const baleMesh = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.48, 0.86), baleMat);
  baleMesh.position.set(0, 0.80, 0);
  baleMesh.castShadow = baleMesh.receiveShadow = true;
  root.add(baleMesh);

  // Status-Lampe & Hitbox für manuelles Befüllen / Sauger-Kanone
  const statusLight = pbox(0.26, 0.26, 0.26, new THREE.MeshStandardMaterial({ color: 0x22ff66, emissive: 0x22ff66, emissiveIntensity: 0.9 }), 1.02, 3.55, 0.25, root, false);
  const hit = new THREE.Mesh(new THREE.BoxGeometry(PRESS.w, 2.3, PRESS.d), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.set(0, 1.3, 0);
  hit.userData.press = true;
  root.add(hit);
  addContactShadow(root, 0, 0.1, PRESS.w + 1.1, PRESS.d + 1.1, 0.44);

  root.visible = false;
  scene.add(root);
  return { root, procMeshes, ramGroup, baleMesh, statusLight, hit, x: PRESS.x, z: PRESS.z, heroModel: null, heroHead: null };
})();

loadHeroModel('./assets/models/press.glb', (gltf) => {
  const head = gltf.scene.getObjectByName('PressHead') || null;
  if (head) {
    head.userData.dynamic = true;
    mergeStaticGroupByMaterial(head, { namePrefix: 'mergedPressHead' });
    mergeFlatColorStaticGroup(head, { namePrefix: 'mergedPressHeadCol' });
  }
  mergeStaticGroupByMaterial(gltf.scene, { namePrefix: 'mergedPressHero' });
  mergeFlatColorStaticGroup(gltf.scene, { namePrefix: 'mergedPressCol' });
  heroTemplates.press = gltf.scene;
  for (const m of press.procMeshes) m.visible = false;
  press.root.add(gltf.scene);
  press.heroModel = gltf.scene;
  press.heroHead = head;
  press.statusLight.position.set(1.05, 3.50, 0.25);
});

// Boden-Förderband von Lieferzone (0, -10) Richtung Schredder (6.5, -2)
const HALL_CONVEYOR = { x0: 0, z0: -10, x1: 6.5, z1: -2 };
const hallBeltDx = HALL_CONVEYOR.x1 - HALL_CONVEYOR.x0;
const hallBeltDz = HALL_CONVEYOR.z1 - HALL_CONVEYOR.z0;
const hallBeltLen = Math.hypot(hallBeltDx, hallBeltDz);
const hallBeltRepeatY = Math.max(1, Math.round(hallBeltLen / 1.4));
const hallBeltTex = conveyorBeltTexture();
hallBeltTex.repeat.set(1, hallBeltRepeatY);
const hallBeltRollers = [];
const hallConveyorGroup = new THREE.Group();
hallConveyorGroup.position.set((HALL_CONVEYOR.x0 + HALL_CONVEYOR.x1) / 2, 0, (HALL_CONVEYOR.z0 + HALL_CONVEYOR.z1) / 2);
hallConveyorGroup.rotation.y = Math.atan2(hallBeltDx, hallBeltDz);
(() => {
  const railMat = new THREE.MeshStandardMaterial({ color: 0x24282e, roughness: 0.6, metalness: 0.4 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xf08a24, roughness: 0.5, metalness: 0.2 });
  const rollerGeo = new THREE.CylinderGeometry(0.08, 0.08, 1.42, 12);
  const rollerMat = new THREE.MeshStandardMaterial({ color: 0xb8c2cc, roughness: 0.28, metalness: 0.85 });
  const track = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.09, hallBeltLen), new THREE.MeshStandardMaterial({ map: hallBeltTex, roughness: 0.7 }));
  track.position.y = 0.05;
  track.receiveShadow = true;
  track.userData.dynamic = true;
  hallConveyorGroup.add(track);
  for (const sx of [-0.74, 0.74]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.17, hallBeltLen), railMat);
    r.position.set(sx, 0.085, 0); r.castShadow = r.receiveShadow = true;
    hallConveyorGroup.add(r);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, hallBeltLen), trimMat);
    cap.position.set(sx, 0.18, 0);
    hallConveyorGroup.add(cap);
  }
  for (const rz of [-hallBeltLen / 2 - 0.02, hallBeltLen / 2 + 0.12]) {
    const roller = new THREE.Mesh(rollerGeo, rollerMat);
    roller.rotation.z = Math.PI / 2;
    roller.position.set(0, 0.08, rz);
    roller.castShadow = false; roller.receiveShadow = true;
    roller.userData.dynamic = true;
    hallConveyorGroup.add(roller);
    hallBeltRollers.push(roller);
  }
  const chute = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.45, 0.5), trimMat);
  chute.position.set(0, 0.25, hallBeltLen / 2 - 0.15);
  chute.castShadow = chute.receiveShadow = true;
  hallConveyorGroup.add(chute);
  mergeStaticGroupByMaterial(hallConveyorGroup, { splitByShadow: true, namePrefix: 'mergedHallBelt' });
  mergeFlatColorStaticGroup(hallConveyorGroup, { namePrefix: 'mergedHallBeltCol', castShadow: false });
})();
hallConveyorGroup.visible = false;
scene.add(hallConveyorGroup);

// ---------- Großer achteckiger Abgabe-Schacht (dropoff_pit.glb + Fallback) ----------
const pitDisplayCanvas = document.createElement('canvas');
pitDisplayCanvas.width = 256;
pitDisplayCanvas.height = 128;
const pitDisplayCtx = pitDisplayCanvas.getContext('2d');
const pitDisplayTex = new THREE.CanvasTexture(pitDisplayCanvas);
pitDisplayTex.colorSpace = THREE.SRGBColorSpace;
pitDisplayTex.flipY = false;
pitDisplayTex.anisotropy = 4;
let lastPitDisplayKey = '';
function updatePitDisplay(count = 0, earned = 0, force = false) {
  const key = `${count}|${earned}`;
  if (!force && key === lastPitDisplayKey) return;
  lastPitDisplayKey = key;
  const g = pitDisplayCtx;
  g.fillStyle = '#0c121a';
  g.fillRect(0, 0, 256, 128);
  g.strokeStyle = '#28d7ff';
  g.lineWidth = 6;
  g.strokeRect(5, 5, 246, 118);
  // Dezente Status-Kopfzeile
  g.fillStyle = '#152534';
  g.fillRect(8, 8, 240, 30);
  g.fillStyle = '#28d7ff';
  g.font = '900 18px "Trebuchet MS", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('SCHACHT', 128, 23);
  // Teile-Anzahl
  g.fillStyle = '#f5f2e8';
  g.font = '900 28px "Trebuchet MS", Arial, sans-serif';
  g.fillText(`${count} ${count === 1 ? 'TEIL' : 'TEILE'}`, 128, 62);
  // Verdiente Summe
  g.fillStyle = '#ffd24a';
  g.font = '900 32px "Trebuchet MS", Arial, sans-serif';
  g.fillText(`+$${Number(earned || 0).toLocaleString('de-DE')}`, 128, 99);
  pitDisplayTex.needsUpdate = true;
}
updatePitDisplay(0, 0, true);

const dropoffPit = (() => {
  const root = new THREE.Group();
  root.position.set(PIT.x, 0, PIT.z);
  scene.add(root);

  // Unsichtbarer Raycast-Treffer über der Schacht-Öffnung
  const hit = new THREE.Mesh(
    new THREE.CylinderGeometry(2.15, 2.15, 0.5, 8),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hit.position.set(0, 0.25, 0);
  hit.userData.pit = true;
  root.add(hit);

  // Prozeduraler Fallback (wird beim Laden von dropoff_pit.glb ausgeblendet)
  const procGroup = new THREE.Group();
  const procWalls = new THREE.Mesh(
    new THREE.CylinderGeometry(PIT.inradius, PIT.inradius, 1.75, 8, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x1b232d, roughness: 0.78, metalness: 0.45, side: THREE.BackSide })
  );
  procWalls.position.y = -0.875;
  procGroup.add(procWalls);
  const procFloor = new THREE.Mesh(
    new THREE.CircleGeometry(PIT.inradius, 8),
    new THREE.MeshStandardMaterial({ color: 0x12151a, emissive: 0xff6e14, emissiveIntensity: 0.45, roughness: 0.9 })
  );
  procFloor.rotation.x = -Math.PI / 2;
  procFloor.position.y = -1.72;
  procGroup.add(procFloor);
  const procRim = new THREE.Mesh(
    new THREE.RingGeometry(PIT.inradius, PIT.outerRadius, 8),
    new THREE.MeshStandardMaterial({ color: 0x2b6eb5, roughness: 0.55, metalness: 0.35 })
  );
  procRim.rotation.x = -Math.PI / 2;
  procRim.position.y = 0.04;
  procGroup.add(procRim);
  const procRollerGeo = new THREE.CylinderGeometry(0.32, 0.32, 2.8, 10);
  procRollerGeo.rotateX(Math.PI / 2);
  const procRollerMat = new THREE.MeshStandardMaterial({ color: 0x5c6672, roughness: 0.4, metalness: 0.75 });
  const procRollerL = new THREE.Mesh(procRollerGeo, procRollerMat);
  procRollerL.position.set(-0.54, -0.98, 0);
  const procRollerR = new THREE.Mesh(procRollerGeo, procRollerMat);
  procRollerR.position.set(0.54, -0.98, 0);
  procGroup.add(procRollerL, procRollerR);
  const procStand = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 1.5, 0.28),
    new THREE.MeshStandardMaterial({ color: 0x26313d, roughness: 0.6, metalness: 0.5 })
  );
  procStand.position.set(PIT.standX, 0.75, PIT.standZ);
  procGroup.add(procStand);
  const procScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.76, 0.48),
    new THREE.MeshBasicMaterial({ map: pitDisplayTex })
  );
  procScreen.position.set(2.996, 1.284, 1.054);
  procGroup.add(procScreen);
  root.add(procGroup);

  return {
    root,
    hit,
    procGroup,
    heroModel: null,
    rollerL: procRollerL,
    rollerR: procRollerR,
    glowCoreMat: procFloor.material,
    beaconMats: [],
    displayMesh: procScreen,
    glowHalo: null,
    x: PIT.x,
    z: PIT.z,
  };
})();

loadHeroModel('./assets/models/dropoff_pit.glb', (gltf) => {
  const obj = gltf.scene;
  const rollerL = obj.getObjectByName('PitRollerL');
  const rollerR = obj.getObjectByName('PitRollerR');
  const glowRingL = obj.getObjectByName('PitGlowRingL');
  const glowRingR = obj.getObjectByName('PitGlowRingR');
  const glowCore = obj.getObjectByName('PitGlowCore');
  const beacons = obj.getObjectByName('PitBeacons');
  const display = obj.getObjectByName('PitDisplayScreen');

  const dynNodes = [rollerL, rollerR, glowCore, beacons, display];
  for (const n of dynNodes) {
    if (!n) continue;
    n.userData.dynamic = true;
    n.traverse((ch) => { ch.userData.dynamic = true; });
  }

  // Cyan-Ringe gegen ACES-Ausbrennen abstimmen
  if (glowRingL) tuneVacuumRingMaterial(glowRingL);
  if (glowRingR) tuneVacuumRingMaterial(glowRingR);

  // Live-CanvasTexture auf das Display-Quad legen
  if (display) {
    const applyDisplayMat = (mesh) => {
      if (!mesh || !mesh.isMesh) return;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.material = new THREE.MeshBasicMaterial({ map: pitDisplayTex, toneMapped: false });
    };
    if (display.isMesh) applyDisplayMat(display);
    else display.traverse(applyDisplayMat);
  }

  // Beacon-Materialien für dezentes Blinken sammeln
  const beaconMats = [];
  if (beacons) {
    const seen = new Set();
    beacons.traverse((ch) => {
      if (!ch.isMesh || !ch.material) return;
      const mats = Array.isArray(ch.material) ? ch.material : [ch.material];
      for (const m of mats) {
        if (!m || seen.has(m)) continue;
        seen.add(m);
        if (m.emissive) beaconMats.push({ mat: m, phase: /red/i.test(m.name || '') ? Math.PI : 0 });
      }
    });
  }

  // Glow-Core-Material merken
  let glowCoreMat = null;
  if (glowCore) {
    glowCore.traverse((ch) => {
      if (ch.isMesh && ch.material && ch.material.emissive) { glowCoreMat = ch.material; glowCoreMat.emissive.setRGB(1, 1.5, 0.45); }
    });
  }

  // Walzen vor dem statischen Batching kurz lösen, intern zu je 1 Mesh batchen und sauber wieder anhängen
  const detachedRollers = [];
  for (const rNode of [rollerL, rollerR]) {
    if (!rNode) continue;
    const savedPos = rNode.position.clone();
    const savedRot = rNode.rotation.clone();
    const savedScale = rNode.scale.clone();
    if (rNode.parent) rNode.parent.remove(rNode);
    const spin = new THREE.Group();                 // Walze komplett in 1 Mesh: Kernwelle als Kind der Dreh-Gruppe
    spin.name = rNode.name; rNode.name += 'Core';
    rNode.position.set(0, 0, 0); rNode.rotation.set(0, 0, 0); rNode.scale.set(1, 1, 1);
    spin.add(rNode);
    rNode.traverse((ch) => { ch.userData.dynamic = false; });
    mergeFlatColorStaticGroup(spin, { namePrefix: 'mergedPitRoller', castShadow: false, receiveShadow: true });
    spin.position.copy(savedPos);
    spin.rotation.copy(savedRot);
    spin.scale.copy(savedScale);
    spin.userData.dynamic = true;
    detachedRollers.push(spin);
  }

  // Statische Teile des Schachts per Material + Vertex-Farben zusammenfassen, damit Draw Calls < 150 bleiben
  mergeStaticGroupByMaterial(obj, { namePrefix: 'mergedPitHero' });
  mergeFlatColorStaticGroup(obj, { namePrefix: 'mergedPitHeroCol', castShadow: false });
  for (const rNode of detachedRollers) obj.add(rNode);

  dropoffPit.procGroup.visible = false;
  dropoffPit.root.add(obj);
  dropoffPit.heroModel = obj;
  if (detachedRollers.length === 2) [dropoffPit.rollerL, dropoffPit.rollerR] = detachedRollers;
  if (glowCoreMat) dropoffPit.glowCoreMat = glowCoreMat;
  dropoffPit.beaconMats = beaconMats;
  if (display) dropoffPit.displayMesh = display;
  const initPitCount = (typeof state !== 'undefined' && state.pitCount) || 0;
  const initPitEarned = (typeof state !== 'undefined' && state.pitEarned) || 0;
  updatePitDisplay(initPitCount, initPitEarned, true);
});

// ---------- Schrott ----------
const scrapTypes = Object.keys(CONFIG.scrap);
function pickScrapType() {
  return rollScrapType(activeTier());
}
const scrapMats = {};
const shinyScrapMats = {};
for (const t of scrapTypes) {
  scrapMats[t] = applyStylizedRim(
    new THREE.MeshStandardMaterial({ color: CONFIG.scrap[t].color, roughness: 0.55, metalness: t === 'blech' ? 0.7 : 0.25 }),
    RIM_OPTS
  );
  shinyScrapMats[t] = new THREE.MeshStandardMaterial({ color: 0xffe070, emissive: 0xffb820, emissiveIntensity: 0.65, roughness: 0.22, metalness: 0.85 });
}
const scrapGeo = {
  canBody: new THREE.CylinderGeometry(0.16, 0.16, 0.34, 12),
  canLid: new THREE.CylinderGeometry(0.168, 0.168, 0.032, 12),
  canBand: new THREE.CylinderGeometry(0.165, 0.165, 0.21, 12, 1, true),
  motorBody: new THREE.BoxGeometry(0.36, 0.34, 0.38),
  motorShaft: new THREE.CylinderGeometry(0.055, 0.055, 0.58, 10),
  motorCoil: new THREE.TorusGeometry(0.165, 0.044, 6, 12),
  board: new THREE.BoxGeometry(0.48, 0.06, 0.34),
  pcbGold: new THREE.BoxGeometry(0.38, 0.066, 0.055),
  chip: new THREE.BoxGeometry(0.16, 0.055, 0.16),
};
const canMetalMat = applyStylizedRim(new THREE.MeshStandardMaterial({ color: 0xd2dae2, roughness: 0.28, metalness: 0.8 }), RIM_OPTS);
const canLabelTextures = createCanLabelTextures();
const canBandMats = canLabelTextures.map(
  (map) => applyStylizedRim(new THREE.MeshStandardMaterial({ map, roughness: 0.36, metalness: 0.15 }), RIM_OPTS)
);
const motorCaseMat = applyStylizedRim(new THREE.MeshStandardMaterial({ color: 0x3b4859, roughness: 0.45, metalness: 0.5 }), RIM_OPTS);
const copperCoilMat = applyStylizedRim(new THREE.MeshStandardMaterial({ color: 0xe86c1e, emissive: 0x3a1400, roughness: 0.28, metalness: 0.78 }), RIM_OPTS);
const pcbMat = applyStylizedRim(new THREE.MeshStandardMaterial({ color: 0x169443, roughness: 0.42, metalness: 0.18 }), RIM_OPTS);
const chipGoldMat = new THREE.MeshStandardMaterial({ color: 0xf5c518, roughness: 0.25, metalness: 0.85 });
const chipCyanMat = new THREE.MeshStandardMaterial({ color: 0x28e4ff, emissive: 0x14b8e8, emissiveIntensity: 0.95, roughness: 0.2, metalness: 0.3 });
const shinyChipMat = new THREE.MeshStandardMaterial({ color: 0xfff2a8, emissive: 0xffd24a, emissiveIntensity: 0.85, metalness: 0.85, roughness: 0.2 });

const bitcoinGeo = {
  disc: new THREE.CylinderGeometry(0.30, 0.30, 0.08, 20),
  rim: new THREE.TorusGeometry(0.285, 0.03, 6, 20),
};
const bitcoinFaceTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 8, 64, 64, 64);
  gr.addColorStop(0, '#fff29c');
  gr.addColorStop(0.7, '#ffd24a');
  gr.addColorStop(1, '#d98a00');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#995500';
  g.lineWidth = 7;
  g.beginPath(); g.arc(64, 64, 52, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#7a3e00';
  g.font = '900 72px "Trebuchet MS", Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('₿', 64, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
const bitcoinEdgeMat = new THREE.MeshStandardMaterial({ color: 0xffd24a, emissive: 0xff9d00, emissiveIntensity: 0.65, metalness: 0.88, roughness: 0.18 });
const bitcoinFaceMat = new THREE.MeshStandardMaterial({ map: bitcoinFaceTex, emissiveMap: bitcoinFaceTex, emissive: 0xffb820, emissiveIntensity: 0.55, metalness: 0.82, roughness: 0.22 });
const bitcoinDiscMats = [bitcoinEdgeMat, bitcoinFaceMat, bitcoinFaceMat];

const SCRAP_INSTANCE_CAP = 260;
const SCRAP_GLB_SPECS = {
  blech:      { node: 'ScrapCan',     scale: 1.15, half: 0.165 },
  motor:      { node: 'ScrapMotor',   scale: 1.15, half: 0.145 },
  elektronik: { node: 'ScrapBoard',   scale: 1.15, half: 0.045 },
  bitcoin:    { node: 'ScrapBitcoin', scale: 1.25, half: 0.065 },
  ...EXTRA_SCRAP_SPECS,
};
const SCRAP_KIND_KEYS = Object.keys(SCRAP_GLB_SPECS);
const NORMAL_INSTANCE_COLOR = new THREE.Color(1, 1, 1);
const SHINY_INSTANCE_COLOR = new THREE.Color(2.05, 1.65, 0.42);
const SCRAP_HUES = [0, 0, 0.6, 1.9, 2.9, 3.9, 4.9];   // Farbdrehung (Radiant), damit nicht jede Dose gleich aussieht
const scrapInstMat = new THREE.Matrix4();
const scrapShinyScaleMat = new THREE.Matrix4().makeScale(1.12, 1.12, 1.12);
const scrapInstancing = {
  ready: false,
  failed: false,
  byKind: {},
  meshes: [],
  owners: Object.fromEntries(SCRAP_KIND_KEYS.map((k) => [k, []])),
  bitcoinMat: null,
};

function hideProcScrapChildren(obj) {
  if (!obj) return;
  for (const ch of obj.children) ch.visible = false;
}

function scrapKindOf(obj) {
  if (obj.userData.bitcoin) return 'bitcoin';
  const t = obj.userData.type || 'blech';
  return SCRAP_GLB_SPECS[t] ? t : 'blech';
}

const floorScrap = [];   // liegt am Boden und kann aufgehoben werden
let scrapBotsRef = [];
const scrapCounts = {};

function syncScrapInstances() {
  if (!scrapInstancing.ready) return;
  const counts = scrapCounts;
  for (const k of SCRAP_KIND_KEYS) { counts[k] = 0; scrapInstancing.owners[k].length = 0; }

  const pushInstance = (g, raycastOwner) => {
    const kind = scrapKindOf(g);
    const im = scrapInstancing.byKind[kind];
    if (!im) return;
    const idx = counts[kind];
    if (idx >= SCRAP_INSTANCE_CAP) return;
    g.updateWorldMatrix(true, false);
    if (g.userData.shiny) {
      scrapInstMat.multiplyMatrices(g.matrixWorld, scrapShinyScaleMat);
      im.setMatrixAt(idx, scrapInstMat);
      im.setColorAt(idx, SHINY_INSTANCE_COLOR);
    } else {
      im.setMatrixAt(idx, g.matrixWorld);
      im.setColorAt(idx, NORMAL_INSTANCE_COLOR);
    }
    im.geometry.attributes.aHue.array[idx] = g.userData.bitcoin || g.userData.shiny || SCRAP_GLB_SPECS[kind].fixedHue ? 0 : SCRAP_HUES[g.id % SCRAP_HUES.length];
    scrapInstancing.owners[kind][idx] = raycastOwner;
    counts[kind] = idx + 1;
  };

  for (let i = 0; i < floorScrap.length; i++) {
    if (!areas.annexSeen && areas.inAnnex(floorScrap[i])) continue;   // Lager hinter der Wand nicht zeichnen
    pushInstance(floorScrap[i], floorScrap[i]);
  }
  for (let i = 0; i < scrapBotsRef.length; i++) {
    const b = scrapBotsRef[i];
    if (b && b.mesh.visible && b.carriedMesh) pushInstance(b.carriedMesh, null);
  }
  if (craneRails.root.visible && crane.carriedMesh) {
    pushInstance(crane.carriedMesh, null);
  }

  for (const k of SCRAP_KIND_KEYS) {
    const im = scrapInstancing.byKind[k];
    if (!im) continue;
    im.count = counts[k];
    im.visible = im.count > 0;   // leere Arten kosten keinen Draw Call
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.geometry.attributes.aHue.needsUpdate = true;
  }
}

(function loadScrapPack() {
  try {
    gltfLoader.load(
      './assets/models/scrap_pack.glb',
      (gltf) => {
        try {
          gltf.scene.updateMatrixWorld(true);
          const created = {};
          const list = [];
          for (const kind of SCRAP_KIND_KEYS) {
            const spec = SCRAP_GLB_SPECS[kind];
            const node = extraScrapMesh(kind) || gltf.scene.getObjectByName(spec.node);
            let mesh = node && node.isMesh ? node : null;
            if (!mesh && node) {
              node.traverse((ch) => { if (!mesh && ch.isMesh) mesh = ch; });
            }
            if (!mesh || !mesh.geometry) throw new Error(`Missing mesh ${spec.node}`);
            const geo = mesh.geometry.clone();
            geo.scale(spec.scale, spec.scale, spec.scale);
            const srcMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
            const mat = srcMat && srcMat.isMeshStandardMaterial
              ? srcMat.clone()
              : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.35 });
            mat.vertexColors = Boolean(geo.attributes.color);
            applyStylizedRim(mat, RIM_OPTS);
            applyInstanceHue(mat);
            geo.setAttribute('aHue', new THREE.InstancedBufferAttribute(new Float32Array(SCRAP_INSTANCE_CAP), 1));
            if (kind === 'bitcoin') {
              scrapInstancing.bitcoinMat = mat;
            }
            const im = new THREE.InstancedMesh(geo, mat, SCRAP_INSTANCE_CAP);
            im.name = `scrapInstanced_${kind}`;
            im.userData.scrapKind = kind;
            im.castShadow = true;
            im.receiveShadow = true;
            im.frustumCulled = false;
            im.count = 0;
            im.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2, 0), 30);
            created[kind] = im;
            list.push(im);
          }
          for (const im of list) scene.add(im);
          scrapInstancing.byKind = created;
          scrapInstancing.meshes = list;
          scrapInstancing.ready = true;
          for (const g of floorScrap) {
            hideProcScrapChildren(g);
            const spec = SCRAP_GLB_SPECS[scrapKindOf(g)];
            if (spec) g.userData.half = spec.half;
          }
          for (const b of scrapBotsRef) hideProcScrapChildren(b?.carriedMesh);
          hideProcScrapChildren(crane.carriedMesh);
          syncScrapInstances();
        } catch (err) {
          scrapInstancing.failed = true;
        }
      },
      undefined,
      () => {
        scrapInstancing.failed = true;
      }
    );
  } catch (err) {
    scrapInstancing.failed = true;
  }
})();

onExtraScrap((kind, mesh) => {   // Blender-Modell ist da: einfachen Ersatz austauschen
  const im = scrapInstancing.byKind[kind];
  if (!im) return;                // scrap_pack.glb lädt noch und nimmt gleich das richtige Modell
  const geo = mesh.geometry.clone();
  geo.setAttribute('aHue', im.geometry.attributes.aHue);
  im.geometry = geo;
  im.material.roughness = mesh.material.roughness;
  im.material.metalness = mesh.material.metalness;
});

function makeBitcoinScrap() {
  const g = new THREE.Group();
  const half = scrapInstancing.ready ? SCRAP_GLB_SPECS.bitcoin.half : 0.05;
  if (!scrapInstancing.ready) {
    const disc = new THREE.Mesh(bitcoinGeo.disc, bitcoinDiscMats);
    disc.castShadow = true;
    g.add(disc);
    const rim = new THREE.Mesh(bitcoinGeo.rim, bitcoinEdgeMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.032;
    g.add(rim);
  }
  g.userData = { scrap: true, type: 'elektronik', shiny: false, bitcoin: true, half };
  return g;
}

function makeScrap(type, shiny = false) {
  const g = new THREE.Group();
  const safeType = SCRAP_GLB_SPECS[type] ? type : 'elektronik';
  let half = scrapInstancing.ready
    ? SCRAP_GLB_SPECS[safeType].half
    : (EXTRA_SCRAP_SPECS[type]?.half ?? (type === 'blech' ? 0.18 : type === 'motor' ? 0.19 : 0.04));
  if (!scrapInstancing.ready) {
    const mk = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
    if (type === 'blech') {
      mk(scrapGeo.canBody, shiny ? shinyScrapMats.blech : canMetalMat);
      mk(scrapGeo.canLid, shiny ? shinyScrapMats.blech : canMetalMat, 0, 0.165, 0);
      mk(scrapGeo.canLid, shiny ? shinyScrapMats.blech : canMetalMat, 0, -0.165, 0);
      const bandMat = shiny ? shinyChipMat : canBandMats[(Math.random() * canBandMats.length) | 0];
      mk(scrapGeo.canBand, bandMat, 0, 0, 0);
    } else if (type === 'motor') {
      mk(scrapGeo.motorBody, shiny ? shinyScrapMats.motor : motorCaseMat);
      const shaft = mk(scrapGeo.motorShaft, shiny ? shinyScrapMats.blech : canMetalMat);
      shaft.rotation.z = Math.PI / 2;
      const coilMat = shiny ? shinyChipMat : copperCoilMat;
      for (const sx of [-0.11, 0.11]) {
        const c = mk(scrapGeo.motorCoil, coilMat, sx, 0, 0);
        c.rotation.y = Math.PI / 2;
      }
    } else if (extraScrapMesh(type)) {
      const ex = extraScrapMesh(type);
      mk(ex.geometry, shiny ? shinyScrapMats[type] : ex.material);
    } else {
      mk(scrapGeo.board, shiny ? shinyScrapMats.elektronik : pcbMat);
      mk(scrapGeo.pcbGold, shiny ? shinyChipMat : chipGoldMat, 0, 0, 0.145);
      mk(scrapGeo.chip, shiny ? shinyChipMat : chipCyanMat, 0.05, 0.045, -0.02);
    }
  }
  g.userData = { scrap: true, type, shiny: !!shiny, bitcoin: false, half };
  return g;
}

// Produkte aus dem Schredder: Barren oder Münzen
const productGeo = {
  barren: new THREE.BoxGeometry(0.5, 0.16, 0.26),
  muenze: new THREE.CylinderGeometry(0.17, 0.17, 0.035, 18),
};
const productMats = {};
const smeltedMats = {};
function makeProduct(kind, opts = {}) {
  const def = CONFIG.products[kind] || CONFIG.products.stahl;
  productMats[kind] = productMats[kind] || new THREE.MeshStandardMaterial({ color: def.color, roughness: 0.35, metalness: 0.4, emissive: def.color, emissiveIntensity: 0.3 });
  smeltedMats[kind] = smeltedMats[kind] || new THREE.MeshStandardMaterial({ color: 0xffd782, roughness: 0.22, metalness: 0.72, emissive: 0xff6a00, emissiveIntensity: 1.05 });
  const g = new THREE.Group();
  if (def.shape === 'barren') {
    const m = new THREE.Mesh(productGeo.barren, productMats[kind]);
    m.castShadow = true;
    g.add(m);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.03, 0.16), productMats[kind]);
    top.position.y = 0.09;
    g.add(top);
  } else {
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(productGeo.muenze, productMats[kind]);
      m.position.set(i * 0.02, 0.02 + i * 0.04, 0);
      m.castShadow = true;
      g.add(m);
    }
  }
  g.userData.kind = kind;
  if (opts.crit || opts.shiny || opts.bitcoin) g.scale.setScalar(1.18);
  return g;
}

function spawnDelivery() {
  const evId = state.event?.id;
  const evBoost = Math.max(1, stat('eventBoost') || 1);
  const btcChance = (stat('bitcoinChance') || 0) + (evId === 'krypto' ? (CONFIG.events.krypto?.bonus ?? 0.08) * evBoost : 0);
  const shChance = (stat('shinyChance') || 0) + (evId === 'gold' ? 0.20 * evBoost : 0);
  const sturmBonus = 0.5 * evBoost;
  const basePieces = (stat('pieces') || CONFIG.day.piecesPerDelivery) * todayFx().pieces;
  const count = Math.round(basePieces * (evId === 'sturm' ? (1 + sturmBonus) : 1));
  if (evId === 'sturm') pushMoneyFeed(`🌪️ EVENT BONUS! +${Math.round(sturmBonus * 100)}% SCHROTT`, 'event');
  let glow = false;
  for (let i = 0; i < count; i++) {
    const isBtc = btcChance > 0 && Math.random() < btcChance;
    const own = shChance > 0 && Math.random() < shChance;
    const isShiny = !isBtc && (own || glow);
    glow = own && mastered('y2');                  // Glanz steckt das nächste Teil an
    const g = isBtc ? makeBitcoinScrap() : makeScrap(pickScrapType(), isShiny);
    g.position.set(rand(-2.2, 2.2), rand(2.5, 4.2), -ROOM.z - 1.5 - i * 0.25);   // draußen vor dem Tor
    g.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3));
    g.userData.vy = rand(0, 2);
    g.userData.vz = rand(CONFIG.delivery.throwMin, CONFIG.delivery.throwMax);
    g.userData.falling = true;
    scene.add(g);
    floorScrap.push(g);
  }
  const at = Math.max(0, state.nextDelivery - 1);
  const rng = seeded('wrack', state.day, activeTier(), progress.stats.days, at);
  for (const d of state.wreckPlan) if (d === at) wrecks.spawn(pickWreckKind(state.day, activeTier(), rng));
  syncScrapInstances();
}

// ---------- Ton (startet erst nach erstem Klick) ----------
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
let sfxMasterGain = null;
let ambience = null;
let audioPrefs = loadAudioPrefs();
const sfx = createSfx();

function syncAudioHud() {
  const btn = $('btn-mute');
  const slider = $('vol-slider');
  const isMuted = Boolean(audioPrefs.muted) || audioPrefs.volume <= 0;
  if (btn) {
    btn.textContent = isMuted ? '🔇' : (audioPrefs.volume < 0.4 ? '🔉' : '🔊');
    btn.classList.toggle('muted', isMuted);
    btn.setAttribute('aria-pressed', String(isMuted));
  }
  if (slider) {
    slider.value = String(Math.round((audioPrefs.volume ?? 0.7) * 100));
  }
}

function applyAudioPrefs() {
  const vol = audioPrefs.muted ? 0.0001 : Math.max(0.0001, audioPrefs.volume ?? 0.7);
  if (audio && sfxMasterGain && audio.state !== 'closed') {
    sfxMasterGain.gain.setTargetAtTime(vol, audio.currentTime, 0.03);
  }
  if (ambience) {
    ambience.setMuted(Boolean(audioPrefs.muted));
    ambience.setVolume(audioPrefs.volume ?? 0.7);
  }
  syncAudioHud();
}

function setAudioMuted(muted) {
  audioPrefs = saveAudioPrefs({ muted: Boolean(muted) });
  if (!audioPrefs.muted) initAudio();
  applyAudioPrefs();
}

function setAudioVolume(v) {
  const clamped = Math.max(0, Math.min(1, Number(v) || 0));
  audioPrefs = saveAudioPrefs({ volume: clamped, muted: clamped <= 0 ? true : false });
  if (!audioPrefs.muted) initAudio();
  applyAudioPrefs();
}

function initAudio() {
  if (!audio) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audio = new Ctx();
    sfxMasterGain = audio.createGain();
    sfxMasterGain.gain.value = audioPrefs.muted ? 0.0001 : Math.max(0.0001, audioPrefs.volume ?? 0.7);
    sfxMasterGain.connect(audio.destination);
    sfx.attach(audio, sfxMasterGain);
    // Dezentes Fabrik-Ambiente (startet erst nach User-Geste)
    ambience = createFactoryAmbience(audio, { muted: audioPrefs.muted, volume: audioPrefs.volume });
    ambience.start(audio);
  }
  if (audio.state === 'suspended') audio.resume().catch(() => {});
  applyAudioPrefs();
}
syncAudioHud();

// Klänge kommen aus sfx.js (Kompressor + Begrenzer -> sfxMasterGain)
const sfxOn = () => Boolean(audio && sfxMasterGain && !audioPrefs.muted);
function updateVacuumAudio(active, fill = 0) { sfx.vacuum(Boolean(active) && sfxOn(), fill); }
function playShredSound(item = null, vol = 1) {
  if (sfxOn()) sfx.bite(item === 'schuss' ? item : materialOf(item), vol);
}
function playPressImpactSound(dist = 0) {
  if (sfxOn() && dist <= 16) sfx.press(Math.max(0.18, 1 - dist / 16));
}
function playPayoutSound(kind = 'normal', step = null) { if (sfxOn()) sfx.cash(kind, step); }

function playDeliveryTone(index) {
  if (!audio || !sfxMasterGain || audioPrefs.muted) return;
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
    o.connect(gn).connect(sfxMasterGain);
    o.start(at); o.stop(at + step);
  }
}
function blip(freq, dur = 0.08, vol = 0.12) { if (sfxOn()) sfx.blip(freq, dur, vol); }

// ---------- Hilfen für Schrott-Einträge (abwärtskompatibel) ----------
function itemType(item) { return typeof item === 'string' ? item : (item?.type || 'blech'); }
function itemWeight(item) {
  if (item && typeof item === 'object' && item.bitcoin) return 1;
  return CONFIG.scrap[itemType(item)]?.weight || 1;
}
function itemBaseValue(item) {
  if (item && typeof item === 'object' && item.bitcoin) {
    return Math.round(300 * Math.max(1, stat('bitcoinMult') || 1));
  }
  const base = (CONFIG.scrap[itemType(item)]?.value || 10) * todayFx().value(itemType(item));
  return (item && typeof item === 'object' && item.shiny) ? base * 2 : base;
}
function itemProduct(item) {
  if (item && typeof item === 'object' && item.bitcoin) return 'gold';
  return CONFIG.scrap[itemType(item)]?.product || 'stahl';
}
function materialOf(item) { return item ? feelMaterial(item, itemProduct(item)) : 'stahl'; } // Funkenfarbe + Klang
function makeBucketItem(obj) {
  return {
    type: obj.userData.type || 'blech',
    shiny: !!obj.userData.shiny,
    bitcoin: !!obj.userData.bitcoin,
  };
}
function scrapObjWeight(obj) {
  if (obj.userData.bitcoin) return 1;
  return CONFIG.scrap[obj.userData.type || 'blech']?.weight || 1;
}

// Tages-Event als Faktoren (abriss-logic.js), nach dem gewählten Angebot
function todayFx() { return dayFx(state.event, Math.max(1, stat('eventBoost') || 1)); }

// ---------- Spielzustand ----------
const state = {
  money: progress.money, day: progress.day, time: 0,
  phase: 'day',                     // day, evening (Aufzug offen), riding, tree
  elevOpen: false, elevDoor: 0, rideT: 0, dayStartMoney: progress.money,
  nextDelivery: 0, announcing: 0, gateOpen: 0, gateTimer: 0, announceLeft: 0,
  bucket: [],                       // Liste von { type, shiny, bitcoin }
  queue: [], current: null, busy: 0,
  belt: [],                         // Teile auf Ausgabe-Förderband 1
  queue2: [], current2: null, busy2: 0,
  belt2: [],                        // Teile auf Ausgabe-Förderband 2
  pressQueue: [], pressCurrent: null, pressPhase: 0, pressImpacted: false,
  pitCount: 0, pitEarned: 0, pitSpinBoost: 0,
  combo: 0, comboTimer: 0,
  shake: 0,
  recoil: 0,
  tenth: 0,                         // zählt Teile für „jedes 10. zahlt dreifach“
  wreckPlan: [],                    // in welchen Lieferungen heute Wracks kommen
  event: null,
  deliveryTimes: [],
  dayClock: 0,                      // Sekunden seit Tagesbeginn (läuft auch nach Feierabend weiter)
  clearSec: 0,                      // wann die Halle nach der letzten Lieferung leer war (0 = noch nicht)
};
const shredderSlots = [
  { qKey: 'queue', cKey: 'current', bKey: 'busy', beltKey: 'belt' },
  { qKey: 'queue2', cKey: 'current2', bKey: 'busy2', beltKey: 'belt2' },
];
function bucketSlots() { return state.bucket.reduce((s, item) => s + itemWeight(item), 0); }
function addShake(amount) { state.shake = Math.min(0.18, (state.shake || 0) + amount); }
function addRecoil(amount) { state.recoil = Math.min(0.028, (state.recoil || 0) + amount); }
// Verschleiß: stumpfe Messer/Walzen schneiden langsamer und bringen weniger Geld
function bladeLevel() { return Math.max(hasPatent('messer') ? 0.6 : 0, Math.min(1, progress.blade ?? 1)); }
function bladeValueMult() {
  const minV = CONFIG.wear?.minValue ?? 0.5;
  return minV + (1 - minV) * bladeLevel();
}
// Schnittwerte (Drehzahl/Vorschub, cutting.js): Faktoren pro Material, nie schlechter als 1,0
const cutting = createCutting({ scrap: CONFIG.scrap, getTier: activeTier, getStore: () => progress.cut });
const cutFx = (item) => cutting.effect(itemType(item));
function wearBlade(item) {
  const before = bladeLevel();
  progress.blade = Math.max(hasPatent('messer') ? 0.6 : 0, before - (CONFIG.wear?.perPiece ?? 0.005) * cutFx(item).wear * (mastered('r3') ? 0.5 : 1));
  cutUi.piece(itemType(item));
  const warnAt = CONFIG.wear?.warnAt ?? 0.35;
  if (before >= warnAt && progress.blade < warnAt) {
    banner('Messer werden stumpf! Weniger Geld pro Teil. Im Skilltree nachschleifen.', 4);
  }
}
/** Skill „Schärfere Zähne“ voll: jedes 10. Teil zahlt dreifach. */
function tenthMult() {
  if (!mastered('r1')) return 1;
  state.tenth = (state.tenth + 1) % 10;
  return state.tenth === 0 ? 3 : 1;
}
function effectiveSecondsPerPiece() {
  const minS = CONFIG.wear?.minSpeed ?? 0.5;
  const baseSec = (stat('secondsPerPiece') || CONFIG.machine.secondsPerPiece) / (minS + (1 - minS) * bladeLevel());
  const evBoost = Math.max(1, stat('eventBoost') || 1);
  const fieberMult = 1 / (1 + (3 / 7) * evBoost); // bei evBoost=1 -> 0.70 wie bisher
  return baseSec * (state.event?.id === 'fieber' ? fieberMult : 1);
}

let lastMilestoneKey = '';
function updateMilestoneHud(force = false) {
  const wrap = $('milestone');
  if (!wrap) return;
  if (state.phase !== 'tree') progress.money = state.money; // Maschinen kosten Geld: Ziel-Karte braucht den aktuellen Stand
  const ms = getNextMilestone(progress);
  if (!ms) {
    if (!wrap.hidden) wrap.hidden = true;
    lastMilestoneKey = '';
    return;
  }
  const key = `${ms.id}|${ms.remaining}|${ms.pct}`;
  if (!force && key === lastMilestoneKey) return;
  lastMilestoneKey = key;
  wrap.hidden = false;
  const remEl = $('ms-rem');
  const nameEl = $('ms-name');
  const fillEl = $('ms-fill');
  if (nameEl) nameEl.textContent = `${ms.icon || '🎯'} ${ms.name}`;
  if (remEl) {
    if (ms.remaining <= 0) {
      remEl.textContent = 'Bereit im Skilltree!';
      remEl.classList.add('ready');
    } else {
      const remTxt = ms.unit === '$' ? `$${ms.remaining.toLocaleString('de-DE')}` : `${ms.remaining} ${ms.unit}`;
      remEl.textContent = `noch ${remTxt}`;
      remEl.classList.remove('ready');
    }
  }
  if (fillEl) fillEl.style.width = `${Math.max(0, Math.min(100, ms.pct))}%`;
}

function updateEventHud() {
  const badge = $('event-badge');
  if (!badge) return;
  if (!state.event) {
    badge.hidden = true;
    return;
  }
  const evBoost = Math.max(1, stat('eventBoost') || 1);
  badge.hidden = false;
  badge.style.borderColor = state.event.color || '#ffd24a';
  $('ev-name').textContent = `${state.event.icon} ${state.event.name}`;
  $('ev-name').style.color = state.event.color || '#ffd24a';
  $('ev-desc').textContent = state.event.desc + (evBoost > 1.001 ? ` (×${evBoost.toFixed(2)})` : '');
}
updateMilestoneHud(true);

// Wracks, Fundstücke und Riesenroboter
const wrecks = createWrecks({
  scene, camera, rim: RIM_OPTS,
  damage: () => (1 + (mastered('b3') ? 1 : 0)) * (hasPatent('hammer') ? 2 : 1),
  loot: (kind) => wreckLoot(kind, { pieces: stat('pieces'), tier: activeTier(), mult: mastered('g6') ? 1.5 : 1 }),
  eject(type, p, dir) {
    const g = makeScrap(type, Math.random() < (stat('shinyChance') || 0));
    const v = rand(1.4, 3.4);
    g.position.set(p.x + dir.x * 0.5, Math.max(0.6, p.y), p.z + dir.z * 0.5);
    Object.assign(g.userData, { falling: true, vx: dir.x * v || 0.01, vz: dir.z * v, vy: rand(3, 6) });
    scene.add(g);
    floorScrap.push(g);
  },
  onHit(p, weak, w) {
    sparks.burst(p.x, p.y, p.z, weak ? 16 : 8, weak ? 4 : 2.8, 0.45, weak ? 0xffd24a : 0xffa25a);
    if (sfxOn()) sfx.hammer(weak);
    addShake(weak ? 0.07 : 0.045);
  },
  onLand(p) {
    puffs.burst(p.x, 0.2, p.z, 14, 2.0, 1.0, 0x8a7358);
    if (sfxOn()) sfx.press(0.7);
    addShake(0.09);
  },
  onBreak(w, c) {
    sparks.burst(c.x, c.y, c.z, 30, 5, 0.8, 0xffb04a);
    puffs.burst(c.x, 0.4, c.z, 18, 2.2, 1.2, 0x9a8a78);
    if (sfxOn()) sfx.crash();
    addShake(0.14);
    progress.stats.wrecks += 1;
    const find = rollFind({ finds: progress.finds, dry: progress.dry, always: hasPatent('nase') });
    progress.dry = find ? 0 : progress.dry + 1;
    if (find === 'bitcoin') {
      const g = makeBitcoinScrap();
      g.position.set(c.x, c.y, c.z);
      Object.assign(g.userData, { falling: true, vx: 0.4, vz: 0.8, vy: 6 });
      scene.add(g);
      floorScrap.push(g);
    } else if (find) finds.drop(find, c);
    announceAchievements(checkAchievements());
    safeSave();
  },
});
const finds = createFinds({
  scene, camera, rim: RIM_OPTS, getOwned: () => progress.finds,
  onTaken(f) {
    if (!progress.finds.includes(f.id)) progress.finds.push(f.id);
    announceAchievements(checkAchievements());
    banner(`${f.icon} Fundstück ${progress.finds.length}/${FINDS.length}: ${f.name} (${f.desc})`, 5);
    if (sfxOn()) sfx.find();
    safeSave();
  },
});
const titan = createTitan({
  scene, rim: RIM_OPTS, getStage: () => progress.titan,
  onImpact(p) {
    puffs.burst(p.x, 1, p.z + 2, 24, 4, 1.4, 0xb09a80);
    sparks.burst(p.x, 6, p.z + 3, 40, 7, 1.1, 0xffb04a);
    if (sfxOn()) sfx.press(1);
  },
  onAwake() { if (sfxOn()) { sfx.crash(); sfx.find(); } },
});

// Grafik-Stufe (quality.js): schaltet auf langsamen Rechnern selbst herunter
const quality = createQuality({
  persist: !isDemo,
  apply({ ratio, bloom, shadows }) {
    const r = Math.min(window.devicePixelRatio, ratio);
    renderer.setPixelRatio(r);
    composer?.setPixelRatio(r);
    if (bloomPass) bloomPass.enabled = bloom;
    sun.castShadow = shadows > 0;
    if (shadows && sun.shadow.mapSize.x !== shadows) {
      sun.shadow.mapSize.set(shadows, shadows);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
  },
});
function syncGfxButtons() {
  $('btn-gfx').textContent = `✨ ${MODES[quality.mode]}`;
  $('btn-shake').classList.toggle('muted', !quality.shake);
}
$('btn-gfx').addEventListener('click', (e) => { e.stopPropagation(); quality.next(); syncGfxButtons(); });
$('btn-shake').addEventListener('click', (e) => { e.stopPropagation(); quality.toggleShake(); syncGfxButtons(); });
syncGfxButtons();

// Ziele: Tagesaufträge und Tutorial (goals.js)
const goals = createGoals({
  scene, camera, state, progress, floorScrap, stat, config: CONFIG, addEarned, save: safeSave, isDemo,
  forceTutorial: params.get('tutorial') === '1', noTutorial: params.has('tree'),
  tier: activeTier, player: () => player, hasPress: () => levelOf('r4') > 0 || levelOf('r11') > 0,
  pit: PIT, elevator: new THREE.Vector3(-ROOM.x + 0.7, 0, 0), gate: { x: 0, z: -9 }, slotsUsed: () => bucketSlots(),
  dayFx: todayFx,
  banner: (t, s) => banner(t, s), sound: () => playPayoutSound('crit'), blip: (f, d, v) => blip(f, d, v),
  modalOpen: () => isSaveModalOpen(), closeStats: () => closeStatsModal(),
});

// Nächste Lieferung sofort rufen (Taste R), damit niemand auf den Laster warten muss
const canCallDelivery = () => state.phase === 'day' && state.announceLeft <= 0 && state.nextDelivery < state.deliveryTimes.length;
function callDelivery() {
  if (!canCallDelivery()) return false;
  const skip = state.deliveryTimes[state.nextDelivery] - state.time;
  if (skip > 0) for (let i = state.nextDelivery; i < state.deliveryTimes.length; i++) state.deliveryTimes[i] -= skip;
  return true;
}
function todaysOffers() {
  return dayOffers({ day: progress.day, tier: activeTier(), days: progress.stats.days, count: CONFIG.offers + (mastered('y1') ? 1 : 0) });
}
function startDay(forcedEventId = null) {   // ID oder { id, type } aus der Auswahl
  state.time = 0; state.nextDelivery = 0;
  state.dayClock = 0; state.clearSec = 0;
  const pick = progress.pick;
  if (forcedEventId) progress.pick = typeof forcedEventId === 'string' ? { id: forcedEventId } : { ...forcedEventId };
  else if (isDemo) progress.pick = { id: 'krypto' };
  else if (!pick || pick.day !== state.day || pick.tier !== activeTier()) {
    const offers = todaysOffers();                 // nichts gewählt (alter Spielstand): Zufall
    progress.pick = offers.length ? offers[(Math.random() * offers.length) | 0] : null;
  }
  if (progress.pick) Object.assign(progress.pick, { day: state.day, tier: activeTier() });
  state.event = resolveEvent(progress.pick);
  updateEventHud();
  const n = Math.round(stat('deliveries'));
  state.deliveryTimes = [];
  for (let i = 0; i < n; i++) state.deliveryTimes.push(CONFIG.day.firstDeliverySec + i * stat('deliveryGap') * todayFx().gap);
  state.wreckPlan = wreckDeliveries(n, 1 + (mastered('g2') ? 1 : 0) + todayFx().wrecks);
  areas.fillStock(floorScrap, makeScrap);
  goals.event('day-start');
}
startDay();

function banner(text, sec = 3) {
  const b = $('banner');
  b.textContent = text; b.style.opacity = 1;
  clearTimeout(banner.t);
  banner.t = setTimeout(() => (b.style.opacity = 0), sec * 1000);
}

// Nur für Neuigkeiten. Einnahmen zeigt allein feel.money, sonst steht jeder Verkauf mehrfach im Bild.
function pushMoneyFeed(text, kind = 'normal') {
  const feed = $('money-feed');
  if (!feed) return;
  const el = document.createElement('div');
  el.className = 'feed-pill' + (kind === 'crit' ? ' crit' : kind === 'bitcoin' ? ' bitcoin' : kind === 'event' ? ' event' : kind === 'press' ? ' press' : '');
  el.textContent = text;
  feed.prepend(el);
  while (feed.children.length > 2) feed.lastElementChild.remove();
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => { el.classList.remove('show'); el.classList.add('hide'); }, 2200);
  setTimeout(() => el.remove(), 2600);
}

// ---------- Eimer & Sauger-Kanone in der Hand ----------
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

// Sauger-Kanone (wuchtiges Weiß-Orange-Gehäuse + 3 leuchtende Cyan-Energieringe)
const vacuumModel = new THREE.Group();
const vacOrange = new THREE.MeshStandardMaterial({ color: 0xf27d1a, roughness: 0.38, metalness: 0.22 });
const vacWhite = new THREE.MeshStandardMaterial({ color: 0xf2f4f8, roughness: 0.3, metalness: 0.15 });
const vacDark = new THREE.MeshStandardMaterial({ color: 0x222730, roughness: 0.5, metalness: 0.55 });
const vacCyan = new THREE.MeshStandardMaterial({ color: 0x28d7ff, emissive: 0x0b7b9e, emissiveIntensity: 0.8, roughness: 0.25, metalness: 0.4 });
const vacRingMat = new THREE.MeshStandardMaterial({ color: 0xb8f6ff, emissive: 0x22dcff, emissiveIntensity: 1.3, roughness: 0.18, metalness: 0.2 });
tuneVacuumRingMaterial(vacRingMat);

const vacProcMeshes = [];
const vacBody = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.24, 0.48), vacOrange);
const vacShell = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.11, 0.40), vacWhite);
vacShell.position.set(0, 0.08, -0.02);
const vacBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.115, 0.40, 14), vacDark);
vacBarrel.rotation.x = Math.PI / 2;
vacBarrel.position.set(0, 0.01, -0.36);
const vacTip = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.095, 0.15, 14, 1, true), vacCyan);
vacTip.material.side = THREE.DoubleSide;
vacTip.rotation.x = Math.PI / 2;
vacTip.position.set(0, 0.01, -0.60);
const vacTank = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.30, 12), new THREE.MeshStandardMaterial({ color: 0x103340, transparent: true, opacity: 0.62, roughness: 0.2 }));
vacTank.rotation.x = Math.PI / 2;
vacTank.position.set(0, 0.19, -0.02);
const vFill = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.26, 10), vacCyan);
vFill.rotation.x = Math.PI / 2;
vFill.position.set(0, 0.19, -0.02);
const vacRingGeo = new THREE.TorusGeometry(0.11, 0.018, 7, 16);
for (const rz of [-0.23, -0.35, -0.47]) {
  const ring = new THREE.Mesh(vacRingGeo, vacRingMat);
  ring.position.set(0, 0.01, rz);
  vacuumModel.add(ring);
  vacProcMeshes.push(ring);
}
const vacGrip = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.18, 0.11), vacDark);
vacGrip.position.set(0, -0.15, 0.10);
vacGrip.rotation.x = 0.25;
const nozzleTip = new THREE.Object3D();
nozzleTip.position.set(0, 0.01, -0.66);
const vacNozzleHalo = addGlowHalo(vacuumModel, { color: 0x38ecff, size: 0.40, opacity: 0.50, pos: [0, 0.01, -0.63] });
vacProcMeshes.push(vacBody, vacShell, vacBarrel, vacTip, vacTank, vacGrip);
vacuumModel.add(vacBody, vacShell, vacBarrel, vacTip, vacTank, vFill, vacGrip, nozzleTip);
vacuumModel.position.set(0.40, -0.34, -0.72);
vacuumModel.rotation.set(0.08, 0.08, 0);
vacuumModel.visible = false;
camera.add(vacuumModel);

let vacHeroGlowMat = null;
let vacHeroRingMats = [];
loadHeroModel('./assets/models/vacuum_cannon.glb', (gltf) => {
  gltf.scene.traverse((ch) => {
    if (ch.isMesh) { ch.castShadow = false; ch.receiveShadow = false; }
  });
  vacHeroRingMats = tuneVacuumRingMaterial(gltf.scene) || [];
  const muzzle = gltf.scene.getObjectByName('MuzzleGlow');
  if (muzzle && muzzle.isMesh && muzzle.material) vacHeroGlowMat = muzzle.material;
  mergeStaticGroupByMaterial(gltf.scene, { namePrefix: 'mergedVacHero' });
  mergeFlatColorStaticGroup(gltf.scene, { namePrefix: 'mergedVacCol', castShadow: false, receiveShadow: false });
  heroTemplates.vacuum_cannon = gltf.scene;
  for (const m of vacProcMeshes) m.visible = false;
  gltf.scene.scale.setScalar(0.92);
  vacuumModel.add(gltf.scene);
  vacuumModel.userData.heroModel = gltf.scene;
  vFill.position.set(0, 0.22, 0.046);
  nozzleTip.position.set(0, 0.028, -0.70);
  vacNozzleHalo.position.set(0, 0.028, -0.69);
});

function updateToolLayout() {
  const portrait = camera.aspect < 1;
  bucketModel.position.x = portrait ? 0.20 : 0.42;
  vacuumModel.position.x = portrait ? 0.18 : 0.40;
}
updateToolLayout();

function updateBucketModel() {
  const cap = Math.max(1, stat('slots'));
  const f = Math.min(1, bucketSlots() / cap);
  bFill.visible = f > 0;
  bFill.scale.y = Math.max(0.05, f);
  bFill.position.y = -0.15 + 0.125 * bFill.scale.y;
  vFill.visible = f > 0;
  vFill.scale.y = Math.max(0.05, f);
  const hasVac = stat('vacuumPower') > 0;
  vacuumModel.visible = hasVac;
  bucketModel.visible = !hasVac;
}

// ---------- Sammel-Bots ----------
const bots = [];
scrapBotsRef = bots;
const botBodyGeo = new THREE.BoxGeometry(0.66, 0.32, 0.78);
const botWheelGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.1, 12);
const botTrayGeo = new THREE.BoxGeometry(0.54, 0.06, 0.54);
const botAntGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.35, 6);
const botLedGeo = new THREE.SphereGeometry(0.075, 10, 8);
const botBodyMat = new THREE.MeshStandardMaterial({ color: 0x3aa0ff, roughness: 0.45, metalness: 0.35 });
const botWheelMat = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.7, metalness: 0.3 });
const botTrayMat = new THREE.MeshStandardMaterial({ color: 0xf08a24, roughness: 0.5, metalness: 0.2 });

function applyHeroBotModel(bot) {
  if (!heroTemplates.collector_bot || bot.heroModel) return;
  for (const m of bot.procMeshes) m.visible = false;
  const model = heroTemplates.collector_bot.clone(true);
  model.rotation.y = Math.PI;   // Visier & Schaufel zeigen im GLB nach -Z -> auf +Z (Fahrtrichtung) drehen
  const beacon = model.getObjectByName('Beacon');
  if (beacon && beacon.isMesh && beacon.material) {
    const prevHex = bot.ledMat ? bot.ledMat.emissive.getHex() : 0x22ff66;
    beacon.material = beacon.material.clone();
    beacon.material.emissive.setHex(prevHex);
    bot.ledMat = beacon.material;
  }
  bot.mesh.add(model);
  bot.heroModel = model;
  if (bot.carriedMesh) bot.carriedMesh.position.y = 0.66;
}

function createBot(idx) {
  const mesh = new THREE.Group();
  const procMeshes = [];
  const body = new THREE.Mesh(botBodyGeo, botBodyMat);
  body.position.y = 0.26; body.castShadow = body.receiveShadow = true;
  mesh.add(body);
  procMeshes.push(body);
  const tray = new THREE.Mesh(botTrayGeo, botTrayMat);
  tray.position.y = 0.44; tray.castShadow = true;
  mesh.add(tray);
  procMeshes.push(tray);
  for (const sx of [-0.36, 0.36]) {
    for (const sz of [-0.24, 0.24]) {
      const w = new THREE.Mesh(botWheelGeo, botWheelMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(sx, 0.14, sz);
      w.castShadow = true;
      mesh.add(w);
      procMeshes.push(w);
    }
  }
  const ant = new THREE.Mesh(botAntGeo, botWheelMat);
  ant.position.set(-0.22, 0.58, -0.26);
  mesh.add(ant);
  procMeshes.push(ant);
  const ledMat = new THREE.MeshStandardMaterial({ color: 0x22ff66, emissive: 0x22ff66, emissiveIntensity: 0.8 });
  const led = new THREE.Mesh(botLedGeo, ledMat);
  led.position.set(-0.22, 0.78, -0.26);
  mesh.add(led);
  procMeshes.push(led);

  const hx = 5.0, hz = 0.5 + idx * 1.4;
  mesh.position.set(hx, 0, hz);
  scene.add(mesh);
  const bot = { idx, mesh, procMeshes, ledMat, x: hx, z: hz, homeX: hx, homeZ: hz, mode: 'idle', targetObj: null, carrying: null, carriedMesh: null, heroModel: null };
  applyHeroBotModel(bot);
  return bot;
}

loadHeroModel('./assets/models/collector_bot.glb', (gltf) => {
  const beacon = gltf.scene.getObjectByName('Beacon');
  if (beacon) beacon.userData.dynamic = true;
  mergeStaticGroupByMaterial(gltf.scene, { namePrefix: 'mergedBotHero' });
  mergeFlatColorStaticGroup(gltf.scene, { namePrefix: 'mergedBotCol' });
  heroTemplates.collector_bot = gltf.scene;
  for (const bot of bots) applyHeroBotModel(bot);
});

function syncBots() {
  const count = Math.max(0, Math.round(stat('botCount')));
  while (bots.length < count) bots.push(createBot(bots.length));
  for (let i = 0; i < bots.length; i++) bots[i].mesh.visible = i < count;
}

function syncFactoryUpgrades() {
  hallConveyorGroup.visible = (stat('conveyorSpeed') || 0) > 0;
  shredders[1].root.visible = (stat('shredderCount') || 1) >= 2;
  furnace.root.visible = levelOf('r8') >= 1;
  press.root.visible = levelOf('r4') > 0 || levelOf('r11') > 0;
  craneRails.root.visible = (stat('craneLevel') || 0) > 0;
  syncBots();
  updateBucketModel();
  updateToolLayout();
  updateMilestoneHud(true);
}
syncFactoryUpgrades();

// ---------- Komfort-HUD: Audio & Save Export/Import (ohne alert/confirm) ----------
function isSaveModalOpen() {
  // gilt für beide Inline-Fenster (Save und Erfolge): Spiel pausiert, Tasten gehen ins Fenster
  const modal = $('save-modal');
  const stats = $('stats-modal');
  const cut = $('cut-modal');
  return Boolean((modal && !modal.hidden) || (stats && !stats.hidden) || (cut && !cut.hidden));
}

// ---------- Erfolge & Statistik ----------
function countScrap(item) {
  recordScrap(item);
  announceAchievements(checkAchievements());
}

function announceAchievements(list) {
  if (!list || !list.length) return;
  if (state.phase !== 'tree') banner(`🏆 Erfolg: ${list.map((a) => a.name).join(', ')}`, 3);
  blip(880, 0.18, 0.1);
  safeSave();
}

function renderStatsModal() {
  const st = progress.stats || {};
  const rows = [
    ['Schrott verarbeitet', (st.scrap || 0).toLocaleString('de-DE')],
    ['Lost-Bitcoins', (st.bitcoins || 0).toLocaleString('de-DE')],
    ['Schnellster Tag', st.fastestDay ? fmtClock(st.fastestDay) : '–'],
    ['Bester Tag', '$' + (st.bestDay || 0).toLocaleString('de-DE')],
    ['Tage geschafft', (st.days || 0).toLocaleString('de-DE')],
    ['Gesamt verdient', '$' + Math.floor(progress.totalEarned || 0).toLocaleString('de-DE')],
    ['Wracks zerlegt', (st.wrecks || 0).toLocaleString('de-DE')],
    ...goals.statRows(),
  ];
  const grid = $('stats-grid');
  grid.replaceChildren(...rows.map(([label, val]) => {
    const box = document.createElement('div'); box.className = 'stat-box';
    const b = document.createElement('b'); b.textContent = val;
    const s = document.createElement('span'); s.textContent = label;
    box.append(b, s); return box;
  }));
  $('finds-title').textContent = `Fundstücke ${progress.finds.length}/${FINDS.length} (stehen im Regal links)`;
  $('finds-grid').replaceChildren(...FINDS.map((f) => {
    const has = progress.finds.includes(f.id);
    const box = document.createElement('div'); box.className = 'find' + (has ? ' done' : '');
    const ic = document.createElement('span'); ic.textContent = has ? f.icon : '❔';
    const nm = document.createElement('b'); nm.textContent = has ? f.name : '???';
    box.append(ic, nm, document.createTextNode(has ? f.desc : 'Steckt in einem Wrack'));
    return box;
  }));
  const list = $('ach-list');
  const done = ACHIEVEMENTS.filter((a) => achievementState(a).done).length;
  $('stats-modal-title').textContent = `🏆 ERFOLGE ${done}/${ACHIEVEMENTS.length}`;
  list.replaceChildren(...ACHIEVEMENTS.map((a) => {
    const s = achievementState(a);
    const row = document.createElement('div'); row.className = 'ach' + (s.done ? ' done' : '');
    const ic = document.createElement('div'); ic.className = 'ai'; ic.textContent = a.icon;
    const tx = document.createElement('div'); tx.className = 'at';
    const nm = document.createElement('b'); nm.textContent = a.name;
    tx.append(nm, document.createTextNode(a.desc));
    const pr = document.createElement('div'); pr.className = 'ap';
    if (s.done) pr.textContent = '✓';
    else if (a.max !== undefined) pr.textContent = s.cur ? fmtClock(s.cur) : '–';
    else pr.textContent = `${Math.min(s.cur, s.goal).toLocaleString('de-DE')}/${s.goal.toLocaleString('de-DE')}`;
    row.append(ic, tx, pr); return row;
  }));
}

function openStatsModal() {
  const modal = $('stats-modal');
  if (!modal) return;
  mouseDown = false;
  updateVacuumAudio(false);
  for (const k in keys) keys[k] = false;
  document.exitPointerLock?.();
  renderStatsModal();
  modal.hidden = false;
}

function closeStatsModal() {
  const modal = $('stats-modal');
  if (modal) modal.hidden = true;
}

function setSaveStatus(msg, kind = '') {
  const el = $('save-status');
  if (!el) return;
  el.textContent = msg || '';
  el.className = kind;
}

function openSaveModal() {
  const modal = $('save-modal');
  const ta = $('save-text');
  if (!modal || !ta) return;
  mouseDown = false;
  updateVacuumAudio(false);
  for (const k in keys) keys[k] = false;
  document.exitPointerLock?.();
  ta.value = exportSaveString();
  setSaveStatus('Aktueller Spielstand bereit zum Kopieren.');
  modal.hidden = false;
  ta.focus();
  ta.select();
}

function closeSaveModal() {
  const modal = $('save-modal');
  if (!modal) return;
  modal.hidden = true;
}

function applyImportedSaveState() {
  state.money = progress.money;
  state.day = progress.day;
  state.dayStartMoney = progress.money;
  goals.event('import');
  state.bucket.length = 0;
  state.queue.length = 0; state.current = null; state.busy = 0;
  state.queue2.length = 0; state.current2 = null; state.busy2 = 0;
  state.pressQueue.length = 0; state.pressCurrent = null;
  resetCrane();
  wrecks.clear();
  finds.sync();
  titan.sync();
  syncFactoryUpgrades();
  syncTierTheme();
  areas.takeNews();
  updateMilestoneHud(true);
  $('money').textContent = '$' + state.money.toLocaleString('de-DE');
  $('day-num').textContent = 'TAG ' + state.day;
}

$('hud-tools')?.addEventListener('mousedown', (e) => e.stopPropagation());
$('hud-tools')?.addEventListener('click', (e) => e.stopPropagation());
$('btn-mute')?.addEventListener('click', (e) => {
  e.stopPropagation();
  setAudioMuted(!audioPrefs.muted);
});
$('vol-slider')?.addEventListener('input', (e) => {
  e.stopPropagation();
  setAudioVolume(Number(e.target.value) / 100);
});
$('btn-save')?.addEventListener('click', (e) => {
  e.stopPropagation();
  closeStatsModal();
  openSaveModal();
});
$('btn-stats')?.addEventListener('click', (e) => {
  e.stopPropagation();
  closeSaveModal();
  openStatsModal();
});
$('stats-close')?.addEventListener('click', (e) => {
  e.stopPropagation();
  closeStatsModal();
});
$('stats-modal')?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (e.target === $('stats-modal')) closeStatsModal();
});
$('save-close')?.addEventListener('click', (e) => {
  e.stopPropagation();
  closeSaveModal();
});
$('save-modal')?.addEventListener('click', (e) => {
  e.stopPropagation();
  if (e.target === $('save-modal')) closeSaveModal();
});
$('save-copy')?.addEventListener('click', async (e) => {
  e.stopPropagation();
  const ta = $('save-text');
  if (!ta) return;
  const payload = exportSaveString();
  ta.value = payload;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(payload);
    } else {
      ta.focus();
      ta.select();
      document.execCommand('copy');
    }
    setSaveStatus('✓ Spielstand in die Zwischenablage kopiert!', 'ok');
  } catch (err) {
    ta.focus();
    ta.select();
    setSaveStatus('Text markiert – mit Strg+C kopieren.', 'ok');
  }
});
$('save-import')?.addEventListener('click', (e) => {
  e.stopPropagation();
  const ta = $('save-text');
  if (!ta) return;
  const res = importSaveString(ta.value);
  if (!res.ok) {
    setSaveStatus(`✗ ${res.error || 'Import fehlgeschlagen.'}`, 'err');
    return;
  }
  applyImportedSaveState();
  setSaveStatus(`✓ Geladen: Tag ${res.state.day}, $${res.state.money.toLocaleString('de-DE')}, ${res.state.points} Pkt (Stufe ${res.state.tier}).`, 'ok');
});

// ---------- Schredder-Pult (Taste F) ----------
const cutUi = createCutUi(scene, {
  cutting, rim: RIM_OPTS, blip, feed: pushMoneyFeed,
  canOpen: () => (state.phase === 'day' || state.phase === 'evening') && $('overlay').style.display === 'none' && !isSaveModalOpen() && cutUi.near(player),
  onOpen() {
    mouseDown = false;
    updateVacuumAudio(false);
    for (const k in keys) keys[k] = false;
    document.exitPointerLock?.();
  },
  onClose() {
    if (!isDemo) saveCut();
    try { renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); } catch (e) { /* Browser verlangt einen Klick */ }
    setTimeout(() => { if (!document.pointerLockElement && (state.phase === 'day' || state.phase === 'evening') && !isSaveModalOpen()) $('overlay').style.display = 'flex'; }, 600);
  },
});

// ---------- Eingabe ----------
const keys = {};
const player = { x: 0, z: 10, yaw: 0, pitch: 0 };
let mouseDown = false;
let vacFireTimer = 0;
addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && isSaveModalOpen()) {
    closeSaveModal();
    closeStatsModal();
    return;
  }
  const tag = e.target?.tagName;
  if (isSaveModalOpen() || tag === 'TEXTAREA' || tag === 'INPUT') return;
  if (e.code === 'KeyM' && !e.repeat) {
    setAudioMuted(!audioPrefs.muted);
    return;
  }
  if (e.code === 'KeyE' && !e.repeat && (state.phase === 'day' || state.phase === 'evening')) {
    const pitDist = Math.hypot(player.x - PIT.x, player.z - PIT.z);
    const tgE = lookTarget(stat('vacuumPower') > 0 ? stat('reach') + stat('vacuumPower') * 3 : stat('reach'));
    if (!wrecks.target && state.bucket.length > 0 && (pitDist < 4.5 || tgE?.kind === 'pit')) {
      dropBucketIntoPit();
      return;
    }
    if (wrecks.target) keys.KeyE = true;             // E schlägt auch zu
    else if (tgE) useBucket();
    return;
  }
  if (e.code === 'KeyR' && !e.repeat && callDelivery()) return;
  if (e.code !== 'KeyE') keys[e.code] = true;
});
addEventListener('keyup', (e) => (keys[e.code] = false));
addEventListener('blur', () => { mouseDown = false; updateVacuumAudio(false); for (const k in keys) keys[k] = false; });   // keine hängenden Tasten
$('overlay').addEventListener('click', () => {
  if (isSaveModalOpen()) return;
  initAudio();
  renderer.domElement.requestPointerLock?.();
  $('overlay').style.display = 'none';
});
document.addEventListener('pointerlockchange', () => {
  $('hud-tools').hidden = Boolean(document.pointerLockElement); // beim Spielen nicht klickbar, also weg (Esc zeigt sie)
  if (!document.pointerLockElement) {
    mouseDown = false;
    updateVacuumAudio(false);
    if ((state.phase === 'day' || state.phase === 'evening') && !isSaveModalOpen()) $('overlay').style.display = 'flex';
  }
});
addEventListener('mousemove', (e) => {
  if (!document.pointerLockElement) return;
  player.yaw -= e.movementX * 0.0022;
  player.pitch = Math.max(-1.45, Math.min(1.45, player.pitch - e.movementY * 0.0022));
});
addEventListener('mousedown', (e) => {
  if (isSaveModalOpen()) return;
  if (e.button === 0) initAudio();
  if (e.button === 0 && document.pointerLockElement) {
    mouseDown = true;
    vacFireTimer = 0;
    if (stat('vacuumPower') <= 0) useBucket();
  }
});
addEventListener('mouseup', (e) => { if (e.button === 0) mouseDown = false; });
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  if (composer) composer.setSize(innerWidth, innerHeight);
  if (bloomPass) bloomPass.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  updateToolLayout();
});

// ---------- Zielen und Benutzen ----------
const ray = new THREE.Raycaster();
ray.far = CONFIG.player.reach;
function lookTarget(maxReach = stat('reach')) {
  camera.updateMatrixWorld();
  ray.far = maxReach;
  ray.setFromCamera(new THREE.Vector2(0, 0), camera);
  const targets = scrapInstancing.ready
    ? [...scrapInstancing.meshes, shredders[0].hopperHit, shredders[0].machineBody]
    : [...floorScrap, shredders[0].hopperHit, shredders[0].machineBody];
  if (shredders[1].root.visible) targets.push(shredders[1].hopperHit, shredders[1].machineBody);
  if (press.root.visible) targets.push(press.hit);
  targets.push(dropoffPit.hit);
  areas.addTargets(targets);
  const hits = ray.intersectObjects(targets, !scrapInstancing.ready);
  for (const h of hits) {
    if (h.object === shredders[0].machineBody || h.object === shredders[1].machineBody) return null;
    if (h.object.userData.hopper) return { kind: 'hopper', shredderIndex: h.object.userData.shredderIndex || 0, point: h.point };
    if (h.object.userData.press) return { kind: 'press', point: h.point };
    if (h.object.userData.pit) return { kind: 'pit', point: h.point };
    if (areas.separated(player.x, player.z, h.point.x, h.point.z)) return null;   // Wand dazwischen
    if (h.object.userData.area !== undefined) return { kind: 'area', area: h.object.userData.area, point: h.point };
    if (h.object.isInstancedMesh && h.object.userData.scrapKind && h.instanceId !== undefined) {
      const o = scrapInstancing.owners[h.object.userData.scrapKind]?.[h.instanceId];
      if (o && !o.userData.falling && !o.userData.carriedByBot && !o.userData.inPit) return { kind: 'scrap', obj: o, point: h.point };
      continue;
    }
    let o = h.object;
    while (o && !o.userData.scrap) o = o.parent;
    if (o && !o.userData.falling && !o.userData.carriedByBot && !o.userData.inPit) return { kind: 'scrap', obj: o, point: h.point };
  }
  return null;
}

function registerCombo(increment = true) {
  if (stat('comboBonus') <= 0) return;
  if (increment) {
    state.combo = state.comboTimer > 0 ? Math.min(10, state.combo + 1) : 1;
  } else if (state.combo === 0) {
    state.combo = 1;
  }
  state.comboTimer = 5.0;
  goals.event('combo', state.combo);
}

function enqueueScrap(item, shredderIdx = 0) {
  if (shredderIdx === 1 && stat('shredderCount') >= 2) state.queue2.push(item);
  else state.queue.push(item);
  registerCombo(true);
}

function enqueuePress(item) {
  state.pressQueue.push(item);
  registerCombo(true);
}

// Fliegende Geschoss-Teile beim Abfeuern aus der Sauger-Kanone
const flyingProjectiles = [];
const projGeo = new THREE.BoxGeometry(0.22, 0.14, 0.22);
const projMats = {
  blech: new THREE.MeshStandardMaterial({ color: 0xb9c2cc, roughness: 0.4, metalness: 0.7 }),
  motor: new THREE.MeshStandardMaterial({ color: 0xd9531e, roughness: 0.4, metalness: 0.5 }),
  elektronik: new THREE.MeshStandardMaterial({ color: 0x2fa8d8, roughness: 0.35, metalness: 0.4 }),
  gold: new THREE.MeshStandardMaterial({ color: 0xffd24a, emissive: 0xff9d00, emissiveIntensity: 0.7, roughness: 0.25, metalness: 0.8 }),
};
for (const t of scrapTypes) projMats[t] ||= new THREE.MeshStandardMaterial({ color: CONFIG.scrap[t].color, roughness: 0.4, metalness: 0.35 });
function spawnShotProjectile(item, fromPos, toPos, onArrive = null) {
  const key = (item && (item.bitcoin || item.shiny)) ? 'gold' : itemType(item);
  const mesh = new THREE.Mesh(projGeo, projMats[key] || projMats.blech);
  mesh.position.copy(fromPos);
  mesh.castShadow = true;
  scene.add(mesh);
  flyingProjectiles.push({
    mesh,
    start: fromPos.clone(),
    end: toPos.clone(),
    t: 0,
    dur: 0.18,
    onArrive,
  });
}

// opts (Spezialmaschinen in den Anbauten): mult = Wert-Faktor, x/y/z = Ort der Geldzahl
function awardPitScrap(item, originPos = null, opts = null) {
  if (!item) return;
  let payout = Math.round(itemBaseValue(item) * (stat('valueMult') || 1) * bladeValueMult() * cutFx(item).value * (opts?.mult ?? 1));
  wearBlade(item);
  const tenth = tenthMult();
  payout *= tenth;
  let isCrit = tenth > 1;
  if (stat('critChance') > 0 && Math.random() < stat('critChance')) {
    payout *= 2;
    isCrit = true;
  }
  registerCombo(true);
  const comboBonus = stat('comboBonus') || 0;
  if (comboBonus > 0 && state.combo > 0 && state.comboTimer > 0) {
    payout = Math.round(payout * (1 + state.combo * comboBonus));
    state.comboTimer = 5.0;
  }
  const evId = state.event?.id;
  const evBoost = Math.max(1, stat('eventBoost') || 1);
  if (evId === 'fieber') {
    payout = Math.round(payout * (1 + 0.15 * evBoost));
  }
  state.money += payout;
  addEarned(payout);
  life.payout();
  recordScrap(item);
  if (!opts) {
    state.pitCount = (state.pitCount || 0) + 1;
    state.pitEarned = (state.pitEarned || 0) + payout;
    state.pitSpinBoost = Math.min(2.2, (state.pitSpinBoost || 0) + 0.85);
    updatePitDisplay(state.pitCount, state.pitEarned);
  }
  goals.event('scrap', { item, via: opts ? 'area' : 'pit' });

  const bx = originPos ? originPos.x : PIT.x;
  const by = originPos ? Math.max(-0.4, originPos.y) : -0.3;
  const bz = originPos ? originPos.z : PIT.z;
  sparks.burst(bx, by, bz, isCrit ? 14 : 9, 2.8, 0.55, item.bitcoin ? 0xffd24a : 0x28d7ff);
  const popPos = new THREE.Vector3((opts?.x ?? PIT.x) + rand(-0.6, 0.6), opts?.y ?? 0.75, (opts?.z ?? PIT.z) + rand(-0.6, 0.6));
  const isBtc = !!(item && item.bitcoin);
  feel.money(popPos, payout, isBtc ? 'bitcoin' : isCrit ? 'crit' : 'normal');
  feel.fountain(bx, bz, payout, isBtc ? 'bitcoin' : isCrit ? 'crit' : 'normal', materialOf(item), opts?.y);
  if (isBtc) {
    playPayoutSound('bitcoin');
    addShake(0.11);
  } else if (isCrit) {
    playPayoutSound('crit');
    addShake(0.055);
  } else {
    playPayoutSound('normal');
    addShake(0.022);
  }
  playShredSound(item);
}

// Verkauf an der Spezialmaschine eines Anbaus (nur 'ihr' Schrott)
function awardAreaScrap(item, i) {
  const p = areas.dropPos(i);
  awardPitScrap(item, p, { mult: areas.multOf(i), x: p.x, y: p.y + 0.9, z: p.z });
  areas.pulse(i);
}
function dropBucketIntoArea(i) {
  const from = new THREE.Vector3(player.x, 1.15, player.z);
  let k, n = 0;
  while ((k = areas.matchIndex(i, state.bucket)) >= 0) {
    const it = state.bucket.splice(k, 1)[0];
    spawnShotProjectile(it, from, areas.dropPos(i), () => awardAreaScrap(it, i));
    n++;
  }
  if (!n) { blip(140, 0.15); return; }
  addShake(0.028);
  addRecoil(0.012);
  updateBucketModel();
}

function dropBucketIntoPit() {
  if (!state.bucket.length) return false;
  const items = state.bucket.splice(0, state.bucket.length);
  const fromPos = new THREE.Vector3(player.x, 1.15, player.z);
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const target = new THREE.Vector3(PIT.x + rand(-0.65, 0.65), -0.85, PIT.z + rand(-0.55, 0.55));
    spawnShotProjectile(it, fromPos, target, () => awardPitScrap(it, target));
  }
  addShake(0.028);
  addRecoil(0.012);
  updateBucketModel();
  return true;
}

function collectScrapObj(obj) {
  const w = scrapObjWeight(obj);
  if (bucketSlots() + w > stat('slots')) return false;
  state.bucket.push(makeBucketItem(obj));
  goals.event('collect');
  scene.remove(obj);
  const idx = floorScrap.indexOf(obj);
  if (idx !== -1) floorScrap.splice(idx, 1);
  updateBucketModel();
  syncScrapInstances();
  return true;
}

function useBucket() {
  if (wrecks.target) return;   // Hammer in der Hand
  const tg = lookTarget(stat('vacuumPower') > 0 ? stat('reach') + stat('vacuumPower') * 3 : stat('reach'));
  if (!tg) return;
  if (tg.kind === 'scrap') {
    const { x, z } = tg.obj.position;
    if (!collectScrapObj(tg.obj)) { blip(140, 0.15); return; }
    if (mastered('b1')) {                            // Größerer Eimer voll: gleich eine ganze Handvoll
      for (const g of [...floorScrap]) {
        if (!g.userData.falling && !g.userData.carriedByBot && !g.userData.inPit && Math.hypot(g.position.x - x, g.position.z - z) < 1.4) collectScrapObj(g);
      }
    }
    if (sfxOn()) sfx.plop();
  } else if (tg.kind === 'area') {
    dropBucketIntoArea(tg.area);
  } else if (tg.kind === 'pit' && state.bucket.length) {
    dropBucketIntoPit();
  } else if (tg.kind === 'hopper' && state.bucket.length) {
    const idx = tg.shredderIndex || 0;
    for (const item of state.bucket) enqueueScrap(item, idx);
    state.bucket.length = 0;
    playShredSound();
    addShake(0.025);
    addRecoil(0.010);
    updateBucketModel();
  } else if (tg.kind === 'press' && state.bucket.length) {
    for (const item of state.bucket) enqueuePress(item);
    state.bucket.length = 0;
    playShredSound();
    addShake(0.025);
    addRecoil(0.010);
    updateBucketModel();
  }
}

// ---------- Update ----------
const BEAMS = [
  CUT_DESK.collider,
  SHELF.collider,
  ...propColliders,
  ...HEAP_COLLIDERS,
  { x0: BELT.x - 0.9, x1: BELT.x + 0.9, z0: BELT.z0, z1: BELT.z1 + 1.8 },
  { x0: MACHINE.x - MACHINE.w / 2 - 0.5, x1: MACHINE.x + MACHINE.w / 2 + 0.5, z0: MACHINE.z - MACHINE.d / 2 - 0.5, z1: MACHINE.z + MACHINE.d / 2 + 0.5 },
];
const MACHINE2_COL = { x0: MACHINE2.x - MACHINE2.w / 2 - 0.5, x1: MACHINE2.x + MACHINE2.w / 2 + 0.5, z0: MACHINE2.z - MACHINE2.d / 2 - 0.5, z1: -3.6 };
const FURNACE_COL = { x0: FURNACE.x - FURNACE.w / 2 - 0.3, x1: FURNACE.x + FURNACE.w / 2 + 0.3, z0: FURNACE.z - FURNACE.d / 2 - 0.3, z1: FURNACE.z + FURNACE.d / 2 + 0.3 };
const PRESS_COL = { x0: PRESS.x - PRESS.w / 2 - 0.3, x1: PRESS.x + PRESS.w / 2 + 0.3, z0: PRESS.z - PRESS.d / 2 - 0.3, z1: PRESS.z + PRESS.d / 2 + 0.3 };

function blocked(x, z) {
  const cab = state.elevOpen && Math.abs(z) < EL.w / 2 - 0.4 && x < -ROOM.x + 0.5 && x > -ROOM.x - 2.8;
  if (cab) return false;
  const annex = areas.blocks(x, z);
  if (annex !== null) return annex;
  if (x < -ROOM.x + 0.5 || x > ROOM.x - 0.5 || z < -ROOM.z + 0.5 || z > ROOM.z - 0.5) return true;
  if (Math.hypot(x - PIT.x, z - PIT.z) < PIT.playerColRadius) return true;
  if (stat('shredderCount') >= 2 && x > MACHINE2_COL.x0 && x < MACHINE2_COL.x1 && z > MACHINE2_COL.z0 && z < MACHINE2_COL.z1) return true;
  if (furnace.root.visible && x > FURNACE_COL.x0 && x < FURNACE_COL.x1 && z > FURNACE_COL.z0 && z < FURNACE_COL.z1) return true;
  if (press.root.visible && x > PRESS_COL.x0 && x < PRESS_COL.x1 && z > PRESS_COL.z0 && z < PRESS_COL.z1) return true;
  if (life.blocks(x, z, player.x, player.z) || wrecks.blocks(x, z, player.x, player.z)) return true;
  if (cc0Colliders.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1)) return true;
  return BEAMS.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1);
}

const tmpCamDir = new THREE.Vector3();
const tmpToObj = new THREE.Vector3();
const tmpNozzle = new THREE.Vector3();
const tmpTargetPos = new THREE.Vector3();

function tick(dt) {
  goals.update();
  if (state.phase === 'tree') { updateVacuumAudio(false); feel.clear(); return; }
  if (state.phase === 'finale') { tickFinale(dt); return; }
  // Laufen
  const f = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  const s = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  const canMove = state.phase === 'day' || state.phase === 'evening';
  const speed = stat('speed') * (mastered('b2') && (keys.ShiftLeft || keys.ShiftRight) ? 1.45 : 1);
  if (canMove && (f || s)) {
    const len = Math.hypot(f, s);
    const dx = (-Math.sin(player.yaw) * f + Math.cos(player.yaw) * s) / len * speed * dt;
    const dz = (-Math.cos(player.yaw) * f - Math.sin(player.yaw) * s) / len * speed * dt;
    if (!blocked(player.x + dx, player.z)) player.x += dx;
    if (!blocked(player.x, player.z + dz)) player.z += dz;
  }
  const moving = canMove && (f || s);
  state.bob = (state.bob || 0) + (moving ? dt * speed * 1.9 : 0);
  if (sfxOn()) sfx.walk(state.bob);
  const shAmt = quality.shake ? state.shake || 0 : 0;
  const shX = shAmt > 0 ? (Math.random() - 0.5) * shAmt * 0.24 : 0;
  const shY = shAmt > 0 ? (Math.random() - 0.5) * shAmt * 0.24 : 0;
  const shR = shAmt > 0 ? (Math.random() - 0.5) * shAmt * 0.05 : 0;
  state.shake = Math.max(0, (state.shake || 0) - dt * 0.45);
  state.recoil = (state.recoil || 0) * Math.exp(-dt * 18);
  if (state.recoil < 0.0002) state.recoil = 0;
  camera.position.set(
    player.x + shX,
    CONFIG.player.eyeHeight + (moving ? Math.sin(state.bob * 2) * CONFIG.graphics.headBob : 0) + shY,
    player.z
  );
  camera.rotation.set(player.pitch + state.recoil, player.yaw, shR);

  // Tag und Lieferungen
  if (state.phase === 'day' || state.phase === 'evening') {
    state.dayClock += dt;
    if (!state.clearSec && state.deliveryTimes.length && state.nextDelivery >= state.deliveryTimes.length &&
        state.announceLeft <= 0 && !floorScrap.some(areas.isHallScrap) && flyingProjectiles.length === 0 && state.bucket.length === 0) {
      state.clearSec = state.dayClock;
      pushMoneyFeed(`⏱️ HALLE LEER: ${fmtClock(state.clearSec)}`, 'event');
      goals.event('clear', state.clearSec);
    }
  }
  if (state.phase === 'day') {
    state.time += dt;
    // Kein Timer: Der Tag endet, sobald die letzte Lieferung in der Halle gelandet ist.
    if (state.nextDelivery >= state.deliveryTimes.length && state.announceLeft <= 0) {
      state.phase = 'evening';
      state.elevOpen = true;
      banner('Letzte Lieferung ist da! Räum noch auf, dann nimm den Aufzug links.', 8);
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
    if (state.announceLeft <= 0) {
      state.gateTimer = CONFIG.day.gateOpenSec;
      spawnDelivery();
      addShake(0.08);
      siren.intensity = 0;
      sirenLamp.material.emissive.setHex(0);
    }
  }
  if (state.gateTimer > 0) state.gateTimer -= dt;
  const gateTarget = state.gateTimer > 0 || (state.announceLeft > 0 && state.announceLeft < 1.5) ? 1 : 0;
  state.gateOpen += (gateTarget - state.gateOpen) * Math.min(1, dt * 3);
  if (sfxOn()) sfx.gate(gateTarget);
  door.position.y = GATE.h / 2 + state.gateOpen * (GATE.h - 0.1);

  // Schrott fällt & Glitzern für Shiny/Bitcoin
  const nowSec = performance.now() * 0.001;
  bitcoinFaceMat.emissiveIntensity = 0.55 + Math.sin(nowSec * 5) * 0.25;
  bitcoinEdgeMat.emissiveIntensity = 0.65 + Math.sin(nowSec * 5) * 0.25;
  if (scrapInstancing.bitcoinMat) {
    scrapInstancing.bitcoinMat.emissiveIntensity = 0.85 + Math.sin(nowSec * 5) * 0.25;
  }
  for (const g of floorScrap) {
    if (g.userData.inPit) continue;
    if (g.userData.falling) {
      g.userData.vy -= CONFIG.delivery.gravity * dt;
      g.position.y += g.userData.vy * dt;
      g.position.z += g.userData.vz * dt;
      if (g.userData.vx) {                           // aus einem Wrack geflogen: bleibt in der Halle
        g.position.x += g.userData.vx * dt;
        g.position.z = Math.max(g.position.z, -ROOM.z + 1);
        g.rotation.x += dt * 7; g.rotation.y += dt * 5;
      }
      g.position.x = Math.max(-ROOM.x + 1, Math.min(ROOM.x - 1, g.position.x));
      g.position.z = Math.min(g.position.z, ROOM.z - 1);
      if (g.position.y <= g.userData.half) {
        g.position.y = g.userData.half;
        g.userData.falling = false;
        puffs.burst(g.position.x, 0.1, g.position.z, 4, 0.7, 0.9, 0x8a7358);
        if (sfxOn()) sfx.land();
        g.userData.vz = g.userData.vx = 0;
        g.rotation.x = g.rotation.z = 0;
      }
    } else {
      if (g.userData.sucking) g.userData.sucking = false;
      else if (g.scale.x < 0.99 || g.position.y > g.userData.half + 0.08) {
        g.scale.setScalar(1);
        if (!g.userData.carriedByBot) {
          g.position.y = Math.max(g.userData.half, g.position.y - 6 * dt);
        }
      }
      if (g.userData.bitcoin && !g.userData.carriedByBot) {
        g.rotation.y += dt * 1.6;
        if (g.position.y <= g.userData.half + 0.08) {
          g.position.y = g.userData.half + 0.03 + Math.sin(nowSec * 3.5 + g.id) * 0.025;
        }
      }
      if ((g.userData.shiny || g.userData.bitcoin) && Math.random() < 0.04) {
        sparks.emit(g.position.x + rand(-0.2, 0.2), g.position.y + 0.15, g.position.z + rand(-0.2, 0.2), 0, 0.9, 0, 0.45, 0xffd24a);
      }
    }
  }

  // 1. Magnet-Handschuh
  const magnetR = stat('magnetRadius');
  if (canMove && magnetR > 0) {
    const pullSpeed = Math.max(4.5, magnetR * 2.4);
    for (const g of [...floorScrap]) {
      if (g.userData.falling || g.userData.carriedByBot) continue;
      const dx = player.x - g.position.x;
      const dz = player.z - g.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= magnetR && !areas.separated(player.x, player.z, g.position.x, g.position.z) && bucketSlots() + scrapObjWeight(g) <= stat('slots')) {
        if (dist < 0.85) {
          if (collectScrapObj(g) && sfxOn()) sfx.plop();
        } else {
          const step = Math.min(dist, pullSpeed * dt);
          g.position.x += (dx / dist) * step;
          g.position.z += (dz / dist) * step;
          g.position.y += (0.85 - g.position.y) * Math.min(1, dt * 6);
        }
      }
    }
  }

  // Hammer: Wer ein Wrack ansieht, schlägt zu statt zu saugen. Schrott davor geht vor.
  const wAim = canMove && wrecks.list.length ? wrecks.aim() : null;
  let wFree = Boolean(wAim);
  if (wFree) {
    const front = lookTarget(CONFIG.wrecks.reach);
    wFree = !front || front.kind !== 'scrap' || front.point.distanceTo(camera.position) > wAim.dist - 0.02;
  }
  wrecks.update(dt, wFree, mouseDown || keys.KeyE);
  finds.update(dt);
  const hammering = wrecks.hammer.visible;
  bucketModel.visible = !hammering && stat('vacuumPower') <= 0;
  vacuumModel.visible = !hammering && stat('vacuumPower') > 0;

  // 2. Sauger-Kanone (gedrückter Linksklick)
  const vacPow = stat('vacuumPower');
  const vacActive = canMove && vacPow > 0 && mouseDown && !hammering;
  const vacFill = vacActive ? bucketSlots() / Math.max(1, stat('slots')) : 0;
  updateVacuumAudio(vacActive, vacFill);
  const vacTargetZ = vacActive ? -0.72 + Math.sin(nowSec * 28) * 0.022 : -0.72;
  vacuumModel.position.z += (vacTargetZ - vacuumModel.position.z) * Math.min(1, dt * 16);
  const vacTargetRotX = vacActive ? 0.08 + Math.sin(nowSec * 24) * 0.026 : 0.08;
  vacuumModel.rotation.x += (vacTargetRotX - vacuumModel.rotation.x) * Math.min(1, dt * 16);
  const ringIntensity = vacActive
    ? VACUUM_RING_PRESET.activeBaseIntensity + Math.sin(nowSec * 20) * VACUUM_RING_PRESET.activePulseAmplitude
    : VACUUM_RING_PRESET.emissiveIntensity;
  vacRingMat.emissiveIntensity = ringIntensity;
  for (let ri = 0; ri < vacHeroRingMats.length; ri++) {
    vacHeroRingMats[ri].emissiveIntensity = ringIntensity;
  }
  const vacHaloScale = vacActive ? 0.52 + Math.sin(nowSec * 22) * 0.07 : 0.38;
  vacNozzleHalo.scale.set(vacHaloScale, vacHaloScale, 1);
  if (vacActive) {
    const vacRange = stat('reach') + vacPow * 3;
    camera.updateMatrixWorld();
    nozzleTip.getWorldPosition(tmpNozzle);
    camera.getWorldDirection(tmpCamDir);
    const tgVac = lookTarget(vacRange);
    if (tgVac && (tgVac.kind === 'hopper' || tgVac.kind === 'press' || tgVac.kind === 'pit' || (tgVac.kind === 'area' && areas.matchIndex(tgVac.area, state.bucket) >= 0)) && state.bucket.length > 0) {
      vacFireTimer -= dt;
      if (vacFireTimer <= 0) {
        vacFireTimer = Math.max(0.06, 0.16 / (1 + vacPow * 0.35));
        for (let shots = mastered('b8') ? 3 : 1; shots > 0 && state.bucket.length; shots--) {
          const match = tgVac.kind === 'area' ? areas.matchIndex(tgVac.area, state.bucket) : 0;
          if (match < 0) break;
          const item = tgVac.kind === 'area' ? state.bucket.splice(match, 1)[0] : state.bucket.pop();
          let onArrive = null;
          if (tgVac.kind === 'area') {
            tmpTargetPos.copy(areas.dropPos(tgVac.area));
            onArrive = () => awardAreaScrap(item, tgVac.area);
          } else if (tgVac.kind === 'pit') {
            tmpTargetPos.set(PIT.x + rand(-0.6, 0.6), -0.85, PIT.z + rand(-0.5, 0.5));
            const arrivePos = tmpTargetPos.clone();
            onArrive = () => awardPitScrap(item, arrivePos);
          } else if (tgVac.kind === 'press') {
            enqueuePress(item);
            tmpTargetPos.set(press.x, 1.0, press.z);
          } else {
            enqueueScrap(item, tgVac.shredderIndex || 0);
            const sh = shredders[tgVac.shredderIndex || 0];
            tmpTargetPos.set(sh.x, sh.h + 0.5, sh.z);
          }
          spawnShotProjectile(item, tmpNozzle, tmpTargetPos, onArrive);
        }
        updateBucketModel();
        vacuumModel.position.z = -0.66;
        addShake(0.022);
        addRecoil(0.012);
        playShredSound('schuss');
        const vx = (tmpTargetPos.x - tmpNozzle.x) * 3.5;
        const vy = (tmpTargetPos.y - tmpNozzle.y) * 3.5;
        const vz = (tmpTargetPos.z - tmpNozzle.z) * 3.5;
        for (let k = 0; k < 4; k++) {
          vacParticles.emit(tmpNozzle.x, tmpNozzle.y, tmpNozzle.z, vx + rand(-0.6, 0.6), vy + rand(-0.6, 0.6), vz + rand(-0.6, 0.6), 0.32, 0x28d7ff);
        }
      }
    } else {
      const vacCone = Math.max(0.5, stat('vacuumCone') || 1);
      const vacHalfAngle = Math.min(1.45, Math.acos(0.72) * vacCone);
      const vacMinDot = Math.cos(vacHalfAngle);
      feel.suction(tmpNozzle, tmpCamDir, vacRange, vacCone, vacFill, dt);
      if (Math.random() < 0.75) {
        const sp = 0.4 * Math.min(2.2, vacCone);
        const sx = tmpNozzle.x + tmpCamDir.x * 2.2 + rand(-sp, sp);
        const sy = tmpNozzle.y + tmpCamDir.y * 2.2 + rand(-0.3 * Math.min(2.0, vacCone), 0.3 * Math.min(2.0, vacCone));
        const sz = tmpNozzle.z + tmpCamDir.z * 2.2 + rand(-sp, sp);
        vacParticles.emit(sx, sy, sz, (tmpNozzle.x - sx) * 4, (tmpNozzle.y - sy) * 4, (tmpNozzle.z - sz) * 4, 0.25, 0x28d7ff);
      }
      const pull = (10 + vacPow * 4.5) * dt;
      for (const g of [...floorScrap]) {
        if (g.userData.falling || g.userData.carriedByBot) continue;
        tmpToObj.subVectors(g.position, camera.position);
        const camDist = tmpToObj.length();
        if (camDist > vacRange || areas.separated(player.x, player.z, g.position.x, g.position.z)) continue;
        const dot = camDist > 0.001 ? tmpCamDir.dot(tmpToObj.divideScalar(camDist)) : 1;
        if (dot > vacMinDot || camDist < 1.8) {
          if (bucketSlots() + scrapObjWeight(g) > stat('slots')) continue;
          const dirX = tmpNozzle.x - g.position.x;
          const dirY = tmpNozzle.y - g.position.y;
          const dirZ = tmpNozzle.z - g.position.z;
          const nozDist = Math.hypot(dirX, dirY, dirZ);
          if (nozDist < 0.55) {
            if (collectScrapObj(g)) {
              if (sfxOn()) sfx.plop();
              vacuumModel.position.z = -0.665; // kleiner Ruck beim Einsaugen
              addRecoil(0.006);
              vacParticles.burst(tmpNozzle.x, tmpNozzle.y, tmpNozzle.z, 8, 2.4, 0.26, 0x28d7ff);
            }
          } else {
            g.userData.sucking = true;
            if (!g.userData.suckDir) {
              g.userData.suckDir = Math.random() < 0.5 ? -1 : 1;
              g.userData.suckPhase = Math.random() * Math.PI * 2;
              g.userData.suckSpin = rand(9.0, 13.5);
            }
            const invD = 1 / (nozDist || 1);
            const ux = dirX * invD;
            const uy = dirY * invD;
            const uz = dirZ * invD;
            // Orthonormale Basis (t1, t2) senkrecht zur Saug-Achse für echten 3D-Spiralwirbel
            const useAltUp = Math.abs(uy) > 0.92;
            const rx = useAltUp ? 1 : 0, ry = useAltUp ? 0 : 1, rz = 0;
            let t1x = ry * uz - rz * uy;
            let t1y = rz * ux - rx * uz;
            let t1z = rx * uy - ry * ux;
            const t1Len = Math.hypot(t1x, t1y, t1z) || 1;
            t1x /= t1Len; t1y /= t1Len; t1z /= t1Len;
            const t2x = uy * t1z - uz * t1y;
            const t2y = uz * t1x - ux * t1z;
            const t2z = ux * t1y - uy * t1x;

            g.userData.suckPhase += dt * (g.userData.suckSpin + vacPow * 1.4) * g.userData.suckDir;
            const cs = Math.cos(g.userData.suckPhase);
            const sn = Math.sin(g.userData.suckPhase);
            const closeFactor = Math.max(0, 1 - nozDist / 3.0);
            const radialStep = Math.min(nozDist, pull * (1 + closeFactor * 0.45));
            const spiralAmp = Math.min(1.0, Math.max(0.18, nozDist / 2.3)) * (3.8 + vacPow * 0.95);
            const tanX = t1x * cs + t2x * sn;
            const tanY = t1y * cs + t2y * sn;
            const tanZ = t1z * cs + t2z * sn;

            g.position.x += ux * radialStep + tanX * spiralAmp * dt;
            g.position.y = Math.max(g.userData.half, g.position.y + uy * radialStep + tanY * spiralAmp * 0.72 * dt);
            g.position.z += uz * radialStep + tanZ * spiralAmp * dt;

            const spinBoost = 1 + closeFactor * 1.25;
            g.rotation.x += dt * 9.5 * spinBoost;
            g.rotation.y += dt * 12.0 * spinBoost * g.userData.suckDir;
            g.rotation.z += dt * 7.5 * spinBoost;

            const shrink = nozDist < 1.7 ? Math.max(0.22, (nozDist - 0.3) / 1.4) : 1;
            g.scale.setScalar(shrink);
            feel.stretch(g, ux, uy, uz, nozDist);
            if (Math.random() < 0.55) {
              vacParticles.emit(
                g.position.x, g.position.y + 0.08, g.position.z,
                ux * 7.2 + tanX * 2.4, uy * 7.2 + tanY * 1.8, uz * 7.2 + tanZ * 2.4,
                0.24, 0x28d7ff
              );
            }
          }
        }
      }
    }
  }

  // Fliegende Geschoss-Teile updaten
  for (let i = flyingProjectiles.length - 1; i >= 0; i--) {
    const p = flyingProjectiles[i];
    p.t += dt;
    const f = Math.min(1, p.t / p.dur);
    p.mesh.position.lerpVectors(p.start, p.end, f);
    p.mesh.position.y += Math.sin(f * Math.PI) * 0.45;
    p.mesh.rotation.x += dt * 18;
    p.mesh.rotation.y += dt * 15;
    if (Math.random() < 0.7) {
      vacParticles.emit(p.mesh.position.x, p.mesh.position.y, p.mesh.position.z, rand(-0.4, 0.4), rand(-0.4, 0.4), rand(-0.4, 0.4), 0.16, 0x28d7ff);
    }
    if (f >= 1) {
      if (typeof p.onArrive === 'function') p.onArrive();
      else sparks.burst(p.end.x, p.end.y, p.end.z, 5, 2.0, 0.38, 0xf5c518);
      scene.remove(p.mesh);
      flyingProjectiles.splice(i, 1);
    }
  }

  // 4b. Abgabe-Schacht: Walzen drehen, Glühen/Beacons pulsieren & Schrott automatisch einsaugen
  {
    state.pitSpinBoost = Math.max(0, (state.pitSpinBoost || 0) - dt * 1.4);
    const rollerSpeed = 1.65 + (state.pitSpinBoost || 0) * 4.2;
    if (dropoffPit.rollerL) dropoffPit.rollerL.rotation.z += dt * rollerSpeed;
    if (dropoffPit.rollerR) dropoffPit.rollerR.rotation.z -= dt * rollerSpeed;
    if (dropoffPit.glowCoreMat && dropoffPit.glowCoreMat.emissive) {
      dropoffPit.glowCoreMat.emissiveIntensity = 0.95 + Math.sin(nowSec * 3.8) * 0.2 + (state.pitSpinBoost || 0) * 0.35;
    }
    for (let bi = 0; bi < dropoffPit.beaconMats.length; bi++) {
      const bm = dropoffPit.beaconMats[bi];
      const pulse = 0.5 + 0.5 * Math.sin(nowSec * 4.6 + bm.phase);
      bm.mat.emissiveIntensity = 0.55 + pulse * 1.35;
    }
    // Automatisch jedes Schrottteil in r < PIT.suckRadius (oder bereits im Schacht) einziehen und schreddern
    for (const g of [...floorScrap]) {
      if (g.userData.carriedByBot) continue;
      const dx = g.position.x - PIT.x;
      const dz = g.position.z - PIT.z;
      const dist = Math.hypot(dx, dz);
      if (g.userData.inPit || dist < PIT.suckRadius) {
        if (!g.userData.inPit) {
          g.userData.inPit = true;
          g.userData.falling = true;
          g.userData.pitT = 0;
        }
        g.userData.pitT += dt;
        const pull = Math.min(1, dt * 8.5);
        // Zu den beiden Walzen bei (PIT.x, -0.98, PIT.z) ziehen
        g.position.x += (PIT.x - g.position.x) * pull;
        g.position.z += (PIT.z - g.position.z) * pull;
        g.position.y -= (2.8 + g.userData.pitT * 5.2) * dt;
        g.rotation.x += dt * 9;
        g.rotation.z += dt * 7;
        const shrink = Math.max(0.18, 1 - Math.max(0, -g.position.y) * 0.85);
        g.scale.setScalar(shrink);
        if (g.position.y <= -0.82 || g.userData.pitT > 0.55) {
          const item = makeBucketItem(g);
          const pos = g.position.clone();
          scene.remove(g);
          const idx = floorScrap.indexOf(g);
          if (idx !== -1) floorScrap.splice(idx, 1);
          awardPitScrap(item, pos);
        }
      }
    }
  }

  // 5. Boden-Förderband in der Halle
  const convSpeed = stat('conveyorSpeed');
  if (convSpeed > 0) {
    const len2 = hallBeltDx * hallBeltDx + hallBeltDz * hallBeltDz;
    const ux = hallBeltDx / hallBeltLen, uz = hallBeltDz / hallBeltLen;
    const moveSpd = convSpeed * 1.8;
    hallBeltTex.offset.y = (hallBeltTex.offset.y + (moveSpd / hallBeltLen) * hallBeltRepeatY * dt) % 1;
    for (const r of hallBeltRollers) r.rotation.x += (moveSpd / 0.08) * dt;
    for (const g of [...floorScrap]) {
      if (g.userData.falling || g.userData.carriedByBot) continue;
      const t = Math.max(0, Math.min(1, ((g.position.x - HALL_CONVEYOR.x0) * hallBeltDx + (g.position.z - HALL_CONVEYOR.z0) * hallBeltDz) / len2));
      const cx = HALL_CONVEYOR.x0 + t * hallBeltDx;
      const cz = HALL_CONVEYOR.z0 + t * hallBeltDz;
      const perp = Math.hypot(g.position.x - cx, g.position.z - cz);
      if (perp < 1.3) {
        g.position.x += (cx - g.position.x) * Math.min(1, dt * 4) + ux * moveSpd * dt;
        g.position.z += (cz - g.position.z) * Math.min(1, dt * 4) + uz * moveSpd * dt;
        g.position.y = Math.max(g.userData.half, 0.14 + g.userData.half);
        if (t >= 0.96) {
          enqueueScrap(makeBucketItem(g), 0);
          scene.remove(g);
          const idx = floorScrap.indexOf(g);
          if (idx !== -1) floorScrap.splice(idx, 1);
          sparks.burst(shredders[0].x - 1.1, shredders[0].h + 0.5, shredders[0].z, 4, 1.8, 0.45, 0xf5c518);
          blip(260, 0.05, 0.05);
        }
      }
    }
  }

  // 6. Sammel-Bots
  const activeBots = Math.max(0, Math.round(stat('botCount') || 0));
  const botSpeed = 3.6 * Math.max(0.25, stat('botSpeed') || 1);
  for (let i = 0; i < activeBots && i < bots.length; i++) {
    const bot = bots[i];
    if (!bot.mesh.visible) continue;
    if (canMove) {
      if (bot.mode === 'toShredder' && bot.carrying) {
        const useSecond = stat('shredderCount') >= 2 && (state.queue2.length + (state.current2 ? 1 : 0)) < (state.queue.length + (state.current ? 1 : 0));
        const targetIdx = useSecond ? 1 : 0;
        const sh = shredders[targetIdx];
        const tx = sh.x - 1.9, tz = sh.z;
        const dx = tx - bot.x, dz = tz - bot.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.85) {
          enqueueScrap(bot.carrying, targetIdx);
          if (bot.carriedMesh) { bot.mesh.remove(bot.carriedMesh); bot.carriedMesh = null; }
          bot.carrying = null;
          bot.mode = 'idle';
          bot.ledMat.emissive.setHex(0x22ff66);
          sparks.burst(sh.x, sh.h + 0.5, sh.z, 5, 1.8, 0.45, 0x5fd16a);
          blip(300, 0.06, 0.06);
        } else {
          const step = Math.min(dist, botSpeed * dt);
          bot.x += (dx / dist) * step;
          bot.z += (dz / dist) * step;
          bot.mesh.rotation.y = Math.atan2(dx, dz);
        }
      } else {
        if (!bot.targetObj || !floorScrap.includes(bot.targetObj) || bot.targetObj.userData.falling || bot.targetObj.userData.carriedByBot || areas.inAnnex(bot.targetObj)) {
          bot.targetObj = null;
          let best = null, bestD = Infinity;
          for (const g of floorScrap) {
            if (g.userData.falling || g.userData.carriedByBot || areas.inAnnex(g)) continue;
            const targetedByOther = bots.some((other, oi) => oi !== i && oi < activeBots && other.targetObj === g);
            const d = Math.hypot(g.position.x - bot.x, g.position.z - bot.z) + (targetedByOther ? 20 : 0);
            if (d < bestD) { bestD = d; best = g; }
          }
          bot.targetObj = best;
          bot.mode = best ? 'toScrap' : 'idle';
        }
        if (bot.targetObj) {
          bot.ledMat.emissive.setHex(0x28d7ff);
          const dx = bot.targetObj.position.x - bot.x;
          const dz = bot.targetObj.position.z - bot.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.75) {
            const g = bot.targetObj;
            bot.carrying = makeBucketItem(g);
            const idx = floorScrap.indexOf(g);
            if (idx !== -1) floorScrap.splice(idx, 1);
            scene.remove(g);
            g.userData.carriedByBot = true;
            g.position.set(0, bot.heroModel ? 0.66 : 0.54, 0);
            g.rotation.set(0, 0, 0);
            bot.mesh.add(g);
            bot.carriedMesh = g;
            bot.targetObj = null;
            bot.mode = 'toShredder';
            bot.ledMat.emissive.setHex(0xffb02e);
          } else {
            const step = Math.min(dist, botSpeed * dt);
            bot.x += (dx / dist) * step;
            bot.z += (dz / dist) * step;
            bot.mesh.rotation.y = Math.atan2(dx, dz);
          }
        } else {
          bot.ledMat.emissive.setHex(0x22ff66);
          const dx = bot.homeX - bot.x, dz = bot.homeZ - bot.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.2) {
            const step = Math.min(dist, botSpeed * 0.7 * dt);
            bot.x += (dx / dist) * step;
            bot.z += (dz / dist) * step;
            bot.mesh.rotation.y = Math.atan2(dx, dz);
          }
        }
      }
    }
    bot.mesh.position.set(bot.x, 0, bot.z);
  }

  // 6b. Überkopf-Kran mit Greifarm (g11 / g12 / g13 / g17)
  const craneLevel = Math.max(0, stat('craneLevel') || 0);
  if (craneRails.root.visible && craneLevel > 0 && canMove) {
    const craneSpeedStat = Math.max(0.25, stat('craneSpeed') || 1);
    const craneCap = Math.max(1, Math.round(stat('craneCap') || 3));
    const levelBoost = 1 + Math.max(0, craneLevel - 1) * 0.35;
    const horizSpeed = 5.4 * craneSpeedStat * levelBoost;
    const hoistSpeed = 6.2 * craneSpeedStat * levelBoost;
    const bData = craneRails.bridge.userData || {};
    const maxX = Math.max(1, (Number.isFinite(bData.railX) ? bData.railX : ROOM.x - 1.2) - 1.2);
    const minZ = Number.isFinite(bData.minZ) ? bData.minZ : -(ROOM.z - 2.6);
    const maxZ = Number.isFinite(bData.maxZ) ? bData.maxZ : (ROOM.z - 2.6);
    const clampX = (v) => Math.max(-maxX, Math.min(maxX, Number.isFinite(v) ? v : 0));
    const clampZ = (v) => Math.max(minZ, Math.min(maxZ, Number.isFinite(v) ? v : -6));

    const moveCraneToward = (tx, tz, spd) => {
      const dx = clampX(tx) - crane.x;
      const dz = clampZ(tz) - crane.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= 0.001) return 0;
      const step = Math.min(dist, spd * dt);
      crane.x += (dx / dist) * step;
      crane.z += (dz / dist) * step;
      return dist - step;
    };

    const pickCraneDrop = () => {
      const candidates = [{
        kind: 'shredder',
        index: 0,
        x: shredders[0].x,
        z: shredders[0].z,
        load: state.queue.length + (state.current ? 1 : 0),
      }];
      if (shredders[1].root.visible) {
        candidates.push({
          kind: 'shredder',
          index: 1,
          x: shredders[1].x,
          z: shredders[1].z,
          load: state.queue2.length + (state.current2 ? 1 : 0),
        });
      }
      if (press.root.visible) {
        candidates.push({
          kind: 'press',
          index: 0,
          x: press.x,
          z: press.z,
          load: state.pressQueue.length + (state.pressCurrent ? 1 : 0) + 0.5,
        });
      }
      candidates.sort((a, b) => a.load - b.load);
      return candidates[0];
    };

    if (crane.mode === 'idle') {
      crane.clawY += (CRANE_REST_CLAW_Y - crane.clawY) * Math.min(1, dt * 6);
      if (!crane.targetObj || !floorScrap.includes(crane.targetObj) || crane.targetObj.userData.falling || crane.targetObj.userData.carriedByBot || areas.inAnnex(crane.targetObj)) {
        crane.targetObj = null;
        let best = null, bestScore = Infinity;
        for (const g of floorScrap) {
          if (g.userData.falling || g.userData.carriedByBot || areas.inAnnex(g)) continue;
          const d = Math.hypot(g.position.x - crane.x, g.position.z - crane.z);
          const score = d + (g.position.z < -4 ? -6 : 0);
          if (score < bestScore) { bestScore = score; best = g; }
        }
        crane.targetObj = best;
      }
      if (crane.targetObj) {
        crane.targetX = clampX(crane.targetObj.position.x);
        crane.targetZ = clampZ(crane.targetObj.position.z);
        const rem = moveCraneToward(crane.targetX, crane.targetZ, horizSpeed);
        if (rem < 0.25) {
          crane.mode = 'lowering';
        }
      } else {
        moveCraneToward(0, -6, horizSpeed * 0.65);
      }
    } else if (crane.mode === 'lowering') {
      crane.clawY = Math.max(CRANE_GRAB_CLAW_Y, crane.clawY - hoistSpeed * dt);
      if (crane.clawY <= CRANE_GRAB_CLAW_Y + 0.02) {
        crane.clawY = CRANE_GRAB_CLAW_Y;
        crane.mode = 'grabbing';
        crane.grabbed = false;
        crane.timer = 0.28 / (craneSpeedStat * levelBoost);
      }
    } else if (crane.mode === 'grabbing') {
      if (!crane.grabbed) {
        crane.grabbed = true;
        const nearby = floorScrap
          .filter((g) => !g.userData.falling && !g.userData.carriedByBot)
          .map((g) => ({ g, d: Math.hypot(g.position.x - crane.x, g.position.z - crane.z) }))
          .filter((e) => e.d <= 2.9 || e.g === crane.targetObj)
          .sort((a, b) => (a.g === crane.targetObj ? -1 : b.g === crane.targetObj ? 1 : a.d - b.d));

        const picked = nearby.slice(0, craneCap);
        for (let pi = 0; pi < picked.length; pi++) {
          const g = picked[pi].g;
          crane.carrying.push(makeBucketItem(g));
          const idx = floorScrap.indexOf(g);
          if (idx !== -1) floorScrap.splice(idx, 1);
          scene.remove(g);
          g.userData.carriedByBot = true;
          if (!crane.carriedMesh && crane.claw) {
            g.position.set(0, -0.70, 0);
            g.rotation.set(0, 0, 0);
            g.scale.setScalar(1.25);
            crane.claw.add(g);
            crane.carriedMesh = g;
          }
        }
        crane.targetObj = null;
        if (picked.length > 0) {
          sparks.burst(crane.x, 0.75, crane.z, 7, 2.0, 0.45, 0xffd24a);
          blip(280, 0.08, 0.07);
        }
      }
      crane.timer -= dt;
      if (crane.timer <= 0) {
        crane.mode = 'lifting';
      }
    } else if (crane.mode === 'lifting') {
      crane.clawY = Math.min(CRANE_REST_CLAW_Y, crane.clawY + hoistSpeed * dt);
      if (crane.clawY >= CRANE_REST_CLAW_Y - 0.02) {
        crane.clawY = CRANE_REST_CLAW_Y;
        if (crane.carrying.length > 0) {
          crane.dropTarget = pickCraneDrop();
          crane.targetX = clampX(crane.dropTarget.x);
          crane.targetZ = clampZ(crane.dropTarget.z);
          crane.mode = 'carrying';
        } else {
          crane.dropTarget = null;
          crane.mode = 'idle';
        }
      }
    } else if (crane.mode === 'carrying') {
      const rem = moveCraneToward(crane.targetX, crane.targetZ, horizSpeed);
      if (rem < 0.25) {
        crane.mode = 'dropping';
        crane.dropped = false;
        crane.timer = 0.28 / (craneSpeedStat * levelBoost);
      }
    } else if (crane.mode === 'dropping') {
      crane.clawY += (CRANE_DROP_CLAW_Y - crane.clawY) * Math.min(1, dt * 7);
      if (!crane.dropped && crane.timer <= 0.14) {
        crane.dropped = true;
        const dtTarget = crane.dropTarget || { kind: 'shredder', index: 0, x: shredders[0].x, z: shredders[0].z };
        for (const item of crane.carrying) {
          if (dtTarget.kind === 'press' && press.root.visible) enqueuePress(item);
          else enqueueScrap(item, dtTarget.index || 0);
        }
        if (crane.carriedMesh && crane.claw) crane.claw.remove(crane.carriedMesh);
        crane.carriedMesh = null;
        crane.carrying.length = 0;
        sparks.burst(dtTarget.x, dtTarget.kind === 'press' ? 1.8 : 2.1, dtTarget.z, 10, 2.6, 0.52, dtTarget.kind === 'press' ? 0x66b8ff : 0x5fd16a);
        playShredSound();
        blip(340, 0.08, 0.07);
      }
      crane.timer -= dt;
      if (crane.timer <= 0) {
        crane.dropTarget = null;
        crane.mode = 'lifting';
      }
    }

    if (crane.carriedMesh) crane.carriedMesh.rotation.y += dt * 1.4;
    crane.trolley.position.x = crane.x;
    craneRails.bridge.position.z = crane.z;
    updateCraneCable();
  }

  // Kombo-Timer
  if (state.comboTimer > 0) {
    state.comboTimer -= dt;
    if (state.comboTimer <= 0) {
      state.combo = mastered('y3') ? Math.max(0, state.combo - 1) : 0;
      state.comboTimer = state.combo > 0 ? 1.2 : 0;
    }
  }

  // Schmelzofen: Feuerlicht, Hitzefunken & Barren-Veredelung
  if (furnace.root.visible) {
    furnace.fireLight.intensity = 9 + Math.sin(nowSec * 9) * 2.5 + Math.cos(nowSec * 17) * 1.5;
    furnace.fireMat.emissiveIntensity = 1.7 + Math.sin(nowSec * 8) * 0.4;
    const fPulse = 1 + Math.sin(nowSec * 9) * 0.08;
    furnace.mouthHalo.scale.set(2.3 * fPulse, 2.3 * fPulse, 1);
    furnace.hoodHalo.scale.set(1.75 * fPulse, 1.75 * fPulse, 1);
    if (Math.random() < 0.35) {
      sparks.emit(furnace.x - 1.05 + rand(-0.2, 0.2), rand(0.7, 1.3), furnace.z + rand(-0.4, 0.4), rand(-0.8, 0.2), rand(1.2, 2.6), rand(-0.4, 0.4), 0.55, 0xff7a1a);
    }
    if (Math.random() < 0.25) {
      const chY = furnace.heroModel ? 5.95 : 8.9;
      const chZ = furnace.z + (furnace.heroModel ? 0 : -0.35);
      sparks.emit(furnace.x + 0.20 + rand(-0.15, 0.15), chY, chZ + rand(-0.15, 0.15), rand(-0.25, 0.25), rand(0.8, 1.6), rand(-0.25, 0.25), 0.65, 0xff9d2e);
    }
  }

  // CC0 Industrie-Roboterarme: ruhige Schwenkbewegung für lebendige Halle
  if (cc0Props.robotArms.length) {
    const tArm = performance.now() * 0.00055;
    for (const arm of cc0Props.robotArms) {
      arm.rotation.y = (arm.userData.baseYaw || 0) + Math.sin(tArm + (arm.userData.phase || 0)) * 0.24;
    }
  }

  // Hydraulik-Schrottpresse: Stampfrhythmus, Funken & Verdichtung
  if (press.root.visible) {
    // Naheliegenden Schrott im Umkreis von 2,5 m automatisch einziehen
    if (canMove && state.pressQueue.length < 4) {
      for (const g of [...floorScrap]) {
        if (g.userData.falling || g.userData.carriedByBot) continue;
        const d = Math.hypot(g.position.x - press.x, g.position.z - press.z);
        if (d < 2.5) {
          enqueuePress(makeBucketItem(g));
          scene.remove(g);
          const idx = floorScrap.indexOf(g);
          if (idx !== -1) floorScrap.splice(idx, 1);
          sparks.burst(press.x, 0.85, press.z, 5, 1.6, 0.4, 0x3aa0ff);
        }
      }
    }
    const pressPower = Math.max(0.25, stat('pressPower') || 1);
    const pressDur = Math.max(0.45, (effectiveSecondsPerPiece() * 1.15) / pressPower);
    const prevPhase = state.pressPhase;
    state.pressPhase = (state.pressPhase + dt / pressDur) % 1;
    if (state.pressPhase < prevPhase) state.pressImpacted = false;
    if (!state.pressCurrent && state.pressQueue.length > 0 && state.pressPhase < 0.35) {
      state.pressCurrent = state.pressQueue.shift();
    }
    // Vertikale Bewegung: 0..0.55 hochziehen, 0.55..0.72 stampfen, 0.72..1.0 halten & lösen
    let ramY = 1.95;
    if (state.pressPhase < 0.55) {
      ramY = 0.84 + Math.sin((state.pressPhase / 0.55) * (Math.PI / 2)) * 1.18;
    } else if (state.pressPhase < 0.72) {
      const k = (state.pressPhase - 0.55) / 0.17;
      ramY = 2.02 - k * k * 1.18;
    } else {
      const k = (state.pressPhase - 0.72) / 0.28;
      ramY = 0.84 + k * 0.12;
    }
    press.ramGroup.position.y = ramY;
    if (press.heroHead) press.heroHead.position.y = ramY + 0.22;
    const squash = Math.max(0.38, Math.min(1, (ramY - 0.62) / 0.52));
    press.baleMesh.scale.y = squash;
    press.baleMesh.position.y = (press.heroModel ? 0.77 : 0.56) + 0.24 * squash;
    press.statusLight.material.emissive.setHex(state.pressCurrent || state.pressQueue.length ? 0xff9a00 : 0x22ff66);

    if (state.pressPhase >= 0.72 && !state.pressImpacted) {
      state.pressImpacted = true;
      sparks.burst(press.x, 0.76, press.z, 12, 2.8, 0.52, 0xffc83a);
      puffs.burst(press.x, 0.66, press.z, 4, 1.0, 0.65, 0x9aa0a8);
      const pDist = Math.hypot(player.x - press.x, player.z - press.z);
      playPressImpactSound(pDist);
      if (pDist < 10) addShake(0.045 * (1 - pDist / 10));
      if (state.pressCurrent) {
        const item = state.pressCurrent;
        state.pressCurrent = null;
        const pressMult = 1.25 + Math.max(0, stat('pressBonus') || 0);
        let payout = Math.round(itemBaseValue(item) * (stat('valueMult') || 1) * pressMult);
        const comboBonus = stat('comboBonus') || 0;
        if (comboBonus > 0 && state.combo > 0 && state.comboTimer > 0) {
          payout = Math.round(payout * (1 + state.combo * comboBonus));
          state.comboTimer = 5.0;
        }
        state.money += payout;
        addEarned(payout);
        life.payout();
        countScrap(item);
        goals.event('scrap', { item, via: 'press' });
        const isBtc = !!(item && item.bitcoin);
        feel.money(new THREE.Vector3(press.x, 1.45, press.z), payout, isBtc ? 'bitcoin' : 'press');
        playPayoutSound(isBtc ? 'bitcoin' : 'normal');
        if (isBtc) addShake(0.12);
      }
    }
  }

  // 7. Schredder (1 oder 2 parallel) + Crit + Ausgabeband
  const activeShredders = stat('shredderCount') >= 2 ? 2 : 1;
  const pieceTime = effectiveSecondsPerPiece();
  for (let si = 0; si < activeShredders; si++) {
    const sh = shredders[si];
    const slot = shredderSlots[si];
    sh.beltTex.offset.y = (sh.beltTex.offset.y + (1.6 / sh.beltDrawLen) * sh.beltRepeatY * dt) % 1;
    const hPulse = state[slot.cKey] ? 4.1 + Math.sin(nowSec * 14 + si) * 0.22 : 3.7;
    sh.hopperHalo.scale.set(hPulse, hPulse, 1);
    const ownQ = state[slot.qKey];
    const otherQ = si === 0 ? state.queue2 : state.queue;
    if (!state[slot.cKey]) {
      if (ownQ.length) {
        state[slot.cKey] = ownQ.shift();
        state[slot.bKey] = pieceTime / cutFx(state[slot.cKey]).speed;
        playShredSound(state[slot.cKey]);
      } else if (activeShredders >= 2 && otherQ.length) {
        state[slot.cKey] = otherQ.shift();
        state[slot.bKey] = pieceTime / cutFx(state[slot.cKey]).speed;
        playShredSound(state[slot.cKey]);
      }
    }
    if (state[slot.cKey]) {
      state[slot.bKey] -= dt;
      sh.machineGroup.position.x = sh.x + Math.sin(performance.now() * 0.05 + si * 2) * 0.015 * cutFx(state[slot.cKey]).shake;
      sh.statusLight.material.emissive.setHex(0xff3300);
      sh.machineGlow.intensity = 14 + Math.sin(performance.now() * 0.03 + si) * 4;
      feel.grind(sh, state[slot.cKey], materialOf(state[slot.cKey]), dt);
      sh.rollers[0].rotation.x += dt * 6; sh.rollers[1].rotation.x -= dt * 6;
      if (state[slot.bKey] <= 0) {
        const item = state[slot.cKey];
        let val = Math.round(itemBaseValue(item) * stat('valueMult') * bladeValueMult() * cutFx(item).value);
        wearBlade(item);
        const tenth = tenthMult();
        val *= tenth;
        let isCrit = tenth > 1;
        if (stat('critChance') > 0 && Math.random() < stat('critChance')) {
          val *= 2;
          isCrit = true;
        }
        if (state.combo > 0 && stat('comboBonus') > 0) state.comboTimer = Math.max(state.comboTimer, 5.0);
        countScrap(item);
        goals.event('scrap', { item, via: 'shred' });
        const g = makeProduct(itemProduct(item), { crit: isCrit, shiny: !!(item && item.shiny), bitcoin: !!(item && item.bitcoin) });
        g.position.set(sh.x, 0.62, sh.beltZ0 + 0.5);
        g.userData.value = val;
        g.userData.crit = isCrit;
        g.userData.shiny = !!(item && item.shiny);
        g.userData.bitcoin = !!(item && item.bitcoin);
        scene.add(g);
        state[slot.beltKey].push(g);
        state[slot.cKey] = null;
        playShredSound(item, 0.7);
        const shDist = Math.hypot(player.x - sh.x, player.z - sh.z);
        if (shDist < 9) addShake(0.018 * (1 - shDist / 9));
        if (isCrit) {
          sparks.burst(sh.x, sh.h + 0.7, sh.z, 14, 3.0, 0.7, 0xffd24a);
          playPayoutSound('crit');
          addShake(0.07);
        }
      }
    } else {
      sh.machineGroup.position.x = sh.x;
      sh.machineGlow.intensity = 0;
      sh.statusLight.material.emissive.setHex(ownQ.length ? 0xff3300 : 0x113300);
    }

    for (const g of [...state[slot.beltKey]]) {
      g.position.z += 1.6 * dt;
      // Schmelzofen veredelt vorbeilaufende Produkte auf Ausgabeband 1
      if (si === 0 && furnace.root.visible && !g.userData.smelted && g.position.z >= 1.6 && g.position.z <= 2.8) {
        g.userData.smelted = true;
        const furnaceMult = 1 + Math.max(0, stat('furnaceBonus') || 0);
        if (furnaceMult > 1) {
          g.userData.value = Math.round((g.userData.value || 0) * furnaceMult);
        }
        const smMat = smeltedMats[g.userData.kind || 'stahl'];
        if (smMat) g.traverse((ch) => { if (ch.isMesh) ch.material = smMat; });
        g.scale.multiplyScalar(1.08);
        sparks.burst(g.position.x, 0.85, g.position.z, 9, 2.3, 0.55, 0xff6a00);
        blip(460, 0.06, 0.045);
      }
      if (g.position.z >= sh.beltZ1 - 0.2) {
        let payout = g.userData.value || 0;
        const comboBonus = stat('comboBonus') || 0;
        if (comboBonus > 0 && state.combo > 0 && state.comboTimer > 0) {
          payout = Math.round(payout * (1 + state.combo * comboBonus));
          state.comboTimer = 5.0;
        }
        const evId = state.event?.id;
        const evBoost = Math.max(1, stat('eventBoost') || 1);
        if (evId === 'fieber') {
          payout = Math.round(payout * (1 + 0.15 * evBoost));
        }
        state.money += payout;
        addEarned(payout);
        life.payout();
        feel.money(g.position, payout, g.userData.bitcoin ? 'bitcoin' : g.userData.crit ? 'crit' : 'normal');
        if (g.userData.bitcoin) {
          playPayoutSound('bitcoin');
          addShake(0.12);
        } else if (g.userData.crit) {
          playPayoutSound('crit');
        } else {
          playPayoutSound('normal');
        }
        sparks.burst(g.position.x, 0.9, g.position.z, 10, 2.2, 0.7, 0xffd24a);
        scene.remove(g);
        state[slot.beltKey].splice(state[slot.beltKey].indexOf(g), 1);
      }
    }
  }

  shaft.material.opacity = state.gateOpen;
  look.update(dt, state, progress.stats);
  life.update(dt, { player, announceLeft: state.announceLeft, gateOpen: state.gateOpen });
  areas.update(dt, player);
  titan.update(dt, null);
  vacParticles.update(dt);
  feel.update(dt);
  sparks.update(dt); puffs.update(dt); updateDust(dt);

  // Aufzug: Türen, Lampe, Einsteigen, Fahrt
  state.elevDoor += ((state.elevOpen ? 1 : 0) - state.elevDoor) * Math.min(1, dt * 4);
  for (const d of elevDoors) d.position.z = d.userData.sz * (EL.w / 4 + state.elevDoor * EL.w / 2);
  elevLamp.material.emissive.setHex(state.elevOpen ? 0x22ff66 : 0x331100);
  if (state.phase === 'evening' && player.x < -ROOM.x - 0.3 && Math.abs(player.z) < EL.w / 2) {
    state.phase = 'riding'; state.elevOpen = false; state.rideT = 2.2;
    updateVacuumAudio(false);
    $('fade').style.opacity = 1;
    blip(110, 1.2, 0.2);
  }
  if (state.phase === 'riding') {
    state.rideT -= dt;
    if (state.rideT <= 0) openTree();
  }

  syncScrapInstances();
  updateMilestoneHud();

  // HUD
  feel.showMoney(state.money, dt);
  if (stat('comboBonus') > 0 && state.combo > 0 && state.comboTimer > 0) {
    $('combo').hidden = false;
    $('combo').textContent = 'KOMBO x' + state.combo + ' (+' + Math.round(state.combo * stat('comboBonus') * 100) + '%)';
  } else {
    $('combo').hidden = true;
  }
  $('ev-desc').hidden = state.dayClock > 12; // Erklärung nur am Tagesanfang
  const arrived = state.nextDelivery - (state.announceLeft > 0 ? 1 : 0);
  $('clock').textContent = state.phase === 'day' ? `📦 ${arrived}/${state.deliveryTimes.length}` : '🛗 AUFZUG';
  $('day-num').textContent = 'TAG ' + state.day;
  const slots = bucketSlots();
  $('bcount').textContent = slots + '/' + stat('slots');
  $('barfill').style.width = (slots / Math.max(1, stat('slots'))) * 100 + '%';
  const hasVac = stat('vacuumPower') > 0;
  const pressPct = Math.round((0.25 + Math.max(0, stat('pressBonus') || 0)) * 100);
  const nearPit = Math.hypot(player.x - PIT.x, player.z - PIT.z) < 3.6;
  const tg = lookTarget(hasVac ? stat('reach') + stat('vacuumPower') * 3 : stat('reach'));
  $('hint').textContent = !tg
    ? (nearPit && state.bucket.length
      ? '[E / LMB] In Schacht werfen'
      : areas.gateHint(player) || (state.phase === 'evening' ? 'Aufzug links: fahr zum Skilltree'
        : canCallDelivery() && state.bucket.length === 0 && !wrecks.list.length && !floorScrap.some(areas.isHallScrap) ? '[R] Nächste Lieferung sofort rufen' : ''))
    : tg.kind === 'scrap'
      ? (hasVac ? 'Linksklick halten: Schrott einsaugen' : 'Klick: Schrott aufnehmen')
      : tg.kind === 'pit'
        ? (state.bucket.length
          ? '[E / LMB] In Schacht werfen'
          : 'Abgabe-Schacht – erst Schrott sammeln')
        : tg.kind === 'area'
          ? areas.hintFor(tg.area, state.bucket, hasVac)
        : tg.kind === 'press'
          ? (state.bucket.length
            ? (hasVac ? `Linksklick halten: in Presse schießen (+${pressPct}%)` : 'Klick: Eimer in Hydraulik-Presse kippen')
            : 'Hydraulik-Presse – erst Schrott sammeln')
          : state.bucket.length
            ? (hasVac ? 'Linksklick halten: Schrott einschießen' : 'Klick: Eimer in den Schredder kippen')
            : 'Schredder – erst Schrott sammeln';
  if (tg && tg.kind !== 'scrap' && tg.kind !== 'press') {
    $('hint').textContent += ` · Messer ${Math.round(bladeLevel() * 100)} %`;
  }
  if (wrecks.target) {
    const w = wrecks.target.w;
    $('hint').textContent = `Klick: ${w.def.name} zerlegen, auf den Ring zielen · ${Math.round((w.hp / w.max) * 100)} %`;
  }
  cutUi.update(player, $('hint'));
}

// ---------- Skilltree und nächster Tag ----------
let autoNext = 0;
function settlePending() {
  // Alles, was noch in den Schreddern, der Presse oder auf den Bändern ist, wird sofort ausgezahlt (nichts geht verloren).
  const valMult = stat('valueMult') || 1;
  const pressMult = 1.25 + Math.max(0, stat('pressBonus') || 0);
  const v = (item) => Math.round(itemBaseValue(item) * valMult);
  const vb = (item) => Math.round(v(item) * bladeValueMult() * cutFx(item).value); // Schredder-Teile: Messer-Zustand zählt
  let sum = 0;
  for (const item of [...state.queue, ...state.queue2, state.current, state.current2, ...state.pressQueue, state.pressCurrent, ...crane.carrying]) {
    if (item) recordScrap(item);
    if (item) goals.event('scrap', { item, via: item === state.pressCurrent || state.pressQueue.includes(item) ? 'press' : 'shred' });
  }
  for (const item of state.queue) sum += vb(item);
  for (const item of state.queue2) sum += vb(item);
  if (state.current) sum += vb(state.current);
  if (state.current2) sum += vb(state.current2);
  for (const item of state.pressQueue) sum += Math.round(v(item) * pressMult);
  if (state.pressCurrent) sum += Math.round(v(state.pressCurrent) * pressMult);
  for (const item of crane.carrying) sum += v(item);
  for (const g of state.belt) sum += g.userData.value || 0;
  for (const g of state.belt2) sum += g.userData.value || 0;
  state.money += sum;
  addEarned(sum);
  return sum;
}
function openTree() {
  if (state.phase !== 'riding') return;
  state.phase = 'tree';
  mouseDown = false;
  updateVacuumAudio(false);
  finds.flush();
  settlePending();
  goals.event('day-end');
  const rate = stat('interestRate');
  if (rate > 0) {
    const interest = Math.round(state.money * rate);
    state.money += interest;
    addEarned(interest);
  }
  const dayDone = progress.day;
  progress.day += 1;               // Tag zählt sofort als geschafft, damit ein Neuladen im Baum keine Punkte doppelt gibt
  progress.money = state.money;
  const earned = state.money - state.dayStartMoney;
  const gained = CONFIG.tree.pointsPerDay + Math.floor(Math.pow(Math.max(0, earned) / CONFIG.tree.moneyPerPoint, CONFIG.tree.pointExponent ?? 1));
  progress.points += gained;
  recordDay(earned, state.clearSec);
  announceAchievements(checkAchievements());
  safeSave();
  document.exitPointerLock?.();
  $('fade').style.opacity = 0;
  treeInfo = { earned, gained, dayDone };
  showTree(treeInfo, treeHandlers);
  offerPatent();
}

let treeInfo = { earned: 0, gained: 0, dayDone: 1 };
const treeHandlers = {
  onNext: chooseNext,
  onBought() {          // Nichts mehr kaufbar = fertig gelevelt: weiter zur nächsten Lieferung
    state.money = progress.money; // Maschinen kosten Geld
    updateMilestoneHud(true);
    clearTimeout(autoNext);
    if (!anyBuyable() && !sharpenCost() && !(titanNext()?.price <= progress.money)) autoNext = setTimeout(() => state.phase === 'tree' && chooseNext(), 1500);
  },
  onSharpen() {
    state.money = progress.money;
    clearTimeout(autoNext);
    updateMilestoneHud(true);
  },
  onTitan() {
    clearTimeout(autoNext);
    if (!buyTitan()) return;
    state.money = progress.money;
    hideTree();
    state.phase = 'finale';
    document.body.classList.add('cine');
    titan.play(progress.titan);
    announceAchievements(checkAchievements());
  },
  onPrestige() {
    clearTimeout(autoNext);
    state.money = progress.money;
    state.day = progress.day;
    state.dayStartMoney = state.money;
    state.bucket.length = 0;
    state.pressQueue.length = 0;
    state.pressCurrent = null;
    state.pitCount = 0;
    state.pitEarned = 0;
    state.pitSpinBoost = 0;
    updatePitDisplay(0, 0, true);
    wrecks.clear();
    resetCrane();
    syncFactoryUpgrades();
    syncTierTheme();
    announceAchievements(checkAchievements());
    safeSave();
    treeInfo = { earned: 0, gained: 0, dayDone: 1 };
    offerPatent();
  },
};

/** Patent wählen: eins pro Werk-Ausbau, auch nachträglich für alte Spielstände. */
function offerPatent() {
  if (patentsOpen() < 1) return;
  const rng = seeded('patent', progress.patents.length, progress.tier);
  const pool = PATENTS.filter((p) => !hasPatent(p.id));
  while (pool.length > 3) pool.splice(Math.floor(rng() * pool.length), 1);
  openChoice({
    title: 'Such dir ein Patent aus',
    sub: 'Gilt sofort und bleibt auch nach jedem Werk-Ausbau.',
    cards: pool.map((p) => ({ ...p, color: '#ffd24a' })),
    onPick(i) {
      choosePatent(pool[i].id);
      state.money = progress.money;
      state.dayStartMoney = state.money;
      syncFactoryUpgrades();
      playPayoutSound('crit');
      refreshTree();
      offerPatent();
    },
  });
}

/** Vor dem nächsten Tag: Welche Lieferung soll kommen? */
function chooseNext() {
  if (state.phase !== 'tree' || choiceOpen()) return;
  clearTimeout(autoNext);
  const offers = todaysOffers();
  if (!offers.length) { nextDay(); return; }
  openChoice({
    title: `Tag ${progress.day}: Welche Lieferung nimmst du an?`,
    cards: offers.map(resolveEvent),
    onPick: (i) => nextDay(offers[i]),
  });
}

// Kamerafahrt zum Riesenroboter nach dem Kauf eines Bauteils
function tickFinale(dt) {
  updateVacuumAudio(false);
  bucketModel.visible = vacuumModel.visible = wrecks.hammer.visible = false;
  const over = titan.update(dt, camera);
  life.update(dt, { player, announceLeft: 0, gateOpen: 0 });
  sparks.update(dt); puffs.update(dt); vacParticles.update(dt); feel.update(dt);
  if (!over) return;
  document.body.classList.remove('cine');
  state.phase = 'tree';
  showTree(treeInfo, treeHandlers);
  if (progress.titan >= CONFIG.titan.stages.length) showFinale();
}
function showFinale() {
  const st = progress.stats;
  openChoice({
    title: '🤖 Er lebt! Dein Riesenroboter ist fertig.',
    sub: `${st.days.toLocaleString('de-DE')} Tage · ${st.scrap.toLocaleString('de-DE')} Teile · ${st.wrecks.toLocaleString('de-DE')} Wracks · ${progress.finds.length}/${FINDS.length} Fundstücke · $${Math.floor(progress.totalEarned).toLocaleString('de-DE')} verdient`,
    cards: [{ icon: '🏭', name: 'Weiterspielen', desc: 'Der Roboter bleibt und bringt dauerhaft +60 % Geld.', color: '#5fd16a' }],
    onPick() { playPayoutSound('bitcoin'); },
  });
}
function nextDay(pick = null) {
  if (state.phase !== 'tree') return;
  clearTimeout(autoNext);
  hideTree();
  for (const g of [...floorScrap, ...state.belt, ...state.belt2]) scene.remove(g);
  for (const p of flyingProjectiles) scene.remove(p.mesh);
  flyingProjectiles.length = 0;
  floorScrap.length = 0;
  state.belt.length = 0; state.queue.length = 0; state.current = null; state.busy = 0;
  state.belt2.length = 0; state.queue2.length = 0; state.current2 = null; state.busy2 = 0;
  state.pressQueue.length = 0; state.pressCurrent = null; state.pressPhase = 0; state.pressImpacted = false;
  state.pitCount = 0; state.pitEarned = 0; state.pitSpinBoost = 0;
  updatePitDisplay(0, 0, true);
  state.bucket.length = 0;
  state.combo = 0; state.comboTimer = 0;
  for (const bot of bots) {
    if (bot.carriedMesh) { bot.mesh.remove(bot.carriedMesh); bot.carriedMesh = null; }
    bot.carrying = null; bot.targetObj = null; bot.mode = 'idle';
    bot.x = bot.homeX; bot.z = bot.homeZ;
    bot.mesh.position.set(bot.x, 0, bot.z);
    bot.ledMat.emissive.setHex(0x22ff66);
  }
  resetCrane();
  syncScrapInstances();
  syncFactoryUpgrades();
  syncTierTheme();
  state.day = progress.day;
  Object.assign(player, { x: 0, z: 10, yaw: 0, pitch: 0 });
  Object.assign(state, { gateTimer: 0, announceLeft: 0, elevOpen: false, elevDoor: 0, phase: 'day', dayStartMoney: state.money });
  siren.intensity = 0;
  updateBucketModel();
  startDay(pick);
  safeSave();
  if (state.event) {
    banner(`Tag ${state.day} – ${state.event.icon} ${state.event.name}: ${state.event.desc}`, 4.5);
  } else {
    banner('Tag ' + state.day + ' beginnt', 3);
  }
  const news = areas.takeNews();
  if (news) { banner(news.banner, 6); pushMoneyFeed(news.feed, 'event'); }
  try { renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); } catch (e) { /* Browser verlangt einen Klick */ }
  setTimeout(() => { if (!document.pointerLockElement && state.phase === 'day' && !isSaveModalOpen()) $('overlay').style.display = 'flex'; }, 400);
}

camera.position.set(player.x, CONFIG.player.eyeHeight, player.z);

// ---------- Hauptschleife und Test-Zugriff ----------
let last = performance.now();
let manual = false;
function frame(now) {
  requestAnimationFrame(frame);
  if (manual) return;
  if ($('overlay').style.display !== 'none' || isSaveModalOpen()) { last = now; renderFrame(); return; }
  if (state.phase === 'day' || state.phase === 'evening') quality.frame((now - last) / 1000);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  tick(dt);
  renderFrame();
}
requestAnimationFrame(frame);

// Für automatische Tests: Schleife anhalten und von Hand steppen.
window.__game = {
  state, player, keys, floorScrap, CONFIG, progress, stat, nextDay, spawnDelivery, syncFactoryUpgrades,
  shredders, furnace, press, bots, craneRails, crane, upperWallMats, lowerWallMats,
  PIT, dropoffPit, dropBucketIntoPit, updatePitDisplay,
  syncTierTheme, activeTier, renderer, composer, bloomPass, addShake, addRecoil, heroTemplates, vacuumModel, cc0Props, cc0Colliders,
  scrapInstancing, syncScrapInstances, updateMilestoneHud, openSaveModal, closeSaveModal, openStatsModal, closeStatsModal,
  get audioPrefs() { return audioPrefs; },
  get ambience() { return ambience; },
  setAudioMuted, setAudioVolume,
  manual(v = true) { manual = v; },
  step(dt = 0.05, n = 1) { for (let i = 0; i < n; i++) tick(dt); renderFrame(); },
  look(yaw, pitch) { player.yaw = yaw; player.pitch = pitch; },
  use: useBucket,
  life,
  hallLook: look,
  areas,
  makeScrap, awardPitScrap, blocked, tick, renderFrame, camera, scene,
  lookTarget,
  pushMoneyFeed,
  feel, sfx, initAudio,
  get audio() { return audio; },
  setFire(v) { mouseDown = Boolean(v); }, // Test: linke Maustaste halten
  goals,
  cutting, cutUi,
  wrecks, finds, titan, quality, chooseNext, callDelivery, treeHandlers, offerPatent, openTree,
};

if (params.get('tree') === '1') {
  $('overlay').style.display = 'none';
  state.phase = 'tree';
  progress.points = Math.max(progress.points, 12);
  treeInfo = { earned: 420, gained: 4, dayDone: progress.day };
  showTree(treeInfo, treeHandlers);
} else if (isDemo) {
  $('overlay').style.display = 'none';
  for (const id of ['b5', 'b7', 'g5', 'g8', 'g11', 'r4', 'r7', 'r8', 'y2', 'y3', 'y7']) {
    progress.levels[id] = Math.max(progress.levels[id] || 0, 1);
    progress.owned.add(id);
  }
  syncFactoryUpgrades();
  startDay('krypto');
  state.wreckPlan = [0];
  state.gateTimer = CONFIG.day.gateOpenSec;
  spawnDelivery();
  // Demo: leichter Blick nach unten vom Start, damit der Abgabe-Schacht eindrucksvoll im Bild steht
  player.pitch = -0.14;
  // Zusätzlicher satter Schrott-Haufen direkt in der Lieferzone
  const demoTypes = scrapTypes.filter((t) => scrapUnlocked(t, activeTier()));
  for (let i = 0; i < 24; i++) {
    const isBtc = i === 3 || i === 17;
    const isShiny = !isBtc && (i % 6 === 0);
    const g = isBtc ? makeBitcoinScrap() : makeScrap(demoTypes[i % demoTypes.length], isShiny);
    const ang = (i / 24) * Math.PI * 2 + rand(-0.25, 0.25);
    const rad = Math.sqrt((i + 0.5) / 24) * 3.4;
    g.position.set(
      Math.cos(ang) * rad + rand(-0.35, 0.35),
      g.userData.half + (i % 4 === 0 ? 0.12 : 0),
      -9.2 + Math.sin(ang) * rad * 0.85 + rand(-0.35, 0.35)
    );
    g.rotation.set(rand(-0.2, 0.2), rand(0, Math.PI * 2), rand(-0.2, 0.2));
    g.userData.falling = false;
    g.userData.vy = 0;
    g.userData.vz = 0;
    scene.add(g);
    floorScrap.push(g);
  }
  syncScrapInstances();
}
