// Skilltree-Oberfläche (HTML) im Blueprint-Stil mit Pan, Zoom, Stufen-Knoten und Meilenstein-Rauten.
import { SKILLS, BRANCHES, TREE_SIZE, MASTERY, CONFIG } from './config.js';
import { choiceOpen } from './choice.js';
import { progress, levelOf, maxLevelOf, costOf, isUnlocked, canBuy, buy, isMoneyNode, priceOf, tierLocked, sharpenCost, sharpen, prestigeMult, prestigeTarget, boughtSkillCount, canPrestige, doPrestige, minSkillsForPrestige, mastered, titanNext } from './progress.js';

const css = `
#tree{position:fixed;inset:0;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.75);z-index:20;font-family:"Trebuchet MS",Arial,sans-serif;color:#fff;user-select:none}
#tree[hidden]{display:none!important}
#tree .panel{position:relative;width:min(97vw,1160px);height:min(93vh,720px);background:#0c351e;background-image:linear-gradient(rgba(255,255,255,.045) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.045) 1px,transparent 1px),radial-gradient(circle at 50% 50%,rgba(45,150,85,.18),transparent 70%);background-size:40px 40px,40px 40px,100% 100%;border:7px solid #f08a24;border-radius:20px;box-shadow:0 0 0 4px #141414,0 24px 60px rgba(0,0,0,.7);overflow:hidden}
#tree .viewport{position:absolute;inset:0;overflow:hidden;cursor:grab;touch-action:none}
#tree .viewport.dragging{cursor:grabbing}
#tree .world{position:absolute;left:0;top:0;width:${TREE_SIZE.width}px;height:${TREE_SIZE.height}px;transform-origin:0 0}
#tree svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
#tree .watermark{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font-size:150px;font-weight:900;letter-spacing:14px;color:rgba(255,255,255,.035);pointer-events:none;white-space:nowrap}
#tree .branch-lbl{position:absolute;transform:translate(-50%,-50%);font-size:24px;font-weight:900;letter-spacing:1px;text-transform:uppercase;text-shadow:0 2px 0 #000;pointer-events:none;padding:6px 14px;border-radius:10px;background:rgba(10,32,18,.82);border:2px solid currentColor;white-space:nowrap}

#tree .node{position:absolute;width:62px;height:62px;margin:-31px 0 0 -31px;border-radius:50%;border:4px solid var(--c);background:#10281c;display:flex;align-items:center;justify-content:center;cursor:pointer;opacity:.42;transition:transform .12s,box-shadow .15s,opacity .15s;box-shadow:0 4px 0 rgba(0,0,0,.5)}
#tree .node .ico{font-size:27px;line-height:1;pointer-events:none}
#tree .node .lvl{position:absolute;right:-6px;bottom:-6px;background:#141a16;border:2px solid var(--c);color:#fff;font-size:11px;font-weight:900;padding:1px 5px;border-radius:10px;line-height:1.2}
#tree .node.diamond{width:70px;height:70px;margin:-35px 0 0 -35px;border-radius:14px;transform:rotate(45deg);border-width:5px}
#tree .node.diamond .ico{transform:rotate(-45deg);font-size:30px}
#tree .node.diamond .lvl{transform:rotate(-45deg);right:-8px;bottom:-8px}
#tree .node.avail{opacity:1;box-shadow:0 0 18px var(--c),0 4px 0 rgba(0,0,0,.5);animation:pulseNode 1.8s infinite}
#tree .node.owned{opacity:1;background:color-mix(in srgb,var(--c) 35%,#10281c)}
#tree .node.maxed{opacity:1;background:var(--c);box-shadow:0 0 22px var(--c),0 4px 0 rgba(0,0,0,.6)}
#tree .node.maxed .lvl{background:#ffd24a;color:#1b1b1b;border-color:#1b1b1b}
#tree .node.tierlock{opacity:.22;filter:grayscale(.85)}
#tree .node.hint{opacity:.3;pointer-events:none;transform:scale(.62);border-style:dashed;box-shadow:none}
#tree .node.diamond.hint{transform:rotate(45deg) scale(.62)}
#tree .node.hint .lvl{display:none!important}
#tree .node.away{display:none}
#tree .node.star::after{content:'⭐';position:absolute;left:-10px;top:-12px;font-size:18px}
#tree .node.diamond.star::after{transform:rotate(-45deg);left:22px;top:-24px}
#tree .star-tx{color:#ffe9a0}
#tree .titanbtn{background:#1a221d;color:#fff;border:2px solid #b48cff;border-radius:10px;padding:10px 14px;font-size:14px;font-weight:900;cursor:pointer;transform:skewX(-7deg);box-shadow:0 4px 0 #10141a}
#tree .titanbtn.ready{background:#b48cff;color:#1b1328}
#tree .titanbtn[hidden]{display:none}
#tree .node.tierlock .lvl{display:block!important;background:#2a2a2a;border-color:#888}
#tree .sharpbtn{background:#1a221d;color:#fff;border:2px solid #f08a24;border-radius:10px;padding:10px 14px;font-size:14px;font-weight:900;cursor:pointer;transform:skewX(-7deg);box-shadow:0 4px 0 #10141a}
#tree .sharpbtn.poor{opacity:.5;cursor:default}
#tree .sharpbtn[hidden]{display:none}
#tree .node.selected{outline:3px solid #fff;outline-offset:4px;z-index:5}
#tree .node:hover{transform:scale(1.12);z-index:6}
#tree .node.diamond:hover{transform:rotate(45deg) scale(1.12)}
@keyframes pulseNode{0%,100%{box-shadow:0 0 12px var(--c),0 4px 0 rgba(0,0,0,.5)}50%{box-shadow:0 0 24px var(--c),0 4px 0 rgba(0,0,0,.5)}}

#tree .topbar{position:absolute;left:12px;right:12px;top:10px;display:flex;align-items:flex-start;justify-content:space-between;gap:10px;pointer-events:none;z-index:10}
#tree .statcard{pointer-events:auto;background:#1a221d;border:3px solid #f08a24;border-radius:10px;padding:7px 14px;transform:skewX(-7deg);box-shadow:0 4px 0 rgba(0,0,0,.55);font-size:15px;font-weight:800;line-height:1.25}
#tree .statcard b{color:#ffd24a}
#tree .titlecard{pointer-events:auto;background:#f5f2e8;color:#1b1b1b;border:3px solid #1b1b1b;border-radius:10px;padding:6px 22px;transform:skewX(-7deg);font-size:20px;font-weight:900;letter-spacing:1.5px;box-shadow:0 4px 0 #f08a24}
#tree .zoombar{pointer-events:auto;display:flex;gap:6px}
#tree .zbtn{width:36px;height:36px;border-radius:8px;border:2px solid #f08a24;background:#1a221d;color:#fff;font-size:18px;font-weight:900;cursor:pointer}
#tree .zbtn:hover{background:#29352d}

#tree .bottombar{position:absolute;left:12px;right:12px;bottom:12px;display:flex;align-items:flex-end;justify-content:space-between;gap:12px;pointer-events:none;z-index:10}
#tree .info{pointer-events:auto;flex:1;max-width:560px;background:rgba(12,24,17,.92);border:3px solid #2d5a3f;border-radius:12px;padding:10px 14px;font-size:15px;line-height:1.35;box-shadow:0 4px 12px rgba(0,0,0,.5)}
#tree .info b{color:#ffd24a;font-size:16px}
#tree .actions{pointer-events:auto;display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:flex-end}
#tree .buybtn{display:none;background:#5fd16a;color:#111;border:0;border-radius:10px;padding:12px 16px;font-size:16px;font-weight:900;cursor:pointer;transform:skewX(-7deg);box-shadow:0 4px 0 #1f6b29}
#tree .prestigebtn{background:#232b36;color:#c6d2e0;border:2px solid #4c5a6b;border-radius:10px;padding:10px 14px;font-size:14px;font-weight:900;cursor:pointer;transform:skewX(-7deg);box-shadow:0 4px 0 #10141a;transition:filter .15s,background .15s}
#tree .prestigebtn.ready{background:#ffd24a;color:#1b1b1b;border-color:#fff5c8;box-shadow:0 4px 0 #996c00}
#tree .prestigebtn.confirm{background:#ff5a4a;color:#fff;border-color:#fff;box-shadow:0 4px 0 #8a1f15}
#tree .prestigebtn:hover{filter:brightness(1.08)}
#tree .nextbtn{background:#f08a24;color:#1b1b1b;border:0;border-radius:10px;padding:12px 18px;font-size:17px;font-weight:900;cursor:pointer;transform:skewX(-7deg);box-shadow:0 4px 0 #944d0a}
#tree .nextbtn:hover{filter:brightness(1.08)}

@media (max-width:640px){
  #tree .panel{width:98vw;height:95vh;border-width:5px;border-radius:14px}
  #tree .titlecard{display:none}
  #tree .statcard{font-size:13px;padding:6px 10px}
  #tree .bottombar{flex-direction:column;align-items:stretch;gap:8px}
  #tree .info{font-size:13px;padding:8px 10px;max-width:none}
  #tree .actions{justify-content:flex-end}
  #tree .buybtn,#tree .nextbtn,#tree .prestigebtn,#tree .sharpbtn,#tree .titanbtn{padding:9px 11px;font-size:13px}
}
`;

