// Fundstücke: seltene Dinge aus Wracks. Sie schweben kurz über dem Wrack, fliegen dann zum Spieler und stehen danach im Regal.
// Modelle: tools/blender/build_abriss_pack.py -> finds_pack.glb
import * as THREE from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';
import { FINDS } from './config.js';
import { applyStylizedRim } from './visuals.js';

export const SHELF = { x: -11.45, z: 6.8, collider: { x0: -11.6, x1: -10.45, z0: 5.05, z1: 8.55 } };
const SLOT_Y = [0.5, 1.2, 1.9];
const HOVER = 1.5, FLIGHT = 0.45;

export function createFinds({ scene, camera, rim, getOwned, onTaken }) {
  const models = {};
  const shelf = new THREE.Group();
  shelf.position.set(SHELF.x, 0, SHELF.z);
  shelf.rotation.y = Math.PI / 2;
  scene.add(shelf);
  let shown = null;
  const flying = [];
  const target = new THREE.Vector3();
  const fallback = { geometry: new THREE.IcosahedronGeometry(0.18).translate(0, 0.18, 0), material: new THREE.MeshStandardMaterial({ color: 0xffd24a, roughness: 0.3, metalness: 0.4 }) };

  new GLTFLoader().load('./assets/models/finds_pack.glb', (gltf) => {
    const list = [];
    gltf.scene.traverse((o) => { if (o.isMesh) list.push(o); });
    for (const o of list) {
      applyStylizedRim(o.material, rim);
      if (o.name === 'FindShelf') { o.castShadow = o.receiveShadow = true; shelf.add(o); } else models[o.name.slice(5)] = o;
    }
    sync();
  }, undefined, () => { /* ohne Modelle: Boni gelten trotzdem */ });

  /** Alle gefundenen Dinge zu einem Mesh verbinden (1 Draw Call). */
  function sync() {
    if (shown) { shelf.remove(shown); shown.geometry.dispose(); shown = null; }
    const geos = [];
    let mat = null;
    FINDS.forEach((f, i) => {
      const m = models[f.id];
      if (!m || !getOwned().includes(f.id)) return;
      mat = m.material;
      geos.push(m.geometry.clone().translate(-0.93 + (i % 4) * 0.62, SLOT_Y[Math.floor(i / 4)] + 0.016, 0.28));
    });
    if (!geos.length) return;
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) return;
    shown = new THREE.Mesh(merged, mat);
    shown.receiveShadow = true;
    shelf.add(shown);
  }

  return {
    sync, flying,
    drop(find, pos) {
      const src = models[find.id] || fallback;
      const mesh = new THREE.Mesh(src.geometry, src.material);
      mesh.position.set(pos.x, pos.y, pos.z);
      scene.add(mesh);
      flying.push({ find, mesh, t: 0, x: pos.x, y: Math.max(0.9, pos.y), z: pos.z });
    },
    /** Alles noch Schwebende sofort einsammeln (Tagesende). */
    flush() { for (const f of flying.splice(0)) { scene.remove(f.mesh); onTaken(f.find); } sync(); },
    update(dt) {
      for (const f of [...flying]) {
        f.t += dt;
        const pop = Math.min(1, f.t / 0.35);
        const s = pop < 1 ? pop * (1 + Math.sin(pop * Math.PI) * 0.7) : 1;
        f.mesh.rotation.y += dt * 4.5;
        f.mesh.scale.setScalar(Math.max(0.01, s * 1.9));
        f.mesh.position.set(f.x, f.y + pop * 0.7 + Math.sin(f.t * 5) * 0.05, f.z);
        if (f.t < HOVER) continue;
        const k = Math.min(1, (f.t - HOVER) / FLIGHT);
        camera.getWorldPosition(target);
        target.y -= 0.45;
        f.mesh.position.lerp(target, k * k);
        f.mesh.scale.setScalar(1.9 - 1.5 * k);
        if (k < 1) continue;
        scene.remove(f.mesh);
        flying.splice(flying.indexOf(f), 1);
        onTaken(f.find);
        sync();
      }
    },
  };
}
