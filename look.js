// Look der Halle im Stil von "Can 'Em All": Farbpaneele, Fliesen-Umgebung, Flammen-Grube, Anzeigetafel.
// Regel: möglichst alles Statische landet in EINEM Mesh (Vertex-Farben), damit die Draw Calls niedrig bleiben.
import * as THREE from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';
import { applyStylizedRim, applyInteriorEnv } from './visuals.js';

const SLOTS = { lower: 0, cream: 1, upper: 2, top: 3, seam: 4 };   // Farben, die mit der Werk-Stufe wechseln
const STEEL = 0x3c4a60, DARK = 0x1c222c, YELLOW = 0xffc414;

/** Sammelt Dreiecke mit Farbe; `slot` >= 0 heißt: Farbe kommt aus dem Hallen-Theme. */
class Builder {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.slot = []; }
  tri(a, b, c, na, nb, nc, color, shade = [1, 1, 1], slot = -1) {
    this.pos.push(...a, ...b, ...c); this.nor.push(...na, ...nb, ...nc);
    for (const s of shade) { this.col.push(color.r * s, color.g * s, color.b * s); this.slot.push(slot); }
  }
  add(geo, color, slot = -1) {
    const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position, n = g.attributes.normal, c = new THREE.Color(color);
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i)); this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      this.col.push(c.r, c.g, c.b); this.slot.push(slot);
    }
  }
  box(w, h, d, x, y, z, color, slot = -1, rot = null) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)));
    this.add(g.translate(x, y, z), color, slot);
  }
  /** Rechteck mit runden Ecken und Fase. `P(u, v, d)` bildet Wandkoordinaten auf die Welt ab (d = Höhe über der Wand). */
  panel(P, u0, u1, v0, v1, { r = 0.32, depth = 0.07, bevel = 0.07, slot = -1, color = 0xffffff, bolts = false } = {}) {
    if (u1 - u0 < 0.25 || v1 - v0 < 0.25) return;
    r = Math.min(r, (u1 - u0) / 2.2, (v1 - v0) / 2.2);
    const o = P(0, 0, 0), dir = (a) => P(...a).map((x, i) => x - o[i]);
    const N = dir([0, 0, 1]), flip = new THREE.Vector3(...dir([1, 0, 0])).cross(new THREE.Vector3(...dir([0, 1, 0]))).dot(new THREE.Vector3(...N)) < 0;
    const c = new THREE.Color(color), outer = [], inner = [], nrm = [], SEG = 5;
    for (const [cu, cv, a0] of [[u1 - r, v1 - r, 0], [u0 + r, v1 - r, 1], [u0 + r, v0 + r, 2], [u1 - r, v0 + r, 3]]) {
      for (let i = 0; i <= SEG; i++) {
        const a = (a0 + i / SEG) * Math.PI / 2, x = Math.cos(a), y = Math.sin(a), ri = r - bevel;
        outer.push([cu + x * r, cv + y * r, 0]); inner.push([cu + x * ri, cv + y * ri, depth]);
        nrm.push(dir([x * 0.75, y * 0.75, 0.66]));
      }
    }
    const sh = (v) => 0.9 + 0.12 * (v - v0) / (v1 - v0);        // unten einen Hauch dunkler
    const put = (a, b, d, na, nb, nd, k) => {
      const w = [a, b, d].map((q) => P(...q)), s = [a, b, d].map((q) => sh(q[1]) * k);
      if (flip) this.tri(w[0], w[2], w[1], na, nd, nb, c, [s[0], s[2], s[1]], slot); else this.tri(...w, na, nb, nd, c, s, slot);
    };
    const mid = [(u0 + u1) / 2, (v0 + v1) / 2, depth], n = outer.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      put(mid, inner[i], inner[j], N, N, N, 1);
      put(outer[i], outer[j], inner[j], nrm[i], nrm[j], nrm[j], 0.93);
      put(outer[i], inner[j], inner[i], nrm[i], nrm[j], nrm[i], 0.93);
    }
    if (bolts) {
      for (const bu of [u0 + 0.3, u1 - 0.3]) for (const bv of [v0 + 0.3, v1 - 0.3]) {
        const R = 0.055;
        for (let i = 0; i < 6; i++) {
          const a = i * Math.PI / 3, b = a + Math.PI / 3, z = depth + 0.012;
          put([bu, bv, z], [bu + Math.cos(a) * R, bv + Math.sin(a) * R, z], [bu + Math.cos(b) * R, bv + Math.sin(b) * R, z], N, N, N, 0.62);
        }
      }
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

/** Ersetzt InstancedMeshes einer Gruppe durch normale Meshes, damit sie danach gebündelt werden können. */
export function expandInstances(group) {
  const m4 = new THREE.Matrix4();
  for (const im of group.children.filter((o) => o.isInstancedMesh)) {
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, m4);
      const m = new THREE.Mesh(im.geometry, im.material);
      m.applyMatrix4(m4); m.castShadow = im.castShadow; m.receiveShadow = im.receiveShadow;
      group.add(m);
    }
    group.remove(im);
  }
}

