// Riesenroboter auf dem Hof: Endziel fürs Geld, sechs Bauteile. Man sieht ihn durchs rechte Hallenfenster.
// Modelle: tools/blender/build_abriss_pack.py -> titan.glb. Beim Kauf gibt es eine kurze Kamerafahrt.
import * as THREE from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';
import { applyStylizedRim } from './visuals.js';

const POS = { x: 13, z: -34.5, ry: -0.18 };
const SHOULDER = { TitanArmL: [2.95, 7.2, 0], TitanArmR: [-2.95, 7.2, 0] };
const STAGES = ['TitanLegs', 'TitanBody', 'TitanArmL', 'TitanArmR', 'TitanHead', 'TitanGlow'];
const CAM = { normal: [[2, 8.6, -23.5], [8, 9.6, -20.5]], finale: [[5, 8.8, -25.5], [12.5, 11, -17.5]] };
const ease = (k) => k * k * (3 - 2 * k);
const spring = (t) => (t <= 0 ? 0 : 1 - Math.exp(-t * 7) * Math.cos(t * 13));

export function createTitan({ scene, rim, getStage, onImpact, onAwake }) {
  const root = new THREE.Group();
  root.position.set(POS.x, 0, POS.z);
  root.rotation.y = POS.ry;
  scene.add(root);
  const src = {};
  let still = null, shot = null, time = 0;
  const live = {};          // Arme und Leuchten bleiben einzeln (bewegen sich)

  new GLTFLoader().load('./assets/models/titan.glb', (gltf) => {
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      if (o.name === 'TitanGlow') o.material = new THREE.MeshBasicMaterial({ vertexColors: true });
      else applyStylizedRim(o.material, rim);
      src[o.name] = o;
    });
    for (const n of ['TitanArmL', 'TitanArmR', 'TitanGlow']) {
      const m = new THREE.Mesh(src[n].geometry, src[n].material);
      if (SHOULDER[n]) m.position.set(...SHOULDER[n]);
      root.add(live[n] = m);
    }
    sync();
  }, undefined, () => { /* ohne Modell: Bonus gilt trotzdem */ });

  /** Gerüst und feste Bauteile bis count zu einem Mesh verbinden. */
  function sync(count = getStage()) {
    if (still) { root.remove(still); still.geometry.dispose(); still = null; }
    if (!src.TitanFrame) return;
    const names = ['TitanFrame', ...STAGES.slice(0, count)].filter((n) => !live[n]);
    const geos = names.map((n) => src[n].geometry.clone());
    const g = mergeGeometries(geos, false);
    for (const x of geos) x.dispose();
    if (g) { still = new THREE.Mesh(g, src.TitanFrame.material); root.add(still); }
    for (const n of Object.keys(live)) { live[n].visible = STAGES.indexOf(n) < count; live[n].scale.setScalar(1); }
  }

  return {
    root, sync,
    get playing() { return Boolean(shot); },
    get length() { return shot?.dur ?? 0; },
    /** Kamerafahrt für das gerade gekaufte Bauteil (stage = 1 bis 6). */
    play(stage) {
      const name = STAGES[stage - 1];
      let part = null;
      sync(stage - 1);
      if (src[name]) {
        part = live[name] || new THREE.Mesh(src[name].geometry, src[name].material);
        if (!live[name]) root.add(part);
        part.visible = true;
        part.scale.setScalar(0.001);
      }
      shot = { stage, part, own: !live[name], t: 0, dur: stage === 6 ? 7.5 : 3.6, hit: false };
    },
    stop() {
      if (!shot) return;
      if (shot.part && shot.own) root.remove(shot.part);
      shot = null;
      sync();
    },
    update(dt, camera) {
      time += dt;
      const sway = Math.sin(time * 0.7) * 0.035;
      let raise = 0;
      if (shot) {
        shot.t += dt;
        const { t, part, stage, dur } = shot;
        const at = 0.7;
        if (part) {
          part.scale.setScalar(Math.max(0.001, stage === 6 ? (t > at ? 1 : 0.001) : spring((t - at) * 0.9)));
          if (stage === 6 && t > at && t < 1.6) part.visible = Math.sin(t * 40) > -0.2;   // Augen flackern an
          else part.visible = true;
        }
        if (!shot.hit && t > at + 0.12) { shot.hit = true; onImpact(root.position, stage); if (stage === 6) onAwake(root.position); }
        if (stage === 6) raise = ease(Math.min(1, Math.max(0, (t - 1.8) / 1.1))) * (1 - ease(Math.min(1, Math.max(0, (t - dur + 1.1) / 1.0))));
        if (camera) {
          const k = ease(Math.min(1, t / dur));
          const [from, to] = stage === 6 ? CAM.finale : CAM.normal;   // über die Schrottberge vor dem Gerüst hinweg
          const focus = [4, 6.6, 6.2, 6.2, 8.6, 7.2][stage - 1];
          camera.position.set(...from.map((v, i) => v + (to[i] - v) * k));
          camera.lookAt(POS.x, focus, POS.z);
        }
      }
      if (live.TitanArmL) {
        live.TitanArmL.rotation.set(-raise * 0.25, 0, sway + raise * 2.35);
        live.TitanArmR.rotation.set(-raise * 0.25, 0, -sway - raise * 2.35);
        if (live.TitanGlow.visible) live.TitanGlow.material.color.setScalar(1 + Math.sin(time * 2.2) * 0.18 + raise * 0.35);
      }
      if (shot && shot.t >= shot.dur) { this.stop(); return true; }
      return false;
    },
  };
}
