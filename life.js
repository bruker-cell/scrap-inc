// Lebendige Halle: Arbeiter-Roboter, Schrottplatz draußen, Decken-Förderer, Lüfter, Sonnenlicht.
// Alle Modelle kommen aus tools/blender/build_life_pack.py.
import * as THREE from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { clone as cloneSkinned } from './vendor/SkeletonUtils.js';
import { applyStylizedRim, addContactShadow, Particles } from './visuals.js';

// Fenster in der Nordwand: |x| von x0 bis x1, y von y0 bis y1 (gleich in build_life_pack.py: WIN)
export const WINDOWS = { x0: 4.35, x1: 10.65, y0: 3.2, y1: 7.0 };

// Schrottberge in den Ecken (r = Kollisions-Radius)
const HEAPS = [
  { x: -10.4, z: -13.2, s: 1.15, ry: 0.4 },
  { x: 10.3, z: -13.4, s: 1.2, ry: 2.6 },
  { x: -10.6, z: 13.2, s: 1.15, ry: 4.1 },
  { x: 10.5, z: 13.3, s: 1.1, ry: 5.2 },
];
export const HEAP_COLLIDERS = HEAPS.map((h) => ({ x0: h.x - 1.7 * h.s, x1: h.x + 1.7 * h.s, z0: h.z - 1.7 * h.s, z1: h.z + 1.7 * h.s }));
/** Weiche Schatten der Schrottberge – vor dem Bündeln der Boden-Schatten aufrufen. */
export function addHeapShadows(scene) {
  for (const h of HEAPS) addContactShadow(scene, h.x, h.z, 5.4 * h.s, 5.4 * h.s, 0.42);
}

const FANS = [[11.9, 5.3, -10.6, -Math.PI / 2], [11.9, 5.3, 10.8, -Math.PI / 2], [-11.9, 5.3, 12.0, Math.PI / 2], [0, 8.55, 14.9, Math.PI]];
const CRANES = [[-23, -52, 0.3], [25, -56, 2.4]];
const TRACK = { x: 10.75, z: 13.95, y: 7.55, r: 1.2, speed: 0.95, count: 22 };

