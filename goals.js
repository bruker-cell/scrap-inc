// Ziele: Tagesaufträge (Zettel rechts) und kurzes Tutorial (Schritt-Karte, Richtungspfeil, Leucht-Marker).
// main.js meldet nur Ereignisse per goals.event(name, data) und ruft goals.update(dt) auf.
import * as THREE from 'three';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';
import { createOrders, applyEvent, cleanGoals, orderIcon, orderText, fmtTime } from './goals-logic.js';

const CSS = `
#orders{position:fixed;right:16px;top:190px;width:236px;z-index:5;pointer-events:none;font-weight:900;display:flex;flex-direction:column;gap:7px;transition:transform .45s cubic-bezier(.2,.9,.3,1.15),opacity .3s}
#orders.off{transform:translateX(120%);opacity:0}
#orders .o-head{align-self:flex-end;background:#f27d1a;color:#14171c;border:2.5px solid #161a21;border-radius:8px;padding:2px 11px;font-size:12px;letter-spacing:1.4px;transform:skewX(-7deg);box-shadow:0 3px 0 #0e1014}
#orders .o-row{position:relative;background:rgba(22,26,33,.93);border:2.5px solid #f5f2e8;border-radius:9px;padding:6px 10px 8px;transform:skewX(-7deg);box-shadow:0 4px 0 #0e1014,0 8px 18px rgba(0,0,0,.4)}
#orders .o-row.hard{border-color:#ffd24a}
#orders .o-row.late{opacity:.6}
#orders .o-row.done{background:rgba(24,54,38,.94);border-color:#3fd17a}
#orders .o-row.hit{animation:oHit .32s ease-out}
@keyframes oHit{0%{transform:skewX(-7deg) scale(1)}40%{transform:skewX(-7deg) scale(1.045)}100%{transform:skewX(-7deg) scale(1)}}
#orders .o-txt{display:flex;align-items:baseline;gap:6px;font-size:14px;color:#fff;text-shadow:0 2px 0 #000;white-space:nowrap}
#orders .o-txt i{font-style:normal;font-size:15px}
#orders .o-sub{display:flex;justify-content:space-between;font-size:11px;margin:3px 0 4px;color:#c7d2e0;white-space:nowrap}
#orders em{font-style:normal}
#orders .done .o-pay{visibility:hidden}
#orders .o-pay{color:#ffd24a}
#orders .o-bar{height:9px;background:#2a313c;border:1.5px solid #0e1014;border-radius:5px;overflow:hidden}
#orders .o-fill{height:100%;width:100%;transform-origin:0 50%;transform:scaleX(0);background:linear-gradient(90deg,#f27d1a,#ffd24a);transition:transform .35s cubic-bezier(.2,.9,.3,1.1)}
#orders .done .o-fill{background:#3fd17a}
#orders .late .o-fill{background:#6b7686}
#orders .o-stamp{position:absolute;right:8px;top:62%;font-size:17px;letter-spacing:1.5px;color:#ff6a4a;border:3px solid #ff6a4a;border-radius:6px;padding:0 7px;background:rgba(22,26,33,.9);transform:translateY(-50%) rotate(-9deg);animation:oStamp .38s cubic-bezier(.3,1.5,.5,1)}
@keyframes oStamp{0%{transform:translateY(-50%) rotate(-24deg) scale(2.6);opacity:0}60%{transform:translateY(-50%) rotate(-7deg) scale(.92);opacity:1}100%{transform:translateY(-50%) rotate(-9deg) scale(1)}}
#orders .o-all{align-self:flex-end;font-size:11px;color:#c7d2e0;background:rgba(22,26,33,.85);border-radius:6px;padding:2px 9px;transform:skewX(-7deg)}
#orders .o-all.done{background:#ffd24a;color:#14171c;font-size:13px}
#day-report{position:fixed;left:50%;top:92px;z-index:21;pointer-events:none;min-width:270px;max-width:88vw;box-sizing:border-box;background:#161a21;border:3px solid #f27d1a;border-radius:12px;padding:9px 18px 11px;color:#f5f2e8;font-weight:900;font-size:14px;line-height:1.55;box-shadow:0 0 0 3px #0e1014,0 14px 34px rgba(0,0,0,.6);transform:translateX(-50%) skewX(-4deg);transition:opacity .4s,transform .4s}
#day-report.off{opacity:0;transform:translateX(-50%) translateY(-24px) skewX(-4deg)}
#day-report b{display:block;color:#ffd24a;font-size:16px;letter-spacing:1px}
#day-report div{display:flex;justify-content:space-between;gap:20px}
#day-report .no{color:#8d99a8}
#day-report .sum{border-top:2px solid #354152;margin-top:4px;padding-top:3px;color:#3fd17a}
#day-report .tip{color:#28d7ff}
#tut{position:fixed;left:50%;top:140px;width:430px;max-width:calc(100vw - 20px);box-sizing:border-box;z-index:13;pointer-events:none;font-weight:900;background:rgba(22,26,33,.95);border:3px solid #ffd24a;border-radius:11px;padding:8px 14px 9px;transform:translateX(-50%) skewX(-7deg);box-shadow:0 5px 0 #0e1014,0 10px 24px rgba(0,0,0,.45)}
#tut.pop{animation:tutPop .34s cubic-bezier(.2,.9,.3,1.2)}
@keyframes tutPop{0%{transform:translateX(-50%) skewX(-7deg) scale(.86);opacity:.2}65%{transform:translateX(-50%) skewX(-7deg) scale(1.04);opacity:1}100%{transform:translateX(-50%) skewX(-7deg) scale(1)}}
#tut .t-top{display:flex;justify-content:space-between;align-items:center;font-size:11px;letter-spacing:1.4px;color:#f27d1a}
#tut button{pointer-events:auto;cursor:pointer;font:900 11px "Trebuchet MS",Arial,sans-serif;color:#f5f2e8;background:#28313e;border:2px solid #4c5a6b;border-radius:6px;padding:2px 9px}
#tut button:hover{background:#374354}
#tut .t-text{color:#fff;font-size:17px;margin:4px 0 7px;text-shadow:0 2px 0 #000}
#tut .t-dots{display:flex;gap:5px}
#tut .t-dots span{flex:1;height:7px;border-radius:4px;background:#2a313c;overflow:hidden}
#tut .t-dots i{display:block;height:100%;background:#3fd17a;transform-origin:0 50%;transform:scaleX(0);transition:transform .25s}
#tut-arrow{position:fixed;left:0;top:0;z-index:5;pointer-events:none;font-weight:900;color:#ffd24a;will-change:transform}
#tut-arrow svg{position:absolute;left:-19px;top:-19px;width:38px;height:38px;filter:drop-shadow(0 2px 0 #000)}
#tut-arrow span{position:absolute;top:20px;left:-30px;width:60px;text-align:center;font-size:14px;color:#fff;text-shadow:0 2px 0 #000,0 0 4px #000,0 0 7px #000}
@media (max-width:600px){
#orders{right:10px;width:158px;gap:5px}
#orders .o-head{font-size:10px;padding:1px 8px}
#orders .o-row{padding:4px 7px 5px;border-width:2px}
#orders .o-txt{font-size:11px;gap:4px}#orders .o-txt i{font-size:12px}
#orders .o-sub{font-size:9.5px;margin:2px 0 3px}
#orders em{display:none}#orders .o-bar{height:6px}#orders .o-stamp{font-size:13px;border-width:2px}
#orders .o-all{font-size:9.5px}#orders .o-all.done{font-size:11px}
#tut{top:auto;bottom:122px;padding:6px 11px 8px}#tut .t-text{font-size:14px}
#day-report{top:150px;font-size:12px}
}`;

