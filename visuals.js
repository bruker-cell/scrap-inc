// Optik: Beleuchtung, Texturen, Deko, Partikel. Gameplay-Code bleibt in main.js.
import * as THREE from 'three';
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

// ---------- Texturen ----------
export function concreteTexture() {
  const [c, g] = canvas(512, 512);
  g.fillStyle = '#6d7680'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${rand(0.02, 0.07)})`;
    g.fillRect(rand(0, 512), rand(0, 512), rand(1, 4), rand(1, 4));
  }
  for (let i = 0; i < 7; i++) {                       // Ölflecken
    const x = rand(0, 512), y = rand(0, 512), r = rand(30, 90);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(20,20,24,0.35)'); gr.addColorStop(1, 'rgba(20,20,24,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 4;
  g.strokeRect(0, 0, 512, 512);
  g.beginPath(); g.moveTo(256, 0); g.lineTo(256, 512); g.moveTo(0, 256); g.lineTo(512, 256);
  g.lineWidth = 2; g.stroke();
  return tex(c);
}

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
  for (const [x, y] of [[16, 16], [240, 16], [16, 240], [240, 240], [128, 16], [128, 240]]) {
    g.fillStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.arc(x + 1, y + 1, 5, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill();
  }
  return tex(c);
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

function signMaterial(text, w, h, bg = '#1b1b1b', fg = '#ffb02e') {
  const [c, g] = canvas(Math.round(w * 128), Math.round(h * 128));
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = fg; g.lineWidth = 8; g.strokeRect(6, 6, c.width - 12, c.height - 12);
  g.fillStyle = fg; g.font = `900 ${Math.round(c.height * 0.55)}px "Trebuchet MS", Arial, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, c.width / 2, c.height / 2 + 4);
  const t = tex(c, false);
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.6, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.35 });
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
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.14 });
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

function zoneDecal() {
  const [c, g] = canvas(256, 256);
  g.clearRect(0, 0, 256, 256);
  g.strokeStyle = '#f5c518'; g.lineWidth = 14; g.setLineDash([36, 20]);
  g.strokeRect(10, 10, 236, 236);
  return tex(c, false);
}

