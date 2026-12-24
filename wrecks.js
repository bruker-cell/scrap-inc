// Wracks zum Zerlegen: kommen mit der Lieferung, gehen mit dem Hammer Schlag für Schlag kaputt und spucken Schrott aus.
// Ein leuchtender Ring zeigt die Schwachstelle: Treffer dort zählen doppelt, danach springt sie weiter.
// Modelle: tools/blender/build_abriss_pack.py -> wreck_pack.glb (fehlt es, springen einfache Kästen ein).
import * as THREE from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { CONFIG } from './config.js';
import { applyStylizedRim } from './visuals.js';

const W = CONFIG.wrecks;
const FALLBACK = { WreckWasher: [1.18, 1.38, 1.3], WreckVending: [1.42, 2.3, 1.08], WreckCar: [2.0, 1.45, 3.8] };
const FLY = 0.85;          // Flugzeit vom Laster in die Halle
const up = new THREE.Vector3(0, 0, 1);

/**
 * ctx: scene, camera, rim, damage() = Schaden pro Schlag, loot(kind) = Schrottliste, eject(type, pos, dir),
 *      onHit(pos, weak, wreck), onLand(pos), onBreak(wreck, center)
 */
export function createWrecks(ctx) {
  const { scene, camera } = ctx;
  const parts = {};
  const list = [];
  const box = new THREE.Box3();
  const ray = new THREE.Raycaster();
  const v = new THREE.Vector3(), v2 = new THREE.Vector3(), n3 = new THREE.Matrix3();

  // ---------- Modelle ----------
  const boxMat = applyStylizedRim(new THREE.MeshStandardMaterial({ color: 0xc8793c, roughness: 0.6, metalness: 0.2 }), ctx.rim);
  for (const [name, [w, h, d]] of Object.entries(FALLBACK)) {
    const g = new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
    parts[name] = parts[name + 'B'] = { geometry: g, material: boxMat };
  }
  const hammer = new THREE.Group();
  const hammerFallback = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.18).translate(0, 0.66, 0), boxMat);
  hammer.add(hammerFallback);
  hammer.visible = false;
  hammer.scale.setScalar(0.95);
  camera.add(hammer);
  new GLTFLoader().load('./assets/models/wreck_pack.glb', (gltf) => {
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      applyStylizedRim(o.material, ctx.rim);
      if (o.name !== 'Hammer') parts[o.name] = { geometry: o.geometry, material: o.material };
    });
    const h = gltf.scene.getObjectByName('Hammer');
    if (h) { hammer.remove(hammerFallback); h.castShadow = false; hammer.add(h); }
    for (const w of list) dress(w);
  }, undefined, () => { /* Kästen bleiben */ });

  // Schwachstelle: ein Ring für das Wrack, das man gerade ansieht
  const spot = new THREE.Mesh(
    new THREE.RingGeometry(0.15, 0.21, 28).toNonIndexed(),
    new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
  );
  spot.visible = false;
  spot.renderOrder = 3;
  scene.add(spot);

  function dress(w) {
    const broken = w.hp <= w.max / 2;
    const p = parts[w.def.mesh + (broken ? 'B' : '')];
    w.mesh.geometry = p.geometry;
    w.mesh.material = p.material;
    p.geometry.computeBoundingBox();
  }

  function spawn(kind) {
    const slot = W.slots.findIndex((_, i) => !list.some((w) => w.slot === i));
    if (slot < 0) return null;
    const def = W.kinds[kind], s = W.slots[slot];
    const mesh = new THREE.Mesh();
    mesh.name = 'wreck';
    mesh.castShadow = mesh.receiveShadow = true;
    const w = { kind, def, slot, s, mesh, hp: def.hp, max: def.hp, loot: ctx.loot(kind), out: 0, fly: 0, squash: 0, spot: null };
    w.total = w.loot.length;
    dress(w);
    scene.add(mesh);
    list.push(w);
    place(w);
    return w;
  }

  function place(w) {
    const t = Math.min(1, w.fly / FLY), m = w.mesh;
    m.position.set(w.s.x * (0.4 + 0.6 * t), 2.4 * (1 - t) + 7 * t * (1 - t), -16.5 + (w.s.z + 16.5) * t);
    m.rotation.set((1 - t) * 1.2, w.s.ry - (1 - t) * 2.2, 0);
  }

  function setSquash(w, k) {
    const j = Math.sin(k * 9) * k;
    w.mesh.scale.set(1 + j * 0.1, 1 - j * 0.16, 1 + j * 0.1);
  }

  const worldBox = (w) => { w.mesh.updateMatrixWorld(); return box.copy(w.mesh.geometry.boundingBox).applyMatrix4(w.mesh.matrixWorld); };

  /** Neue Schwachstelle auf der Seite, die der Spieler sieht. */
  function moveSpot(w) {
    camera.getWorldPosition(v);
    const b = worldBox(w).clone();
    const old = w.spot?.pos;
    let best = null;
    for (let i = 0; i < 14; i++) {
      v2.set(
        THREE.MathUtils.lerp(b.min.x, b.max.x, 0.15 + Math.random() * 0.7),
        THREE.MathUtils.lerp(Math.max(b.min.y, 0.35), Math.min(b.max.y, 2.0), Math.random()),
        THREE.MathUtils.lerp(b.min.z, b.max.z, 0.15 + Math.random() * 0.7),
      ).sub(v).normalize();
      ray.set(v, v2); ray.far = 30;
      const hit = ray.intersectObject(w.mesh, false)[0];
      if (!hit?.face) continue;
      const normal = hit.face.normal.clone().applyMatrix3(n3.getNormalMatrix(w.mesh.matrixWorld)).normalize();
      const facing = -normal.dot(v2);
      const far = old ? Math.min(1, hit.point.distanceTo(old)) : 1;
      const score = facing + far * 0.9;
      if (!best || score > best.score) best = { pos: hit.point.clone(), normal, score };
    }
    w.spot = best;
  }

  /** Wrack im Fadenkreuz und nah genug? -> { w, point } */
  function aim() {
    camera.updateMatrixWorld();
    camera.getWorldPosition(v);
    camera.getWorldDirection(v2);
    ray.set(v, v2); ray.far = W.reach;
    let best = null;
    for (const w of list) {
      if (w.fly < FLY) continue;
      w.mesh.updateMatrixWorld();
      const hit = ray.intersectObject(w.mesh, false)[0];
      if (hit && (!best || hit.distance < best.dist)) best = { w, point: hit.point.clone(), dist: hit.distance };
    }
    return best;
  }

  let swing = -1, cool = 0, done = false, target = null, time = 0;

  function spill(w, upTo, point) {
    camera.getWorldPosition(v);
    const c = worldBox(w).getCenter(new THREE.Vector3());
    const base = Math.atan2(v.x - c.x, v.z - c.z);
    while (w.out < upTo) {
      const a = base + (Math.random() - 0.5) * 3.4;
      ctx.eject(w.loot[w.out++], point, { x: Math.sin(a), z: Math.cos(a) });
    }
  }

  function strike() {
    const a = aim();
    if (!a) return;
    const { w, point } = a;
    const weak = Boolean(w.spot) && point.distanceTo(w.spot.pos) < W.spotRadius;
    const before = w.hp;
    w.hp = Math.max(0, w.hp - ctx.damage() * (weak ? 2 : 1));
    w.squash = 1;
    if (before > w.max / 2 && w.hp <= w.max / 2 && w.hp > 0) dress(w);
    ctx.onHit(point, weak, w);
    if (w.hp > 0) {
      spill(w, Math.floor(w.total * 0.6 * (1 - w.hp / w.max)), point);
      moveSpot(w);
      return;
    }
    const c = worldBox(w).getCenter(new THREE.Vector3());
    spill(w, w.total, c);
    scene.remove(w.mesh);
    list.splice(list.indexOf(w), 1);
    ctx.onBreak(w, c);
  }

  return {
    list, hammer, spot, spawn, aim,
    get target() { return target; },
    get swinging() { return swing >= 0; },
    clear() { for (const w of list) scene.remove(w.mesh); list.length = 0; target = null; hammer.visible = spot.visible = false; },
    /** Steht dort ein Wrack im Weg? Wer schon drin steht, kommt immer raus. */
    blocks(x, z, px, pz) {
      return list.some((w) => {
        const b = worldBox(w);
        const inside = (qx, qz) => qx > b.min.x - 0.35 && qx < b.max.x + 0.35 && qz > b.min.z - 0.35 && qz < b.max.z + 0.35;
        if (!inside(x, z)) return false;
        if (!inside(px, pz)) return true;
        const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
        return Math.hypot(x - cx, z - cz) < Math.hypot(px - cx, pz - cz);
      });
    },
    /** Pro Bild: active = Spieler darf handeln, fire = Maustaste oder E gedrückt. */
    update(dt, active, fire) {
      time += dt;
      for (const w of list) {
        if (w.fly < FLY) {
          w.fly += dt;
          place(w);
          if (w.fly >= FLY) { w.mesh.position.y = 0; w.squash = 1.3; ctx.onLand(w.mesh.position); }
        }
        if (w.squash > 0) { w.squash = Math.max(0, w.squash - dt * 2.6); setSquash(w, w.squash); }
      }
      const a = active ? aim() : null;
      if (a?.w !== target?.w && a) moveSpot(a.w);
      target = a;
      cool -= dt;
      if (a && fire && cool <= 0 && swing < 0) { swing = 0; done = false; cool = W.cooldown; }
      if (swing >= 0) {
        swing += dt;
        if (!done && swing >= W.hit) { done = true; strike(); if (target && !list.includes(target.w)) target = null; }
        if (swing > W.cooldown * 0.8) swing = -1;
      }
      hammer.visible = Boolean(target) || swing >= 0;
      if (hammer.visible) {
        // ausholen, zuschlagen, zurückfedern
        const k = swing < 0 ? 0 : swing < W.hit ? -0.5 + (swing / W.hit) ** 2 * 2.0 : 1.5 * Math.exp(-(swing - W.hit) * 9);
        hammer.position.set((camera.aspect < 1 ? 0.24 : 0.44) - k * 0.12, -0.66 + Math.max(0, k) * 0.12, -0.8 - Math.max(0, k) * 0.25);
        hammer.rotation.set(-0.35 - k * 0.75, -0.35, 0.22 + k * 0.2);
      }
      const s = target?.w.spot;
      spot.visible = Boolean(s);
      if (s) {
        spot.position.copy(s.pos).addScaledVector(s.normal, 0.04);
        spot.quaternion.setFromUnitVectors(up, s.normal);
        spot.scale.setScalar(1 + Math.sin(time * 8) * 0.12);
        camera.getWorldPosition(v);
        if (v.sub(s.pos).dot(s.normal) < 0.05) moveSpot(target.w);   // Spieler ist um das Wrack herumgelaufen
      }
    },
  };
}