const style = document.createElement('style');
style.textContent = css;
document.head.appendChild(style);

const root = document.createElement('div');
root.id = 'tree';
root.innerHTML = `
  <div class="panel">
    <div class="topbar">
      <div class="statcard"></div>
      <div class="titlecard">SKILL TREE</div>
      <div class="zoombar">
        <button class="zbtn" data-z="-" title="Rauszoomen">−</button>
        <button class="zbtn" data-z="0" title="Ganzer Baum">⌖</button>
        <button class="zbtn" data-z="+" title="Reinzoomen">+</button>
      </div>
    </div>
    <div class="viewport">
      <div class="world">
        <div class="watermark">SCHROTTWERK</div>
        <svg viewBox="0 0 ${TREE_SIZE.width} ${TREE_SIZE.height}"></svg>
      </div>
    </div>
    <div class="bottombar">
      <div class="info"></div>
      <div class="actions">
        <button class="buybtn">KAUFEN</button>
        <button class="sharpbtn" hidden></button>
        <button class="titanbtn"></button>
        <button class="prestigebtn">WERK AUSBAUEN (PRESTIGE)</button>
        <button class="nextbtn">NÄCHSTER TAG (Leertaste)</button>
      </div>
    </div>
  </div>
`;
document.body.appendChild(root);

