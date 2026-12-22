// Bedienpult in der Halle und Fenster "Schnittwerte" (Drehzahl und Vorschub). Rechnung: cutting.js
import * as THREE from 'three';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';
import { applyStylizedRim } from './visuals.js';
import { CUT, stepOf, cuttingSpeed, diagnose, chipColor } from './cutting.js';

// Tote Ecke zwischen Schredder und Ausgabeband: Laufwege, Bots und Schacht bleiben frei
export const CUT_DESK = {
  x: 6.5, z: 0.72, yaw: -0.42, reach: 3.0,
  collider: { x0: 5.95, x1: 7.1, z0: 0, z1: 1.25 },
};

const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const de = (v, d = 0) => v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (v) => Math.round(v * 100);
const FONT = '"Trebuchet MS", Arial, sans-serif';

// ---------- 3D-Pult: alles in 1 Mesh (Vertex-Farben + 1 Leuchttextur für den Bildschirm) ----------
function buildDesk(scene, rim, screenTex) {
  const parts = [];
  const color = new THREE.Color();
  const add = (geo, c, { screen = false } = {}) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    color.setHex(c);
    const n = g.attributes.position.count, col = new Float32Array(n * 3), uv = g.attributes.uv;
    for (let i = 0; i < n; i++) {
      col.set([color.r, color.g, color.b], i * 3);
      if (screen) uv.setY(i, 0.1 + uv.getY(i) * 0.9);   // unterer Texturstreifen ist schwarz = leuchtet nicht
      else uv.setXY(i, 0.5, 0.03);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g);
  };
  const box = (w, h, d, c, x, y, z, rx = 0) => add(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), c);
  const cyl = (r, h, c, x, y, z, rx = 0, seg = 12) => add(new THREE.CylinderGeometry(r, r, h, seg).rotateX(rx).translate(x, y, z), c);

  box(0.98, 0.10, 0.66, 0x1b2028, 0, 0.05, 0);
  box(0.80, 0.74, 0.44, 0xf27d1a, 0, 0.47, -0.04);
  box(0.60, 0.46, 0.03, 0x2a313c, 0, 0.46, 0.19);                          // Wartungsklappe
  for (let i = 0; i < 4; i++) box(0.42, 0.03, 0.03, 0x11151b, 0, 0.34 + i * 0.08, 0.205);
  box(0.84, 0.06, 0.48, 0xffd24a, 0, 0.87, -0.04);
  const tilt = 0.42;                                                       // Bedienfeld, zum Spieler geneigt
  box(0.92, 0.09, 0.44, 0x2a313c, 0, 0.98, 0.10, tilt);
  const onDesk = (x, z, up) => [x, 0.98 + 0.045 * Math.cos(tilt) - z * Math.sin(tilt) + up * Math.cos(tilt), 0.10 + z * Math.cos(tilt) + up * Math.sin(tilt)];
  for (const [x, c] of [[-0.29, 0x28d7ff], [-0.03, 0xffd24a]]) {           // zwei Drehräder: Drehzahl und Vorschub
    cyl(0.105, 0.02, c, ...onDesk(x, 0, 0.01), tilt, 18);
    cyl(0.075, 0.08, 0xf5f2e8, ...onDesk(x, 0, 0.05), tilt, 10);
    box(0.018, 0.02, 0.07, 0x161a21, ...onDesk(x, -0.03, 0.095), tilt);
  }
  cyl(0.085, 0.02, 0xffd24a, ...onDesk(0.28, 0.02, 0.01), tilt, 14);
  cyl(0.055, 0.07, 0xd63a2a, ...onDesk(0.28, 0.02, 0.045), tilt, 12);      // Not-Aus
  for (let i = 0; i < 3; i++) box(0.05, 0.03, 0.04, [0x3fd17a, 0xf5f2e8, 0x3aa0ff][i], ...onDesk(0.19 + i * 0.09, -0.14, 0.015), tilt);
  box(0.12, 0.42, 0.10, 0x8a8f98, 0, 1.12, -0.20);                         // Bildschirm am Arm
  const back = -0.16;
  box(0.98, 0.66, 0.12, 0x161a21, 0, 1.58, -0.17, back);
  box(1.04, 0.07, 0.17, 0xf27d1a, 0, 1.92, -0.235, back);
  add(new THREE.PlaneGeometry(0.88, 0.56).translate(0, 0, 0.065).rotateX(back).translate(0, 1.58, -0.17), 0x05080c, { screen: true });
  cyl(0.055, 0.10, 0x8a8f98, 0.36, 2.00, -0.24);
  cyl(0.075, 0.12, 0x3fd17a, 0.36, 2.10, -0.24);

  const mat = applyStylizedRim(new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.5, metalness: 0.18, emissive: 0xffffff, emissiveMap: screenTex, emissiveIntensity: 0.85,
  }), rim);
  const mesh = new THREE.Mesh(mergeGeometries(parts), mat);
  mesh.name = 'cuttingDesk';
  mesh.position.set(CUT_DESK.x, 0, CUT_DESK.z);
  mesh.rotation.y = CUT_DESK.yaw;
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