// ---------- Deko ----------
// Liefert Kollisionsrechtecke der Deko zurück.
export function buildProps(scene, { ROOM, GATE, EL }) {
  const colliders = [];
  const add = (m, shadow = true) => { m.castShadow = shadow; m.receiveShadow = true; scene.add(m); return m; };
  const mat = (color, rough = 0.6, metal = 0.2) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });

  // Weiße Trennleiste zwischen grünem Sockel (y=0..2) und orangem Oberteil
  const trimMat = mat(0xf4f6f8, 0.35, 0.1);
  const trimH = 0.16, trimT = 0.08, trimY = 2.0;
  const trim = (w, d, x, z) => {
    const m = add(new THREE.Mesh(new THREE.BoxGeometry(w, trimH, d), trimMat), false);
    m.position.set(x, trimY, z);
  };
  // Ostwand & Südwand
  trim(trimT, ROOM.z * 2, ROOM.x - trimT / 2, 0);
  trim(ROOM.x * 2, trimT, 0, ROOM.z - trimT / 2);
  // Westwand (Aufzug freilassen)
  const westSeg = ROOM.z - EL.w / 2;
  for (const sz of [-1, 1]) trim(trimT, westSeg, -ROOM.x + trimT / 2, sz * (EL.w / 2 + westSeg / 2));
  // Nordwand (Tor freilassen)
  const northSeg = (ROOM.x * 2 - GATE.w) / 2;
  for (const sx of [-1, 1]) trim(northSeg, trimT, sx * (GATE.w / 2 + northSeg / 2), -ROOM.z + trimT / 2);

  // Fässer
  const barrelGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.1, 16);
  const ringGeo = new THREE.TorusGeometry(0.43, 0.025, 6, 16);
  const barrels = [[-10.4, 12.6, 0xc4412a], [-9.3, 12.9, 0x2f6fb5], [-10.1, 11.5, 0xf5c518], [10.8, 13, 0xc4412a], [10.9, 11.8, 0x3fa56a], [-10.6, -12.5, 0x2f6fb5], [-9.5, -12.8, 0xc4412a]];
  for (const [x, z, col] of barrels) {
    const b = add(new THREE.Mesh(barrelGeo, mat(col, 0.45, 0.5)));
    b.position.set(x, 0.55, z);
    for (const y of [-0.3, 0.3]) { const r = add(new THREE.Mesh(ringGeo, mat(0x1c1c1c, 0.5, 0.6)), false); r.rotation.x = Math.PI / 2; r.position.set(0, y, 0); b.add(r); }
    colliders.push({ x0: x - 0.55, x1: x + 0.55, z0: z - 0.55, z1: z + 0.55 });
  }
  // Kisten
  const crateMat = new THREE.MeshStandardMaterial({ map: crateTexture(), roughness: 0.85 });
  const crates = [[-10.5, -10.3, 1.2, 0], [-10.4, -10.4, 1.0, 1.2], [10.4, -12.5, 1.3, 0], [8.8, -13.2, 1.0, 0]];
  for (const [x, z, s, y] of crates) {
    const m = add(new THREE.Mesh(new THREE.BoxGeometry(s, s, s), crateMat));
    m.position.set(x, y + s / 2, z);
    m.rotation.y = rand(-0.2, 0.2);
    if (y === 0) colliders.push({ x0: x - s / 2 - 0.1, x1: x + s / 2 + 0.1, z0: z - s / 2 - 0.1, z1: z + s / 2 + 0.1 });
  }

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
  const pipeRadius = 0.34;
  const ledTorusGeo = new THREE.TorusGeometry(pipeRadius + 0.03, 0.055, 8, 16);
  const flangeGeo = new THREE.CylinderGeometry(pipeRadius + 0.08, pipeRadius + 0.08, 0.16, 12);

  const addLedCollar = (parent, yLocal) => {
    const led = new THREE.Mesh(ledTorusGeo, ledRingMat);
    led.rotation.x = Math.PI / 2;
    led.position.y = yLocal;
    parent.add(led);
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
    const vp = add(new THREE.Mesh(vertGeo, bluePipeMat));
    vp.position.set(vx, ROOM.h / 2, vz);
    for (const ly of [-3.2, 0.2, 3.2]) addLedCollar(vp, ly);
    for (const fy of [-4.4, -1.5, 1.7, 4.5]) addFlange(vp, fy);
  }

  // Horizontale Wand- und Deckenrohre (ebenfalls dick blau mit LED-Ringen)
  const hPipe = (len, x, y, z, axis) => {
    const p = add(new THREE.Mesh(new THREE.CylinderGeometry(pipeRadius * 0.9, pipeRadius * 0.9, len, 12), bluePipeMat));
    p.position.set(x, y, z);
    if (axis === 'x') p.rotation.z = Math.PI / 2; else p.rotation.x = Math.PI / 2;
    const step = 6;
    for (let k = -Math.floor(len / (step * 2)); k <= Math.floor(len / (step * 2)); k++) {
      addFlange(p, k * step);
      addLedCollar(p, k * step + 1.8);
    }
  };
  hPipe(ROOM.x * 2 - 1.6, 0, 8.6, -ROOM.z + 0.55, 'x');
  hPipe(ROOM.z * 2 - 1.6, ROOM.x - 0.55, 8.2, 0, 'z');
  hPipe(ROOM.z * 2 - 1.6, -ROOM.x + 0.55, 8.2, 0, 'z');
  hPipe(ROOM.x * 2 - 1.6, 0, ROOM.h - 0.55, -7.2, 'x');
  hPipe(ROOM.x * 2 - 1.6, 0, ROOM.h - 0.55, 7.2, 'x');

  // Deckenträger und Hängelampen
  const beamMat = mat(0x2b2f36, 0.7, 0.4);
  for (const z of [-11, -3.5, 4, 11.5]) {
    const b = add(new THREE.Mesh(new THREE.BoxGeometry(ROOM.x * 2, 0.45, 0.45), beamMat));
    b.position.set(0, ROOM.h - 0.4, z);
  }
  const shadeGeo = new THREE.ConeGeometry(0.7, 0.5, 14, 1, true);
  const shadeMat = new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide });
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfff1c9 });
  for (const x of [-6, 6]) for (const z of [-7.5, 0.5, 8]) {
    const sh = add(new THREE.Mesh(shadeGeo, shadeMat), false);
    sh.position.set(x, ROOM.h - 1.7, z);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), bulbMat);
    bulb.position.y = -0.18; sh.add(bulb);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.4, 5), mat(0x111111));
    cord.position.y = 0.95; sh.add(cord);
  }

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

  // Schilder
  const sign = (text, w, h, x, y, z, ry, bg, fg) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), signMaterial(text, w, h, bg, fg));
    m.position.set(x, y, z); m.rotation.y = ry; scene.add(m);
  };
  sign('LIEFERUNG', 6, 1.2, 0, GATE.h + 1.5, -ROOM.z + 0.02, 0, '#1b1b1b', '#ffb02e');
  sign('AUFZUG', 3, 0.8, -ROOM.x + 0.02, EL.h + 1.4, 0, Math.PI / 2, '#1b1b1b', '#5fd16a');
  sign('SCHROTTWERK', 10, 1.8, 0, 6, ROOM.z - 0.02, Math.PI, '#0f3a22', '#ffb02e');
  sign('SCHREDDER', 3, 0.7, 11.95, 5, -2, -Math.PI / 2, '#1b1b1b', '#3aa0ff');
  // Markierung der Lieferzone
  const zone = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), new THREE.MeshBasicMaterial({ map: zoneDecal(), transparent: true, depthWrite: false }));
  zone.rotation.x = -Math.PI / 2; zone.position.set(0, 0.015, -10.5);
  scene.add(zone);
  return colliders;
}

// Lichtschacht durchs offene Tor
export function createLightShaft(scene, { ROOM, GATE }) {
  const m = new THREE.Mesh(
    new THREE.CylinderGeometry(GATE.w * 0.62, GATE.w * 0.4, 12, 4, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffc98a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false })
  );
  m.rotation.set(Math.PI / 2, Math.PI / 4, 0);
  m.scale.set(1, 1, 0.7);
  m.position.set(0, GATE.h * 0.45, -ROOM.z + 5);
  scene.add(m);
  return m;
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
