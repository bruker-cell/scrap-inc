// Auswahl mit zwei bis vier Karten (Lieferung für morgen, Patent beim Werk-Ausbau). Klick oder Tasten 1 bis 4.
const CSS = `
#choice{position:fixed;inset:0;z-index:24;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:16px;box-sizing:border-box;background:rgba(8,12,10,.8);font-family:"Trebuchet MS",Arial,sans-serif;color:#f5f2e8;user-select:none;overflow:auto}
#choice[hidden]{display:none}
#choice h2{margin:0;font-size:24px;font-weight:900;letter-spacing:.5px;text-align:center}
#choice p{margin:-10px 0 0;font-size:14px;font-weight:700;color:#b7c2d0;text-align:center}
#choice .cards{display:flex;flex-wrap:wrap;justify-content:center;gap:14px}
#choice button{position:relative;width:214px;min-height:206px;padding:18px 16px 14px;border:3px solid var(--c);border-radius:14px;background:#161a21;color:inherit;font:inherit;text-align:center;cursor:pointer;box-shadow:0 5px 0 #0e1014;transition:transform .14s cubic-bezier(.2,.9,.3,1.6);animation:cardIn .3s cubic-bezier(.2,.9,.3,1.3) backwards}
#choice button:hover,#choice button:focus-visible{transform:translateY(-6px) scale(1.03);outline:0;background:#1f2630}
#choice .ic{display:block;font-size:44px;line-height:1.15;margin-bottom:8px}
#choice b{display:block;font-size:17px;font-weight:900;color:var(--c);margin-bottom:6px}
#choice .tx{display:block;font-size:14px;font-weight:700;line-height:1.35;color:#d7dfe8}
#choice .key{position:absolute;left:10px;top:8px;font-size:12px;font-weight:900;color:#8d99a8;border:1.5px solid #4c5a6b;border-radius:5px;padding:0 6px}
@keyframes cardIn{from{transform:translateY(30px) scale(.9);opacity:0}}
@media (max-width:640px){
  #choice{justify-content:flex-start;padding-top:24px;gap:12px}
  #choice h2{font-size:19px}
  #choice .cards{flex-direction:column;gap:10px;width:100%;align-items:center}
  #choice button{width:min(92vw,360px);min-height:0;padding:10px 12px 10px 66px;text-align:left}
  #choice .ic{position:absolute;left:12px;top:50%;transform:translateY(-50%);font-size:34px;margin:0}
  #choice .key{display:none}
}`;
const style = document.createElement('style');
style.textContent = CSS;
document.head.append(style);
const root = document.createElement('div');
root.id = 'choice';
root.hidden = true;
document.body.append(root);
let pick = null;

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = text; return e; };

export const choiceOpen = () => !root.hidden;
export function closeChoice() { root.hidden = true; pick = null; }

/** cards: [{ icon, name, desc, color }]. onPick(index) wird genau einmal aufgerufen. */
export function openChoice({ title, sub = '', cards, onPick }) {
  const row = el('div', 'cards', '');
  cards.forEach((c, i) => {
    const b = el('button', '', '');
    b.type = 'button';
    b.style.setProperty('--c', c.color || '#ffd24a');
    b.style.animationDelay = `${i * 0.06}s`;
    b.append(el('span', 'key', String(i + 1)), el('span', 'ic', c.icon), el('b', '', c.name), el('span', 'tx', c.desc));
    b.addEventListener('click', (e) => { e.stopPropagation(); pick?.(i); });
    row.append(b);
  });
  root.replaceChildren(el('h2', '', title), ...(sub ? [el('p', '', sub)] : []), row);
  pick = (i) => { if (!cards[i]) return; closeChoice(); onPick(i); };
  root.hidden = false;
}

addEventListener('keydown', (e) => {
  if (!choiceOpen()) return;
  const m = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
  if (m) { e.preventDefault(); pick?.(Number(m[1]) - 1); }
  if (e.code === 'Space') e.preventDefault();
  e.stopImmediatePropagation();
}, true);