/** Bündelt leuchtende, einfarbige Meshes (Lampen, Lichtbänder) aus mehreren Gruppen in 1 unbeleuchtetes Mesh. */
export function mergeLamps(scene, groups, isLamp) {
  const list = [];
  for (const root of groups) { root?.updateMatrixWorld(true); root?.traverse((o) => { if (o.isMesh && !o.userData.dynamic && isLamp(o.material)) list.push(o); }); }
  const geos = list.map((o) => {
    const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
    const c = o.material.isMeshBasicMaterial ? o.material.color : o.material.emissive, n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    o.parent.remove(o);
    return g;
  });
  if (!geos.length) return null;
  const mesh = new THREE.Mesh(mergeGeometries(geos), new THREE.MeshBasicMaterial({ vertexColors: true }));
  mesh.name = 'mergedLamps';
  scene.add(mesh);
  return mesh;
}

/** Macht stumpfe Modell-Farben satter (vor dem Bündeln aufrufen). Graue Stahlteile bleiben fast gleich. */
export function punchColors(root) {
  const seen = new Set(), hsl = {};
  root.traverse((o) => {
    const m = o.material;
    if (!o.isMesh || !m?.isMeshStandardMaterial || seen.has(m)) return;
    seen.add(m);
    if (m.map) return;
    m.color.getHSL(hsl);
    if (hsl.s > 0.35) m.color.setHSL(hsl.h, Math.min(1, hsl.s * 1.25 + 0.05), Math.min(0.62, hsl.l * 1.18));
    else m.color.multiplyScalar(1.12);
  });
}

/** Dunkles Rolltor mit Lamellen und Warnstreifen unten. */
export function rollDoorTexture(flip = false) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#7088ab'; g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 400; y += 50) {
    g.fillStyle = '#93abcd'; g.fillRect(0, y, 512, 7);
    g.fillStyle = '#46597a'; g.fillRect(0, y + 42, 512, 8);
  }
  g.save(); g.beginPath(); g.rect(0, 400, 512, 112); g.clip();
  g.fillStyle = '#ffc414'; g.fillRect(0, 400, 512, 112); g.fillStyle = '#1c222c';
  for (let i = -128; i < 640; i += 128) {
    const k = flip ? -1 : 1, x = flip ? 512 - i : i;
    g.beginPath(); g.moveTo(x, 512); g.lineTo(x + k * 64, 512); g.lineTo(x + k * 150, 400); g.lineTo(x + k * 86, 400); g.fill();
  }
  g.restore();
  g.fillStyle = '#1c222c'; g.fillRect(0, 392, 512, 10);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