const CSS = `
#cut-modal { position: fixed; inset: 0; background: rgba(8,10,14,.62); display: flex; align-items: center; justify-content: center; padding: 10px; z-index: 30; box-sizing: border-box; }
.cut-panel { width: min(100%, 860px); max-height: 100%; overflow-y: auto; box-sizing: border-box; background: #161a21; border: 3px solid #f27d1a; border-radius: 14px; padding: 13px 18px 12px; box-shadow: 0 0 0 3px #0e1014, 0 18px 44px rgba(0,0,0,.72); color: #f5f2e8; font-weight: 800; }
.cut-head { display: flex; align-items: center; gap: 12px; }
.cut-title { font-size: 20px; font-weight: 900; letter-spacing: 1px; color: #ffd24a; }
.cut-knife { flex: 1; font-size: 13px; color: #b7c2d0; }
.cut-knife b { color: #f5f2e8; }
.cut-x { background: #262e3a; color: #fff; border: 2px solid #4c5a6b; border-radius: 7px; width: 32px; height: 32px; font-size: 16px; font-weight: 900; cursor: pointer; }
.cut-tabs { display: flex; flex-wrap: wrap; gap: 7px; margin: 10px 2px 12px; }
.cut-tab { display: flex; align-items: center; gap: 7px; background: #0d1015; color: #b7c2d0; border: 2px solid #354152; border-radius: 8px; padding: 5px 12px; font: 900 14px ${FONT}; cursor: pointer; transform: skewX(-7deg); }
.cut-tab i { width: 11px; height: 11px; border-radius: 3px; }
.cut-tab span { font-size: 12px; color: #8494a8; }
.cut-tab.on { background: #f27d1a; color: #14171c; border-color: #f5f2e8; }
.cut-tab.on span { color: #14171c; }
.cut-tab.sweet span { color: #ffd24a; }
.cut-tab.on.sweet span { color: #14171c; }
.cut-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.cut-ctl { background: #0d1015; border: 2px solid #2a313c; border-radius: 10px; padding: 8px 12px 9px; margin-bottom: 9px; }
.cut-ctl .top { display: flex; align-items: baseline; gap: 6px; }
.cut-ctl label { flex: 1; font-size: 13px; letter-spacing: 1.2px; }
.cut-ctl .num { font-size: 33px; line-height: 1; font-weight: 900; font-variant-numeric: tabular-nums; }
.cut-ctl .unit { font-size: 13px; color: #b7c2d0; min-width: 44px; }
.cut-ctl small, .cut-vc small { display: block; font-size: 12px; font-weight: 700; color: #9fb0c4; line-height: 1.25; }
.cut-ctl.n label, .cut-ctl.n .num { color: #28d7ff; } .cut-ctl.f label, .cut-ctl.f .num { color: #ffd24a; }
.cut-ctl input { width: 100%; height: 22px; margin: 5px 0 2px; cursor: pointer; }
.cut-ctl.n input { accent-color: #28d7ff; } .cut-ctl.f input { accent-color: #ffd24a; }
.cut-vc { font-size: 14px; padding: 0 4px; }
.cut-vc b { font-size: 17px; } .cut-vc em { font-style: normal; color: #b7c2d0; }
.cut-cv { display: block; width: 100%; aspect-ratio: 392 / 178; border-radius: 10px; border: 2px solid #2a313c; box-sizing: border-box; }
.cut-obs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-top: 7px; }
.cut-obs div { background: #0d1015; border-radius: 7px; padding: 4px 8px 5px; font-size: 13px; line-height: 1.2; min-height: 48px; box-sizing: border-box; }
.cut-obs span { display: block; font-size: 11px; color: #8494a8; }
.cut-obs i { display: inline-block; width: 10px; height: 10px; border-radius: 50%; margin-right: 5px; }
.cut-res { display: grid; grid-template-columns: 1fr auto; gap: 7px 16px; align-items: center; margin-top: 11px; border-top: 2px solid #2a313c; padding-top: 10px; }
.cut-barrow { display: flex; align-items: center; gap: 10px; }
.cut-bar { position: relative; flex: 1; height: 22px; background: #2a313c; border: 2px solid #0e1014; border-radius: 7px; overflow: hidden; }
.cut-bar .fill { height: 100%; width: 0; background: linear-gradient(90deg, #f27d1a, #ffd24a); transition: width .35s ease-out; }
.cut-bar .mark { position: absolute; top: 0; bottom: 0; left: 95%; width: 3px; background: #3fd17a; }
.cut-bar.none { background: repeating-linear-gradient(-45deg, #2a313c 0 9px, #222831 9px 18px); }
.cut-bar.sweet .fill { background: linear-gradient(90deg, #ffd24a, #3fd17a); }
.cut-eff { min-width: 128px; text-align: right; font-size: 21px; font-weight: 900; white-space: nowrap; }
.cut-eff.sweet { color: #3fd17a; }
.cut-bonus { font-size: 15px; color: #7dff9a; min-height: 19px; } .cut-bonus.none { color: #b7c2d0; }
.cut-tip { font-size: 15px; color: #ffd24a; min-height: 19px; }
.cut-probe { grid-column: 2; grid-row: 1 / span 3; background: #3fd17a; color: #102016; border: 3px solid #d6ffe5; border-radius: 10px; padding: 12px 20px; font: 900 17px ${FONT}; cursor: pointer; transform: skewX(-7deg); box-shadow: 0 5px 0 #0e1014; }
.cut-probe small { display: block; font-size: 12px; font-weight: 800; }
.cut-probe:disabled { background: #55606e; border-color: #8494a8; color: #14171c; cursor: default; }
.cut-panel button:focus-visible, .cut-panel input:focus-visible { outline: 3px solid #fff; outline-offset: 2px; }
.cut-keys { margin-top: 8px; font-size: 12px; color: #8494a8; }
@media (max-width: 700px) {
  .cut-panel { padding: 10px 11px; } .cut-title { font-size: 16px; } .cut-head { gap: 8px; } .cut-knife { font-size: 12px; }
  .cut-tabs { margin: 8px 2px; gap: 6px; } .cut-tab { padding: 4px 8px; font-size: 13px; }
  .cut-cols { grid-template-columns: 1fr; gap: 9px; } .cut-ctl { padding: 6px 10px; margin-bottom: 7px; } .cut-ctl .num { font-size: 27px; }
  .cut-res { grid-template-columns: 1fr; } .cut-probe { grid-column: 1; grid-row: auto; padding: 9px; } .cut-keys { display: none; }
}
`;

