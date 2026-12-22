// Spielgefühl: Sog-Trichter, Funken/Späne/Münzen (alles EIN InstancedMesh), fliegende Geldzahlen, Schilder-Stapel.
// main.js ruft nur einzelne Zeilen auf; ohne Aktion ist alles unsichtbar (0 zusätzliche Draw-Calls).
import * as THREE from 'three';

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const MAX_BITS = 240;
const MAX_NUMBERS = 14;
const MAX_PLATES = 12;

// Teilchen-Arten
const SPARK = 0, CHIP = 1, COIN = 2, SUCK = 3;

const SPARK_COLORS = {
  stahl: [0xffd75a, 0xffb52a, 0xffefb0],
  kupfer: [0xff8a2a, 0xffa53c, 0x4dff8e],
  elektronik: [0x22d8ff, 0x7ceeff, 0x2f9cff],
  gold: [0xffd24a, 0xffef9a, 0xffa51a],
};
const CHIP_COLORS = { stahl: 0xaab4bf, kupfer: 0xc9733a, elektronik: 0x2f9d6a, gold: 0xffc83a };
const toColors = (list) => list.map((h) => new THREE.Color(h));
for (const k of Object.keys(SPARK_COLORS)) SPARK_COLORS[k] = toColors(SPARK_COLORS[k]);
for (const k of Object.keys(CHIP_COLORS)) CHIP_COLORS[k] = new THREE.Color(CHIP_COLORS[k]);
const COIN_COLORS = toColors([0xffc62e, 0xffd95a, 0xffb01c]);
const DUST_COLORS = toColors([0xcdb893, 0xa88f6a, 0xd8d2c4, 0xf2a14a]);

/** Material für Klang und Funken aus Schrott-Eintrag + Produktname (unbekannt = Stahl). */
export function feelMaterial(item, product) {
  if (item && typeof item === 'object' && item.bitcoin) return 'gold';
  if (product === 'kupfer') return 'kupfer';
  const type = typeof item === 'string' ? item : item?.type;
  return type === 'elektronik' || product === 'gold' ? 'elektronik' : 'stahl';
}