// Sonnenstrahlen: von Öffnungen in der Nordwand schräg in die Halle
const SUN_DIR = [-0.10, -0.42, 1];
function sunBeamGeometry(rects, zWall) {
  const pos = [], col = [];
  const c = [1, 0.72, 0.38];
  const quad = (a, b, len, ia) => {        // Kante a-b entlang der Sonnenrichtung ziehen, am Ende ausgeblendet
    const e = (p) => p.map((v, i) => v + SUN_DIR[i] * len);
    const v = [[a, ia], [b, ia], [e(b), 0], [a, ia], [e(b), 0], [e(a), 0]];
    for (const [p, i] of v) { pos.push(...p); col.push(c[0] * i, c[1] * i, c[2] * i); }
  };
  for (const { x0, x1, y0, y1, panes } of rects) {
    for (let i = 0; i <= panes; i++) {
      const x = x0 + (x1 - x0) * i / panes;
      quad([x, y0, zWall], [x, y1, zWall], 13, 0.03);
    }
    for (const y of [y0, (y0 + y1) / 2, y1]) quad([x0, y, zWall], [x1, y, zWall], 14, 0.018);
    // Lichtflecken auf dem Boden, pro Scheibe einer
    for (let i = 0; i < panes; i++) {
      const xa = x0 + (x1 - x0) * (i + 0.05) / panes, xb = x0 + (x1 - x0) * (i + 0.95) / panes;
      const hit = (x, y) => { const t = Math.max(0.01, y) / -SUN_DIR[1]; return [x + SUN_DIR[0] * t, 0.02, zWall + t]; };
      const [p, q, r, s] = [hit(xa, y0), hit(xb, y0), hit(xb, y1), hit(xa, y1)];
      for (const [v, k] of [[p, 0.13], [q, 0.13], [r, 0.04], [p, 0.13], [r, 0.04], [s, 0.04]]) { pos.push(...v); col.push(c[0] * k, c[1] * k, c[2] * k); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
export function createSunBeams(scene, rects, zWall) {
  const m = new THREE.Mesh(sunBeamGeometry(rects, zWall), new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
  }));
  scene.add(m);
  return m;
}

// Punkt auf dem Rundkurs der Decken-Schiene (Rechteck mit runden Ecken), d = Strecke in Metern
const SX = 2 * (TRACK.x - TRACK.r), SZ = 2 * (TRACK.z - TRACK.r), ARC = TRACK.r * Math.PI / 2;
const TRACK_LEN = 2 * (SX + SZ) + 4 * ARC;
function trackPoint(d, out) {
  d = ((d % TRACK_LEN) + TRACK_LEN) % TRACK_LEN;
  const legs = [[SZ, -1, 1, 0, -1], [SX, 1, 1, -1, 0], [SZ, 1, -1, 0, 1], [SX, -1, -1, 1, 0]];
  // Start: Ostseite unten nach Norden, dann gegen den Uhrzeigersinn
  const start = [[TRACK.x, SZ / 2], [SX / 2, -TRACK.z], [-TRACK.x, -SZ / 2], [-SX / 2, TRACK.z]];
  const centers = [[SX / 2, -SZ / 2], [-SX / 2, -SZ / 2], [-SX / 2, SZ / 2], [SX / 2, SZ / 2]];
  for (let i = 0; i < 4; i++) {
    const [len, , , dx, dz] = legs[i];
    if (d < len) { out.x = start[i][0] + dx * d; out.z = start[i][1] + dz * d; out.yaw = i * Math.PI / 2; return out; }
    d -= len;
    if (d < ARC) {
      const a = i * Math.PI / 2 + d / TRACK.r;
      out.x = centers[i][0] + Math.cos(a) * TRACK.r; out.z = centers[i][1] - Math.sin(a) * TRACK.r; out.yaw = a; return out;
    }
    d -= ARC;
  }
  return out;
}

export function createLife(scene, { ROOM, GATE, rim }) {
  const loader = new GLTFLoader();
  const life = { ready: {}, workers: [], truck: null };
  const load = (name, fn) => loader.load(`./assets/models/${name}.glb`, (g) => { fn(g); life.ready[name] = true; }, undefined, () => { life.ready[name] = false; });
  const paint = (mesh, shadow = false) => { applyStylizedRim(mesh.material, rim); mesh.castShadow = shadow; mesh.receiveShadow = true; return mesh; };
  const unlit = (mesh, opts = {}) => { mesh.material = new THREE.MeshBasicMaterial({ vertexColors: true, ...opts }); return mesh; };
  const dummy = new THREE.Object3D();
  const instanced = (mesh, count, shadow = false) => {
    const im = new THREE.InstancedMesh(mesh.geometry, paint(mesh).material, count);
    im.castShadow = shadow; im.receiveShadow = true; im.frustumCulled = false;
    scene.add(im);
    return im;
  };
  let time = 0;

  // ---------- Schrottplatz draußen ----------
  let jibs = null;
  const smoke = new Particles(scene, { max: 60, size: 9, gravity: -0.12 });
  load('yard', (gltf) => {
    const get = (n) => gltf.scene.getObjectByName(n);
    scene.add(get('YardStatic'), unlit(get('YardSky'), { fog: false, side: THREE.DoubleSide }));
    jibs = instanced(get('YardCraneJib'), CRANES.length);
    const truck = new THREE.Group();
    const bed = paint(get('TruckBed'));
    bed.position.y = 1.15;
    truck.add(paint(get('TruckBody')), bed);
    scene.add(truck);
    life.truck = { root: truck, bed, t: 1 };
  });

  // ---------- Halle: Rahmen, Portal, Lüfter, Decken-Förderer ----------
  let fans = null;
  const carriers = [];
  load('hall_dress', (gltf) => {
    const get = (n) => gltf.scene.getObjectByName(n);
    scene.add(paint(get('HallDress')), unlit(get('HallGlow')));
    fans = instanced(get('FanRotor'), FANS.length);
    for (const n of ['CarrierA', 'CarrierB']) carriers.push(instanced(get(n), TRACK.count / 2));
  });
  load('scrap_heap', (gltf) => {
    const im = instanced(gltf.scene.getObjectByName('ScrapHeap'), HEAPS.length);
    HEAPS.forEach((h, i) => {
      dummy.position.set(h.x, 0, h.z); dummy.rotation.set(0, h.ry, 0); dummy.scale.setScalar(h.s); dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    });
  });
  createSunBeams(scene, [-1, 1].map((s) => ({
    x0: s < 0 ? -WINDOWS.x1 : WINDOWS.x0, x1: s < 0 ? -WINDOWS.x0 : WINDOWS.x1, y0: WINDOWS.y0, y1: WINDOWS.y1, panes: 3,
  })), -ROOM.z);

  // ---------- Schrotti-Arbeiter ----------
  const JOBS = [
    { x: -4.4, z: -9.4, home: 0.6, base: 'Idle', gate: true },                 // Einweiser am Tor
    { x: -9.55, z: 4.3, home: -Math.PI / 2, base: 'Work' },                    // tippt am Schaltpult
    { x: -6, z: 9.6, home: 0, base: 'Walk', path: [[-6, 9.6], [3.6, 9.6], [4.4, 4.6], [-6.5, 4.2]] },
  ];
  load('worker_bot', (gltf) => {
    gltf.scene.traverse((o) => {
      if (o.name === 'WorkerGlow') unlit(o);
      else if (o.isMesh) paint(o, true);
    });
    for (const job of JOBS) {
      const root = cloneSkinned(gltf.scene);
      root.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
      root.position.set(job.x, 0, job.z);
      root.rotation.y = job.home;
      scene.add(root);
      const mixer = new THREE.AnimationMixer(root);
      const acts = {};
      for (const clip of gltf.animations) acts[clip.name] = mixer.clipAction(clip);
      const w = { ...job, root, mixer, acts, cur: null, once: 0, greet: 0, cheer: 0, wp: 1 };
      play(w, job.base);
      mixer.update(Math.random() * 2);
      life.workers.push(w);
    }
  });
  function play(w, name) {
    if (w.cur === name) return;
    const next = w.acts[name];
    if (!next) return;
    next.reset().fadeIn(0.18).play();
    if (w.cur) w.acts[w.cur].fadeOut(0.18);
    w.cur = name;
  }
  function playOnce(w, name) { w.once = w.acts[name].getClip().duration - 0.15; w.cur = w.cur === name ? null : w.cur; play(w, name); }
  const turn = (w, yaw, dt) => {
    const d = Math.atan2(Math.sin(yaw - w.root.rotation.y), Math.cos(yaw - w.root.rotation.y));
    w.root.rotation.y += d * Math.min(1, dt * 7);
  };

  /** Geld verdient: der nächste freie Arbeiter jubelt (höchstens alle paar Sekunden). */
  life.payout = (big = false) => {
    for (const w of life.workers) {
      if (w.once > 0 || w.cheer > 0) continue;
      w.cheer = 6;
      playOnce(w, 'Cheer');
      if (!big) break;
    }
  };
  /** Steht dort ein Arbeiter im Weg? (wer schon drin steht, kommt immer raus) */
  life.blocks = (x, z, px, pz) => life.workers.some((w) => {
    const p = w.root.position, d = Math.hypot(x - p.x, z - p.z);
    return d < 0.7 && d < Math.hypot(px - p.x, pz - p.z);
  });

  const tp = { x: 0, z: 0, yaw: 0 };
  let smokeT = 0, wasAnnouncing = false;
  life.update = (dt, { player, announceLeft, gateOpen }) => {
    time += dt;
    const announcing = announceLeft > 0;
    if (jibs) {
      CRANES.forEach(([x, z, ph], i) => {
        dummy.position.set(x, 21, z); dummy.scale.setScalar(1);
        dummy.rotation.set(0, -Math.PI / 2 + ph + Math.sin(time * 0.16 + ph) * 1.1, 0); dummy.updateMatrix();
        jibs.setMatrixAt(i, dummy.matrix);
      });
      jibs.instanceMatrix.needsUpdate = true;
    }
    if (life.truck) {                          // Laster: rückwärts ans Tor, abkippen, wegfahren
      const tr = life.truck;
      const goal = announcing || gateOpen > 0.05 ? 0 : 1;
      tr.t += Math.max(-dt / 3, Math.min(dt / 5, goal - tr.t));
      tr.root.position.z = -ROOM.z - 1.4 - 46 * tr.t * tr.t;
      tr.root.position.y = tr.t > 0 && tr.t < 1 ? Math.abs(Math.sin(time * 17)) * 0.03 : 0;
      tr.root.visible = tr.t < 0.99;
      tr.bed.rotation.x = tr.t <= 0 ? gateOpen * 0.75 : tr.bed.rotation.x * Math.max(0, 1 - dt * 3);
    }
    smokeT -= dt;
    if (smokeT <= 0) {
      smokeT = 0.45;
      for (const [x, y] of [[-9.5, 17.5], [33, 19.5]]) smoke.emit(x, y, -ROOM.z - 61, 0.9 + Math.random() * 0.5, 0.8 + Math.random() * 0.4, 0, 9, 0x6b4038);
    }
    smoke.update(dt);
    if (fans) {
      FANS.forEach(([x, y, z, ry], i) => {
        dummy.position.set(x + Math.sin(ry) * 0.24, y, z + Math.cos(ry) * 0.24); dummy.scale.setScalar(1);
        dummy.rotation.set(0, ry, time * (i % 2 ? -3.2 : 2.6)); dummy.rotation.order = 'YXZ'; dummy.updateMatrix();
        fans.setMatrixAt(i, dummy.matrix);
      });
      dummy.rotation.order = 'XYZ';
      fans.instanceMatrix.needsUpdate = true;
    }
    if (carriers.length) {
      for (let i = 0; i < TRACK.count; i++) {
        trackPoint(time * TRACK.speed + i * TRACK_LEN / TRACK.count, tp);
        dummy.position.set(tp.x, TRACK.y, tp.z); dummy.scale.setScalar(1);
        dummy.rotation.order = 'YXZ';
        dummy.rotation.set(Math.sin(time * 2.1 + i * 1.9) * 0.07, tp.yaw, Math.sin(time * 1.6 + i) * 0.06); dummy.updateMatrix();
        carriers[i % 2].setMatrixAt(i >> 1, dummy.matrix);
      }
      dummy.rotation.order = 'XYZ';
      for (const c of carriers) c.instanceMatrix.needsUpdate = true;
    }

    for (const w of life.workers) {
      const p = w.root.position;
      const toYaw = Math.atan2(player.x - p.x, player.z - p.z);
      const near = Math.hypot(player.x - p.x, player.z - p.z) < 3.4;
      w.once -= dt; w.greet -= dt; w.cheer -= dt;
      if (w.gate && announcing && !wasAnnouncing) playOnce(w, 'Wave');
      if (w.once > 0) {
        if (near) turn(w, toYaw, dt);
      } else if (near && w.greet <= 0) {
        w.greet = 14;
        playOnce(w, 'Wave');
      } else if (near && w.base !== 'Work') {  // Pause machen und Spieler ansehen
        play(w, 'Idle');
        turn(w, toYaw, dt);
      } else if (w.path) {
        const [tx, tz] = w.path[w.wp], dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
        if (d < 0.15) w.wp = (w.wp + 1) % w.path.length;
        else { p.x += dx / d * 1.15 * dt; p.z += dz / d * 1.15 * dt; }
        turn(w, Math.atan2(dx, dz), dt);
        play(w, 'Walk');
      } else {
        turn(w, w.gate && (announcing || gateOpen > 0.3) ? Math.PI * 0.8 : w.home, dt);
        play(w, w.base);
      }
      w.mixer.update(dt);
    }
    wasAnnouncing = announcing;
  };
  return life;
}