const flameVertex = `
attribute vec4 aBase; attribute vec4 aSize; attribute float aShade;
uniform float uTime; uniform float uBoost;
varying vec3 vCol;
void main() {
  float ph = aBase.w, h = position.y, w = aSize.x, H = aSize.y;
  vec3 p = aBase.xyz;
  float heat = h;
  if (aSize.z < 0.5) {                                   // Flammenzunge: steht fest und züngelt
    float f = 0.72 + 0.2 * sin(uTime * 8.3 + ph) + 0.13 * sin(uTime * 13.7 + ph * 2.3);
    H *= f * (1.0 + uBoost * 1.15); w *= 1.0 + uBoost * 0.12;
    float sway = h * h * (0.12 + 0.1 * uBoost);
    p += vec3(position.x * w, h * H, position.z * w);
    p.x += sway * sin(uTime * 5.1 + ph + h * 2.0);
    p.z += sway * cos(uTime * 4.3 + ph * 1.7 + h * 2.0);
    heat = h * 0.9 + 0.12 * sin(ph * 3.0);
  } else {                                               // Funken-Splitter: steigt auf und wird kleiner
    float k = fract(uTime * aSize.w * (0.55 + 0.45 * uBoost) + ph);
    float s = (1.0 - k) * (0.45 + 0.85 * uBoost), a = uTime * 3.0 + ph * 9.0;
    vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * position.xz * w * s;
    p += vec3(q.x, (h - 0.5) * H * s + k * (1.15 + 1.9 * uBoost), q.y);
    p.x += 0.22 * sin(uTime * 2.2 + ph * 11.0) * k; p.z += 0.22 * cos(uTime * 1.9 + ph * 7.0) * k;
    heat = 0.35 + k * 0.6;
  }
  vec3 c = mix(vec3(1.0, 0.66, 0.05), vec3(1.0, 0.26, 0.008), smoothstep(0.1, 0.6, heat));
  vCol = mix(c, vec3(0.80, 0.055, 0.01), smoothstep(0.6, 1.05, heat)) * aShade;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const flameFragment = `
varying vec3 vCol;
void main() {
  gl_FragColor = vec4(vCol, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Low-Poly-Flammen: alle Zungen und Splitter in 1 Mesh, bewegt nur im Vertex-Shader. */
function createFlames(scene, PIT) {
  let seed = 5;
  const rnd = (a, b) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); };
  const pos = [], base = [], size = [], shade = [];
  const rings = [[0, 0.6], [0.3, 1], [0.66, 0.6]], SIDES = 5;
  const flame = (x, y, z, w, h, kind, speed = 0) => {
    const ph = kind ? rnd(0, 1) : rnd(0, 6.28), tw = rnd(0, 6.28);
    const v = (r, s) => { const a = tw + s / SIDES * Math.PI * 2; return [Math.cos(a) * rings[r][1], rings[r][0], Math.sin(a) * rings[r][1]]; };
    const put = (tri, k) => { for (const p of tri) { pos.push(...p); base.push(x, y, z, ph); size.push(w, h, kind, speed); shade.push(k); } };
    for (let s = 0; s < SIDES; s++) {
      const k = 0.86 + 0.24 * ((s * 2) % SIDES) / SIDES;
      for (let r = 0; r < 2; r++) { put([v(r, s), v(r + 1, s), v(r, s + 1)], k); put([v(r, s + 1), v(r + 1, s), v(r + 1, s + 1)], k); }
      put([v(2, s), [0, 1, 0], v(2, s + 1)], k);
    }
  };
  for (let i = 0; i < 20; i++) {                         // Kranz am Rand
    const a = (i / 20) * Math.PI * 2 + rnd(-0.08, 0.08), r = rnd(1.28, 1.56);
    flame(Math.cos(a) * r, -0.72, Math.sin(a) * r, rnd(0.15, 0.24), rnd(0.85, 1.5), 0);
  }
  for (let i = 0; i < 11; i++) flame(rnd(-0.85, 0.85), -0.95, rnd(-1.25, 1.25), rnd(0.16, 0.26), rnd(0.95, 1.6), 0);   // zwischen den Walzen
  for (let i = 0; i < 26; i++) flame(rnd(-1.2, 1.2), -0.55, rnd(-1.2, 1.2), rnd(0.05, 0.085), rnd(0.26, 0.42), 1, rnd(0.55, 1.0));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aBase', new THREE.Float32BufferAttribute(base, 4));
  g.setAttribute('aSize', new THREE.Float32BufferAttribute(size, 4));
  g.setAttribute('aShade', new THREE.Float32BufferAttribute(shade, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.4, 0), 3.2);
  const uniforms = { uTime: { value: 0 }, uBoost: { value: 0 } };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms, vertexShader: flameVertex, fragmentShader: flameFragment, side: THREE.DoubleSide }));
  mesh.name = 'pitFlames';
  mesh.position.set(PIT.x, 0, PIT.z);
  mesh.raycast = () => {};
  scene.add(mesh);
  return uniforms;
}