const panel = root.querySelector('.panel');
const topbar = root.querySelector('.topbar');
const bottombar = root.querySelector('.bottombar');
const viewport = root.querySelector('.viewport');
const world = root.querySelector('.world');
const svg = root.querySelector('svg');
const statcard = root.querySelector('.statcard');
const info = root.querySelector('.info');
const buybtn = root.querySelector('.buybtn');
const prestigebtn = root.querySelector('.prestigebtn');
const nextbtn = root.querySelector('.nextbtn');
const sharpbtn = root.querySelector('.sharpbtn');
const money = (n) => '$' + Math.round(n).toLocaleString('de-DE');
function updateSharpButton() {
  const cost = sharpenCost();
  sharpbtn.hidden = !cost;
  if (!cost) return;
  sharpbtn.textContent = `🔧 MESSER SCHLEIFEN ${Math.round((progress.blade ?? 1) * 100)} % (${money(cost)})`;
  sharpbtn.classList.toggle('poor', progress.money < cost);
}
sharpbtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (sharpen()) { refresh(); onSharpen(); }
  else info.innerHTML = `<b>🔧 Messer schleifen</b><br>Stumpfe Messer und Walzen bringen weniger Geld pro Teil und schreddern langsamer.<br><span style="color:#ffd24a">Noch ${money(sharpenCost() - progress.money)} nötig</span>`;
});

const titanbtn = root.querySelector('.titanbtn');
function updateTitanButton() {
  const next = titanNext();
  titanbtn.hidden = !next;
  if (!next) return;
  titanbtn.textContent = `🤖 ROBOTER ${progress.titan}/${CONFIG.titan.stages.length} (${money(next.price)})`;
  titanbtn.classList.toggle('ready', progress.money >= next.price);
}
titanbtn.addEventListener('click', (e) => {
  e.stopPropagation();
  const next = titanNext();
  if (!next) return;
  if (progress.money >= next.price) { onTitan(); return; }
  info.innerHTML = `<b>🤖 Riesenroboter: ${next.name}</b><br>Steht draußen auf dem Hof, rechts durchs Fenster zu sehen. Jedes Bauteil bringt für immer +10 % Geld, auch nach dem Werk-Ausbau.<br><span style="color:#ffd24a">Noch ${money(next.price - progress.money)} nötig</span>`;
});

