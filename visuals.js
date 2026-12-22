// Optik: Beleuchtung, Texturen, Deko, Partikel. Gameplay-Code bleibt in main.js.
import * as THREE from 'three';
import { mergeGeometries, deinterleaveAttribute } from './vendor/BufferGeometryUtils.js';
import { CONFIG } from './config.js';

const rand = (a, b) => a + Math.random() * (b - a);

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function tex(c, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function dataTex(c, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function makeSeededRand(seed = 1337) {
  let s = seed >>> 0;
  return (a = 0, b = 1) => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return a + (s / 0x100000000) * (b - a);
  };
}

/** Konvertiert ein Graustufen-Höhen-Canvas per nahtlosem Sobel-Filter in eine OpenGL-Normal-Map. */
function heightToNormalCanvas(heightCanvas, strength = 2.2) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d').getImageData(0, 0, w, h).data;
  const [out, og] = canvas(w, h);
  const dstImg = og.createImageData(w, h);
  const dst = dstImg.data;
  const str = Number.isFinite(strength) ? strength : 2.2;
  const sample = (x, y) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t  = sample(x,     y - 1);
      const tr = sample(x + 1, y - 1);
      const l  = sample(x - 1, y);
      const r  = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b  = sample(x,     y + 1);
      const br = sample(x + 1, y + 1);
      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
      const nx = -dx * str;
      const ny = dy * str;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      const idx = (y * w + x) * 4;
      dst[idx]     = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  og.putImageData(dstImg, 0, 0);
  return out;
}

// ---------- Render-Look ----------
export function setupLook(renderer, scene) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // Kleine selbstgebaute Umgebung, damit Metall satt spiegelt
  const pm = new THREE.PMREMGenerator(renderer);
  const env = new THREE.Scene();
  env.background = new THREE.Color(0x7c6048);
  const lamp = (c, w, h, d, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: c }));
    m.position.set(x, y, z); env.add(m);
  };
  lamp(0xfff4d6, 32, 1, 32, 0, 18, 0);        // helle warme Decke
  lamp(0xffa652, 1, 14, 32, 18, 4, 0);         // kräftiges warmes Sonnenlicht rechts
  lamp(0x6eb8ff, 1, 10, 22, -18, 5, 0);        // kühler Cyan-Blau-Kontrast links
  lamp(0x453528, 40, 1, 40, 0, -10, 0);        // warmer Bodenreflex
  scene.environment = pm.fromScene(env, 0.04).texture;
  scene.environmentIntensity = Math.max(CONFIG.graphics.envIntensity, 0.85);
  scene.fog = new THREE.Fog(0xe88a45, 30, 112);
  pm.dispose();
}

// ---------- Sauger-Ring- & Bloom-Feintuning (sattes Cyan unter ACESFilmic + Bloom) ----------
export const VACUUM_RING_PRESET = Object.freeze({
  color: 0x0088aa,
  emissive: 0x00c8ff,
  emissiveIntensity: 0.92,
  activeBaseIntensity: 1.16,
  activePulseAmplitude: 0.20,
  roughness: 0.36,
  metalness: 0.08,
  envMapIntensity: 0.25,
  rimColor: 0x00d8ff,
  rimStrength: 0.14,
  rimPower: 2.8,
});

/**
 * Stimmt Sauger-Ring-Materialien (prozedural oder aus `vacuum_cannon.glb`) so ab,
 * dass sie unter `ACESFilmicToneMapping` + `UnrealBloomPass` satt Cyan leuchten
 * statt ins Eisig-Weiße auszubrennen (kein Rot-Anteil, gedämpfte warme Env-Reflexion & Cyan-Rim).
 * Akzeptiert ein einzelnes Material, ein Material-Array oder ein `THREE.Object3D` (z. B. `gltf.scene`).
 */
export function tuneVacuumRingMaterial(target, options = {}) {
  if (!target) return null;
  const cfg = { ...VACUUM_RING_PRESET, ...options };
  const namePattern = options.namePattern instanceof RegExp
    ? options.namePattern
    : /VacCyanGlow|VacMuzzleGlow|vacRing/i;

  const tuneOne = (mat) => {
    if (!mat || !mat.isMaterial) return null;
    if (mat.color?.setHex) mat.color.setHex(cfg.color);
    if (mat.emissive?.setHex) mat.emissive.setHex(cfg.emissive);
    if ('emissiveIntensity' in mat && Number.isFinite(cfg.emissiveIntensity)) {
      mat.emissiveIntensity = cfg.emissiveIntensity;
    }
    if ('roughness' in mat && Number.isFinite(cfg.roughness)) mat.roughness = cfg.roughness;
    if ('metalness' in mat && Number.isFinite(cfg.metalness)) mat.metalness = cfg.metalness;
    if ('envMapIntensity' in mat && Number.isFinite(cfg.envMapIntensity)) {
      mat.envMapIntensity = cfg.envMapIntensity;
    }
    if ('toneMapped' in mat) mat.toneMapped = true;
    // Falls loadHeroModel einen warm-weißen Stylized-Rim gesetzt hat, auf kühles Cyan umstellen
    if (mat.userData?.stylizedRim) {
      const u = mat.userData.stylizedRim;
      if (u.uRimColor?.value?.setHex) u.uRimColor.value.setHex(cfg.rimColor);
      if (u.uRimStrength) u.uRimStrength.value = cfg.rimStrength;
      if (u.uRimPower) u.uRimPower.value = cfg.rimPower;
    }
    mat.needsUpdate = true;
    return mat;
  };

  if (target.isMaterial) return tuneOne(target);
  if (Array.isArray(target)) return target.map(tuneOne).filter(Boolean);

  if (target.isObject3D) {
    const tuned = new Set();
    target.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat || tuned.has(mat)) continue;
        const matchesName = namePattern.test(mat.name || '') || namePattern.test(obj.name || '');
        if (options.matchAll || matchesName) {
          tuneOne(mat);
          tuned.add(mat);
        }
      }
    });
    return Array.from(tuned);
  }
  return null;
}

/**
 * Stimmt einen `UnrealBloomPass` fein ab, damit stark gesättigte Emissives (Cyan-Ringe, LEDs)
 * farbtreu bleiben und der restliche Hallen-Bloom weich wirkt.
 */
export function tuneBloomPass(bloomPass, { threshold = 0.94, strength = 0.30, radius = 0.45 } = {}) {
  if (!bloomPass) return bloomPass;
  if ('threshold' in bloomPass && Number.isFinite(threshold)) bloomPass.threshold = threshold;
  if ('strength' in bloomPass && Number.isFinite(strength)) bloomPass.strength = strength;
  if ('radius' in bloomPass && Number.isFinite(radius)) bloomPass.radius = radius;
  return bloomPass;
}

// ---------- Statisches Geometrie-Batching (Draw-Call-Reduktion) ----------
function toPlainFloatAttribute(attr, expectedItemSize) {
  const plain = attr.isInterleavedBufferAttribute ? deinterleaveAttribute(attr) : attr;
  const count = plain.count;
  const srcSize = plain.itemSize;
  const itemSize = expectedItemSize || srcSize;
  const out = new Float32Array(count * itemSize);
  const needsUnpack = plain.normalized || srcSize !== itemSize || !(plain.array instanceof Float32Array);
  if (!needsUnpack) {
    out.set(plain.array);
  } else {
    for (let i = 0; i < count; i++) {
      const base = i * itemSize;
      out[base] = plain.getX(i);
      if (itemSize > 1) out[base + 1] = srcSize > 1 ? plain.getY(i) : 0;
      if (itemSize > 2) out[base + 2] = srcSize > 2 ? plain.getZ(i) : 0;
      if (itemSize > 3) out[base + 3] = srcSize > 3 ? plain.getW(i) : 1;
    }
  }
  return new THREE.Float32BufferAttribute(out, itemSize);
}

function flipNonIndexedWinding(geo) {
  for (const name of Object.keys(geo.attributes)) {
    const attr = geo.attributes[name];
    const arr = attr.array;
    const itemSize = attr.itemSize;
    for (let i = 0; i + 2 < attr.count; i += 3) {
      const b = (i + 1) * itemSize;
      const c = (i + 2) * itemSize;
      for (let k = 0; k < itemSize; k++) {
        const tmp = arr[b + k];
        arr[b + k] = arr[c + k];
        arr[c + k] = tmp;
      }
    }
    attr.needsUpdate = true;
  }
}

/**
 * Sammelt alle statischen Meshes einer Gruppe, backt ihre World-Matrix (relativ zu `group`) ein,
 * normalisiert Attribute (`position`/`normal`/`uv`/`color`, non-indexed) und merged alle Meshes
 * mit identischem Material in jeweils **1 Mesh** (für drastisch weniger Draw-Calls).
 *
 * Sicherer Fallback:
 * - Meshes/Subtrees mit `userData.dynamic` oder `userData.noMerge` werden übersprungen.
 * - `InstancedMesh`, `SkinnedMesh`, `Sprite`, `Points`, Multi-Material- & Morph-Meshes bleiben unberührt.
 * - Nicht-gemergte Kinder (z. B. Glow-Sprites an Lampen/Rohren) werden per `parent.attach()`
 *   verlustfrei an ihrer Weltposition erhalten.
 * - Schlägt `mergeGeometries` für ein Material fehl, bleiben die Original-Meshes unverändert erhalten.
 *
 * @param {THREE.Object3D} group
 * @param {object} [options]
 * @returns {{ mergedMeshes: THREE.Mesh[], removedCount: number, skippedCount: number, savedDrawCalls: number }}
 */