const TUT_STEPS = 6;
const money = (n) => '$' + Math.round(n).toLocaleString('de-DE');

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Ein einziges Mesh: Bodenring, Lichtsäule und Pfeil nach unten (1 Draw Call, nur im Tutorial sichtbar). */
function createMarker() {
  const paint = (geo, alphaAt) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const p = g.attributes.position;
    const col = new Float32Array(p.count * 4);
    for (let i = 0; i < p.count; i++) col.set([1, 0.62, 0.08, alphaAt(p.getY(i))], i * 4);
    g.setAttribute('color', new THREE.BufferAttribute(col, 4));
    g.deleteAttribute('uv'); g.deleteAttribute('normal');
    return g;
  };
  const ring = new THREE.RingGeometry(0.62, 0.8, 24).rotateX(-Math.PI / 2).translate(0, 0.05, 0);
  const beam = new THREE.CylinderGeometry(0.62, 0.62, 2.4, 20, 1, true).translate(0, 1.25, 0);
  const tip = new THREE.ConeGeometry(0.3, 0.5, 4).rotateX(Math.PI).translate(0, 2.0, 0);
  const geo = mergeGeometries([paint(ring, () => 0.95), paint(beam, (y) => (y > 1 ? 0 : 0.42)), paint(tip, () => 0.95)]);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false }));
  mesh.name = 'tutorialMarker';
  mesh.visible = false;
  return mesh;
}