const CSS = `
.fl-num { position: fixed; left: 0; top: 0; pointer-events: none; z-index: 6; font-weight: 900; line-height: 1; white-space: nowrap; letter-spacing: -.5px; will-change: transform, opacity; visibility: hidden;
  text-shadow: -3px 0 #12151a, 3px 0 #12151a, 0 -3px #12151a, 0 3px #12151a, -2px -2px #12151a, 2px -2px #12151a, -2px 2px #12151a, 2px 2px #12151a, 0 6px 0 #12151a; }
.fl-num::after { display: block; font-size: .42em; letter-spacing: 1.5px; text-align: center; margin-top: 1px; }
.fl-num.normal { color: #74f35c; }
.fl-num.crit { color: #ff9430; } .fl-num.crit::after { content: 'CRIT!'; color: #fff0c9; }
.fl-num.bitcoin { color: #ffd42e; } .fl-num.bitcoin::after { content: 'BITCOIN!'; color: #fff; }
.fl-num.press { color: #5bbcff; } .fl-num.press::after { content: 'PRESSE!'; color: #e4f3ff; }
@keyframes flPulseA { 0% { transform: skewX(-7deg) scale(1); } 35% { transform: skewX(-7deg) scale(1.09) rotate(-1.2deg); border-color: #ffd24a; } 100% { transform: skewX(-7deg) scale(1); } }
@keyframes flPulseB { 0% { transform: skewX(-7deg) scale(1); } 35% { transform: skewX(-7deg) scale(1.09) rotate(1.2deg); border-color: #ffd24a; } 100% { transform: skewX(-7deg) scale(1); } }
#money-card { transform-origin: 20% 50%; }
#fl-pile { position: relative; width: 262px; height: 0; }
#fl-pile.on { height: 128px; }
.fl-plate { position: absolute; min-width: 62px; padding: 2px 9px 3px; border-radius: 5px; border: 2px solid #161a21; background: #f5f2e8; color: #1b2027; font-weight: 900; font-size: 15px; line-height: 1.05; text-align: center; white-space: nowrap; box-shadow: 0 3px 0 #0e1014; visibility: hidden; }
.fl-plate small { display: block; font-size: 9px; letter-spacing: 1px; background: #1b2027; color: #f5f2e8; border-radius: 3px; margin: 1px -4px 0; padding: 1px 3px; }
.fl-plate small:empty { display: none; }
.fl-plate.normal { box-shadow: 0 3px 0 #0e1014, inset 0 -4px 0 #63d97e; }
.fl-plate.crit { background: #ff9c2a; } .fl-plate.bitcoin { background: #ffd42e; } .fl-plate.press { background: #7cc6ff; } .fl-plate.event { background: #d7a6ff; }
@keyframes flPlateA { 0% { transform: rotate(var(--r)) translateY(-26px) scale(1.7); opacity: 0; } 9% { transform: rotate(var(--r)) scale(.92); opacity: 1; } 14%, 78% { transform: rotate(var(--r)) scale(1); opacity: 1; } 100% { transform: rotate(calc(var(--r) * 3)) translateY(46px); opacity: 0; } }
@keyframes flPlateB { 0% { transform: rotate(var(--r)) translateY(-26px) scale(1.7); opacity: 0; } 9% { transform: rotate(var(--r)) scale(.92); opacity: 1; } 14%, 78% { transform: rotate(var(--r)) scale(1); opacity: 1; } 100% { transform: rotate(calc(var(--r) * 3)) translateY(46px); opacity: 0; } }
@media (max-width: 600px) { #fl-pile { width: 160px; } #fl-pile.on { height: 100px; } .fl-plate { font-size: 11px; min-width: 40px; padding: 1px 5px 2px; } .fl-plate small { font-size: 7px; letter-spacing: .3px; margin: 1px -2px 0; } }
@media (prefers-reduced-motion: reduce) { #money-card { animation: none !important; } }
`;