export function mergeStaticGroupByMaterial(group, options = {}) {
  const result = { mergedMeshes: [], removedCount: 0, skippedCount: 0, savedDrawCalls: 0 };
  if (!group || !group.isObject3D) return result;

  const {
    filter = null,
    exclude = null,
    includeInvisible = false,
    splitByShadow = false,
    mergeSingle = false,
    namePrefix = 'mergedStatic',
    disposeOriginals = false,
  } = options;

  const excludeSet = exclude instanceof Set
    ? exclude
    : (Array.isArray(exclude) ? new Set(exclude) : null);

  group.updateMatrixWorld(true);
  const invGroupMatrix = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const relMatrix = new THREE.Matrix4();

  const buckets = new Map();
  let nextMatId = 1;
  const matIds = new WeakMap();
  const getMatId = (mat) => {
    let id = matIds.get(mat);
    if (!id) {
      id = nextMatId++;
      matIds.set(mat, id);
    }
    return id;
  };

  const collect = (obj, depth) => {
    if (!obj) return;
    if (excludeSet?.has(obj) || obj.userData?.dynamic || obj.userData?.noMerge || obj.userData?.mergedStatic) {
      result.skippedCount++;
      return;
    }
    if (depth > 0 && !includeInvisible && !obj.visible) {
      result.skippedCount++;
      return;
    }

    if (obj.isMesh && !obj.isInstancedMesh && !obj.isSkinnedMesh) {
      const mat = obj.material;
      const geo = obj.geometry;
      const hasMorphs = Boolean(
        obj.morphTargetInfluences?.length ||
        (geo?.morphAttributes && Object.keys(geo.morphAttributes).length > 0)
      );
      const canMerge = Boolean(
        mat &&
        !Array.isArray(mat) &&
        mat.isMaterial &&
        geo?.isBufferGeometry &&
        geo.hasAttribute('position') &&
        !hasMorphs &&
        (!filter || filter(obj))
      );

      if (canMerge) {
        const key = splitByShadow
          ? `${getMatId(mat)}_${obj.renderOrder || 0}_${obj.castShadow ? 1 : 0}_${obj.receiveShadow ? 1 : 0}`
          : `${getMatId(mat)}_${obj.renderOrder || 0}`;
        let bucket = buckets.get(key);
        if (!bucket) {
          bucket = {
            material: mat,
            renderOrder: obj.renderOrder || 0,
            castShadow: false,
            receiveShadow: false,
            entries: [],
          };
          buckets.set(key, bucket);
        }
        if (obj.castShadow) bucket.castShadow = true;
        if (obj.receiveShadow) bucket.receiveShadow = true;
        bucket.entries.push({ mesh: obj, depth });
      } else {
        result.skippedCount++;
      }
    }

    const children = obj.children;
    for (let i = 0; i < children.length; i++) {
      collect(children[i], depth + 1);
    }
  };

  collect(group, 0);

  const toRemove = [];
  let mergedIdx = 0;
  const minCount = mergeSingle ? 1 : 2;

  for (const bucket of buckets.values()) {
    if (bucket.entries.length < minCount) continue;

    const prepared = [];
    let hasUv = false;
    let hasColor = false;
    let colorItemSize = 3;
    let bucketOk = true;

    for (const { mesh } of bucket.entries) {
      const srcGeo = mesh.geometry;
      let g = null;
      try {
        g = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
        relMatrix.multiplyMatrices(invGroupMatrix, mesh.matrixWorld);
        g.applyMatrix4(relMatrix);
        if (relMatrix.determinant() < 0) {
          flipNonIndexedWinding(g);
          g.computeVertexNormals();
        } else if (!g.hasAttribute('normal')) {
          g.computeVertexNormals();
        }
        if (g.hasAttribute('uv')) hasUv = true;
        if (g.hasAttribute('color')) {
          hasColor = true;
          colorItemSize = Math.max(colorItemSize, g.getAttribute('color').itemSize || 3);
        }
        prepared.push(g);
      } catch (err) {
        if (g) g.dispose();
        bucketOk = false;
        break;
      }
    }

    if (!bucketOk || prepared.length === 0) {
      for (const g of prepared) g.dispose();
      result.skippedCount += bucket.entries.length;
      continue;
    }

    // Attribute strikt normalisieren (position, normal, optional uv & color als Float32)
    for (const g of prepared) {
      const vertCount = g.getAttribute('position').count;
      const posAttr = toPlainFloatAttribute(g.getAttribute('position'), 3);
      const normAttr = toPlainFloatAttribute(g.getAttribute('normal'), 3);
      const uvAttr = hasUv
        ? (g.hasAttribute('uv')
          ? toPlainFloatAttribute(g.getAttribute('uv'), 2)
          : new THREE.Float32BufferAttribute(new Float32Array(vertCount * 2), 2))
        : null;
      const colAttr = hasColor
        ? (g.hasAttribute('color')
          ? toPlainFloatAttribute(g.getAttribute('color'), colorItemSize)
          : new THREE.Float32BufferAttribute(new Float32Array(vertCount * colorItemSize).fill(1), colorItemSize))
        : null;

      for (const attrName of Object.keys(g.attributes)) {
        g.deleteAttribute(attrName);
      }
      g.setAttribute('position', posAttr);
      g.setAttribute('normal', normAttr);
      if (uvAttr) g.setAttribute('uv', uvAttr);
      if (colAttr) g.setAttribute('color', colAttr);
      g.morphAttributes = {};
      g.morphTargetsRelative = false;
    }

    let mergedGeo = null;
    try {
      mergedGeo = mergeGeometries(prepared, false);
    } catch (err) {
      mergedGeo = null;
    }
    for (const g of prepared) g.dispose();

    if (!mergedGeo) {
      result.skippedCount += bucket.entries.length;
      continue;
    }

    mergedGeo.computeBoundingBox();
    mergedGeo.computeBoundingSphere();

    const mergedMesh = new THREE.Mesh(mergedGeo, bucket.material);
    mergedMesh.name = `${namePrefix}_${mergedIdx++}`;
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.renderOrder = bucket.renderOrder;
    mergedMesh.userData.mergedStatic = true;
    group.add(mergedMesh);
    result.mergedMeshes.push(mergedMesh);

    for (const entry of bucket.entries) {
      toRemove.push(entry);
    }
  }

  // Original-Meshes von tief nach flach entfernen und nicht-gemergte Kinder (z. B. Sprites) sichern
  toRemove.sort((a, b) => b.depth - a.depth);
  for (const { mesh } of toRemove) {
    const parent = mesh.parent;
    if (!parent) continue;
    while (mesh.children.length > 0) {
      parent.attach(mesh.children[0]);
    }
    parent.remove(mesh);
    if (disposeOriginals && mesh.geometry?.dispose) {
      mesh.geometry.dispose();
    }
    result.removedCount++;
  }

  result.savedDrawCalls = Math.max(0, result.removedCount - result.mergedMeshes.length);
  return result;
}

// ---------- Texturen ----------
// Gemeinsame deterministische Ölflecken, damit Color-, Normal- und Roughness-Map deckungsgleich sind.
const CONCRETE_OIL_SPOTS = [
  { x: 96,  y: 112, r: 58 },
  { x: 382, y: 88,  r: 46 },
  { x: 194, y: 318, r: 74 },
  { x: 428, y: 376, r: 62 },
  { x: 64,  y: 432, r: 44 },
  { x: 312, y: 198, r: 52 },
  { x: 246, y: 454, r: 38 },
];

export function concreteTexture() {
  const [c, g] = canvas(512, 512);
  const r = makeSeededRand(4109);
  g.fillStyle = '#7d8088'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(${r(0, 1) < 0.5 ? '0,0,0' : '255,255,255'},${r(0.02, 0.07)})`;
    g.fillRect(r(0, 512), r(0, 512), r(1, 4), r(1, 4));
  }
  for (const { x, y, r: rad } of CONCRETE_OIL_SPOTS) { // Ölflecken
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(20,20,24,0.07)'); gr.addColorStop(1, 'rgba(20,20,24,0)');
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 4;
  g.strokeRect(0, 0, 512, 512);
  g.beginPath(); g.moveTo(256, 0); g.lineTo(256, 512); g.moveTo(0, 256); g.lineTo(512, 256);
  g.lineWidth = 2; g.stroke();
  return tex(c);
}

let cachedConcreteNormal = null;
/** Gecachte PBR-Normal-Map passend zum Beton-Kachelmuster in `concreteTexture()`. */
export function concreteNormalTexture() {
  if (cachedConcreteNormal) return cachedConcreteNormal;
  const [hc, g] = canvas(512, 512);
  const r = makeSeededRand(4109);
  g.fillStyle = 'rgb(148,148,148)';
  g.fillRect(0, 0, 512, 512);
  // Feine Beton-Körnung & Poren
  for (let i = 0; i < 9000; i++) {
    const bright = r(0, 1) < 0.5 ? 116 : 178;
    const alpha = r(0.08, 0.24);
    g.fillStyle = `rgba(${bright},${bright},${bright},${alpha})`;
    g.fillRect(r(0, 512), r(0, 512), r(1, 4), r(1, 4));
  }
  // Ölflecken glätten die Oberfläche leicht (wie dünner Ölfilm)
  for (const { x, y, r: rad } of CONCRETE_OIL_SPOTS) {
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(150,150,150,0.65)');
    gr.addColorStop(1, 'rgba(150,150,150,0)');
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // Vertiefte Dehnungsfugen mit leichter Fase
  g.strokeStyle = 'rgba(92,92,92,0.85)'; g.lineWidth = 8;
  g.strokeRect(0, 0, 512, 512);
  g.beginPath(); g.moveTo(256, 0); g.lineTo(256, 512); g.moveTo(0, 256); g.lineTo(512, 256);
  g.lineWidth = 6; g.stroke();
  g.strokeStyle = 'rgb(28,28,28)'; g.lineWidth = 4;
  g.strokeRect(0, 0, 512, 512);
  g.beginPath(); g.moveTo(256, 0); g.lineTo(256, 512); g.moveTo(0, 256); g.lineTo(512, 256);
  g.lineWidth = 2.5; g.stroke();

  cachedConcreteNormal = dataTex(heightToNormalCanvas(hc, 2.0), true);
  return cachedConcreteNormal;
}

let cachedConcreteRoughness = null;
/** Gecachte PBR-Roughness-Map für den Betonboden (matte Platten, glänzende Ölflecken, staubige Fugen). */
export function concreteRoughnessTexture() {
  if (cachedConcreteRoughness) return cachedConcreteRoughness;
  const [c, g] = canvas(512, 512);
  const r = makeSeededRand(7723);
  g.fillStyle = 'rgb(220,220,220)'; // ~0.86 matt
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 6000; i++) {
    const v = Math.round(r(196, 238));
    g.fillStyle = `rgba(${v},${v},${v},0.35)`;
    g.fillRect(r(0, 512), r(0, 512), r(2, 6), r(2, 6));
  }
  // Ölflecken sind deutlich glatter/glänzender (niedrige Roughness)
  for (const { x, y, r: rad } of CONCRETE_OIL_SPOTS) {
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(150,150,150,0.5)');
    gr.addColorStop(0.55, 'rgba(180,180,180,0.35)');
    gr.addColorStop(1, 'rgba(220,220,220,0)');
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // Staubige, extra matte Fugen
  g.strokeStyle = 'rgb(246,246,246)'; g.lineWidth = 5;
  g.strokeRect(0, 0, 512, 512);
  g.beginPath(); g.moveTo(256, 0); g.lineTo(256, 512); g.moveTo(0, 256); g.lineTo(512, 256);
  g.lineWidth = 3; g.stroke();

  cachedConcreteRoughness = dataTex(c, true);
  return cachedConcreteRoughness;
}

/** Bodenbemalung für die ganze Halle: Zonen, Laufweg, Reifenspuren, Flecken (transparent über dem Beton). */
export function floorPaintTexture(ROOM) {
  const S = 48;                                   // Pixel pro Meter
  const [c, g] = canvas(ROOM.x * 2 * S, ROOM.z * 2 * S);
  const r = makeSeededRand(91);
  const X = (x) => (x + ROOM.x) * S, Z = (z) => (z + ROOM.z) * S;
  // Große unregelmäßige Flecken gegen das Kachelmuster
  for (let i = 0; i < 46; i++) {
    const x = r(0, c.width), y = r(0, c.height), rad = r(50, 190);
    const gr = g.createRadialGradient(x, y, 0, x, y, rad), warm = r(0, 1) < 0.5;
    gr.addColorStop(0, warm ? 'rgba(190,120,60,0.16)' : 'rgba(30,38,58,0.20)'); gr.addColorStop(1, 'rgba(60,50,50,0)');
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  const zone = (x0, z0, x1, z1, col) => {
    g.fillStyle = col; g.globalAlpha = 0.62; g.fillRect(X(x0), Z(z0), (x1 - x0) * S, (z1 - z0) * S); g.globalAlpha = 1;
    g.lineWidth = 0.16 * S; g.strokeStyle = '#f4ead2'; g.globalAlpha = 0.8;
    g.strokeRect(X(x0), Z(z0), (x1 - x0) * S, (z1 - z0) * S); g.globalAlpha = 1;
  };
  zone(6.1, -10, 11.9, 10.6, '#1c5f9e');          // Maschinen
  zone(-11.9, -9.2, -6.4, -4.9, '#1c5f9e');       // Presse
  zone(-11.9, -1.6, -3.2, 1.6, '#2a8d50');        // Laufweg zum Aufzug
  zone(-2.4, 6.2, 2.4, 10.8, '#c9661a');          // Startplatz
  // Gelb-schwarzer Rand um die Lieferzone
  g.save(); g.lineWidth = 0.3 * S; g.strokeStyle = '#f5b81e'; g.strokeRect(X(-3.9), Z(-14.6), 7.8 * S, 8.0 * S);
  g.setLineDash([0.45 * S, 0.45 * S]); g.strokeStyle = '#20242c'; g.strokeRect(X(-3.9), Z(-14.6), 7.8 * S, 8.0 * S); g.restore();
  // Reifenspuren vom Tor
  g.strokeStyle = 'rgba(24,24,30,0.30)'; g.lineWidth = 0.34 * S; g.setLineDash([7, 5]);
  for (const [o, e] of [[-1.1, -5], [1.1, -2.8], [-0.4, 5.5], [1.7, 7.5]]) {
    g.beginPath(); g.moveTo(X(o), Z(-15)); g.bezierCurveTo(X(o), Z(-9), X(e), Z(-9), X(e * 1.1), Z(3)); g.stroke();
  }
  g.setLineDash([]);
  // Abgenutzte Farbe: kleine Kratzer ausradieren
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 1500; i++) {
    g.fillStyle = `rgba(0,0,0,${r(0.25, 0.8)})`;
    g.fillRect(r(0, c.width), r(0, c.height), r(1, 7), r(1, 4));
  }
  const t = tex(c, false);
  t.anisotropy = 8;
  return t;
}

const PANEL_RIVETS = [[16, 16], [240, 16], [16, 240], [240, 240], [128, 16], [128, 240]];

// Helle Blech-Paneele mit Nähten und Nieten; wird über die Materialfarbe eingefärbt.
export function panelTexture() {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#e6e6e6'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2500; i++) {
    g.fillStyle = `rgba(0,0,0,${rand(0.01, 0.05)})`;
    g.fillRect(rand(0, 256), rand(0, 256), rand(1, 3), rand(2, 9));
  }
  g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 5; g.strokeRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2; g.strokeRect(5, 5, 246, 246);
  for (const [x, y] of PANEL_RIVETS) {
    g.fillStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.arc(x + 1, y + 1, 5, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill();
  }
  return tex(c);
}

let cachedPanelNormal = null;
/** Gecachte PBR-Normal-Map passend zu `panelTexture()` (Blech-Nähte, Fase und gewölbte Nieten). */
export function panelNormalTexture() {
  if (cachedPanelNormal) return cachedPanelNormal;
  const [hc, g] = canvas(256, 256);
  const r = makeSeededRand(9127);
  g.fillStyle = 'rgb(142,142,142)';
  g.fillRect(0, 0, 256, 256);
  // Dezente gebürstete Blech-Struktur
  for (let i = 0; i < 1600; i++) {
    const v = r(0, 1) < 0.5 ? 132 : 152;
    g.fillStyle = `rgba(${v},${v},${v},0.35)`;
    g.fillRect(r(0, 256), r(0, 256), r(1, 2.5), r(3, 11));
  }
  // Tief eingeschnittene Paneel-Naht + leicht angehobene Innenkante
  g.strokeStyle = 'rgb(176,176,176)'; g.lineWidth = 4; g.strokeRect(6, 6, 244, 244);
  g.strokeStyle = 'rgb(88,88,88)'; g.lineWidth = 8; g.strokeRect(0, 0, 256, 256);
  g.strokeStyle = 'rgb(20,20,20)'; g.lineWidth = 4; g.strokeRect(0, 0, 256, 256);
  // Gewölbte Nieten-Kuppeln an den exakten Positionen von panelTexture()
  for (const [x, y] of PANEL_RIVETS) {
    g.fillStyle = 'rgb(98,98,98)';
    g.beginPath(); g.arc(x, y, 6.2, 0, Math.PI * 2); g.fill();
    const gr = g.createRadialGradient(x, y, 0.5, x, y, 5.2);
    gr.addColorStop(0, 'rgb(252,252,252)');
    gr.addColorStop(0.65, 'rgb(206,206,206)');
    gr.addColorStop(1, 'rgb(142,142,142)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, 5.2, 0, Math.PI * 2); g.fill();
  }
  cachedPanelNormal = dataTex(heightToNormalCanvas(hc, 2.4), true);
  return cachedPanelNormal;
}

// ---------- Stilisierter Rim-Light- & Outline-Helfer ----------
/**
 * Ergänzt ein leichtgewichtiges Fresnel-Rim-Light per `onBeforeCompile` auf `MeshStandardMaterial`
 * (nutzt gemeinsame Uniforms + `customProgramCacheKey` für sauberes Shader-Caching).
 */
export function applyStylizedRim(material, { color = 0xfff2cc, strength = 0.28, power = 2.6 } = {}) {
  if (!material || !material.isMaterial) return material;
  const col = color?.isColor ? color.clone() : new THREE.Color(color ?? 0xfff2cc);
  const str = Number.isFinite(strength) ? strength : 0.28;
  const pow = Number.isFinite(power) && power > 0 ? power : 2.6;

  // Bei erneutem Aufruf nur Uniform-Werte aktualisieren, ohne onBeforeCompile doppelt zu wickeln
  if (material.userData?.stylizedRim) {
    const u = material.userData.stylizedRim;
    u.uRimColor.value.copy(col);
    u.uRimStrength.value = str;
    u.uRimPower.value = pow;
    return material;
  }

  const uniforms = {
    uRimColor: { value: col },
    uRimStrength: { value: str },
    uRimPower: { value: pow },
  };
  material.userData = material.userData || {};
  material.userData.stylizedRim = uniforms;

  const prevCompile = typeof material.onBeforeCompile === 'function'
    ? material.onBeforeCompile.bind(material)
    : null;
  material.onBeforeCompile = (shader, renderer) => {
    if (prevCompile) prevCompile(shader, renderer);
    shader.uniforms.uRimColor = uniforms.uRimColor;
    shader.uniforms.uRimStrength = uniforms.uRimStrength;
    shader.uniforms.uRimPower = uniforms.uRimPower;
    if (!shader.fragmentShader.includes('uRimStrength')) {
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform vec3 uRimColor;\nuniform float uRimStrength;\nuniform float uRimPower;\n'
        )
        .replace(
          '#include <opaque_fragment>',
          'float rimNdotV = clamp( dot( normalize( normal ), normalize( vViewPosition ) ), 0.0, 1.0 );\n' +
          'float rimFactor = pow( 1.0 - rimNdotV, uRimPower ) * uRimStrength;\n' +
          'outgoingLight += uRimColor * rimFactor;\n' +
          '#include <opaque_fragment>'
        );
    }
  };

  const prevCacheKey = typeof material.customProgramCacheKey === 'function'
    ? material.customProgramCacheKey.bind(material)
    : null;
  material.customProgramCacheKey = () => (prevCacheKey ? `${prevCacheKey()}_stylizedRim_v1` : 'stylizedRim_v1');
  material.needsUpdate = true;
  return material;
}

/** Dreht den Farbton pro Instanz (Attribut `aHue`, Radiant). Graue Teile wie Deckel bleiben grau. */
export function applyInstanceHue(material) {
  const prev = material.onBeforeCompile.bind(material), prevKey = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aHue;\nvarying float vHue;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHue = aHue;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vHue;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 k = vec3(0.57735); float c = cos(vHue);
          diffuseColor.rgb = max(vec3(0.0), diffuseColor.rgb * c + cross(k, diffuseColor.rgb) * sin(vHue) + k * dot(k, diffuseColor.rgb) * (1.0 - c)); }`);
  };
  material.customProgramCacheKey = () => `${prevKey()}_hue_v1`;
}