export function createLook(scene, { ROOM, GATE, EL, PIT, WINDOWS, rim }) {
  const b = new Builder();
  const RX = ROOM.x, RZ = ROOM.z, H = ROOM.h, T = 0.07;                 // Paneele enden genau an der alten Wandfläche

  // ---------- Wände ----------
  const walls = [
    { P: (u, v, d) => [RX + T - d, v, u], half: RZ, open: [] },
    { P: (u, v, d) => [-RX - T + d, v, u], half: RZ, open: [[-EL.w / 2, EL.w / 2, 0, EL.h]] },
    { P: (u, v, d) => [u, v, RZ + T - d], half: RX, open: [[-2, 2, 0, 3.4]] },   // Durchgang zu den Anbauten
    { P: (u, v, d) => [u, v, -RZ - T + d], half: RX, open: [
      [-GATE.w / 2, GATE.w / 2, 0, GATE.h],
      [-WINDOWS.x1, -WINDOWS.x0, WINDOWS.y0, WINDOWS.y1], [WINDOWS.x0, WINDOWS.x1, WINDOWS.y0, WINDOWS.y1],
    ] },
  ];
  const rows = [
    { v0: 0.26, v1: 1.9, w: 2.5, slot: SLOTS.lower, r: 0.3, bolts: true },
    { v0: 2.1, v1: 3.02, w: 5, slot: SLOTS.cream, r: 0.16 },
    { v0: 3.1, v1: 7.2, w: 3.75, slot: SLOTS.upper, r: 0.5, bolts: true },
    { v0: 7.28, v1: 9.94, w: 5, slot: SLOTS.top, r: 0.16 },
  ];
  const GAP = 0.035;
  const span = (P, u0, u1, row, v0 = row.v0, v1 = row.v1) => {
    if (u1 - u0 < 0.35 || v1 - v0 < 0.35) return;
    const n = Math.max(1, Math.round((u1 - u0) / row.w)), w = (u1 - u0) / n;
    for (let i = 0; i < n; i++) b.panel(P, u0 + i * w + GAP, u0 + (i + 1) * w - GAP, v0, v1, row);
  };
  for (const { P, half, open } of walls) {
    for (const row of rows) {
      const cuts = open.filter((o) => o[3] > row.v0 && o[2] < row.v1).sort((p, q) => p[0] - q[0]);
      let u = -half;
      for (const [u0, u1, v0, v1] of cuts) {
        span(P, u, u0, row);
        span(P, u0, u1, row, v1 + 0.08, row.v1);                        // Stück über der Öffnung
        span(P, u0, u1, row, row.v0, v0 - 0.08);                        // Stück darunter
        u = u1;
      }
      span(P, u, half, row);
    }
    let u = -half;                                                      // dunkle Sockelleiste
    for (const [u0, u1, v0] of [...open, [half, half, 0]]) {
      if (v0 > 0) continue;
      if (u0 - u > 0.1) b.panel(P, u, u0, 0, 0.25, { r: 0.02, bevel: 0.015, depth: T + 0.05, color: DARK });
      u = u1;
    }
  }

  // Helle Decke
  b.box(RX * 2 + 1.2, 0.4, RZ * 2 + 1.2, 0, H + 0.2, 0, 0xdfe8ef);

  // ---------- Boden-Gitterroste (dunkle Schiene mit Schlitzen, rund um Grube und Lieferzone) ----------
  const grate = (x0, z0, x1, z1) => {
    const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0), len = alongX ? x1 - x0 : z1 - z0, W = 0.62;
    const flat = (l, w, off, o2, y, color) => {                         // flaches Rechteck, l entlang der Schiene
      const g = new THREE.PlaneGeometry(alongX ? l : w, alongX ? w : l).rotateX(-Math.PI / 2);
      b.add(g.translate((alongX ? x0 + off : x0 + o2), y, (alongX ? z0 + o2 : z0 + off)), color);
    };
    flat(len, W, len / 2, 0, 0.016, 0x0d1117);
    for (const s of [-1, 1]) flat(len, 0.07, len / 2, s * W / 2, 0.026, 0x8a97a5);
    const n = Math.round(len / 0.3);
    for (let i = 0; i < n; i++) flat(0.13, W - 0.08, (i + 0.5) * len / n, 0, 0.022, 0x39434f);
  };
  grate(-RX, 5.2, RX, 5.2); grate(-RX, -6.35, RX, -6.35);
  grate(-5.75, -6.0, -5.75, 4.88); grate(5.75, -6.0, 5.75, 4.88);

  // ---------- Anzeigetafel über dem Tor ----------
  const BW = 6.5, BH = 2.5, BX = 0, BY = 7.35, BZ = -13.25, TILT = 0.13;
  const tilt = (g) => g.applyMatrix4(new THREE.Matrix4().makeRotationX(TILT).setPosition(BX, BY, BZ));
  const P = (u, v, d) => new THREE.Vector3(u, v, d).applyEuler(new THREE.Euler(TILT, 0, 0)).add(new THREE.Vector3(BX, BY, BZ)).toArray();
  b.add(tilt(new THREE.BoxGeometry(BW + 0.3, BH + 0.3, 0.3).translate(0, 0, -0.2)), STEEL);
  b.panel(P, -BW / 2 - 0.35, BW / 2 + 0.35, -BH / 2 - 0.35, BH / 2 + 0.35, { r: 0.55, depth: 0.08, bevel: 0.08, color: 0x50627e });
  for (const s of [-1, 1]) {
    b.box(0.12, H - BY - 0.8, 0.12, s * 2.6, (H + BY + 1.0) / 2, BZ - 0.3, DARK);
    for (let i = 0; i < 4; i++) {                                       // Warnstreifen an den unteren Ecken
      const g = new THREE.PlaneGeometry(0.2, 0.24); g.applyMatrix4(new THREE.Matrix4().makeShear(0, 0, 0.5, 0, 0, 0));
      b.add(tilt(g.translate(s * (2.95 - i * 0.36), -BH / 2 - 0.17, 0.09)), YELLOW);
    }
  }
  const canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = 394;
  const cg = canvas.getContext('2d'), boardTex = new THREE.CanvasTexture(canvas);
  boardTex.colorSpace = THREE.SRGBColorSpace; boardTex.anisotropy = 8;
  const screen = new THREE.Mesh(tilt(new THREE.PlaneGeometry(BW, BH).translate(0, 0, 0.095)), new THREE.MeshBasicMaterial({ map: boardTex, fog: false }));
  screen.name = 'scoreBoard';
  scene.add(screen);
  const FONT = '"Trebuchet MS", Arial, sans-serif';
  const drawBoard = (count, money) => {
    const g = cg, grad = g.createLinearGradient(0, 0, 0, 394);
    grad.addColorStop(0, '#0c3a2c'); grad.addColorStop(1, '#06231c');
    g.fillStyle = grad; g.fillRect(0, 0, 1024, 394);
    g.fillStyle = 'rgba(90,255,160,0.05)'; for (let y = 0; y < 394; y += 8) g.fillRect(0, y, 1024, 3);
    // lachende Schrott-Dose rechts
    g.save(); g.translate(872, 196); g.rotate(0.12);
    g.fillStyle = '#c9d3dc'; g.fillRect(-88, -138, 176, 276); g.fillStyle = '#f27d1a'; g.fillRect(-96, -112, 192, 224);
    g.fillStyle = '#ffd24a'; g.fillRect(-96, -112, 192, 24); g.fillRect(-96, 88, 192, 24);
    g.fillStyle = '#fff'; for (const s of [-1, 1]) { g.beginPath(); g.arc(s * 38, -24, 30, 0, 7); g.fill(); }
    g.fillStyle = '#161a21'; for (const s of [-1, 1]) { g.beginPath(); g.arc(s * 34, -20, 14, 0, 7); g.fill(); }
    g.beginPath(); g.arc(0, 18, 46, 0.15, Math.PI - 0.15); g.fill();
    g.restore();
    g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillStyle = '#5dff9d'; g.font = `900 66px ${FONT}`; g.fillText('SCHROTT HEUTE', 44, 58, 680);
    g.fillStyle = '#ffffff'; g.font = `900 220px ${FONT}`; g.fillText(count.toLocaleString('de-DE'), 38, 194, 690);
    g.fillStyle = '#ffd24a'; g.font = `900 84px ${FONT}`; g.fillText('+$' + money.toLocaleString('de-DE'), 44, 338, 680);
    boardTex.needsUpdate = true;
  };

  // ---------- Alles Statische als 1 Mesh ----------
  const geo = b.geometry(), slot = Int8Array.from(b.slot), shadeCol = Float32Array.from(b.col);
  const wallMat = applyInteriorEnv(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.0 }), ROOM);
  const hall = new THREE.Mesh(geo, wallMat);
  hall.name = 'lookHall'; hall.receiveShadow = true; hall.frustumCulled = false;
  scene.add(hall);
  const setTheme = (th) => {
    const cols = [th.lower, th.cream, th.upper, th.top, th.seam].map((c) => new THREE.Color(c)), a = geo.attributes.color;
    for (let i = 0; i < slot.length; i++) {
      const c = cols[slot[i]];
      if (c) a.setXYZ(i, c.r * shadeCol[i * 3], c.g * shadeCol[i * 3 + 1], c.b * shadeCol[i * 3 + 2]);
    }
    a.needsUpdate = true;
  };

  // ---------- Grube: Schrott-Meer und Flammen ----------
  const flames = createFlames(scene, PIT);
  new GLTFLoader().load('./assets/models/pit_scrap.glb', (gltf) => {
    const m = gltf.scene.getObjectByName('PitScrap');
    applyStylizedRim(m.material, rim);
    m.material.emissive.setHex(0xff5a10); m.material.emissiveIntensity = 0.07;   // Widerschein vom Feuer
    const prev = m.material.onBeforeCompile;
    m.material.onBeforeCompile = (sh, r) => {                                    // Schrott ruckelt, stärker bei Einwurf
      prev(sh, r);
      sh.uniforms.uTime = flames.uTime; sh.uniforms.uBoost = flames.uBoost;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uBoost;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float jig = 0.012 + 0.045 * uBoost;
          transformed.y += jig * sin(uTime * 9.0 + position.x * 5.0 + position.z * 7.0);
          transformed.x -= sign(position.x) * jig * 0.7 * (0.5 + 0.5 * sin(uTime * 6.0 + position.z * 6.0));`);
    };
    const key = m.material.customProgramCacheKey;
    m.material.customProgramCacheKey = () => key() + '_pitJig';
    m.receiveShadow = true;
    m.raycast = () => {};
    m.position.set(PIT.x, 0, PIT.z);
    scene.add(m);
  }, undefined, () => { /* ohne Datei bleibt die Grube einfach leerer */ });

  let base = null, shownCount = -1, shownMoney = -1, wait = 0;
  drawBoard(0, 0);
  return {
    hall, setTheme, flames,
    /** Pro Frame: Flammen bewegen, Tafel nur bei neuen Zahlen neu zeichnen. */
    update(dt, state, stats) {
      flames.uTime.value = (flames.uTime.value + dt) % 3600;
      const goal = Math.min(1, (state.pitSpinBoost || 0) / 1.5), u = flames.uBoost;
      u.value += (goal - u.value) * Math.min(1, dt * (goal > u.value ? 14 : 3));
      wait -= dt;
      if (wait > 0) return;
      wait = 0.15;
      const total = stats?.scrap || 0;
      if (state.day !== base?.day || state.dayStartMoney !== base.money || total < base.total) base = { day: state.day, money: state.dayStartMoney, total };
      const count = total - base.total, money = Math.max(0, Math.round(state.money - state.dayStartMoney));
      if (count === shownCount && money === shownMoney) return;
      shownCount = count; shownMoney = money;
      drawBoard(count, money);
    },
  };
}