let onTitan = () => {};
let onNext = () => {};
let onBought = () => {};
let onPrestige = () => {};
let onSharpen = () => {};
let extra = {};
let selectedId = 'k0';
let prestigeConfirm = false;

const nodes = {};
const lines = [];
const ZOOM_MIN = 0.18;
const ZOOM_MAX = 1.5;
const view = { x: 0, y: 0, scale: 0.32 };

// Ast-Überschriften im Baum platzieren (2600x1800, Zentrum 1300/900)
const branchSpots = {
  blau:  { x: 370,  y: 495 },
  rot:   { x: 2230, y: 430 },
  gruen: { x: 1300, y: 55 },
  gelb:  { x: 1300, y: 1758 },
};

// Reale Inhalts-Grenzen aller Knoten + Ast-Labels in Welt-Koordinaten
const CONTENT_BOUNDS = (() => {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const s of SKILLS) {
    const pad = s.shape === 'diamond' ? 56 : 46;
    minX = Math.min(minX, s.x - pad);
    maxX = Math.max(maxX, s.x + pad);
    minY = Math.min(minY, s.y - pad);
    maxY = Math.max(maxY, s.y + pad);
  }
  for (const pos of Object.values(branchSpots)) {
    minX = Math.min(minX, pos.x - 190);
    maxX = Math.max(maxX, pos.x + 190);
    minY = Math.min(minY, pos.y - 28);
    maxY = Math.max(maxY, pos.y + 28);
  }
  return {
    minX,
    maxX,
    minY,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
  };
})();

function getSafeFrame() {
  const rect = viewport.getBoundingClientRect();
  const w = rect.width || 1100;
  const h = rect.height || 660;
  const padX = Math.min(20, Math.max(10, Math.round(w * 0.018)));
  const padTop = 18;
  const padBottom = 14;

  let topInset = 64;
  if (topbar) {
    const tbRect = topbar.getBoundingClientRect();
    if (tbRect.height > 0) topInset = Math.max(0, tbRect.bottom - rect.top);
  }
  let bottomInset = 96;
  if (bottombar) {
    const bbRect = bottombar.getBoundingClientRect();
    if (bbRect.height > 0) bottomInset = Math.max(0, rect.bottom - bbRect.top);
  }

  const safeTop = topInset + padTop;
  const safeBottom = Math.max(safeTop + 120, h - bottomInset - padBottom);
  return {
    w,
    h,
    safeTop,
    safeBottom,
    safeW: Math.max(160, w - padX * 2),
    safeH: safeBottom - safeTop,
  };
}

function applyTransform() {
  world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
}

/** 'on' = gekauft oder direkt daneben, 'hint' = als Fragezeichen angedeutet, 'away' = noch versteckt. */
const seen = {};
function computeSeen() {
  for (const s of SKILLS) seen[s.id] = levelOf(s.id) > 0 || s.req.some((r) => levelOf(r) > 0) ? 'on' : 'away';
  for (const s of SKILLS) if (seen[s.id] === 'away' && s.req.some((r) => seen[r] === 'on')) seen[s.id] = 'hint';
}

/** Auf den Teil zoomen, der gerade spielt: gekaufte Skills und ihre Nachbarn. */
function focusView() {
  const vis = SKILLS.filter((s) => seen[s.id] !== 'away');
  const near = vis.filter((s) => levelOf(s.id) < maxLevelOf(s) && seen[s.id] === 'on' && !tierLocked(s));
  const box = (l) => ({ x0: Math.min(...l.map((s) => s.x)) - 60, x1: Math.max(...l.map((s) => s.x)) + 60, y0: Math.min(...l.map((s) => s.y)) - 60, y1: Math.max(...l.map((s) => s.y)) + 60 });
  const { w, safeTop, safeW, safeH } = getSafeFrame();
  const b = box(vis);
  const fit = Math.min(safeW / (b.x1 - b.x0), safeH / (b.y1 - b.y0));
  view.scale = Math.max(0.42, Math.min(0.95, fit));
  const c = fit < 0.42 && near.length ? box(near) : b;   // passt nicht alles: Mitte der kaufbaren Skills
  view.x = w / 2 - (c.x0 + c.x1) / 2 * view.scale;
  view.y = safeTop + safeH / 2 - (c.y0 + c.y1) / 2 * view.scale;
  applyTransform();
}