const outlineMatCache = new Map();
/**
 * Hängt eine dünne `THREE.BackSide`-Kontur an ein (glattes/gebeveltes) Mesh.
 * Materialien werden pro Farbe gecacht; Raycasting & Schattenwurf bleiben deaktiviert.
 */
export function addCartoonOutline(mesh, { thickness = 1.045, color = 0x16181c } = {}) {
  if (!mesh || !mesh.geometry) return null;
  const scale = Number.isFinite(thickness) && thickness > 1 ? thickness : 1.045;
  const hex = color?.isColor ? color.getHex() : (Number.isFinite(color) ? color : 0x16181c);
  let mat = outlineMatCache.get(hex);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({
      color: hex,
      side: THREE.BackSide,
      depthWrite: true,
    });
    outlineMatCache.set(hex, mat);
  }
  let outline = mesh.children.find((c) => c.name === 'cartoonOutline');
  if (outline) {
    outline.material = mat;
    outline.scale.setScalar(scale);
    return outline;
  }
  outline = new THREE.Mesh(mesh.geometry, mat);
  outline.name = 'cartoonOutline';
  outline.scale.setScalar(scale);
  outline.castShadow = false;
  outline.receiveShadow = false;
  outline.raycast = () => {};
  mesh.add(outline);
  return outline;
}

function crateTexture() {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#b9824a'; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#6b4220'; g.lineWidth = 4;
  for (let y = 0; y < 128; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke(); }
  g.lineWidth = 10; g.strokeRect(5, 5, 118, 118);
  g.beginPath(); g.moveTo(8, 8); g.lineTo(120, 120); g.moveTo(120, 8); g.lineTo(8, 120); g.lineWidth = 6; g.stroke();
  return tex(c, false);
}

/** Legt alle Poster und Schilder in eine Textur und ein Mesh (1 Draw Call statt 9). */
export function batchSigns(scene) {
  const list = scene.children.filter((o) => o.isMesh && o.material.userData.sign);
  const [c, g] = canvas(2048, 1024);
  const pos = [], uv = [], v = new THREE.Vector3();
  let x = 0, y = 0, row = 0;
  for (const m of list) {
    const img = m.material.map.image;
    const w = Math.min(img.width, 1000), h = Math.round(img.height * w / img.width);
    if (x + w > 2048) { x = 0; y += row + 4; row = 0; }
    g.drawImage(img, x, y, w, h);
    m.updateMatrixWorld();
    const q = m.geometry;
    for (const i of q.index.array) {
      v.fromBufferAttribute(q.attributes.position, i).applyMatrix4(m.matrixWorld);
      pos.push(v.x, v.y, v.z);
      uv.push((x + 1 + q.attributes.uv.getX(i) * (w - 2)) / 2048, 1 - (y + 1 + (1 - q.attributes.uv.getY(i)) * (h - 2)) / 1024);
    }
    x += w + 4; row = Math.max(row, h);
    scene.remove(m);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  const t = tex(c, false);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.22 }));
  mesh.name = 'signAtlas';
  scene.add(mesh);
}