const HTML = `
<div class="cut-panel" role="dialog" aria-modal="true" aria-labelledby="cut-title">
  <div class="cut-head">
    <div class="cut-title" id="cut-title">SCHNITTWERTE</div>
    <div class="cut-knife"></div>
    <button class="cut-x" type="button" aria-label="Schließen">✕</button>
  </div>
  <div class="cut-tabs"></div>
  <div class="cut-cols">
    <div>
      <div class="cut-ctl n"><div class="top"><label for="cut-n">DREHZAHL n</label><span class="num"></span><span class="unit">1/min</span></div>
        <input id="cut-n" type="range" min="0" max="1000" step="1"><small>So oft dreht sich das Messer pro Minute.</small></div>
      <div class="cut-ctl f"><div class="top"><label for="cut-f">VORSCHUB f</label><span class="num"></span><span class="unit">mm/U</span></div>
        <input id="cut-f" type="range" min="0" max="1000" step="1"><small>So weit rückt das Teil pro Umdrehung nach.</small></div>
      <div class="cut-vc"></div>
    </div>
    <div>
      <canvas class="cut-cv" width="784" height="356"></canvas>
      <div class="cut-obs"><div><span>Spanfarbe</span><b class="o-color"></b></div><div><span>Spanform</span><b class="o-form"></b></div><div><span>Lauf</span><b class="o-run"></b></div></div>
    </div>
  </div>
  <div class="cut-res">
    <div class="cut-barrow"><div class="cut-bar"><div class="fill"></div><div class="mark"></div></div><div class="cut-eff"></div></div>
    <div class="cut-bonus"></div>
    <div class="cut-tip" aria-live="polite"></div>
    <button class="cut-probe" type="button">PROBESCHNITT<small>gratis</small></button>
  </div>
  <div class="cut-keys">← → Drehzahl · ↑ ↓ Vorschub (Umschalt = grob) · Q E Material · Leertaste Probeschnitt · F oder Esc schließen</div>
</div>`;