function centerView() {
  const { w, safeTop, safeW, safeH } = getSafeFrame();
  const fit = Math.min(safeW / CONTENT_BOUNDS.width, safeH / CONTENT_BOUNDS.height);
  view.scale = Math.max(ZOOM_MIN, Math.min(0.92, fit));
  view.x = w / 2 - CONTENT_BOUNDS.cx * view.scale;
  const centeredY = safeTop + safeH / 2 - CONTENT_BOUNDS.cy * view.scale;
  const minTopY = safeTop - CONTENT_BOUNDS.minY * view.scale;
  view.y = Math.max(centeredY, minTopY);
  applyTransform();
}

const labels = {};
for (const [key, pos] of Object.entries(branchSpots)) {
  const b = BRANCHES[key];
  const l = document.createElement('div');
  l.className = 'branch-lbl';
  l.style.left = pos.x + 'px';
  l.style.top = pos.y + 'px';
  l.style.color = b.color;
  l.textContent = b.name;
  labels[key] = l;
  world.appendChild(l);
}

// Verbindungslinien zwischen Knoten
for (const s of SKILLS) {
  for (const r of s.req) {
    const p = SKILLS.find((k) => k.id === r);
    if (!p) continue;
    const ln = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    ln.setAttribute('x1', p.x);
    ln.setAttribute('y1', p.y);
    ln.setAttribute('x2', s.x);
    ln.setAttribute('y2', s.y);
    ln.setAttribute('stroke', BRANCHES[s.branch].color);
    ln.setAttribute('stroke-width', '5');
    ln.setAttribute('stroke-linecap', 'round');
    svg.appendChild(ln);
    lines.push({ ln, from: p.id, to: s.id });
  }
}

// Knoten erzeugen
for (const s of SKILLS) {
  const n = document.createElement('div');
  n.className = 'node' + (s.shape === 'diamond' ? ' diamond' : '');
  n.style.left = s.x + 'px';
  n.style.top = s.y + 'px';
  n.style.setProperty('--c', BRANCHES[s.branch].color);
  n.innerHTML = `<span class="ico">${s.icon}</span><span class="lvl"></span>`;
  n.addEventListener('mouseenter', () => {
    prestigeConfirm = false;
    updatePrestigeButton();
    selectedId = s.id;
    describe(s);
    updateSelection();
  });
  n.addEventListener('click', (e) => {
    e.stopPropagation();
    if (dragMoved) return;
    prestigeConfirm = false;
    if (selectedId === s.id || matchMedia('(pointer:fine)').matches) {
      if (buy(s.id)) {
        refresh();
        onBought();
      }
    }
    selectedId = s.id;
    describe(s);
    updateSelection();
    updatePrestigeButton();
  });
  world.appendChild(n);
  nodes[s.id] = n;
}

function updatePrestigeButton() {
  const ready = canPrestige();
  if (prestigeConfirm && ready) {
    prestigebtn.className = 'prestigebtn confirm';
    prestigebtn.textContent = 'AUSBAUEN BESTÄTIGEN!';
  } else if (ready) {
    prestigebtn.className = 'prestigebtn ready';
    prestigebtn.textContent = 'WERK AUSBAUEN (PRESTIGE)';
  } else {
    const pct = Math.min(99, Math.floor(((progress.tierEarned || 0) / prestigeTarget()) * 100));
    prestigebtn.className = 'prestigebtn';
    prestigebtn.textContent = `WERK AUSBAUEN (${pct}%)`;
  }
}

function updateSelection() {
  for (const s of SKILLS) nodes[s.id].classList.toggle('selected', s.id === selectedId);
  const sel = SKILLS.find((s) => s.id === selectedId);
  if (sel && canBuy(sel.id)) {
    buybtn.style.display = 'inline-block';
    buybtn.textContent = isMoneyNode(sel) ? `KAUFEN (${money(priceOf(sel))})` : `KAUFEN (${costOf(sel)} Pkt)`;
  } else {
    buybtn.style.display = 'none';
  }
}

