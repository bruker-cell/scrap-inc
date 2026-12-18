// Skilltree-Oberfläche (HTML). Öffnet sich automatisch im Aufzug.
import { SKILLS, BRANCHES } from './config.js';
import { progress, canBuy, buy } from './progress.js';

const css = `
#tree{position:fixed;inset:0;display:none;align-items:center;justify-content:center;background:#000a;z-index:20;font-family:"Trebuchet MS",Arial,sans-serif;color:#fff}
#tree .panel{position:relative;width:min(96vw,1000px);height:min(92vh,640px);background:#0f3a22;border:8px solid #f08a24;border-radius:22px;box-shadow:0 0 0 4px #0008}
#tree svg{position:absolute;inset:0;width:100%;height:100%}
#tree .head{position:absolute;left:18px;top:10px;font-size:22px;font-weight:800;text-shadow:0 2px 0 #000}
#tree .head b{color:#ffd24a}
#tree .node{position:absolute;width:62px;height:62px;margin:-31px 0 0 -31px;border-radius:50%;border:4px solid var(--c);background:#10281c;display:flex;align-items:center;justify-content:center;font-size:28px;cursor:pointer;opacity:.45;transition:transform .1s}
#tree .node.avail{opacity:1;box-shadow:0 0 14px var(--c)}
#tree .node.owned{opacity:1;background:var(--c)}
#tree .node:hover{transform:scale(1.12)}
#tree .info{position:absolute;left:18px;bottom:14px;right:220px;font-size:18px;min-height:48px;text-shadow:0 2px 0 #000}
#tree button{position:absolute;right:16px;bottom:14px;background:#f08a24;color:#1b1b1b;border:0;border-radius:10px;padding:12px 18px;font-size:18px;font-weight:900;cursor:pointer;transform:skewX(-8deg)}
#tree .lbl{position:absolute;transform:translateX(-50%);font-weight:800;font-size:15px;top:58px;text-shadow:0 2px 0 #000}
`;
const style = document.createElement('style');
style.textContent = css;
document.head.appendChild(style);

const root = document.createElement('div');
root.id = 'tree';
root.innerHTML = '<div class="panel"><svg viewBox="0 0 100 100" preserveAspectRatio="none"></svg><div class="head"></div><div class="info"></div><button>NÄCHSTER TAG (Leertaste)</button></div>';
document.body.appendChild(root);
const panel = root.querySelector('.panel'), svg = root.querySelector('svg'), head = root.querySelector('.head'), info = root.querySelector('.info'), btn = root.querySelector('button');

let onNext = () => {}, onBought = () => {}, extra = {};
const nodes = {};

for (const [key, b] of Object.entries(BRANCHES)) {
  const first = SKILLS.find((s) => s.branch === key && !s.req.length);
  const l = document.createElement('div');
  l.className = 'lbl'; l.style.left = first.x + '%'; l.style.top = '11%'; l.style.color = b.color; l.textContent = b.name;
  l.style.position = 'absolute'; panel.appendChild(l);
}
for (const s of SKILLS) {
  for (const r of s.req) {
    const p = SKILLS.find((k) => k.id === r);
    const ln = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    ln.setAttribute('x1', p.x); ln.setAttribute('y1', p.y); ln.setAttribute('x2', s.x); ln.setAttribute('y2', s.y);
    ln.setAttribute('stroke', BRANCHES[s.branch].color); ln.setAttribute('stroke-width', 3);
    ln.setAttribute('vector-effect', 'non-scaling-stroke'); ln.setAttribute('opacity', 0.7);
    svg.appendChild(ln);
  }
}
for (const s of SKILLS) {
  const n = document.createElement('div');
  n.className = 'node'; n.textContent = s.icon;
  n.style.left = s.x + '%'; n.style.top = s.y + '%'; n.style.setProperty('--c', BRANCHES[s.branch].color);
  n.addEventListener('mouseenter', () => describe(s));
  n.addEventListener('click', () => {
    describe(s);
    if (buy(s.id)) { refresh(); onBought(); }
  });
  panel.appendChild(n);
  nodes[s.id] = n;
}

function describe(s) {
  const st = progress.owned.has(s.id) ? 'gekauft' : canBuy(s.id) ? 'Klick zum Kaufen' : s.req.some((r) => !progress.owned.has(r)) ? 'noch gesperrt' : 'zu wenig Punkte';
  info.innerHTML = `<b>${s.name}</b> – ${s.desc}<br>Kosten: ${s.cost} Punkt${s.cost > 1 ? 'e' : ''} (${st})`;
}
export function refresh() {
  for (const s of SKILLS) nodes[s.id].className = 'node' + (progress.owned.has(s.id) ? ' owned' : canBuy(s.id) ? ' avail' : '');
  head.innerHTML = `Tag ${extra.dayDone ?? progress.day} geschafft · Verdient: <b>$${extra.earned ?? 0}</b> · Punkte: <b>${progress.points}</b> (+${extra.gained ?? 0} heute)`;
}
export function showTree(info_, handlers) {
  extra = info_; onNext = handlers.onNext; onBought = handlers.onBought || (() => {});
  info.textContent = 'Tipp: Mit der Maus über einen Skill fahren zeigt seine Wirkung.';
  refresh();
  root.style.display = 'flex';
}
export function hideTree() { root.style.display = 'none'; }
export function treeOpen() { return root.style.display === 'flex'; }
btn.addEventListener('click', () => onNext());
addEventListener('keydown', (e) => { if (e.code === 'Space' && treeOpen()) { e.preventDefault(); onNext(); } });