export function createCutUi(scene, { cutting, rim, blip, feed, blade, canOpen, onOpen, onClose }) {
  // Bildschirm am Pult
  const scr = document.createElement('canvas');
  scr.width = 384; scr.height = 272;
  const screenTex = new THREE.CanvasTexture(scr);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  const mesh = buildDesk(scene, rim, screenTex);

  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);
  const root = document.createElement('div');
  root.id = 'cut-modal';
  root.hidden = true;
  root.innerHTML = HTML;
  document.body.append(root);
  const q = (s) => root.querySelector(s);
  const el = {
    knife: q('.cut-knife'), tabs: q('.cut-tabs'), nIn: q('#cut-n'), fIn: q('#cut-f'), nNum: q('.n .num'), fNum: q('.f .num'), vc: q('.cut-vc'),
    color: q('.o-color'), form: q('.o-form'), run: q('.o-run'), bar: q('.cut-bar'), fill: q('.fill'), eff: q('.cut-eff'),
    bonus: q('.cut-bonus'), tip: q('.cut-tip'), probe: q('.cut-probe'), cv: q('.cut-cv'),
  };
  const g = el.cv.getContext('2d');
  let type = cutting.types()[0];
  let probeT = 0;            // läuft beim Probeschnitt von 1 auf 0
  let raf = 0, lastT = 0, angle = 0, emit = 0;
  const chips = [];

  // Schieber laufen logarithmisch: gleicher Weg = gleiche Prozent-Änderung
  const toPos = (axis, v) => Math.round(1000 * Math.log(v / CUT[axis].min) / Math.log(CUT[axis].max / CUT[axis].min));
  const fromPos = (axis, p) => CUT[axis].min * Math.pow(CUT[axis].max / CUT[axis].min, p / 1000);

  let tabs = [], tabTypes = null;
  function buildTabs() {
    if (cutting.types() === tabTypes) return;
    tabTypes = cutting.types();
    if (!tabTypes.includes(type)) type = tabTypes[0];
    el.tabs.replaceChildren();
    tabs = tabTypes.map(makeTab);
  }
  function makeTab(t) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'cut-tab';
    const dot = document.createElement('i'), name = document.createElement('b'), val = document.createElement('span');
    dot.style.background = hex(cutting.info(t).color ?? 0x8a8f98);
    name.textContent = cutting.info(t).label;
    b.append(dot, name, val);
    b.addEventListener('click', () => select(t));
    el.tabs.append(b);
    return { t, b, val };
  }

  function drawScreen() {
    const c = scr.getContext('2d');
    c.fillStyle = '#000'; c.fillRect(0, 0, 384, 272);
    c.fillStyle = '#06202a'; c.fillRect(0, 0, 384, 244);
    c.fillStyle = '#f27d1a'; c.fillRect(0, 0, 384, 44);
    c.textBaseline = 'middle'; c.fillStyle = '#14171c'; c.font = `900 28px ${FONT}`; c.textAlign = 'left';
    c.fillText('SCHNITTWERTE', 14, 24);
    c.textAlign = 'right'; c.font = `900 24px ${FONT}`; c.fillText(`Ø ${cutting.diameter()}`, 372, 24);
    const list = cutting.types(), rows = Math.min(8, list.length), h = 194 / rows;
    for (let i = 0; i < rows; i++) {
      const t = list[i], y = 48 + h * (i + 0.5), tested = cutting.isTested(t), fx = cutting.effect(t);
      const s = cutting.get(t), fs = Math.min(25, h * 0.62);
      c.textAlign = 'left'; c.fillStyle = '#d8f8ff'; c.font = `900 ${fs}px ${FONT}`;
      c.fillText(cutting.info(t).label, 14, y, 118);
      c.fillStyle = '#5fc4d8'; c.font = `800 ${fs * 0.76}px ${FONT}`;
      c.fillText(`n ${s[0]}  f ${de(s[1], 2)}`, 146, y, 126);
      const bh = Math.min(20, h * 0.5);
      c.fillStyle = '#12394a'; c.fillRect(280, y - bh / 2, 90, bh);
      c.fillStyle = !tested ? '#2f6b80' : fx.sweet ? '#3fd17a' : '#ffd24a';
      if (tested) c.fillRect(280, y - bh / 2, 90 * fx.eff, bh);
      else { c.textAlign = 'center'; c.font = `900 ${bh}px ${FONT}`; c.fillText('?', 325, y + 1); }
    }
    screenTex.needsUpdate = true;
  }

  function render() {
    const [n, f] = cutting.get(type), fx = cutting.effect(type);
    const tested = cutting.isTested(type) && probeT <= 0;
    const d = cutting.diameter(), vc = cuttingSpeed(d, n), [lo, hi] = cutting.range(type);
    el.knife.innerHTML = `Messer <b>Ø ${d} mm</b> · Schärfe <b>${pct(blade())} %</b>`;
    el.nNum.textContent = de(n); el.fNum.textContent = de(f, 2);
    el.nIn.value = toPos('n', n); el.fIn.value = toPos('f', f);
    el.nIn.setAttribute('aria-valuetext', `${n} Umdrehungen pro Minute`);
    el.fIn.setAttribute('aria-valuetext', `${de(f, 2)} Millimeter pro Umdrehung`);
    el.vc.innerHTML = `Schnittgeschwindigkeit <b>${de(vc)}</b> m/min <em>(Tabelle: ${lo}–${hi})</em><small>vc = π · d · n : 1000. So schnell läuft die Schneide durchs Material.${blade() < 0.6 ? ' Stumpfes Messer: langsamer drehen.' : ''}</small>`;
    for (const { t, b, val } of tabs) {
      const ok = cutting.isTested(t) && (t !== type || probeT <= 0), e = ok ? cutting.effect(t) : null;
      b.classList.toggle('on', t === type);
      b.classList.toggle('sweet', Boolean(e?.sweet));
      b.setAttribute('aria-pressed', String(t === type));
      val.textContent = e ? (e.sweet ? '★' : `${pct(e.eff)} %`) : '?';
    }
    const dg = diagnose(fx);
    if (tested) {
      el.color.innerHTML = `<i style="background:${hex(chipColor(fx.du))}"></i>${dg.color}`;
      el.form.textContent = dg.form; el.run.textContent = dg.run;
      el.tip.textContent = dg.tip;
      el.eff.textContent = fx.sweet ? 'SWEET SPOT' : `${pct(fx.eff)} %`;
      el.bonus.textContent = fx.eff > 0.005
        ? `+${pct(fx.value - 1)} % Geld · ${pct(fx.speed - 1)} % schneller · ${pct(1 - fx.wear)} % weniger Verschleiß`
        : 'Kein Bonus, aber auch kein Verlust.';
    } else {
      el.color.textContent = el.form.textContent = el.run.textContent = '–';
      el.eff.textContent = '?';
      el.bonus.textContent = probeT > 0 ? 'Messer läuft …' : 'Neue Einstellung, noch nicht erprobt.';
      el.tip.textContent = probeT > 0 ? '' : 'Mach einen Probeschnitt und schau dir den Span an.';
    }
    el.bonus.classList.toggle('none', !tested || fx.eff <= 0.005);
    el.bar.classList.toggle('none', !tested);
    el.bar.classList.toggle('sweet', tested && fx.sweet);
    el.eff.classList.toggle('sweet', tested && fx.sweet);
    el.fill.style.width = (tested ? fx.eff * 100 : 0) + '%';
    el.probe.disabled = probeT > 0;
  }

  function select(t) {
    if (t === type) return;
    type = t; probeT = 0; chips.length = 0;
    render();
  }
  function change(axis, v) {
    const s = cutting.get(type);
    probeT = 0;
    cutting.set(type, axis === 'n' ? v : s[0], axis === 'f' ? v : s[1]);
    render();
  }
  function nudge(axis, dir, big) {
    const v = cutting.get(type)[axis === 'n' ? 0 : 1], st = stepOf(axis, dir < 0 ? v - 0.001 : v);
    change(axis, v + dir * Math.max(st, big ? v * 0.15 : 0));
  }
  function probe() {
    if (probeT > 0) return;
    probeT = 1; chips.length = 0;
    blip(150, 0.5, 0.08);
    render();
  }
  function probeDone() {
    probeT = 0;
    cutting.probe(type);
    render();
    const fx = cutting.effect(type);
    if (fx.sweet) { blip(784, 0.12, 0.11); setTimeout(() => blip(1175, 0.25, 0.11), 110); }
    else blip(200 + fx.eff * 380, 0.16, 0.09);
  }

  // ---------- Span-Animation ----------
  const COIL = 9;
  function drawChip(c, col) {
    g.save(); g.translate(c.x, c.y); g.rotate(c.r);
    g.strokeStyle = g.fillStyle = col; g.lineCap = g.lineJoin = 'round';
    if (c.dv > 0.35) {                                  // Bröckelspan
      const s = 9 + Math.min(2, c.dv) * 8;
      g.beginPath(); g.moveTo(-s, -s * 0.4); g.lineTo(s * 0.5, -s * 0.8); g.lineTo(s, s * 0.35); g.lineTo(-s * 0.4, s * 0.7); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2; g.stroke();
    } else {                                            // Locke oder langer Fließspan
      const long = c.dv < -0.35, turns = long ? 5 + Math.min(2.2, -c.dv) * 4 : 2.4;
      g.lineWidth = long ? 3.5 : 6;
      g.beginPath();
      for (let a = 0; a <= turns * Math.PI * 2; a += 0.45) {
        const x = a * (long ? 4.2 : 3.4) - turns * COIL, y = Math.sin(a) * (long ? 8 + Math.sin(a * 0.23) * 7 : 11) + (long ? Math.sin(a * 0.31 + c.k) * 14 : 0);
        if (a === 0) g.moveTo(x, y); else g.lineTo(x + Math.cos(a) * 7, y);
      }
      g.stroke();
    }
    g.restore();
  }
  function frame(now) {
    if (root.hidden) { raf = 0; return; }
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000)); lastT = now;
    draw(dt);
  }
  function draw(dt) {
    const fx = cutting.effect(type), [n, f] = cutting.get(type);
    const cutsNow = probeT > 0, tested = cutting.isTested(type);
    if (cutsNow) { probeT -= dt / 1.5; if (probeT <= 0) probeDone(); }
    const W = 784, H = 356, live = cutsNow || tested;
    const rough = live ? 1 - fx.eff : 0;
    const col = hex(chipColor(fx.du)), base = hex(cutting.info(type).color ?? 0x8a8f98);
    angle += dt * (1.2 + Math.log(n / CUT.n.min) * 2.1);
    const jx = rough > 0.3 ? (Math.random() - 0.5) * rough * 9 : 0, jy = rough > 0.3 ? (Math.random() - 0.5) * rough * 9 : 0;
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#26303d'); bg.addColorStop(1, '#0d1015');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);

    const R = 72 + cutting.diameter() * 0.2, cx = 260 + jx, top = 262, cy = top - R + 26 + jy;   // Messer taucht 26 px ein
    // Werkstück mit geschnittener Fläche (rau oder glatt)
    g.fillStyle = base; g.fillRect(cx, top - 26, W - cx, 90);
    g.fillRect(0, top, W, 64);
    g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, top + 40, W, 24);
    g.strokeStyle = live && fx.sweet ? '#fff3c0' : 'rgba(255,255,255,.55)'; g.lineWidth = 4;
    g.beginPath();
    const off = (angle * 40 * f * 3) % 26;
    for (let x = 0; x <= cx; x += 4) g.lineTo(x, top + (rough > 0.05 ? Math.sin((x - off) * 0.24) * rough * 7 : 0));
    g.stroke();
    g.fillStyle = '#0a0d12'; g.fillRect(0, top + 64, W, H);
    g.fillStyle = '#f5f2e8'; g.font = `800 21px ${FONT}`; g.textAlign = 'right'; g.textBaseline = 'middle';
    g.fillText(`◀ Vorschub ${de(f, 2)} mm pro Umdrehung`, W - 16, top + 81);

    // Messer
    g.save(); g.translate(cx, cy); g.rotate(-angle);
    g.fillStyle = '#cfd6de'; g.beginPath();
    const T = 10;
    for (let i = 0; i < T; i++) {
      const a = i / T * Math.PI * 2;
      g.lineTo(Math.cos(a) * R * 0.84, Math.sin(a) * R * 0.84);
      g.lineTo(Math.cos(a + 0.12) * R, Math.sin(a + 0.12) * R);
      g.lineTo(Math.cos(a + 0.30) * R * 0.9, Math.sin(a + 0.30) * R * 0.9);
    }
    g.closePath(); g.fill();
    g.fillStyle = '#5b6673'; g.beginPath(); g.arc(0, 0, R * 0.62, 0, 7); g.fill();
    g.fillStyle = '#f27d1a'; for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(Math.cos(i * 1.571) * R * 0.42, Math.sin(i * 1.571) * R * 0.42, R * 0.09, 0, 7); g.fill(); }
    g.fillStyle = '#161a21'; g.beginPath(); g.arc(0, 0, R * 0.2, 0, 7); g.fill();
    g.restore();

    // Schnittstelle glüht, wenn es zu heiß wird
    if (live) {
      if (fx.du > 0.35) {
        const gl = g.createRadialGradient(cx + R * 0.5, top - 12, 2, cx + R * 0.5, top - 12, 70);
        gl.addColorStop(0, `rgba(255,90,20,${Math.min(0.85, fx.du * 0.5)})`); gl.addColorStop(1, 'rgba(255,60,0,0)');
        g.fillStyle = gl; g.fillRect(cx - 40, top - 110, 240, 140);
      }
      emit -= dt;
      if (emit <= 0 && chips.length < 26) {
        emit = fx.dv < -0.35 ? 0.30 : 0.13;
        chips.push({ x: cx + R * 0.62, y: top - 40, vx: 90 + Math.random() * 190, vy: -230 - Math.random() * 190, r: Math.random() * 6, vr: (Math.random() - 0.5) * 7, dv: fx.dv, k: Math.random() * 6 });
      }
    }
    for (let i = chips.length - 1; i >= 0; i--) {
      const c = chips[i];
      c.vy += 560 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.r += c.vr * dt;
      if (c.y > top - 34 && c.vy > 0) { c.y = top - 34; c.vy *= -0.25; c.vx *= 0.75; c.vr *= 0.5; c.hit = (c.hit || 0) + 1; }
      if (c.x > W + 60 || c.hit > 6) { chips[i] = chips[chips.length - 1]; chips.pop(); continue; }
      drawChip(c, col);
    }
    if (!live) {
      g.fillStyle = 'rgba(245,242,232,.8)'; g.font = `900 25px ${FONT}`; g.textAlign = 'center';
      g.fillText('Noch kein Span', 590, 120);
    }
  }

  // ---------- Öffnen, Schließen, Tasten ----------
  function open() {
    if (!root.hidden) return;
    root.hidden = false;      // vor dem Lösen der Maus, damit kein Startscreen erscheint
    onOpen();
    buildTabs();
    render();
    lastT = performance.now();
    if (!raf) raf = requestAnimationFrame(frame);
  }
  function close() {
    if (root.hidden) return;
    root.hidden = true;
    probeT = 0; chips.length = 0;
    if (root.contains(document.activeElement)) document.activeElement.blur();
    drawScreen();
    onClose();
  }
  el.nIn.addEventListener('input', () => change('n', fromPos('n', Number(el.nIn.value))));
  el.fIn.addEventListener('input', () => change('f', fromPos('f', Number(el.fIn.value))));
  el.probe.addEventListener('click', probe);
  q('.cut-x').addEventListener('click', close);
  root.addEventListener('mousedown', (e) => { e.stopPropagation(); if (e.target === root) close(); });
  addEventListener('keydown', (e) => {
    if (root.hidden) {
      if (e.code !== 'KeyF' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !canOpen()) return;
      e.preventDefault(); e.stopImmediatePropagation();
      open();
      return;
    }
    e.stopImmediatePropagation();
    const list = cutting.types(), i = list.indexOf(type), len = list.length;
    const onButton = e.target?.tagName === 'BUTTON' && e.target !== el.probe;
    switch (e.code) {
      case 'KeyF': if (!e.repeat) close(); break;
      case 'Escape': close(); break;
      case 'ArrowLeft': case 'KeyA': nudge('n', -1, e.shiftKey); break;
      case 'ArrowRight': case 'KeyD': nudge('n', 1, e.shiftKey); break;
      case 'ArrowUp': case 'KeyW': nudge('f', 1, e.shiftKey); break;
      case 'ArrowDown': case 'KeyS': nudge('f', -1, e.shiftKey); break;
      case 'KeyQ': select(list[(i + len - 1) % len]); break;
      case 'KeyE': select(list[(i + 1) % len]); break;
      case 'Space': case 'Enter': if (onButton) return; if (!e.repeat) probe(); break;
      default: return;
    }
    e.preventDefault();
  }, true);

  const near = (p) => Math.hypot(p.x - CUT_DESK.x, p.z - CUT_DESK.z) < CUT_DESK.reach;
  let lastSweet = -1e9, screenTier = 0, dirty = true, lastStore = null;
  const ui = {
    mesh, open, close, near, probe, select, draw, render, drawScreen,
    isOpen: () => !root.hidden,
    /** Jeden Frame: Hinweistext am Pult; Bildschirm nur neu zeichnen, wenn sich etwas geändert hat. */
    update(player, hint) {
      const d = cutting.diameter(), store = cutting.store();
      if (dirty || d !== screenTier || store !== lastStore) { dirty = false; screenTier = d; lastStore = store; drawScreen(); }
      if (near(player)) hint.textContent = '[F] Schnittwerte einstellen' + (hint.textContent ? ' · ' + hint.textContent : '');
    },
    /** Ein Teil wurde geschnitten. */
    piece(t) {
      const before = cutting.isTested(t);
      cutting.piece(t);
      if (!before && cutting.isTested(t)) dirty = true;
      const fx = cutting.effect(t), now = performance.now();
      if (fx.sweet && now - lastSweet > 7000) {
        lastSweet = now;
        feed(`★ SWEET SPOT: ${cutting.info(t).label} +${pct(fx.value - 1)} %`, 'crit');
      }
    },
  };
  return ui;
}