function describe(s) {
  const lvl = levelOf(s.id);
  const max = maxLevelOf(s);
  const isMoney = isMoneyNode(s);
  const cost = isMoney ? priceOf(s) : costOf(s);
  const have = isMoney ? progress.money : progress.points;
  let status = '';
  if (lvl >= max) status = 'Maximalstufe erreicht';
  else if (tierLocked(s)) status = `🔒 Erst ab Werk-Stufe ${s.tier} (Werk ausbauen)`;
  else if (!isUnlocked(s)) status = 'Vorherigen Knoten freischalten';
  else if (have < cost) status = isMoney ? `Noch ${money(cost - have)} nötig` : `Noch ${cost - have} Punkt(e) nötig`;
  else status = 'Klick zum Kaufen';

  const star = MASTERY[s.id] ? `<br><span class="star-tx">⭐ ${lvl >= max ? 'Voll ausgebaut' : 'Auf voller Stufe'}: ${MASTERY[s.id]}</span>` : '';
  const lvlTxt = max > 1 ? ` · Stufe ${lvl}/${max}` : (lvl > 0 ? ' · Aktiv' : '');
  const costTxt = lvl >= max ? '' : isMoney ? `Maschine · Preis: ${money(cost)} · ` : `Kosten: ${cost} Punkt${cost !== 1 ? 'e' : ''} · `;
  info.innerHTML = `<b>${s.icon} ${s.name}${lvlTxt}</b><br>${s.desc}${star}<br><span style="color:#ffd24a">${costTxt}${status}</span>`;
}

export function refresh() {
  computeSeen();
  for (const s of SKILLS) {
    const lvl = levelOf(s.id);
    const max = maxLevelOf(s);
    const el = nodes[s.id];
    el.className = 'node' + (s.shape === 'diamond' ? ' diamond' : '')
      + (lvl >= max ? ' maxed' : lvl > 0 ? ' owned' : canBuy(s.id) ? ' avail' : tierLocked(s) ? ' tierlock' : '')
      + (s.id === selectedId ? ' selected' : '')
      + (seen[s.id] === 'on' ? '' : ' ' + seen[s.id])
      + (MASTERY[s.id] && mastered(s.id) ? ' star' : '');
    el.querySelector('.ico').textContent = seen[s.id] === 'hint' ? '?' : s.icon;
    const badge = el.querySelector('.lvl');
    if (tierLocked(s) && lvl === 0) {
      badge.style.display = 'block';
      badge.textContent = `🔒${s.tier}`;
    } else if (max > 1) {
      badge.style.display = 'block';
      badge.textContent = `${lvl}/${max}`;
    } else {
      badge.style.display = 'none';
    }
  }
  for (const item of lines) {
    const active = levelOf(item.from) > 0 && levelOf(item.to) > 0;
    const ready = levelOf(item.from) > 0;
    item.ln.style.display = seen[item.from] === 'on' && seen[item.to] !== 'away' ? '' : 'none';
    item.ln.setAttribute('opacity', active ? '0.95' : ready ? '0.45' : '0.16');
    item.ln.setAttribute('stroke-width', active ? '6' : '4');
  }
  // Überschriften nur zeigen, wenn der Ast schon bis dorthin gewachsen ist
  for (const [key, pos] of Object.entries(branchSpots)) {
    labels[key].style.display = SKILLS.some((s) => s.branch === key && seen[s.id] !== 'away' && Math.hypot(s.x - pos.x, s.y - pos.y) < 420) ? '' : 'none';
  }
  const boughtCount = SKILLS.filter((s) => levelOf(s.id) > 0).length;
  const multStr = prestigeMult().toFixed(1).replace('.', ',');
  statcard.innerHTML = `Werk #${progress.tier || 1} (×${multStr}) · Tag ${extra.dayDone ?? progress.day} · Verdient: <b>$${(extra.earned ?? 0).toLocaleString('de-DE')}</b> · Geld: <b>${money(progress.money)}</b> · Punkte: <b>${progress.points}</b> (+${extra.gained ?? 0}) · Skills: <b>${boughtCount}/${SKILLS.length}</b>`;
  const sel = SKILLS.find((s) => s.id === selectedId);
  if (sel) describe(sel);
  updateSelection();
  updatePrestigeButton();
  updateSharpButton();
  updateTitanButton();
}

export function showTree(info_, handlers) {
  extra = info_;
  onNext = handlers.onNext;
  onBought = handlers.onBought || (() => {});
  onPrestige = handlers.onPrestige || (() => {});
  onSharpen = handlers.onSharpen || (() => {});
  onTitan = handlers.onTitan || (() => {});
  prestigeConfirm = false;
  root.style.display = 'flex';
  refresh();
  focusView();
}

export function hideTree() {
  root.style.display = 'none';
}

export function treeOpen() {
  return root.style.display === 'flex';
}