export function createFeel({ scene, camera, PIT }) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  // ---------- Teilchen: Funken, Späne, Münzen, angesaugter Schmutz ----------
  const bitGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  const glow = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BITS), 1);
  glow.setUsage(THREE.DynamicDrawUsage);
  bitGeo.setAttribute('aGlow', glow);
  const bitMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.32, metalness: 0.35 });
  bitMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow;');
  };
  const bits = new THREE.InstancedMesh(bitGeo, bitMat, MAX_BITS);
  bits.name = 'feelBits';
  bits.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  bits.setColorAt(0, COIN_COLORS[0]);
  bits.instanceColor.setUsage(THREE.DynamicDrawUsage);
  bits.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
  bits.count = 0;
  bits.visible = false;
  scene.add(bits);

  // Pro Teilchen: x y z vx vy vz | Restzeit Gesamtzeit Dicke Länge Drehwinkel Drehtempo Art Glühen r g b
  const S = 17;
  const D = new Float32Array(MAX_BITS * S);
  let n = 0;
  function emit(kind, x, y, z, vx, vy, vz, life, w, len, color, glowAmt) {
    const i = (n < MAX_BITS ? n++ : (Math.random() * MAX_BITS) | 0) * S;
    D[i] = x; D[i + 1] = y; D[i + 2] = z; D[i + 3] = vx; D[i + 4] = vy; D[i + 5] = vz;
    D[i + 6] = D[i + 7] = life; D[i + 8] = w; D[i + 9] = len;
    D[i + 10] = Math.random() * 6.28; D[i + 11] = rand(-16, 16);
    D[i + 12] = kind; D[i + 13] = glowAmt; D[i + 14] = color.r; D[i + 15] = color.g; D[i + 16] = color.b;
  }
  const pick = (list) => list[(Math.random() * list.length) | 0];
  function sparkJet(x, y, z, count, mat, up, side) {
    const cols = SPARK_COLORS[mat] || SPARK_COLORS.stahl;
    for (let k = 0; k < count; k++) {
      const a = Math.random() * 6.283, s = side * (0.3 + Math.random() * 0.7);
      emit(SPARK, x + rand(-0.25, 0.25), y, z + rand(-0.4, 0.4), Math.cos(a) * s, up * rand(0.6, 1.12), Math.sin(a) * s, rand(1.0, 1.75), rand(0.036, 0.058), 0.06, pick(cols), 1.7);
    }
  }
  function chipJet(x, y, z, count, mat, up, side) {
    const c = CHIP_COLORS[mat] || CHIP_COLORS.stahl;
    for (let k = 0; k < count; k++) {
      const a = Math.random() * 6.283, s = side * (0.3 + Math.random() * 0.7);
      emit(CHIP, x + rand(-0.3, 0.3), y, z + rand(-0.4, 0.4), Math.cos(a) * s, up * rand(0.6, 1), Math.sin(a) * s, rand(1.0, 1.6), rand(0.05, 0.12), rand(0.012, 0.02), c, 0.08);
    }
  }

  const UP = new THREE.Vector3(0, 1, 0);
  const tA = new THREE.Vector3(), tP = new THREE.Vector3(), tS = new THREE.Vector3(), tQ = new THREE.Quaternion(), tM = new THREE.Matrix4();
  const nozzle = new THREE.Vector3();
  function updateBits(dt) {
    if (!n) { if (bits.visible) { bits.visible = false; bits.count = 0; } return; }
    let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
    const col = bits.instanceColor.array;
    for (let k = 0; k < n; k++) {
      const i = k * S;
      const kind = D[i + 12];
      D[i + 6] -= dt;
      let dead = D[i + 6] <= 0;
      if (!dead) {
        if (kind === SUCK) {
          // zur Düse beschleunigen, dabei leicht um die Achse wirbeln
          const dx = nozzle.x - D[i], dy = nozzle.y - D[i + 1], dz = nozzle.z - D[i + 2];
          const d = Math.hypot(dx, dy, dz) || 1;
          if (d < 0.22) dead = true;
          const sp = Math.min(d / Math.max(dt, 0.001), 3.5 + (1 - D[i + 6] / D[i + 7]) * 15), swirl = Math.min(2.6, d * 1.3), f = Math.min(1, dt * 9);
          D[i + 3] += (dx / d * sp - dz / d * swirl - D[i + 3]) * f;
          D[i + 4] += (dy / d * sp - D[i + 4]) * f;
          D[i + 5] += (dz / d * sp + dx / d * swirl - D[i + 5]) * f;
        } else {
          D[i + 4] -= (kind === SPARK ? 9.5 : 13) * dt;
        }
        D[i] += D[i + 3] * dt; D[i + 1] += D[i + 4] * dt; D[i + 2] += D[i + 5] * dt;
        D[i + 10] += D[i + 11] * dt;
        if (kind !== SUCK && D[i + 1] < 0.03 && D[i + 4] < 0) {
          const px = D[i] - PIT.x, pz = D[i + 2] - PIT.z;
          if (px * px + pz * pz < PIT.inradius * PIT.inradius) { if (D[i + 1] < -1) dead = true; }
          else if (D[i + 1] > -0.6) { // Abprall am Hallenboden
            D[i + 1] = 0.03;
            D[i + 4] *= kind === COIN ? -0.45 : -0.38;
            D[i + 3] *= 0.6; D[i + 5] *= 0.6; D[i + 11] *= 0.5;
            if (D[i + 4] < 0.5) D[i + 4] = 0;
          }
        }
      }
      if (dead) {
        n--;
        if (k < n) D.copyWithin(i, n * S, n * S + S);
        k--;
        continue;
      }
      const x = D[i], y = D[i + 1], z = D[i + 2];
      const left = D[i + 6] / D[i + 7];
      const fade = Math.min(1, left * 3.5);
      tP.set(x, y, z);
      if (kind === SPARK || kind === SUCK) {
        const v = Math.hypot(D[i + 3], D[i + 4], D[i + 5]);
        if (v > 0.05) tQ.setFromUnitVectors(UP, tA.set(D[i + 3] / v, D[i + 4] / v, D[i + 5] / v)); else tQ.identity();
        let w = D[i + 8] * fade, len = D[i + 9] + v * 0.045;
        if (kind === SUCK) { // dicht vor der Düse kleiner, sonst wirken Schnipsel riesig
          const near = clamp(Math.hypot(nozzle.x - x, nozzle.y - y, nozzle.z - z) / 1.6, 0.18, 1);
          w *= near; len = Math.min(0.2, D[i + 9] + v * 0.02) * near;
        }
        tS.set(w, len, w);
      } else {
        const a = (k * 0.7) % 3.1;
        tQ.setFromAxisAngle(tA.set(Math.cos(a), 0, Math.sin(a)), D[i + 10]);
        const w = D[i + 8] * fade;
        tS.set(w, D[i + 9], kind === CHIP ? w * 0.45 : w);
      }
      bits.setMatrixAt(k, tM.compose(tP, tQ, tS));
      col[k * 3] = D[i + 14]; col[k * 3 + 1] = D[i + 15]; col[k * 3 + 2] = D[i + 16];
      glow.array[k] = kind === SPARK ? D[i + 13] * (0.25 + 0.75 * left) : D[i + 13];
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    bits.count = n;
    bits.visible = n > 0;
    if (!n) return;
    bits.boundingSphere.center.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    bits.boundingSphere.radius = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 0.5;
    bits.instanceMatrix.needsUpdate = bits.instanceColor.needsUpdate = glow.needsUpdate = true;
  }

  // ---------- Sog-Trichter vor der Düse ----------
  const vortexGeo = new THREE.CylinderGeometry(1, 1, 1, 30, 12, true); // Form entsteht im Shader aus uv
  const vortexMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, // Licht addieren, dazu ein Hauch Abdunklung: sonst ist der Sog auf hellem Boden unsichtbar
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uT: { value: 0 }, uA: { value: 0 }, uR: { value: 0.6 }, uL: { value: 3 }, uFull: { value: 0 } },
    vertexShader: `
      uniform float uT, uR, uL;
      varying float vK; varying float vAng; varying vec4 vClip;
      void main() {
        float k = 1.0 - uv.y;                       // 0 = Düse, 1 = weites Ende
        float a = uv.x * 6.2831853;
        float r = mix(0.10, uR, pow(k, 0.85)) * (1.0 + 0.09 * k * sin(a * 3.0 - uT * 9.0 + k * 7.0));
        vec3 p = vec3(cos(a) * r, sin(a) * r, -k * uL);
        p.xy += vec2(sin(uT * 5.0 + k * 4.0), cos(uT * 4.2 + k * 3.6)) * 0.05 * k * uR;
        vK = k; vAng = uv.x;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        vClip = gl_Position;
      }`,
    fragmentShader: `
      uniform float uT, uA, uFull;
      varying float vK; varying float vAng; varying vec4 vClip;
      float streak(float f, float w) { return smoothstep(1.0 - w, 1.0, abs(fract(f) * 2.0 - 1.0)); }
      void main() {
        float k = sqrt(vK);
        float s = streak(vAng * 5.0 + k * 2.6 - uT * 2.1, 0.42);
        s += 0.7 * streak(vAng * 9.0 + k * 3.7 - uT * 3.2, 0.22);
        s *= 0.45 + 0.55 * sin(vAng * 12.566 + vK * 9.0 + uT * 11.0);
        float rings = streak(vK * 2.2 + uT * 2.4, 0.16) * 0.28;
        float ends = smoothstep(0.0, 0.06, vK) * (1.0 - smoothstep(0.55, 1.0, vK));
        vec2 ndc = vClip.xy / vClip.w;
        float view = mix(0.22, 1.0, smoothstep(0.05, 0.42, length(ndc * vec2(1.4, 1.0)))); // Bildmitte bleibt frei
        float al = uA * ends * view * (0.10 + max(0.0, s) * 0.95 + rings * 1.4);
        vec3 c = mix(mix(vec3(0.62, 0.95, 1.0), vec3(0.22, 0.80, 1.0), vK), vec3(1.0, 0.45, 0.10), uFull);
        gl_FragColor = vec4(c * al * 1.9, min(0.75, al * 1.25));
      }`,
  });
  const vortex = new THREE.Mesh(vortexGeo, vortexMat);
  vortex.name = 'feelVortex';
  vortex.frustumCulled = false;
  vortex.visible = false;
  vortex.renderOrder = 4;
  scene.add(vortex);
  let sucking = 0, dustT = 0, spinK = 1;

  /** Pro Frame beim Saugen: Düse und Blickrichtung (Welt), Reichweite, Kegel, Tankfüllung 0..1. */
  function suction(noz, dir, range, cone, fill, dt) {
    sucking = 1;
    nozzle.copy(noz);
    // Zielpunkt: dort, wo der Blick den Boden trifft, sonst auf halber Reichweite
    let dist = clamp(range * 0.7, 2.4, 7);
    if (dir.y < -0.02) dist = Math.min(dist, (camera.position.y - 0.02) / -dir.y);
    tP.copy(camera.position).addScaledVector(dir, dist);
    vortex.position.copy(noz);
    tA.subVectors(noz, tP); // Trichter öffnet sich nach -Z
    const len = tA.length() || 1;
    tQ.setFromUnitVectors(tS.set(0, 0, 1), tA.divideScalar(len));
    vortex.quaternion.copy(tQ);
    const u = vortexMat.uniforms;
    u.uL.value = len * 1.06;
    u.uR.value = len * (0.17 + 0.13 * Math.min(2.4, cone));
    const full = clamp((fill - 0.8) * 5, 0, 1);
    u.uFull.value += (full - u.uFull.value) * Math.min(1, dt * 6);
    spinK = 0.9 + fill * 0.7;
    // Staub und Schnipsel vom Boden
    dustT += dt * 46;
    while (dustT > 1) {
      dustT -= 1;
      const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * u.uR.value * 1.15;
      const x = tP.x + Math.cos(a) * r, z = tP.z + Math.sin(a) * r;
      const y = tP.y < 0.6 ? 0.04 : tP.y + Math.sin(a) * r;
      const big = Math.random() < 0.3;
      emit(SUCK, x, y, z, rand(-0.6, 0.6), rand(0.3, 1.4), rand(-0.6, 0.6), rand(0.55, 0.95), big ? rand(0.04, 0.07) : rand(0.016, 0.028), 0.04, pick(DUST_COLORS), 0.35);
    }
  }
  function updateVortex(dt) {
    const u = vortexMat.uniforms;
    u.uA.value += (sucking - u.uA.value) * Math.min(1, dt * (sucking ? 12 : 16));
    const on = u.uA.value > 0.02;
    if (vortex.visible !== on) vortex.visible = on;
    if (on) u.uT.value = (u.uT.value + dt * spinK) % 1000;
    sucking = 0;
  }
  /** Schrottteil kurz vor der Düse langziehen (ux,uy,uz = Richtung zur Düse). */
  function stretch(obj, ux, uy, uz, dist) {
    if (dist > 1.6) return;
    const k = 1 - dist / 1.6, s = obj.scale.x;
    obj.quaternion.setFromUnitVectors(UP, tA.set(ux, uy, uz));
    obj.scale.set(s * (1 - 0.4 * k), s * (1 + 1.5 * k), s * (1 - 0.4 * k));
  }

  // ---------- Schredder und Abgabe-Schacht ----------
  const grindState = [];
  /** Pro Frame, solange Schredder sh das Teil item zerkleinert. */
  function grind(sh, item, mat, dt) {
    const g = grindState[sh.idx] || (grindState[sh.idx] = { sh, item: null, kick: 0, t: 0, acc: 0 });
    const y = sh.h + 0.62;
    if (g.item !== item) {
      g.item = item;
      g.kick = 1;
      sparkJet(sh.x, y, sh.z, 26, mat, 8.4, 3.0);
      chipJet(sh.x, y, sh.z, 8, mat, 7.2, 2.6);
    }
    g.acc += dt * 38;
    while (g.acc > 1) {
      g.acc -= 1;
      if (Math.random() < 0.16) chipJet(sh.x, y, sh.z, 1, mat, 6.6, 2.3);
      else sparkJet(sh.x, y, sh.z, 1, mat, 7.4, 2.7);
    }
  }
  function updateKick(dt) {
    for (let i = 0; i < grindState.length; i++) {
      const g = grindState[i];
      if (!g || g.kick <= 0) continue;
      g.kick -= dt * 3.2;
      g.t += dt;
      const k = Math.max(0, g.kick), m = g.sh.machineGroup;
      m.rotation.z = Math.sin(g.t * 61) * 0.022 * k * k;
      m.rotation.x = Math.sin(g.t * 47) * 0.014 * k * k;
      m.position.y = Math.abs(Math.sin(g.t * 38)) * 0.045 * k * k;
    }
  }
  /** Münzen und Funken schießen aus dem Schacht. */
  function fountain(x, z, amount, kind, mat, y = -0.35) {
    const coins = kind === 'bitcoin' ? 14 : clamp(3 + Math.round(Math.sqrt(amount) * 0.42), 4, kind === 'crit' ? 12 : 9);
    const up = kind === 'normal' ? 7.6 : 9;
    for (let k = 0; k < coins; k++) {
      const a = Math.random() * 6.283, s = rand(0.3, 1.9), w = kind === 'bitcoin' ? rand(0.24, 0.34) : rand(0.16, 0.24);
      emit(COIN, x + rand(-0.3, 0.3), y, z + rand(-0.3, 0.3), Math.cos(a) * s, up * rand(0.72, 1.12), Math.sin(a) * s, rand(1.3, 1.8), w, w * 0.17, pick(COIN_COLORS), 0.42);
    }
    sparkJet(x, y + 0.05, z, kind === 'normal' ? 9 : 16, kind === 'normal' ? mat : 'gold', up * 0.85, 2.4);
  }

  // ---------- Fliegende Geldzahlen ----------
  const numbers = [];
  const SPOTS = [[0, 10], [-150, -30], [150, -44], [-70, -92], [84, -108], [-190, 40], [190, 26]];
  let spot = 0;
  let target = null, pending = 0, shown = null, lastText = '', pulseFlip = false;
  const moneyEl = document.getElementById('money');
  const cardEl = document.getElementById('money-card');
  addEventListener('resize', () => { target = null; });
  function pulse() {
    pulseFlip = !pulseFlip;
    if (cardEl) cardEl.style.animation = `${pulseFlip ? 'flPulseA' : 'flPulseB'} .28s ease-out`;
  }
  function setNumber(o) {
    o.el.textContent = (o.kind === 'bitcoin' ? '₿ ' : '+$') + o.amount.toLocaleString('de-DE');
    const px = clamp(17 + 11 * Math.log10(Math.max(1, o.amount)), 26, 66) * (o.kind === 'normal' ? 1 : 1.18) * (innerWidth < 600 ? 0.72 : 1);
    o.el.style.fontSize = Math.round(px) + 'px';
    o.px = px;
  }
  /** Einnahme als dicke Zahl zeigen. kind: normal | crit | bitcoin | press */
  function money(worldPos, amount, kind = 'normal') {
    if (!(amount > 0)) return;
    tP.copy(worldPos).project(camera);
    if (tP.z > 1) { pulse(); return; } // hinter dem Spieler: nur Karte und Schild
    let o = null, live = 0, oldest = null;
    for (const q of numbers) {
      if (!q.on) continue;
      live++;
      if (q.t < q.hold && q.kind === kind && q.t < 0.24) o = q;
      if (q.t < q.hold && (!oldest || q.t < oldest.t)) oldest = q;
    }
    if (!o && live >= MAX_NUMBERS) o = oldest;
    if (!o && live >= MAX_NUMBERS) return;
    pending += amount;
    if (o) { // schnelle Treffer zusammenfassen
      o.amount += amount;
      o.bump = 1;
      setNumber(o);
      return;
    }
    for (const q of numbers) if (!q.on) { o = q; break; }
    if (!o) {
      const el = document.createElement('div');
      document.body.appendChild(el);
      o = { el };
      numbers.push(o);
    }
    o.on = true; o.t = 0; o.kind = kind; o.amount = amount; o.bump = 0;
    o.hold = kind === 'normal' ? 0.62 : 0.85;
    o.fly = 0.5;
    o.rot = rand(-9, 9);
    o.el.className = 'fl-num ' + kind;
    setNumber(o);
    const mx = innerWidth < 600 ? 62 : 110;
    // reihum versetzt (Mitte, links, rechts, höher), damit sich die Zahlen nicht verdecken
    const sp = SPOTS[spot++ % SPOTS.length], k = innerWidth < 600 ? 0.62 : 1;
    o.x = clamp(((tP.x + 1) / 2) * innerWidth + (sp[0] + rand(-14, 14)) * k, mx, innerWidth - mx);
    o.y = clamp(((1 - tP.y) / 2) * innerHeight, innerHeight * 0.42, innerHeight - 190) + (sp[1] + rand(-8, 8)) * k;
    o.el.style.zIndex = kind === 'normal' ? 6 : 7;
  }
  function updateNumbers(dt) {
    for (const o of numbers) {
      if (!o.on) continue;
      o.t += dt;
      o.bump = Math.max(0, o.bump - dt * 6);
      let x = o.x, y = o.y, sc, rot = o.rot, al = 1;
      if (o.t < o.hold) {
        const p = o.t / 0.24;
        sc = p < 1 ? 0.3 + 1.05 * Math.sin(p * 1.9) / 0.946 * 1.0 : 1; // schnappt über 1 hinaus und zurück
        if (p >= 1) sc = 1 + 0.35 * Math.exp(-(o.t - 0.24) * 14);
        sc *= 1 + o.bump * 0.28;
        y -= 26 * Math.min(1, o.t / o.hold);
        rot += Math.sin(o.t * 13) * 3;
      } else {
        const p = Math.min(1, (o.t - o.hold) / o.fly);
        if (!target) {
          const r = (moneyEl || cardEl)?.getBoundingClientRect();
          target = r ? { x: r.left + Math.min(90, r.width / 2), y: r.top + r.height / 2 } : { x: 90, y: 50 };
        }
        const e = p * p * (1.6 - 0.6 * p), q = 1 - e, y0 = o.y - 26;
        const cx = target.x + (o.x - target.x) * 0.72, cy = Math.min(y0, target.y) - 40 + Math.max(0, y0 - target.y) * 0.12;
        x = q * q * o.x + 2 * q * e * cx + e * e * target.x;
        y = q * q * y0 + 2 * q * e * cy + e * e * target.y;
        sc = 1 - 0.62 * e;
        rot = o.rot * (1 - e) - 18 * Math.sin(p * Math.PI);
        al = p > 0.86 ? 1 - (p - 0.86) / 0.14 * 0.7 : 1;
        if (p >= 1) {
          o.on = false;
          pending = Math.max(0, pending - o.amount);
          o.el.style.visibility = 'hidden';
          pulse();
          continue;
        }
      }
      o.el.style.visibility = 'visible';
      o.el.style.opacity = al;
      o.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) rotate(${rot.toFixed(1)}deg) scale(${sc.toFixed(3)})`;
    }
  }
  /** Kontostand-Text: zählt hoch, sobald Zahlen ankommen; Ausgaben springen sofort. */
  function showMoney(value, dt) {
    const goal = Math.max(0, value - pending);
    if (shown === null || value < shown) shown = value;
    else if (goal > shown) shown = Math.min(goal, shown + Math.max(1, (goal - shown) * Math.min(1, dt * 11)));
    const txt = '$' + Math.round(shown).toLocaleString('de-DE');
    if (txt !== lastText && moneyEl) { lastText = txt; moneyEl.textContent = txt; }
  }

  // ---------- Stapel schräger Geldschilder unter der Geld-Karte ----------
  const plates = [];
  let pile = null, plateNo = 0, plateLive = 0;
  /** true = als Schild gezeigt; false = main.js zeigt wie bisher eine Text-Pille. */
  function plate(text, kind) {
    const m = /^(\+\$[\d.]+)\s*(.{0,18})$/.exec(text);
    const feed = m && document.getElementById('money-feed');
    if (!feed) return false;
    if (!pile) { pile = document.createElement('div'); pile.id = 'fl-pile'; feed.before(pile); }
    const i = plateNo++ % MAX_PLATES;
    let p = plates[i];
    if (!p) {
      const el = document.createElement('div');
      const amt = document.createElement('span'), sub = document.createElement('small');
      el.append(amt, sub);
      pile.appendChild(el);
      p = plates[i] = { el, amt, sub, flip: false, on: false };
      el.addEventListener('animationend', () => {
        p.on = false; el.style.visibility = 'hidden';
        if (--plateLive <= 0) { plateLive = 0; pile.classList.remove('on'); }
      });
    }
    if (!p.on) { p.on = true; plateLive++; }
    p.amt.textContent = '+$' + Number(m[1].slice(2).replace(/\./g, '')).toLocaleString('de-DE'); p.sub.textContent = m[2];
    const small = innerWidth < 600, colW = small ? 50 : 82, rowH = small ? 23 : 29;
    const el = p.el, st = el.style;
    el.className = 'fl-plate ' + kind;
    st.left = ((i % 3) * colW + rand(-6, 8)).toFixed(0) + 'px';
    st.top = (((i / 3) | 0) * rowH + rand(-3, 6) + (i % 3) * 3).toFixed(0) + 'px';
    st.zIndex = plateNo % 1000;
    st.setProperty('--r', rand(-11, 8).toFixed(1) + 'deg');
    p.flip = !p.flip;
    st.animation = `${p.flip ? 'flPlateA' : 'flPlateB'} 2.3s ease-out both`;
    st.visibility = 'visible';
    pile.classList.add('on');
    return true;
  }

  // ---------- Gesamt ----------
  let idle = true;
  function update(dt) {
    idle = false;
    updateBits(dt);
    updateVortex(dt);
    updateKick(dt);
    updateNumbers(dt);
  }
  /** Beim Wechsel in den Skilltree: alles Laufende weg. */
  function clear() {
    if (idle) return;
    idle = true;
    n = 0; bits.count = 0; bits.visible = vortex.visible = false;
    vortexMat.uniforms.uA.value = 0;
    pending = 0; shown = null;
    for (const o of numbers) { o.on = false; o.el.style.visibility = 'hidden'; }
    for (const g of grindState) if (g) { g.kick = 0; g.item = null; g.sh.machineGroup.rotation.set(0, 0, 0); g.sh.machineGroup.position.y = 0; }
  }
  /** Shader vorab bauen, damit der erste Effekt nicht ruckelt. */
  function prewarm(renderer, renderTarget = null) {
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(renderTarget);
    renderer.compile(bits, camera, scene);
    renderer.compile(vortex, camera, scene);
    renderer.setRenderTarget(prev);
  }
  return { suction, stretch, grind, fountain, money, showMoney, plate, update, clear, prewarm, bits, vortex, get active() { return n; }, get numbers() { return numbers.filter((o) => o.on).length; } };
}