function signMaterial(text, w, h, bg = '#1b1b1b', fg = '#ffb02e') {
  const [c, g] = canvas(Math.round(w * 128), Math.round(h * 128));
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = fg; g.lineWidth = 8; g.strokeRect(6, 6, c.width - 12, c.height - 12);
  g.fillStyle = fg; g.font = `900 ${Math.round(c.height * 0.55)}px "Trebuchet MS", Arial, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, c.width / 2, c.height / 2 + 4);
  const t = tex(c, false);
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.35, userData: { sign: true } });
}

function posterMaterial(drawFn) {
  const [c, g] = canvas(384, 512);
  drawFn(g, 384, 512);
  // Einheitlicher Retro-Rahmen & Nieten
  g.strokeStyle = '#181b20'; g.lineWidth = 16; g.strokeRect(8, 8, 368, 496);
  g.strokeStyle = '#f5f2e8'; g.lineWidth = 5; g.strokeRect(18, 18, 348, 476);
  for (const [rx, ry] of [[30, 30], [354, 30], [30, 482], [354, 482]]) {
    g.fillStyle = '#181b20'; g.beginPath(); g.arc(rx, ry, 6, 0, Math.PI * 2); g.fill();
  }
  const t = tex(c, false);
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.14, userData: { sign: true } });
}

function drawGear(g, cx, cy, r, teeth, fill, hole) {
  g.save();
  g.translate(cx, cy);
  g.fillStyle = fill;
  g.beginPath();
  for (let i = 0; i < teeth * 2; i++) {
    const a = (i * Math.PI) / teeth;
    const rad = i % 2 === 0 ? r : r * 0.78;
    const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath();
  g.fill();
  g.fillStyle = hole;
  g.beginPath(); g.arc(0, 0, r * 0.38, 0, Math.PI * 2); g.fill();
  g.restore();
}

let cachedFloorRouteTex = null;
function floorRouteLabelTexture() {
  if (cachedFloorRouteTex) return cachedFloorRouteTex;
  const [c, g] = canvas(512, 128);
  g.clearRect(0, 0, 512, 128);
  // Dezenter gestrichelter Industriestreifen oben & unten
  g.fillStyle = 'rgba(245, 197, 24, 0.78)';
  g.fillRect(18, 12, 476, 8);
  g.fillRect(18, 108, 476, 8);
  // Schablonen-Text "LIEFERZONE → SCHREDDER"
  g.font = '900 36px "Trebuchet MS", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = 'rgba(20, 22, 26, 0.42)';
  g.fillText('LIEFERZONE  →  SCHREDDER', 258, 67);
  g.fillStyle = 'rgba(245, 197, 24, 0.90)';
  g.fillText('LIEFERZONE  →  SCHREDDER', 256, 65);
  cachedFloorRouteTex = tex(c, false);
  return cachedFloorRouteTex;
}

let cachedFloorChevronTex = null;
function floorChevronTexture() {
  if (cachedFloorChevronTex) return cachedFloorChevronTex;
  const [c, g] = canvas(128, 128);
  g.clearRect(0, 0, 128, 128);
  // Doppelter gelber Boden-Pfeil (zeigt nach +X im Canvas)
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const ox of [-22, 22]) {
    g.strokeStyle = 'rgba(20, 22, 26, 0.35)';
    g.lineWidth = 22;
    g.beginPath();
    g.moveTo(46 + ox, 24); g.lineTo(86 + ox, 64); g.lineTo(46 + ox, 104);
    g.stroke();
    g.strokeStyle = 'rgba(245, 197, 24, 0.88)';
    g.lineWidth = 14;
    g.beginPath();
    g.moveTo(46 + ox, 24); g.lineTo(86 + ox, 64); g.lineTo(46 + ox, 104);
    g.stroke();
  }
  cachedFloorChevronTex = tex(c, false);
  return cachedFloorChevronTex;
}

// ---------- Phase-1 Optik-Helfer (geteilte Texturen/Geometrien, niedrige Draw-Calls) ----------
const haloTex = (() => {
  const [c, g] = canvas(128, 128);
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.26, 'rgba(255,255,255,0.62)');
  gr.addColorStop(0.62, 'rgba(255,255,255,0.16)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();
const haloMatCache = new Map();

/** Fügt ein weiches additives Glow-Sprite als Kind von `parent` hinzu. */
export function addGlowHalo(parent, { color = 0xffffff, size = 1.2, opacity = 0.45, pos = [0, 0, 0] } = {}) {
  const op = Number.isFinite(opacity) ? opacity : 0.45;
  const sz = Number.isFinite(size) ? size : 1.2;
  const key = `${color}_${op.toFixed(2)}`;
  let mat = haloMatCache.get(key);
  if (!mat) {
    mat = new THREE.SpriteMaterial({
      map: haloTex,
      color,
      transparent: true,
      opacity: op,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    haloMatCache.set(key, mat);
  }
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(sz, sz, 1);
  if (Array.isArray(pos)) {
    sprite.position.set(pos[0] || 0, pos[1] || 0, pos[2] || 0);
  } else if (pos && typeof pos === 'object') {
    sprite.position.set(pos.x || 0, pos.y || 0, pos.z || 0);
  }
  parent.add(sprite);
  return sprite;
}

const contactShadowTex = (() => {
  const [c, g] = canvas(128, 128);
  const gr = g.createRadialGradient(64, 64, 6, 64, 64, 64);
  gr.addColorStop(0, 'rgba(8,10,14,0.92)');
  gr.addColorStop(0.5, 'rgba(8,10,14,0.52)');
  gr.addColorStop(1, 'rgba(8,10,14,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
const contactShadowGeo = new THREE.PlaneGeometry(1, 1);
const shadowMatCache = new Map();

/** Platziert einen weichen Kontakt-Schatten knapp über dem Boden (geteilte Textur & Geometrie). */
export function addContactShadow(scene, x, z, w, d, opacity = 0.38) {
  const op = Math.round((Number.isFinite(opacity) ? opacity : 0.4) * 10) / 10;   // wenige Stufen = wenige Draw Calls
  const key = op.toFixed(2);
  let mat = shadowMatCache.get(key);
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: op,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    shadowMatCache.set(key, mat);
  }
  const m = new THREE.Mesh(contactShadowGeo, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x || 0, 0.012, z || 0);
  m.scale.set(w || 1, d || 1, 1);
  scene.add(m);
  return m;
}

let cachedCanLabels = null;
/** Liefert 4 gecachte Comic-Dosen-Etiketten als CanvasTexture-Array. */
export function createCanLabelTextures() {
  if (cachedCanLabels) return cachedCanLabels;
  const defs = [
    { label: 'TURBO',  bg: '#8a34ff', accent: '#ffd24a', fg: '#ffe95c', stripe: '#5414b8' },
    { label: 'KUPFER', bg: '#f27d1a', accent: '#ffffff', fg: '#ffffff', stripe: '#b84905' },
    { label: 'VOLT',   bg: '#1fd6ff', accent: '#14171c', fg: '#e6fcff', stripe: '#0b7ea8' },
    { label: 'MEGA',   bg: '#e6392e', accent: '#ffe135', fg: '#ffe95c', stripe: '#9e1912' },
  ];
  cachedCanLabels = defs.map(({ label, bg, accent, fg, stripe }) => {
    const [c, g] = canvas(512, 128);
    g.fillStyle = bg; g.fillRect(0, 0, 512, 128);
    // Diagonale Comic-Streifen
    g.fillStyle = stripe;
    for (let x = -64; x < 576; x += 64) {
      g.beginPath();
      g.moveTo(x, 128); g.lineTo(x + 26, 128); g.lineTo(x + 62, 0); g.lineTo(x + 36, 0);
      g.closePath(); g.fill();
    }
    // Oben/unten Banderolen + schwarze Umrandung
    g.fillStyle = accent;
    g.fillRect(0, 0, 512, 16);
    g.fillRect(0, 112, 512, 16);
    g.fillStyle = '#14171c';
    g.fillRect(0, 15, 512, 5);
    g.fillRect(0, 108, 512, 5);
    // Etikett auf Vorder- und Rückseite (u = 0..0.5 & 0.5..1)
    g.font = '900 54px "Trebuchet MS", Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const cx of [128, 384]) {
      g.fillStyle = '#14171c';
      g.fillRect(cx - 104, 30, 208, 68);
      g.strokeStyle = accent; g.lineWidth = 4;
      g.strokeRect(cx - 102, 32, 204, 64);
      g.lineWidth = 8; g.strokeStyle = '#14171c';
      g.strokeText(label, cx, 66);
      g.fillStyle = fg;
      g.fillText(label, cx, 66);
    }
    return tex(c, true);
  });
  return cachedCanLabels;
}

let cachedBeltCanvas = null;
/** Liefert eine wiederholbare Laufband-Textur (eigene Texture-Instanz pro Band für unabhängiges Scrolling). */
export function conveyorBeltTexture() {
  if (!cachedBeltCanvas) {
    const [c, g] = canvas(128, 128);
    g.fillStyle = '#252a30'; g.fillRect(0, 0, 128, 128);
    // Seitliche Gummikanten
    g.fillStyle = '#181c20'; g.fillRect(0, 0, 10, 128); g.fillRect(118, 0, 10, 128);
    g.fillStyle = '#535c68'; g.fillRect(10, 0, 3, 128); g.fillRect(115, 0, 3, 128);
    // Gummi-Querrippen
    g.fillStyle = '#363d47';
    for (let y = 0; y < 128; y += 32) g.fillRect(14, y, 100, 6);
    // Gelb-graue Laufrichtungs-Pfeile (zeigen nach +y im Canvas = +Z auf Box-Oberseite)
    for (const y of [32, 96]) {
      g.lineCap = 'round'; g.lineJoin = 'round';
      g.strokeStyle = '#6f7782'; g.lineWidth = 14;
      g.beginPath(); g.moveTo(24, y - 20); g.lineTo(64, y + 12); g.lineTo(104, y - 20); g.stroke();
      g.strokeStyle = '#f5c518'; g.lineWidth = 8;
      g.beginPath(); g.moveTo(24, y - 20); g.lineTo(64, y + 12); g.lineTo(104, y - 20); g.stroke();
    }
    cachedBeltCanvas = c;
  }
  return tex(cachedBeltCanvas, true);
}

// ---------- Deko ----------
// Liefert Kollisionsrechtecke der Deko zurück.
export function buildProps(scene, { ROOM, GATE, EL, PIT = null }) {
  const colliders = [];
  const add = (m, shadow = true) => { m.castShadow = shadow; m.receiveShadow = true; scene.add(m); return m; };
  const staticArchGroup = new THREE.Group();
  staticArchGroup.name = 'staticPropsArch';
  scene.add(staticArchGroup);
  const addArch = (m, shadow = true) => { m.castShadow = shadow; m.receiveShadow = true; staticArchGroup.add(m); return m; };
  const mat = (color, rough = 0.6, metal = 0.2) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });

  // Weiße Trennleiste zwischen grünem Sockel (y=0..2) und orangem Oberteil
  const trimMat = mat(0xf4f6f8, 0.35, 0.1);
  const trimH = 0.16, trimT = 0.08, trimY = 2.0;
  const trim = (w, d, x, z) => {
    const m = addArch(new THREE.Mesh(new THREE.BoxGeometry(w, trimH, d), trimMat), false);
    m.position.set(x, trimY, z);
  };
  // Ostwand & Südwand
  trim(trimT, ROOM.z * 2, ROOM.x - trimT / 2, 0);
  for (const sx of [-1, 1]) trim(ROOM.x - 2.3, trimT, sx * (ROOM.x + 2.3) / 2, ROOM.z - trimT / 2);   // Tor zum Anbau freilassen
  // Westwand (Aufzug freilassen)
  const westSeg = ROOM.z - EL.w / 2;
  for (const sz of [-1, 1]) trim(trimT, westSeg, -ROOM.x + trimT / 2, sz * (EL.w / 2 + westSeg / 2));
  // Nordwand (Tor freilassen)
  const northSeg = (ROOM.x * 2 - GATE.w) / 2;
  for (const sx of [-1, 1]) trim(northSeg, trimT, sx * (GATE.w / 2 + northSeg / 2), -ROOM.z + trimT / 2);

  // Fässer
  const barrelGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.1, 16);
  const ringGeo = new THREE.TorusGeometry(0.43, 0.025, 6, 16);
  const barrelRingMat = mat(0x1c1c1c, 0.5, 0.6);
  const barrels = [[-10.4, 12.6, 0xc4412a], [-9.3, 12.9, 0x2f6fb5], [-10.1, 11.5, 0xf5c518], [10.8, 13, 0xc4412a], [10.9, 11.8, 0x3fa56a], [-10.6, -12.5, 0x2f6fb5], [-9.5, -12.8, 0xc4412a]];
  const procBarrels = [];
  for (const [x, z, col] of barrels) {
    const b = add(new THREE.Mesh(barrelGeo, mat(col, 0.45, 0.5)));
    b.position.set(x, 0.55, z);
    for (const y of [-0.3, 0.3]) { const r = add(new THREE.Mesh(ringGeo, barrelRingMat), false); r.rotation.x = Math.PI / 2; r.position.set(0, y, 0); b.add(r); }
    addContactShadow(scene, x, z, 1.35, 1.35, 0.36);
    colliders.push({ x0: x - 0.55, x1: x + 0.55, z0: z - 0.55, z1: z + 0.55 });
    procBarrels.push(b);
  }
  // Kisten
  const crateMat = new THREE.MeshStandardMaterial({ map: crateTexture(), roughness: 0.85 });
  const crates = [[-10.5, -10.3, 1.2, 0], [-10.4, -10.4, 1.0, 1.2], [10.4, -12.5, 1.3, 0], [8.8, -13.2, 1.0, 0]];
  const procCrates = [];
  for (const [x, z, s, y] of crates) {
    const m = add(new THREE.Mesh(new THREE.BoxGeometry(s, s, s), crateMat));
    m.position.set(x, y + s / 2, z);
    m.rotation.y = rand(-0.2, 0.2);
    if (y === 0) {
      addContactShadow(scene, x, z, s * 1.45, s * 1.45, 0.38);
      colliders.push({ x0: x - s / 2 - 0.1, x1: x + s / 2 + 0.1, z0: z - s / 2 - 0.1, z1: z + s / 2 + 0.1 });
    }
    procCrates.push(m);
  }
  scene.userData.procProps = {
    barrels: procBarrels,
    barrelSpots: barrels.map(([x, z, color]) => ({ x, z, color })),
    crates: procCrates,
    crateSpots: crates.map(([x, z, s, y]) => ({ x, z, s, y })),
  };

  // Dicke blaue Industrie-Rohre mit leuchtenden Cyan/Weiß-LED-Ringen (wiederverwendete Geometrien & Materialien)
  const bluePipeMat = mat(0x1d72cc, 0.32, 0.45);
  const flangeMat = mat(0x212730, 0.5, 0.6);
  const ledRingMat = new THREE.MeshStandardMaterial({
    color: 0xd8f8ff,
    emissive: 0xd8f8ff,
    emissiveIntensity: 1.4,
    roughness: 0.2,
    metalness: 0.1,
  });
  const pipeLedHaloMat = new THREE.SpriteMaterial({
    map: haloTex,
    color: 0xa4f2ff,
    transparent: true,
    opacity: 0.26,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  scene.userData.pipeLedMat = ledRingMat;
  scene.userData.pipeLedHaloMat = pipeLedHaloMat;
  const pipeRadius = 0.34;
  const ledTorusGeo = new THREE.TorusGeometry(pipeRadius + 0.03, 0.055, 8, 16);
  const flangeGeo = new THREE.CylinderGeometry(pipeRadius + 0.08, pipeRadius + 0.08, 0.16, 12);

  const addLedCollar = (parent, yLocal, withHalo = false) => {
    const led = new THREE.Mesh(ledTorusGeo, ledRingMat);
    led.rotation.x = Math.PI / 2;
    led.position.y = yLocal;
    parent.add(led);
    if (withHalo) {
      const sprite = new THREE.Sprite(pipeLedHaloMat);
      sprite.scale.set(1.45, 1.45, 1);
      sprite.position.set(0, yLocal, 0);
      parent.add(sprite);
    }
  };
  const addFlange = (parent, yLocal) => {
    const f = new THREE.Mesh(flangeGeo, flangeMat);
    f.position.y = yLocal;
    parent.add(f);
  };

  // Vertikale dicke blaue Eck- und Wand-Rohre
  const vertGeo = new THREE.CylinderGeometry(pipeRadius, pipeRadius, ROOM.h, 12);
  const vertPositions = [
    [-ROOM.x + 0.42, -ROOM.z + 0.42],
    [ROOM.x - 0.42, -ROOM.z + 0.42],
    [-ROOM.x + 0.42, ROOM.z - 0.42],
    [ROOM.x - 0.42, ROOM.z - 0.42],
    [-ROOM.x + 0.38, -3.2],
    [-ROOM.x + 0.38, 3.2],
  ];
  for (const [vx, vz] of vertPositions) {
    const vp = addArch(new THREE.Mesh(vertGeo, bluePipeMat));
    vp.position.set(vx, ROOM.h / 2, vz);
    for (const ly of [-3.2, 0.2, 3.2]) addLedCollar(vp, ly, ly === 0.2);
    for (const fy of [-4.4, -1.5, 1.7, 4.5]) addFlange(vp, fy);
  }

  // Horizontale Wand- und Deckenrohre (ebenfalls dick blau mit LED-Ringen)
  const hPipe = (len, x, y, z, axis, haloIndices = null) => {
    const p = addArch(new THREE.Mesh(new THREE.CylinderGeometry(pipeRadius * 0.9, pipeRadius * 0.9, len, 12), bluePipeMat));
    p.position.set(x, y, z);
    if (axis === 'x') p.rotation.z = Math.PI / 2; else p.rotation.x = Math.PI / 2;
    const step = 6;
    for (let k = -Math.floor(len / (step * 2)); k <= Math.floor(len / (step * 2)); k++) {
      addFlange(p, k * step);
      addLedCollar(p, k * step + 1.8, haloIndices ? haloIndices.includes(k) : false);
    }
  };
  hPipe(ROOM.x * 2 - 1.6, 0, 8.6, -ROOM.z + 0.55, 'x', [-1, 1]);
  hPipe(ROOM.z * 2 - 1.6, ROOM.x - 0.55, 8.2, 0, 'z');
  hPipe(ROOM.z * 2 - 1.6, -ROOM.x + 0.55, 8.2, 0, 'z');
  hPipe(ROOM.x * 2 - 1.6, 0, ROOM.h - 0.55, -7.2, 'x');
  hPipe(ROOM.x * 2 - 1.6, 0, ROOM.h - 0.55, 7.2, 'x');

  // Deckenträger und Hängelampen
  const beamMat = mat(0x2b2f36, 0.7, 0.4);
  const beamGeo = new THREE.BoxGeometry(ROOM.x * 2, 0.45, 0.45);
  for (const z of [-11, -3.5, 4, 11.5]) {
    const b = addArch(new THREE.Mesh(beamGeo, beamMat));
    b.position.set(0, ROOM.h - 0.4, z);
  }
  const shadeGeo = new THREE.ConeGeometry(0.7, 0.5, 14, 1, true);
  const shadeMat = new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide });
  const bulbGeo = new THREE.SphereGeometry(0.18, 10, 8);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff1c9 });
  const cordGeo = new THREE.CylinderGeometry(0.02, 0.02, 1.4, 5);
  const cordMat = mat(0x111111);
  for (const x of [-6, 6]) for (const z of [-7.5, 0.5, 8]) {
    const sh = addArch(new THREE.Mesh(shadeGeo, shadeMat), false);
    sh.position.set(x, ROOM.h - 1.7, z);
    const bulb = new THREE.Mesh(bulbGeo, bulbMat);
    bulb.position.y = -0.18; sh.add(bulb);
    const cord = new THREE.Mesh(cordGeo, cordMat);
    cord.position.y = 0.95; sh.add(cord);
    addGlowHalo(sh, { color: 0xffcf70, size: 2.3, opacity: 0.42, pos: [0, -0.22, 0] });
  }

  // Statische Architektur-Meshes (Leisten, Rohre, Flansche, LED-Ringe, Träger, Lampen) nach Material batchen
  mergeStaticGroupByMaterial(staticArchGroup, { namePrefix: 'staticArch' });

  // 3 bunte Retro-Fabrik-Poster (links, rechts, hinten)
  const posterGeo = new THREE.PlaneGeometry(3.0, 4.0);
  const addPoster = (x, y, z, ry, drawFn) => {
    const p = new THREE.Mesh(posterGeo, posterMaterial(drawFn));
    p.position.set(x, y, z);
    p.rotation.y = ry;
    scene.add(p);
  };
  // 1. Links (Westwand): Hellblaues Qualitäts-Schrott Poster mit Zahnrad-Maskottchen
  addPoster(-ROOM.x + 0.04, 4.6, -7.2, Math.PI / 2, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#4bc9f5'); bg.addColorStop(1, '#1d72cc');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff5cf';
    g.beginPath(); g.arc(w / 2, 235, 118, 0, Math.PI * 2); g.fill();
    drawGear(g, w / 2, 235, 86, 10, '#f27d1a', '#181b20');
    // Maskottchen-Augen & Grinsen im Zahnrad
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(w / 2 - 14, 228, 7, 0, Math.PI * 2); g.arc(w / 2 + 14, 228, 7, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#ffd24a'; g.lineWidth = 5;
    g.beginPath(); g.arc(w / 2, 236, 16, 0.2, Math.PI - 0.2); g.stroke();
    g.fillStyle = '#181b20'; g.fillRect(28, 42, w - 56, 56);
    g.fillStyle = '#ffd24a'; g.font = '900 28px "Trebuchet MS", Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('QUALITÄTS-SCHROTT', w / 2, 70);
    g.fillStyle = '#fff'; g.font = '900 25px "Trebuchet MS", Arial, sans-serif';
    g.fillText('FÜR EIN BESSERES', w / 2, 405);
    g.fillStyle = '#ffe55c'; g.font = '900 34px "Trebuchet MS", Arial, sans-serif';
    g.fillText('MORGEN!', w / 2, 446);
  });
  // 2. Rechts (Ostwand): Gelb-grünes Schredder-Poster
  addPoster(ROOM.x - 0.04, 4.6, 5.5, -Math.PI / 2, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#ffe347'); bg.addColorStop(1, '#229954');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    // Diagonale Streifen oben
    g.fillStyle = '#181b20';
    g.fillRect(26, 40, w - 52, 62);
    g.fillStyle = '#ffe347'; g.font = '900 38px "Trebuchet MS", Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('SCHREDDER', w / 2, 72);
    // Stilisierter Pfeil + Zähne in die Mitte
    g.fillStyle = '#181b20';
    g.beginPath();
    g.moveTo(w / 2 - 42, 130); g.lineTo(w / 2 + 42, 130); g.lineTo(w / 2 + 42, 210);
    g.lineTo(w / 2 + 78, 210); g.lineTo(w / 2, 295); g.lineTo(w / 2 - 78, 210); g.lineTo(w / 2 - 42, 210);
    g.closePath(); g.fill();
    g.fillStyle = '#f27d1a';
    for (let x = 74; x <= 290; x += 48) {
      g.beginPath(); g.moveTo(x, 315); g.lineTo(x + 24, 345); g.lineTo(x + 48, 315); g.closePath(); g.fill();
    }
    g.fillStyle = '#181b20'; g.fillRect(28, 378, w - 56, 84);
    g.fillStyle = '#7dff9a'; g.font = '900 32px "Trebuchet MS", Arial, sans-serif';
    g.fillText('IMMER FÜTTERN!', w / 2, 420);
  });
  // 3. Hinten (Südwand): Orange-dunkles Lost-Bitcoin-Poster
  addPoster(-7.6, 4.5, ROOM.z - 0.04, Math.PI, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#f27d1a'); bg.addColorStop(0.55, '#b83c0c'); bg.addColorStop(1, '#1a1d24');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = '#181b20'; g.fillRect(26, 40, w - 52, 62);
    g.fillStyle = '#ffd24a'; g.font = '900 33px "Trebuchet MS", Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('LOST BITCOIN?', w / 2, 72);
    // Goldene Bitcoin-Münze mit Strahlen
    g.strokeStyle = 'rgba(255,220,90,0.45)'; g.lineWidth = 10;
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * 86, 232 + Math.sin(a) * 86);
      g.lineTo(w / 2 + Math.cos(a) * 124, 232 + Math.sin(a) * 124); g.stroke();
    }
    g.fillStyle = '#ffd24a'; g.beginPath(); g.arc(w / 2, 232, 76, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#fff5b8'; g.lineWidth = 6; g.beginPath(); g.arc(w / 2, 232, 64, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#8c4b00'; g.font = '900 84px "Trebuchet MS", Arial, sans-serif';
    g.fillText('₿', w / 2, 238);
    g.fillStyle = '#ffd24a'; g.font = '900 26px "Trebuchet MS", Arial, sans-serif';
    g.fillText('SOFORT IN DEN', w / 2, 385);
    g.fillStyle = '#fff'; g.font = '900 36px "Trebuchet MS", Arial, sans-serif';
    g.fillText('SCHREDDER!', w / 2, 430);
  });
  // 4. Links-Süd (Westwand): Knalliges Sicherheits-Poster ("SAUGER NICHT INS GESICHT!")
  addPoster(-ROOM.x + 0.04, 4.6, 7.6, Math.PI / 2, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#ff4d2e'); bg.addColorStop(0.6, '#c42416'); bg.addColorStop(1, '#1a1d24');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffe347'; g.fillRect(26, 40, w - 52, 62);
    g.fillStyle = '#181b20'; g.font = '900 30px "Trebuchet MS", Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('SICHERHEIT ZUERST', w / 2, 72);
    // Großes gelbes Warndreieck mit Sauger-Düse
    g.fillStyle = '#ffe347';
    g.strokeStyle = '#181b20'; g.lineWidth = 10; g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(w / 2, 128); g.lineTo(w / 2 + 108, 314); g.lineTo(w / 2 - 108, 314);
    g.closePath(); g.fill(); g.stroke();
    // Stilisierte Sauger-Düse + Wirbel im Dreieck
    g.fillStyle = '#181b20';
    g.fillRect(w / 2 - 48, 224, 58, 32);
    g.beginPath();
    g.moveTo(w / 2 + 10, 214); g.lineTo(w / 2 + 48, 204); g.lineTo(w / 2 + 48, 276); g.lineTo(w / 2 + 10, 266);
    g.closePath(); g.fill();
    g.strokeStyle = '#c42416'; g.lineWidth = 6;
    for (const dy of [-18, 0, 18]) {
      g.beginPath(); g.moveTo(w / 2 + 56, 240 + dy); g.lineTo(w / 2 + 78, 240 + dy * 1.35); g.stroke();
    }
    g.fillStyle = '#181b20'; g.fillRect(26, 350, w - 52, 114);
    g.fillStyle = '#ffe347'; g.font = '900 30px "Trebuchet MS", Arial, sans-serif';
    g.fillText('SAUGER NICHT', w / 2, 386);
    g.fillStyle = '#ffffff'; g.font = '900 34px "Trebuchet MS", Arial, sans-serif';
    g.fillText('INS GESICHT!', w / 2, 432);
  });
  // 5. Hinten-Ost (Südwand): Grün-goldenes Rekord-Jagd-Poster ("MEHR SCHROTT, MEHR $!")
  addPoster(7.6, 4.5, ROOM.z - 0.04, Math.PI, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#1fa85c'); bg.addColorStop(0.6, '#0f5c35'); bg.addColorStop(1, '#141a20');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    // Strahlen-Hintergrund
    g.fillStyle = 'rgba(255, 226, 92, 0.16)';
    for (let i = 0; i < 10; i++) {
      const a0 = (i * Math.PI * 2) / 10;
      const a1 = a0 + Math.PI / 14;
      g.beginPath();
      g.moveTo(w / 2, 238);
      g.lineTo(w / 2 + Math.cos(a0) * 240, 238 + Math.sin(a0) * 240);
      g.lineTo(w / 2 + Math.cos(a1) * 240, 238 + Math.sin(a1) * 240);
      g.closePath(); g.fill();
    }
    g.fillStyle = '#181b20'; g.fillRect(26, 40, w - 52, 62);
    g.fillStyle = '#ffd24a'; g.font = '900 36px "Trebuchet MS", Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('REKORD-JAGD', w / 2, 72);
    // Aufsteigende Balken + Dollar-Medaille
    g.fillStyle = '#7dff9a';
    g.fillRect(68, 278, 42, 66);
    g.fillRect(124, 242, 42, 102);
    g.fillRect(180, 198, 42, 146);
    g.fillStyle = '#ffd24a';
    g.beginPath(); g.arc(274, 224, 58, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#181b20'; g.lineWidth = 7; g.stroke();
    g.fillStyle = '#181b20'; g.font = '900 76px "Trebuchet MS", Arial, sans-serif';
    g.fillText('$', 274, 230);
    g.fillStyle = '#181b20'; g.fillRect(26, 366, w - 52, 98);
    g.fillStyle = '#ffffff'; g.font = '900 28px "Trebuchet MS", Arial, sans-serif';
    g.fillText('MEHR SCHROTT,', w / 2, 398);
    g.fillStyle = '#ffd24a'; g.font = '900 36px "Trebuchet MS", Arial, sans-serif';
    g.fillText('MEHR $!', w / 2, 438);
  });

  // Schilder
  const sign = (text, w, h, x, y, z, ry, bg, fg) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), signMaterial(text, w, h, bg, fg));
    m.position.set(x, y, z); m.rotation.y = ry; scene.add(m);
  };
  sign('LIEFERUNG', 6, 1.2, 0, GATE.h + 1.5, -ROOM.z + 0.02, 0, '#1b1b1b', '#ffb02e');
  sign('AUFZUG', 3, 0.8, -ROOM.x + 0.02, EL.h + 1.4, 0, Math.PI / 2, '#1b1b1b', '#5fd16a');
  sign('SCHROTTWERK', 10, 1.8, 0, 6, ROOM.z - 0.02, Math.PI, '#0f3a22', '#ffb02e');
  sign('SCHREDDER', 3, 0.7, 11.95, 5, -2, -Math.PI / 2, '#1b1b1b', '#3aa0ff');
  // ---------- Boden-Pfeil-Decals & gestrichelte Wege-Markierungen (geteilte Textur/Geometrie) ----------
  const routeYaw = Math.atan2(-5.4, 5.4); // zeigt diagonal von Lieferzone (0,-10.5) Richtung Schredder (8.5,-2)
  const routeLabel = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 1.05),
    new THREE.MeshBasicMaterial({
      map: floorRouteLabelTexture(),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  routeLabel.rotation.order = 'YXZ';
  routeLabel.rotation.set(-Math.PI / 2, routeYaw, 0);
  routeLabel.position.set(3.2, 0.016, -6.9);
  scene.add(routeLabel);

  const floorDummy = new THREE.Object3D();
  floorDummy.rotation.order = 'YXZ';

  const isOverPit = (px, pz, pad = 2.95) => {
    if (!PIT) return false;
    if (Math.hypot(px - PIT.x, pz - PIT.z) < pad) return true;
    // Zähl-Säule neben dem Schacht (+3.10, +0.82)
    if (Math.hypot(px - (PIT.x + 3.10), pz - (PIT.z + 0.82)) < 1.15) return true;
    return false;
  };

  // Instanzierte Boden-Chevron-Pfeile (1 Draw-Call für alle Richtungs-Pfeile)
  const chevronSpecs = [
    { x: 1.5,  z: -8.6, yaw: routeYaw, s: 1.05 },
    { x: 4.8,  z: -5.3, yaw: routeYaw, s: 1.05 },
    { x: 6.1,  z: -3.6, yaw: Math.atan2(-1.6, 2.4), s: 1.05 },
    { x: -7.8, z: -0.2, yaw: 0.08, s: 0.95 }, // Vom Aufzug Richtung Hallenmitte / Schredder
    { x: -3.6, z: -0.7, yaw: 0.10, s: 0.95 },
    { x: 1.6,  z: -1.3, yaw: 0.08, s: 0.95 },
  ].filter((c) => !isOverPit(c.x, c.z, 3.0));
  if (PIT) {
    // 4 dezente gelbe Pfeile rund um den Abgabe-Schacht, die nach innen zeigen
    const pitArrowAngles = [
      Math.PI * 0.5,   // von Süden (Spieler-Start) nach Norden (-Z)
      -Math.PI * 0.5,  // von Norden (Liefertor) nach Süden (+Z)
      Math.PI,         // von Westen (Aufzug/Presse) nach Osten (+X)
      Math.PI * 0.78,  // von Süd-Westen Richtung Mitte
    ];
    const arrowR = 3.22;
    for (const a of pitArrowAngles) {
      const ax = PIT.x + Math.cos(a) * arrowR;
      const az = PIT.z + Math.sin(a) * arrowR;
      if (Math.hypot(ax - (PIT.x + 3.10), az - (PIT.z + 0.82)) < 1.25) continue;
      const dirX = PIT.x - ax;
      const dirZ = PIT.z - az;
      chevronSpecs.push({ x: ax, z: az, yaw: Math.atan2(-dirZ, dirX), s: 0.92 });
    }
  }
  const chevronMat = new THREE.MeshBasicMaterial({
    map: floorChevronTexture(),
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const chevronMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.15, 1.15), chevronMat, chevronSpecs.length);
  chevronSpecs.forEach(({ x, z, yaw, s }, i) => {
    floorDummy.position.set(x, 0.016, z);
    floorDummy.rotation.set(-Math.PI / 2, yaw, 0);
    floorDummy.scale.set(s, s, 1);
    floorDummy.updateMatrix();
    chevronMesh.setMatrixAt(i, floorDummy.matrix);
  });
  chevronMesh.instanceMatrix.needsUpdate = true;
  chevronMesh.computeBoundingSphere();
  scene.add(chevronMesh);

  // Gestrichelte Wege-Markierungen auf dem Betonboden (1 Draw-Call für alle Striche)
  const dashTransforms = [];
  const pushDashedLine = (x0, z0, x1, z1, step = 1.35) => {
    const dx = x1 - x0, dz = z1 - z0;
    const dist = Math.hypot(dx, dz);
    const count = Math.max(1, Math.floor(dist / step));
    const yaw = Math.atan2(-dz, dx);
    for (let i = 0; i < count; i++) {
      const t = (i + 0.5) / count;
      const px = x0 + dx * t;
      const pz = z0 + dz * t;
      if (isOverPit(px, pz, 2.95)) continue;
      dashTransforms.push({ x: px, z: pz, yaw });
    }
  };
  // Zwei parallele Leitlinien von der Lieferzone zum Schredder + Leitlinie vom Aufzug
  pushDashedLine(2.6, -9.8, 6.9, -5.5, 1.35);
  pushDashedLine(0.6, -7.8, 4.9, -3.5, 1.35);
  pushDashedLine(-9.8, -1.4, 4.8, -2.6, 1.55);
  pushDashedLine(-9.8, 1.2, 4.8, 0.0, 1.55);

  const dashMat = new THREE.MeshBasicMaterial({
    color: 0xf5c518,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const dashMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.72, 0.11), dashMat, dashTransforms.length);
  dashTransforms.forEach(({ x, z, yaw }, i) => {
    floorDummy.position.set(x, 0.014, z);
    floorDummy.rotation.set(-Math.PI / 2, yaw, 0);
    floorDummy.scale.set(1, 1, 1);
    floorDummy.updateMatrix();
    dashMesh.setMatrixAt(i, floorDummy.matrix);
  });
  dashMesh.instanceMatrix.needsUpdate = true;
  dashMesh.computeBoundingSphere();
  scene.add(dashMesh);

  // ---------- Wand-Kabelkanäle & Stromkästen mit grünen/orangen Status-LEDs (InstancedMesh) ----------
  const instDummy = new THREE.Object3D();
  const buildInstancedBoxes = (matRef, entries, castShadow = false) => {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), matRef, entries.length);
    im.castShadow = castShadow;
    im.receiveShadow = true;
    entries.forEach(({ x, y, z, sx, sy, sz, ry = 0, color }, i) => {
      if (color !== undefined) im.setColorAt(i, new THREE.Color(color));
      instDummy.position.set(x, y, z);
      instDummy.rotation.set(0, ry, 0);
      instDummy.scale.set(sx, sy, sz);
      instDummy.updateMatrix();
      im.setMatrixAt(i, instDummy.matrix);
    });
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    scene.add(im);
    return im;
  };

  const powerMat = mat(0xffffff, 0.5, 0.45);
  const ledMat = new THREE.MeshBasicMaterial();

  // 6 Wand-Stromkästen an freien Stellen unterhalb der Trennleiste (y = 1.55)
  const powerBoxes = [
    { x: ROOM.x - 0.14,  y: 1.52, z: -4.8, ry: -Math.PI / 2 }, // Ostwand bei Schredder
    { x: ROOM.x - 0.14,  y: 1.52, z:  0.4, ry: -Math.PI / 2 }, // Ostwand bei Schmelzofen
    { x: -ROOM.x + 0.14, y: 1.52, z: -4.6, ry:  Math.PI / 2 }, // Westwand nördlich Aufzug
    { x: -ROOM.x + 0.14, y: 1.52, z:  4.4, ry:  Math.PI / 2 }, // Westwand südlich Aufzug
    { x: 5.2,            y: 1.52, z: -ROOM.z + 0.14, ry: 0 },        // Nordwand rechts vom Tor
    { x: 5.6,            y: 1.52, z:  ROOM.z - 0.14, ry: Math.PI },  // Südwand rechts
  ];

  // Horizontale Haupt-Kabelkanäle (y = 2.26, direkt über der weißen Trennleiste) + vertikale Abzweige
  const conduits = [
    { x: ROOM.x - 0.07,  y: 2.26, z: 0, sx: 0.10, sy: 0.12, sz: ROOM.z * 2 - 2.0 },
    { x: -ROOM.x + 0.07, y: 2.26, z: -(EL.w / 2 + (ROOM.z - EL.w / 2) / 2), sx: 0.10, sy: 0.12, sz: ROOM.z - EL.w / 2 - 1.0 },
    { x: -ROOM.x + 0.07, y: 2.26, z:  (EL.w / 2 + (ROOM.z - EL.w / 2) / 2), sx: 0.10, sy: 0.12, sz: ROOM.z - EL.w / 2 - 1.0 },
    { x: -6.65, y: 2.26, z: ROOM.z - 0.07, sx: 8.7, sy: 0.12, sz: 0.10 },
    { x: 6.65, y: 2.26, z: ROOM.z - 0.07, sx: 8.7, sy: 0.12, sz: 0.10 },
    { x: (GATE.w / 2 + (ROOM.x - GATE.w / 2) / 2), y: 2.26, z: -ROOM.z + 0.07, sx: ROOM.x - GATE.w / 2 - 1.0, sy: 0.12, sz: 0.10 },
  ];
  const boxBodies = [];
  const boxStripes = [];
  const greenLeds = [];
  const orangeLeds = [];

  for (const pb of powerBoxes) {
    const nx = Math.sin(pb.ry);
    const nz = Math.cos(pb.ry);
    const tx = Math.cos(pb.ry);
    const tz = -Math.sin(pb.ry);
    // Vertikaler Kabelkanal vom Hauptkanal (y=2.26) in den Stromkasten (y=1.92)
    conduits.push({
      x: pb.x - nx * 0.05,
      y: 2.09,
      z: pb.z - nz * 0.05,
      sx: 0.09,
      sy: 0.38,
      sz: 0.09,
      ry: pb.ry,
    });
    boxBodies.push({ x: pb.x, y: pb.y, z: pb.z, sx: 0.62, sy: 0.78, sz: 0.24, ry: pb.ry });
    boxStripes.push({
      x: pb.x + nx * 0.125,
      y: pb.y - 0.26,
      z: pb.z + nz * 0.125,
      sx: 0.50,
      sy: 0.09,
      sz: 0.02,
      ry: pb.ry,
    });
    // Zwei kleine grüne + eine orange Status-LED an der Kasten-Oberseite
    for (const offset of [-0.16, -0.04]) {
      greenLeds.push({
        x: pb.x + nx * 0.13 + tx * offset,
        y: pb.y + 0.24,
        z: pb.z + nz * 0.13 + tz * offset,
        sx: 0.055,
        sy: 0.055,
        sz: 0.025,
        ry: pb.ry,
      });
    }
    orangeLeds.push({
      x: pb.x + nx * 0.13 + tx * 0.12,
      y: pb.y + 0.24,
      z: pb.z + nz * 0.13 + tz * 0.12,
      sx: 0.055,
      sy: 0.055,
      sz: 0.025,
      ry: pb.ry,
    });
  }

  const tint = (list, color) => list.map((e) => ({ ...e, color }));
  buildInstancedBoxes(powerMat, [...tint(conduits, 0x282e38), ...tint(boxBodies, 0x3a424d), ...tint(boxStripes, 0xf5b818)]);
  buildInstancedBoxes(ledMat, [...tint(greenLeds, 0x52ff7f), ...tint(orangeLeds, 0xffae3d)]);

  return colliders;
}

// Lichtschacht durchs offene Tor
export function createLightShaft(scene, { ROOM, GATE }) {
  // Einzelne Lichtlamellen vom Tor auf den Boden, laufen nach hinten weich aus
  const pos = [], col = [];
  const n = 5, len = 11, hw = GATE.w / 2;
  const quad = (a, b, e, f, k) => {
    for (const [p, i] of [[a, k], [b, k], [e, 0], [a, k], [e, 0], [f, 0]]) { pos.push(...p); col.push(i, i * 0.72, i * 0.4); }
  };
  for (let i = 0; i <= n; i++) {
    const x = -hw + (GATE.w * i) / n;
    quad([x, 0, -ROOM.z], [x, GATE.h, -ROOM.z], [x * 1.25, 1.2, -ROOM.z + len], [x * 1.25, 0, -ROOM.z + len], 0.03);
  }
  quad([-hw, GATE.h, -ROOM.z], [hw, GATE.h, -ROOM.z], [hw * 1.25, 0.4, -ROOM.z + len], [-hw * 1.25, 0.4, -ROOM.z + len], 0.03);
  quad([-hw, 0.02, -ROOM.z], [hw, 0.02, -ROOM.z], [hw * 1.3, 0.02, -ROOM.z + len], [-hw * 1.3, 0.02, -ROOM.z + len], 0.45);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  }));
  scene.add(m);
  return m;
}

// ---------- Phase 3: Überkopf-Kran-Schienen & Prestige-Themes ----------
let cachedCraneHazardCanvas = null;
function craneHazardTexture(repeatX = 1, repeatY = 1) {
  if (!cachedCraneHazardCanvas) {
    const [c, g] = canvas(128, 64);
    g.fillStyle = '#f5c518'; g.fillRect(0, 0, 128, 64);
    g.fillStyle = '#1c1c1c';
    for (let i = -64; i < 192; i += 44) {
      g.beginPath();
      g.moveTo(i, 64); g.lineTo(i + 22, 64); g.lineTo(i + 54, 0); g.lineTo(i + 32, 0);
      g.closePath(); g.fill();
    }
    cachedCraneHazardCanvas = c;
  }
  const t = tex(cachedCraneHazardCanvas, true);
  t.repeat.set(repeatX, repeatY);
  return t;
}

/**
 * Baut eine Decken-Laufkran-Konstruktion mit zwei gelb-schwarzen Laufschienen und beweglicher Kranbrücke.
 * Standardmäßig ausgeblendet (`root.visible = false`), bis `craneLevel > 0`.
 * @returns {{ root: THREE.Group, bridge: THREE.Group, railY: number }}
 */
export function buildCraneRails(scene, { ROOM } = {}) {
  const rx = Number.isFinite(ROOM?.x) ? ROOM.x : 12;
  const rz = Number.isFinite(ROOM?.z) ? ROOM.z : 15;
  const rh = Number.isFinite(ROOM?.h) ? ROOM.h : 10;

  const railY = rh - 1.35;
  const railX = rx - 1.2;
  const railLen = Math.max(4, rz * 2 - 2.4);
  const railHalfLen = railLen / 2;
  const span = Math.max(2, railX * 2 - 0.12);

  const root = new THREE.Group();
  root.name = 'craneRailsRoot';
  root.visible = false;

  // Geteilte Materialien (niedrige Draw-Calls)
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xf5b818, roughness: 0.42, metalness: 0.45 });
  const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x262c34, roughness: 0.55, metalness: 0.7 });
  const accentBlueMat = new THREE.MeshStandardMaterial({ color: 0x1d72cc, roughness: 0.35, metalness: 0.5 });
  const railHazardMat = new THREE.MeshStandardMaterial({
    map: craneHazardTexture(Math.max(4, Math.round(railLen / 1.4)), 1),
    roughness: 0.48,
    metalness: 0.35,
  });
  const bridgeHazardMat = new THREE.MeshStandardMaterial({
    map: craneHazardTexture(Math.max(4, Math.round(span / 1.4)), 1),
    roughness: 0.45,
    metalness: 0.35,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xffe066,
    emissive: 0xffb700,
    emissiveIntensity: 1.5,
    roughness: 0.2,
    metalness: 0.1,
  });

  const dummy = new THREE.Object3D();
  const makeInstanced = (geo, mat, transforms, castShadow = false) => {
    const im = new THREE.InstancedMesh(geo, mat, transforms.length);
    im.castShadow = castShadow;
    im.receiveShadow = true;
    transforms.forEach(([x, y, z, rxRot = 0, ryRot = 0, rzRot = 0], i) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(rxRot, ryRot, rzRot);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    });
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    return im;
  };

  // Zwei seitliche I-Träger-Laufschienen entlang der Z-Achse (links & rechts)
  const webGeo = new THREE.BoxGeometry(0.14, 0.24, railLen);
  const flangeGeo = new THREE.BoxGeometry(0.28, 0.05, railLen);
  root.add(makeInstanced(webGeo, railHazardMat, [
    [-railX, railY, 0],
    [railX, railY, 0],
  ]));
  root.add(makeInstanced(flangeGeo, darkSteelMat, [
    [-railX, railY + 0.145, 0],
    [railX, railY + 0.145, 0],
    [-railX, railY - 0.145, 0],
    [railX, railY - 0.145, 0],
  ]));

  // Wand-Konsolen, Halteplatten & Decken-Hänger (instanziert)
  const zStations = [-11, -7.2, -3.5, 0, 4, 7.2, 11.5].filter((z) => Math.abs(z) <= railHalfLen - 0.6);
  const beamStations = [-11, -3.5, 4, 11.5].filter((z) => Math.abs(z) <= railHalfLen - 0.6);
  const armLen = Math.max(0.2, rx - railX - 0.08);
  const armTransforms = [];
  const plateTransforms = [];
  for (const sx of [-1, 1]) {
    for (const z of zStations) {
      armTransforms.push([sx * (railX + 0.07 + armLen / 2), railY, z]);
      plateTransforms.push([sx * (rx - 0.04), railY, z]);
    }
  }
  root.add(makeInstanced(new THREE.BoxGeometry(armLen, 0.18, 0.18), darkSteelMat, armTransforms));
  root.add(makeInstanced(new THREE.BoxGeometry(0.08, 0.48, 0.34), darkSteelMat, plateTransforms));

  const hangerH = Math.max(0.2, rh - 0.4 - (railY + 0.17));
  const hangerTransforms = [];
  for (const sx of [-1, 1]) {
    for (const z of beamStations) {
      hangerTransforms.push([sx * railX, railY + 0.17 + hangerH / 2, z]);
    }
  }
  if (hangerTransforms.length) {
    root.add(makeInstanced(new THREE.BoxGeometry(0.14, hangerH, 0.16), darkSteelMat, hangerTransforms));
  }

  // Endanschläge an beiden Schienenenden
  const stopZ = Math.max(1, railHalfLen - 0.18);
  root.add(makeInstanced(new THREE.BoxGeometry(0.30, 0.34, 0.24), yellowMat, [
    [-railX, railY + 0.32, -stopZ],
    [-railX, railY + 0.32, stopZ],
    [railX, railY + 0.32, -stopZ],
    [railX, railY + 0.32, stopZ],
  ]));

  // Bewegliche gelbe Kranbrücke (fährt entlang Z)
  const bridge = new THREE.Group();
  bridge.name = 'craneBridge';
  bridge.position.set(0, railY, 0);
  bridge.userData = {
    railX,
    railY,
    span,
    minZ: -(railHalfLen - 1.4),
    maxZ: railHalfLen - 1.4,
  };

  const girderGeo = new THREE.BoxGeometry(span, 0.30, 0.26);
  const stripeGeo = new THREE.BoxGeometry(Math.max(1, span - 0.6), 0.10, 0.025);
  for (const sz of [-1, 1]) {
    const girder = new THREE.Mesh(girderGeo, yellowMat);
    girder.position.set(0, 0.28, sz * 0.58);
    girder.castShadow = true;
    girder.receiveShadow = true;
    bridge.add(girder);

    const stripe = new THREE.Mesh(stripeGeo, bridgeHazardMat);
    stripe.position.set(0, 0.28, sz * 0.725);
    bridge.add(stripe);
  }

  // Blaue Laufkatzen-Kopfträger (End-Trucks) & dunkle Stahlräder auf den Schienen
  const truckGeo = new THREE.BoxGeometry(0.36, 0.24, 1.76);
  for (const sx of [-1, 1]) {
    const truck = new THREE.Mesh(truckGeo, accentBlueMat);
    truck.position.set(sx * railX, 0.29, 0);
    truck.receiveShadow = true;
    bridge.add(truck);
  }

  const wheelGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.16, 12);
  bridge.add(makeInstanced(wheelGeo, darkSteelMat, [
    [-railX, 0.28, -0.58, 0, 0, Math.PI / 2],
    [-railX, 0.28, 0.58, 0, 0, Math.PI / 2],
    [railX, 0.28, -0.58, 0, 0, Math.PI / 2],
    [railX, 0.28, 0.58, 0, 0, Math.PI / 2],
  ]));

  // Querstreben zwischen den beiden Brückenträgern
  const braceX = Math.max(0.8, railX - 1.4);
  const midX = railX * 0.42;
  bridge.add(makeInstanced(new THREE.BoxGeometry(0.16, 0.14, 0.92), darkSteelMat, [
    [-braceX, 0.28, 0],
    [braceX, 0.28, 0],
    [-midX, 0.28, 0],
    [midX, 0.28, 0],
  ]));

  // Zwei Warnleuchten an der Unterseite der Brücke
  const beaconGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.16, 10);
  const beaconX = Math.max(0.6, railX - 0.7);
  for (const sx of [-1, 1]) {
    const b = new THREE.Mesh(beaconGeo, beaconMat);
    b.position.set(sx * beaconX, 0.10, 0);
    bridge.add(b);
    addGlowHalo(bridge, { color: 0xffc845, size: 1.4, opacity: 0.34, pos: [sx * beaconX, 0.04, 0] });
  }

  root.add(bridge);
  if (scene?.add) scene.add(root);
  return { root, bridge, railY };
}

const TIER_THEMES = {
  1: {
    name: 'Can-Em-All Classic',
    upper: 0xf27d1a,
    lower: 0x219653,
    fog: 0xe88a45,
    bg: 0xef9045,
    exposure: 1.12,
    envIntensity: 0.85,
    led: 0xd8f8ff,
    ledEmissive: 0xd8f8ff,
    ledIntensity: 1.4,
    ledHalo: 0xa4f2ff,
  },
  2: {
    name: 'High-Tech-Werk',
    upper: 0x1b6ca8,
    lower: 0x1fa87a,
    fog: 0x9ad1f5,
    bg: 0x9ad1f5,
    exposure: 1.18,
    envIntensity: 0.95,
    led: 0x4ff6ff,
    ledEmissive: 0x00e5ff,
    ledIntensity: 2.1,
    ledHalo: 0x38ecff,
  },
  3: {
    name: 'Mega-Recycling-Zentrale',
    upper: 0x1f242c,
    lower: 0xc97b14,
    fog: 0xd99b38,
    bg: 0xd99b38,
    exposure: 1.22,
    envIntensity: 1.05,
    led: 0xffe07a,
    ledEmissive: 0xffb700,
    ledIntensity: 2.0,
    ledHalo: 0xffcc44,
  },
};

/**
 * Passt die Hallen-Optik an die Prestige-Werk-Stufe (`tier = 1, 2, 3+`) an.
 * Optionale `refs`: `{ upperWallMats, lowerWallMats, pipeLedMat }`.
 */
export function applyTierTheme(scene, renderer, tier, refs = {}) {
  const numTier = Number(tier);
  const t = Number.isFinite(numTier) ? numTier : 1;
  const key = t >= 3 ? 3 : (t === 2 ? 2 : 1);
  const theme = TIER_THEMES[key];

  if (scene?.fog?.color?.setHex) scene.fog.color.setHex(theme.fog);
  if (scene?.background?.isColor) scene.background.setHex(theme.bg);
  if (scene && Number.isFinite(theme.envIntensity)) scene.environmentIntensity = theme.envIntensity;
  if (renderer && Number.isFinite(theme.exposure)) renderer.toneMappingExposure = theme.exposure;

  const applyMatColor = (target, hex) => {
    const list = Array.isArray(target) ? target : (target ? [target] : []);
    for (const item of list) {
      const mat = item?.isMaterial ? item : item?.material;
      if (mat?.color?.setHex) mat.color.setHex(hex);
    }
  };

  applyMatColor(refs?.upperWallMats, theme.upper);
  applyMatColor(refs?.lowerWallMats, theme.lower);

  const ledTarget = refs?.pipeLedMat || scene?.userData?.pipeLedMat;
  const ledList = Array.isArray(ledTarget) ? ledTarget : (ledTarget ? [ledTarget] : []);
  for (const item of ledList) {
    const mat = item?.isMaterial ? item : item?.material;
    if (!mat) continue;
    if (mat.color?.setHex) mat.color.setHex(theme.led);
    if (mat.emissive?.setHex) mat.emissive.setHex(theme.ledEmissive);
    if ('emissiveIntensity' in mat) mat.emissiveIntensity = theme.ledIntensity;
  }

  const haloMat = scene?.userData?.pipeLedHaloMat;
  if (haloMat?.color?.setHex) haloMat.color.setHex(theme.ledHalo);

  return { tier: key, ...theme };
}

// ---------- Partikel ----------
function softDot() {
  const [c, g] = canvas(64, 64);
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
const dotTex = softDot();

export class Particles {
  constructor(scene, { max = 80, size = 0.1, gravity = 9 }) {
    this.max = max; this.gravity = gravity;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);      // Restzeit
    this.span = new Float32Array(max);      // Gesamtzeit
    this.base = new Float32Array(max * 3);  // Grundfarbe
    this.next = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      size, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
    }));
    this.points.frustumCulled = false;
    for (let i = 0; i < max; i++) this.pos[i * 3 + 1] = -100;
    scene.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, life, color) {
    const i = this.next; this.next = (this.next + 1) % this.max;
    const c = new THREE.Color(color);
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3);
    this.base.set([c.r, c.g, c.b], i * 3);
    this.life[i] = this.span[i] = life;
  }
  burst(x, y, z, n, speed, life, color) {
    for (let k = 0; k < n; k++) this.emit(x, y, z, rand(-speed, speed), rand(speed * 0.3, speed * 1.2), rand(-speed, speed), rand(life * 0.6, life), color);
  }
  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) { this.col[i * 3] = this.col[i * 3 + 1] = this.col[i * 3 + 2] = 0; continue; }
      this.life[i] -= dt;
      const f = Math.max(0, this.life[i] / this.span[i]);
      this.vel[i * 3 + 1] -= this.gravity * dt;
      for (let a = 0; a < 3; a++) {
        this.pos[i * 3 + a] += this.vel[i * 3 + a] * dt;
        this.col[i * 3 + a] = this.base[i * 3 + a] * f;
      }
      if (this.pos[i * 3 + 1] < 0.02) { this.pos[i * 3 + 1] = 0.02; this.vel[i * 3 + 1] *= -0.3; }
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}

// Staubflocken, die im Licht schweben
export function createDust(scene, { ROOM }) {
  const n = CONFIG.graphics.dustMotes;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) pos.set([rand(-ROOM.x, ROOM.x), rand(0.3, ROOM.h - 1), rand(-ROOM.z, ROOM.z)], i * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.07, map: dotTex, color: 0xffe3b8, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  pts.frustumCulled = false;
  scene.add(pts);
  let t = 0;
  return (dt) => {
    t += dt;
    for (let i = 0; i < n; i++) {
      pos[i * 3] += Math.sin(t * 0.3 + i) * 0.1 * dt;
      pos[i * 3 + 1] += (0.05 + 0.04 * Math.sin(i)) * dt;
      pos[i * 3 + 2] += Math.cos(t * 0.25 + i * 1.7) * 0.1 * dt;
      if (pos[i * 3 + 1] > ROOM.h - 0.5) pos[i * 3 + 1] = 0.3;
    }
    geo.attributes.position.needsUpdate = true;
  };
}

// ---------- Fabrik-Ambiente-Audio (dezent, erst nach User-Geste starten) ----------
/**
 * Erzeugt einen sehr dezenten, angenehmen industriellen Hintergrundton
 * (tiefes weiches Brummen + leises Luft-/Band-Rauschen über Web Audio).
 * Startet erst sauber bei Aufruf von `start()` nach einer User-Geste.
 *
 * @param {AudioContext|null} [audioCtx=null]
 * @param {{ volume?: number, maxGain?: number, muted?: boolean }} [options]
 * @returns {{
 *   start: (ctx?: AudioContext) => boolean,
 *   stop: () => void,
 *   setMuted: (muted: boolean) => void,
 *   isMuted: () => boolean,
 *   setVolume: (v: number) => void,
 *   getVolume: () => number,
 *   isRunning: () => boolean,
 *   dispose: () => void,
 * }}
 */
export function createFactoryAmbience(audioCtx = null, options = {}) {
  let ctx = audioCtx || null;
  const maxGain = Number.isFinite(options.maxGain) && options.maxGain > 0 ? options.maxGain : 0.12;
  let volume = Number.isFinite(options.volume) ? Math.max(0, Math.min(1, options.volume)) : 0.45;
  let muted = Boolean(options.muted);
  let running = false;

  let masterGain = null;
  let nodes = [];

  const targetGain = () => (muted || volume <= 0 ? 0.0001 : Math.max(0.0001, volume * maxGain));

  const applyGain = (timeConstant = 0.12) => {
    if (!ctx || !masterGain || ctx.state === 'closed') return;
    try {
      masterGain.gain.setTargetAtTime(targetGain(), ctx.currentTime, timeConstant);
    } catch (err) {
      /* AudioContext evtl. noch nicht bereit */
    }
  };

  const buildNodes = () => {
    if (!ctx || ctx.state === 'closed') return false;

    masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    masterGain.connect(ctx.destination);

    // 1. Tiefes, weiches Maschinen-Brummen (55 Hz Sinus + leicht verstimmtes 110.4 Hz Dreieck)
    const humOsc1 = ctx.createOscillator();
    humOsc1.type = 'sine';
    humOsc1.frequency.value = 55;

    const humOsc2 = ctx.createOscillator();
    humOsc2.type = 'triangle';
    humOsc2.frequency.value = 110.4;

    const humOsc2Gain = ctx.createGain();
    humOsc2Gain.gain.value = 0.28;

    const humFilter = ctx.createBiquadFilter();
    humFilter.type = 'lowpass';
    humFilter.frequency.value = 160;
    humFilter.Q.value = 0.7;

    // Sehr langsamer LFO für sanftes Hallen-Atmen
    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.11;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 18;
    lfo.connect(lfoDepth).connect(humFilter.frequency);

    const humGain = ctx.createGain();
    humGain.gain.value = 0.32;

    humOsc1.connect(humFilter);
    humOsc2.connect(humOsc2Gain).connect(humFilter);
    humFilter.connect(humGain).connect(masterGain);

    // 2. Leises Luft-/Förderband-Rauschen (nahtlos gelooptes, geglättetes Rauschen)
    const sampleRate = ctx.sampleRate || 44100;
    const durSec = 3;
    const len = Math.max(1024, Math.floor(sampleRate * durSec));
    const noiseBuf = ctx.createBuffer(1, len, sampleRate);
    const data = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.92 + white * 0.08;
      data[i] = last * 2.4;
    }
    // Nahtloser Crossfade an den Loop-Enden, damit kein Knackser entsteht
    const fade = Math.min(2048, Math.floor(len * 0.05));
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      const tailIdx = len - fade + i;
      data[tailIdx] = data[tailIdx] * (1 - t) + data[i] * t;
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;

    const airBand = ctx.createBiquadFilter();
    airBand.type = 'bandpass';
    airBand.frequency.value = 420;
    airBand.Q.value = 0.9;

    const airLow = ctx.createBiquadFilter();
    airLow.type = 'lowpass';
    airLow.frequency.value = 1100;

    const airGain = ctx.createGain();
    airGain.gain.value = 0.22;

    noiseSrc.connect(airBand).connect(airLow).connect(airGain).connect(masterGain);

    humOsc1.start();
    humOsc2.start();
    lfo.start();
    noiseSrc.start();

    nodes = [humOsc1, humOsc2, humOsc2Gain, humFilter, lfo, lfoDepth, humGain, noiseSrc, airBand, airLow, airGain, masterGain];
    return true;
  };

  const start = (nextCtx) => {
    if (nextCtx) ctx = nextCtx;
    if (!ctx || ctx.state === 'closed') return false;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (!running) {
      if (!buildNodes()) return false;
      running = true;
    }
    applyGain(0.25);
    return true;
  };

  const stop = () => {
    if (!running) return;
    running = false;
    const oldNodes = nodes;
    const oldMaster = masterGain;
    const oldCtx = ctx;
    nodes = [];
    masterGain = null;
    if (oldCtx && oldMaster && oldCtx.state !== 'closed') {
      try {
        oldMaster.gain.setTargetAtTime(0.0001, oldCtx.currentTime, 0.04);
      } catch (err) { /* ignorieren */ }
    }
    const cleanup = () => {
      for (const n of oldNodes) {
        try { if (typeof n.stop === 'function') n.stop(); } catch (err) { /* bereits gestoppt */ }
        try { if (typeof n.disconnect === 'function') n.disconnect(); } catch (err) { /* ignorieren */ }
      }
    };
    if (typeof setTimeout === 'function') setTimeout(cleanup, 180);
    else cleanup();
  };

  const setMuted = (nextMuted) => {
    muted = Boolean(nextMuted);
    if (running) applyGain(0.08);
  };

  const setVolume = (v) => {
    if (!Number.isFinite(Number(v))) return;
    volume = Math.max(0, Math.min(1, Number(v)));
    if (running) applyGain(0.08);
  };

  return {
    start,
    stop,
    setMuted,
    isMuted: () => muted,
    setVolume,
    getVolume: () => volume,
    isRunning: () => running,
    dispose: stop,
  };
}