/**
 * ctx: { scene, camera, state, progress, floorScrap, stat, config, addEarned, save, isDemo, forceTutorial, noTutorial,
 *        tier(), player(), hasPress(), pit, elevator, gate, slotsUsed(), banner, feed, sound, blip, modalOpen(), closeStats() }
 */
export function createGoals(ctx) {
  const { state, progress, stat, config } = ctx;
  document.head.append(el('style', '', CSS));
  const data = () => progress.goals || (progress.goals = cleanGoals(null));
  let lastEarned = progress.totalEarned || 0;
  let dirty = true;
  let rows = [];
  let clearShown = -1;

  // ---------- Aufträge ----------
  const box = el('div', 'off');
  box.id = 'orders';
  document.body.append(box);
  const report = el('div', 'off');
  report.id = 'day-report';
  document.body.append(report);

  function dayContext() {
    return {
      day: state.day, tier: ctx.tier(), scrap: config.scrap, wear: config.wear, blade: progress.blade,
      firstDelivery: config.day.firstDeliverySec, announce: config.day.announceSec, hasPress: ctx.hasPress(),
      pieces: stat('pieces'), deliveries: stat('deliveries'), deliveryGap: stat('deliveryGap'), valueMult: stat('valueMult'),
      slots: stat('slots'), speed: stat('speed'), shinyChance: stat('shinyChance'), bitcoinChance: stat('bitcoinChance'),
      comboBonus: stat('comboBonus'), eventBoost: stat('eventBoost'), vacuumPower: stat('vacuumPower'), magnetRadius: stat('magnetRadius'),
    };
  }

  function startDay() {
    const g = data();
    const t = g.today;
    const fits = t && !ctx.isDemo && t.day === state.day && t.tier === ctx.tier()
      && t.orders.every((o) => o.kind !== 'type' || config.scrap[o.type]);
    if (!fits) g.today = createOrders(dayContext());   // sonst: gespeicherte Aufträge dieses Tages weiterführen
    lastEarned = progress.totalEarned || 0;
    report.classList.add('off');
    buildRows();
  }

  function buildRows() {
    const t = data().today;
    rows = [];
    clearShown = -1;
    box.replaceChildren();
    if (!t) return;
    box.append(el('div', 'o-head', '📋 AUFTRÄGE'));
    for (const o of t.orders) {
      const row = el('div', 'o-row' + (o.hard ? ' hard' : ''));
      const txt = el('div', 'o-txt');
      txt.append(el('i', '', orderIcon(o, config.scrap)), el('span', '', orderText(o, config.scrap)));
      const sub = el('div', 'o-sub');
      const cnt = el('span', 'o-cnt');
      const pay = el('span', 'o-pay');
      if (o.hard) pay.append(el('em', '', 'SCHWER · '));
      pay.append(`+${money(o.reward)}${o.points ? ` +${o.points} Pkt` : ''}`);
      sub.append(cnt, pay);
      const bar = el('div', 'o-bar');
      const fill = el('div', 'o-fill');
      bar.append(fill);
      row.append(txt, sub, bar);
      row.addEventListener('animationend', () => row.classList.remove('hit'));
      box.append(row);
      rows.push({ o, row, cnt, fill, shown: -1 });
    }
    box.append(el('div', 'o-all', `Alle erledigt: +${money(t.bonus)}`));
    dirty = true;
    place();
    paint();
  }

  function place() {   // unter Tag/Event-Karte, egal wie hoch die gerade ist
    const r = document.getElementById('day-wrap')?.getBoundingClientRect();
    box.style.top = Math.max(innerWidth <= 600 ? 150 : 190, Math.round((r?.bottom || 0) + 12)) + 'px';
  }
  addEventListener('resize', place);

  function paint() {
    dirty = false;
    const t = data().today;
    if (!t) return;
    for (const r of rows) {
      const { o } = r;
      let frac = o.cur / o.n;
      if (o.kind === 'clear' && !o.done) {
        const sec = Math.floor(state.clearSec || state.dayClock || 0);
        const late = sec > o.n;
        frac = Math.min(1, sec / o.n);
        r.row.classList.toggle('late', late);
        r.cnt.textContent = late ? 'Zeit um' : `${fmtTime(sec)} / ${fmtTime(o.n)}`;
      } else if (o.done) r.cnt.textContent = '✓ erledigt';
      else r.cnt.textContent = o.kind === 'money' ? `${money(o.cur)} / ${money(o.n)}` : `${o.cur} / ${o.n}`;
      r.fill.style.transform = `scaleX(${Math.min(1, frac).toFixed(3)})`;
      if (r.shown >= 0 && o.cur > r.shown && o.kind !== 'money') r.row.classList.add('hit');
      r.shown = o.cur;
      if (o.done && !r.row.classList.contains('done')) {
        r.row.classList.remove('late');
        r.row.classList.add('done');
        r.row.append(el('div', 'o-stamp', 'ERLEDIGT'));
      }
    }
    const all = box.lastElementChild;
    if (t.bonusPaid && all && !all.classList.contains('done')) {
      all.classList.add('done');
      all.textContent = `🎯 VOLLTREFFER +${money(t.bonus)}`;
    }
  }

  function pay(amount) {
    state.money += amount;
    ctx.addEarned(amount);
    lastEarned += amount;            // Bonus zählt nicht für „$ verdienen“
    progress.money = state.money;    // Geld und „erledigt“ immer zusammen speichern
  }

  function finish(list, quiet) {
    const g = data();
    for (const o of list) {
      pay(o.reward);
      if (o.points) progress.points += o.points;
      g.done += 1;
      if (quiet) continue;
      ctx.feed(`📋 +${money(o.reward)} AUFTRAG`, 'event');
      ctx.banner(`Auftrag erledigt: ${orderText(o, config.scrap)}! +${money(o.reward)}${o.points ? ` und ${o.points} Skillpunkt` : ''}`, 3.2);
      ctx.sound();
    }
    const t = g.today;
    if (list.length && !t.bonusPaid && t.orders.every((o) => o.done)) {
      t.bonusPaid = true;
      g.full += 1;
      pay(t.bonus);
      if (!quiet) {
        ctx.feed(`🎯 +${money(t.bonus)} VOLLTREFFER`, 'event');
        ctx.banner(`🎯 VOLLTREFFER! +${money(t.bonus)}`, 4);
      }
    }
  }

  function hit(name, payload, quiet = false) {
    finish(applyEvent(data().today, name, payload), quiet);
    dirty = true;
  }

  function pollMoney(quiet) {   // alle Einnahmen laufen über addEarned, darum genügt der Gesamtertrag
    const now = progress.totalEarned || 0;
    const diff = now - lastEarned;
    if (diff === 0) return;
    lastEarned = now;
    if (diff > 0) hit('money', diff, quiet);
  }

  function showReport() {
    const t = data().today;
    if (!t) return;
    const done = t.orders.filter((o) => o.done);
    const sum = done.reduce((s, o) => s + o.reward, 0) + (t.bonusPaid ? t.bonus : 0);
    const line = (a, b, cls) => { const d = el('div', cls); d.append(el('span', '', a), el('span', '', b)); return d; };
    report.replaceChildren(el('b', '', `📋 AUFTRÄGE ${done.length}/${t.orders.length}`),
      ...t.orders.map((o) => line(`${o.done ? '✓' : '–'} ${orderText(o, config.scrap)}`, o.done ? `+${money(o.reward)}` : '', o.done ? '' : 'no')));
    if (t.bonusPaid) report.append(line('🎯 Volltreffer', `+${money(t.bonus)}`));
    report.append(line('Bonus heute', `+${money(sum)}`, 'sum'));
    if (tut.on) report.append(line('Punkte ausgeben, dann „Nächster Tag“', '', 'tip'));
    report.classList.remove('off');
    clearTimeout(showReport.t);
    showReport.t = setTimeout(() => report.classList.add('off'), tut.on ? 9000 : 5500);
  }

  // ---------- Tutorial ----------
  const tut = { on: false, step: 0, frac: 0, turned: 0, walked: 0, yaw: 0, x: 0, z: 0, got: 0, given: 0, earned0: 0, wait: false };
  const card = el('div');
  card.id = 'tut';
  card.hidden = true;
  const cardNo = el('span');
  const skipBtn = el('button', '', 'Überspringen (T)');
  skipBtn.type = 'button';
  const cardTop = el('div', 't-top');
  cardTop.append(cardNo, skipBtn);
  const cardText = el('div', 't-text');
  const dots = el('div', 't-dots');
  const fills = [];
  for (let i = 0; i < TUT_STEPS; i++) { const s = el('span'), f = el('i'); s.append(f); dots.append(s); fills.push(f); }
  card.append(cardTop, cardText, dots);
  const arrow = el('div');
  arrow.id = 'tut-arrow';
  arrow.hidden = true;
  arrow.innerHTML = '<svg viewBox="0 0 38 38"><path d="M34 19 12 6v8H4v10h8v8z" fill="#ffd24a" stroke="#14171c" stroke-width="2.5" stroke-linejoin="round"/></svg><span></span>';
  const arrowIcon = arrow.firstElementChild;
  const arrowDist = arrow.lastElementChild;
  let arrowMeters = -1;
  document.body.append(card, arrow);
  let marker = null;
  const target = new THREE.Vector3();
  const view = new THREE.Vector3();
  let targetScrap = null;
  let targetScale = 1;

  function startTutorial() {
    const p = ctx.player();
    Object.assign(tut, { on: true, step: 0, frac: 0, turned: 0, walked: 0, yaw: p.yaw, x: p.x, z: p.z, got: 0, given: 0, earned0: progress.totalEarned || 0, wait: false });
    if (!marker) { marker = createMarker(); ctx.scene.add(marker); }
    showStep();
  }

  function stopTutorial(skipped) {
    if (!tut.on && !tut.wait) return;
    tut.on = tut.wait = false;
    data().tutorial = true;
    card.hidden = arrow.hidden = true;
    if (marker) marker.visible = false;
    if (skipped) { ctx.banner('Tutorial übersprungen', 1.8); ctx.save(); }
  }

  function stepText() {
    const vac = stat('vacuumPower') > 0;
    switch (tut.step) {
      case 0: return 'Schau dich mit der Maus um und lauf mit WASD.';
      case 1: return 'Gleich kommt eine Lieferung. Geh Richtung Tor!';
      case 2: return vac ? 'Halte Linksklick und saug 3 Teile ein.' : 'Klick auf Schrott und nimm 3 Teile auf.';
      case 3: return vac ? 'Halte Linksklick auf die Grube: rein damit!' : 'Bring alles zur Grube und wirf es mit E hinein.';
      case 4: return 'Dein erstes Geld! Verdiene $100.';
      default: return state.phase === 'day' ? 'Super! Räum weiter auf, gleich ist Feierabend.' : 'Feierabend! Fahr mit dem Aufzug zum Skilltree.';
    }
  }

  function showStep() {
    card.hidden = false;
    cardNo.textContent = `TUTORIAL ${tut.step + 1}/${TUT_STEPS}`;
    cardText.textContent = stepText();
    card.classList.remove('pop');
    void card.offsetWidth;
    card.classList.add('pop');
    fills.forEach((f, i) => { f.style.transform = `scaleX(${i < tut.step ? 1 : 0})`; });
    tut.frac = 0;
  }

  function nearestScrap() {
    if (targetScrap && ctx.floorScrap.includes(targetScrap) && !targetScrap.userData.carriedByBot && !targetScrap.userData.inPit) return targetScrap;
    targetScrap = null;
    const p = ctx.player();
    let best = Infinity;
    for (const g of ctx.floorScrap) {
      if (g.userData.falling || g.userData.carriedByBot || g.userData.inPit) continue;
      const d = (g.position.x - p.x) ** 2 + (g.position.z - p.z) ** 2;
      if (d < best) { best = d; targetScrap = g; }
    }
    return targetScrap;
  }

  /** Setzt target und liefert true, wenn es gerade ein Ziel gibt. */
  function aim() {
    targetScale = 1;
    const full = state.bucket.length > 0 && (tut.step === 3 || ctx.slotsUsed() >= stat('slots') - 1);
    if (tut.step === 1) { target.set(ctx.gate.x, 0, ctx.gate.z); return true; }
    if (tut.step === 5 && state.phase === 'evening' && !state.bucket.length && !nearestScrap()) { target.copy(ctx.elevator); return true; }
    if (tut.step >= 2) {
      const g = full ? null : nearestScrap();
      if (g) { target.set(g.position.x, 0, g.position.z); targetScale = 0.6; return true; }
      if (state.bucket.length) { target.set(ctx.pit.x, 0, ctx.pit.z); targetScale = 1.6; return true; }
      if (state.phase === 'evening') { target.copy(ctx.elevator); return true; }
    }
    return false;
  }

  function updateTutorial() {
    const p = ctx.player();
    let f = 0;
    const calm = state.phase === 'evening' && !state.bucket.length && !nearestScrap();   // nichts mehr zu tun: gleich zum Aufzug
    if (tut.step === 0) {
      tut.turned += Math.min(0.5, Math.abs(p.yaw - tut.yaw));
      tut.walked += Math.min(0.5, Math.hypot(p.x - tut.x, p.z - tut.z));
      tut.yaw = p.yaw; tut.x = p.x; tut.z = p.z;
      f = Math.min(1, tut.turned / 0.7) * 0.5 + Math.min(1, tut.walked / 2.5) * 0.5;
    } else if (tut.step === 1) f = nearestScrap() || calm ? 1 : Math.min(0.9, state.nextDelivery ? 0.5 + 0.1 * (4 - state.announceLeft) : state.time / 12);
    else if (tut.step === 2) f = tut.given > 0 || calm || (state.bucket.length && ctx.slotsUsed() >= stat('slots')) ? 1 : tut.got / 3;
    else if (tut.step === 3) f = tut.given > 0 || calm ? 1 : 0;
    else if (tut.step === 4) f = calm ? 1 : ((progress.totalEarned || 0) - tut.earned0) / 100;
    else if (state.phase === 'evening' && cardText.textContent !== stepText()) cardText.textContent = stepText();
    f = Math.min(1, f);
    if (Math.abs(f - tut.frac) > 0.02 || f === 1) { tut.frac = f; fills[tut.step].style.transform = `scaleX(${f.toFixed(2)})`; }
    if (f >= 1 && tut.step < TUT_STEPS - 1) {
      tut.step += 1;
      if (tut.step === 3) tut.given = 0;
      ctx.blip(780, 0.12, 0.09);
      showStep();
    }
    updatePointer(p);
  }

  function updatePointer(p) {
    const on = aim();
    marker.visible = on;
    if (arrow.hidden === on) arrow.hidden = !on;
    if (!on) return;
    const t = performance.now() * 0.001;
    marker.position.copy(target);
    marker.rotation.y = t * 1.2;
    marker.scale.set(targetScale, (targetScale > 1 ? 1.15 : 0.85) + Math.sin(t * 4) * 0.08, targetScale);
    // Pfeil: im Bild über dem Ziel, sonst am Bildschirmrand in Zielrichtung
    ctx.camera.updateMatrixWorld();
    view.set(target.x, 1.1, target.z).applyMatrix4(ctx.camera.matrixWorldInverse);
    const h = Math.tan(ctx.camera.fov * Math.PI / 360) * Math.max(0.01, Math.abs(view.z));
    let sx = view.x / (h * ctx.camera.aspect);
    let sy = -view.y / h;
    let angle = 90;
    const behind = view.z > -0.05;
    if (behind || Math.abs(sx) > 0.8 || Math.abs(sy) > 0.55) {
      if (behind) { sx = view.x >= 0 ? 1 : -1; sy = 0.12; }
      const k = 1 / Math.hypot(sx / 0.62, sy / 0.42);
      angle = Math.atan2(sy * innerHeight, sx * innerWidth) * 180 / Math.PI;
      sx *= k; sy *= k;
    }
    arrow.style.transform = `translate3d(${((sx + 1) / 2 * innerWidth).toFixed(1)}px,${((sy + 1) / 2 * innerHeight).toFixed(1)}px,0)`;
    arrowIcon.style.transform = `rotate(${angle.toFixed(0)}deg)`;
    const m = Math.round(Math.hypot(target.x - p.x, target.z - p.z));
    if (m !== arrowMeters) { arrowMeters = m; arrowDist.textContent = `${m} m`; }
  }

  skipBtn.addEventListener('mousedown', (e) => e.stopPropagation());
  skipBtn.addEventListener('click', (e) => { e.stopPropagation(); stopTutorial(true); });
  addEventListener('keydown', (e) => {
    if (e.code !== 'KeyT' || e.repeat || !tut.on || ctx.modalOpen() || state.phase === 'tree') return;
    stopTutorial(true);
  });

  // Wiederholen-Knopf im Statistik-Fenster
  const again = el('button', 'save-btn', '🎓 Tutorial wiederholen');
  again.type = 'button';
  again.id = 'tut-again';
  again.style.margin = '12px 6px 2px';
  again.addEventListener('click', (e) => {
    e.stopPropagation();
    if (state.phase === 'day' || state.phase === 'evening') startTutorial();
    else tut.wait = true;             // im Skilltree: beginnt mit dem nächsten Tag
    ctx.closeStats();
  });
  document.querySelector('#stats-modal .save-panel')?.append(again);

  const isNew = !progress.goals?.tutorial && progress.day <= 1 && (progress.tier || 1) <= 1
    && !(progress.stats?.scrap > 0) && !(progress.totalEarned > 0);
  tut.wait = ctx.forceTutorial || (isNew && !ctx.isDemo && !ctx.noTutorial);

  return {
    /** Ereignisse aus main.js: day-start, day-end, collect, scrap {item, via}, combo, clear, import */
    event(name, payload) {
      if (name === 'day-start') { startDay(); return; }
      if (name === 'import') { data(); stopTutorial(false); startDay(); return; }
      if (name === 'day-end') {
        pollMoney(true);
        showReport();
        if (tut.on) stopTutorial(false);
        return;
      }
      if (name === 'collect') tut.got += 1;
      else {
        if (name === 'scrap') tut.given += 1;
        hit(name, payload, state.phase === 'tree');
      }
    },
    /** Einmal pro tick(), auch im Skilltree. */
    update() {
      const playing = state.phase === 'day' || state.phase === 'evening';
      if (tut.wait && playing) startTutorial();
      if (tut.on && playing) updateTutorial();
      else if (!arrow.hidden || marker?.visible) { arrow.hidden = true; marker.visible = false; }
      card.hidden = !(tut.on && playing);
      box.classList.toggle('off', state.phase === 'tree' || (tut.on && tut.step < 4));
      if (state.phase === 'tree') return;
      pollMoney(false);
      const sec = Math.floor(state.dayClock || 0);
      if (sec !== clearShown) { clearShown = sec; dirty = true; }
      if (dirty) paint();
    },
    /** Zusatz-Zeilen für das Statistik-Fenster. */
    statRows() {
      const g = data();
      return [['Aufträge erledigt', g.done.toLocaleString('de-DE')], ['Volltreffer', g.full.toLocaleString('de-DE')]];
    },
    startTutorial, stopTutorial, tut,
    get today() { return data().today; },
  };
}