// Pan & Zoom
let dragging = false;
let dragMoved = false;
let startX = 0;
let startY = 0;

viewport.addEventListener('pointerdown', (e) => {
  if (e.target.closest('.node')) return;
  dragging = true;
  dragMoved = false;
  startX = e.clientX - view.x;
  startY = e.clientY - view.y;
  viewport.classList.add('dragging');
});

addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const nx = e.clientX - startX;
  const ny = e.clientY - startY;
  if (Math.hypot(nx - view.x, ny - view.y) > 6) dragMoved = true;
  view.x = nx;
  view.y = ny;
  applyTransform();
});

addEventListener('pointerup', () => {
  dragging = false;
  viewport.classList.remove('dragging');
});

viewport.addEventListener('wheel', (e) => {
  e.preventDefault();
  const rect = viewport.getBoundingClientRect();
  const mx = e.clientX - rect.left;
  const my = e.clientY - rect.top;
  const factor = e.deltaY < 0 ? 1.12 : 0.89;
  const nextScale = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, view.scale * factor));
  view.x = mx - (mx - view.x) * (nextScale / view.scale);
  view.y = my - (my - view.y) * (nextScale / view.scale);
  view.scale = nextScale;
  applyTransform();
}, { passive: false });

panel.querySelectorAll('.zbtn').forEach((b) => {
  b.addEventListener('click', () => {
    const z = b.dataset.z;
    if (z === '0') { centerView(); return; }
    const { w, safeTop, safeH } = getSafeFrame();
    const cx = w / 2;
    const cy = safeTop + safeH / 2;
    const factor = z === '+' ? 1.2 : 0.82;
    const nextScale = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, view.scale * factor));
    view.x = cx - (cx - view.x) * (nextScale / view.scale);
    view.y = cy - (cy - view.y) * (nextScale / view.scale);
    view.scale = nextScale;
    applyTransform();
  });
});

buybtn.addEventListener('click', () => {
  prestigeConfirm = false;
  if (selectedId && buy(selectedId)) {
    refresh();
    onBought();
  }
});

prestigebtn.addEventListener('click', () => {
  if (!canPrestige()) {
    const tier = progress.tier || 1;
    info.innerHTML = `<b>🏭 Werk-Ausbau (Werk #${tier} → #${tier + 1})</b><br>Noch nicht bereit. Verdiene in diesem Werk <b>$${prestigeTarget().toLocaleString('de-DE')}</b> (aktuell $${(progress.tierEarned || 0).toLocaleString('de-DE')}) oder schalte <b>${boughtSkillCount()}/${minSkillsForPrestige()}</b> Skills frei.<br><span style="color:#ffd24a">Belohnung: dauerhaft +50 % Geld, +3 Startpunkte pro Stufe und ein Patent nach Wahl!</span>`;
    return;
  }
  if (!prestigeConfirm) {
    prestigeConfirm = true;
    updatePrestigeButton();
    const tier = progress.tier || 1;
    const nextMult = (1 + tier * 0.5).toFixed(1).replace('.', ',');
    info.innerHTML = `<b>⚠️ Werk-Ausbau bestätigen!</b><br>Neustart bei Tag 1 als <b>Werk #${tier + 1}</b> mit dauerhaft <b>×${nextMult}</b> Geld-Multiplikator und <b>${tier * 3}</b> Startpunkten.<br><span style="color:#ff9c2a">Nochmal klicken zum Ausbauen (Geld, Maschinen und Skills werden zurückgesetzt, neue Äste werden frei). Dafür suchst du dir ein Patent aus!</span>`;
    return;
  }
  prestigeConfirm = false;
  doPrestige();
  extra = { ...extra, earned: 0, gained: 0, dayDone: 1 };
  onPrestige();
  refresh();
  info.innerHTML = `<b>🏭 Werk #${progress.tier} eröffnet!</b><br>Dauerhafter Multiplikator: <b>×${prestigeMult().toFixed(1).replace('.', ',')}</b> · Du hast <b>${progress.points}</b> Startpunkte zum Verteilen!`;
  focusView();
});

nextbtn.addEventListener('click', () => { prestigeConfirm = false; onNext(); });
addEventListener('resize', () => {
  if (treeOpen()) focusView();
});
addEventListener('keydown', (e) => {
  if (e.code === 'Space' && treeOpen() && !choiceOpen()) {
    e.preventDefault();
    prestigeConfirm = false;
    onNext();
  }
});
