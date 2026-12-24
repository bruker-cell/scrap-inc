// Satte Klänge, rein synthetisch: Jeder Klang wird einmal als kurzer Puffer berechnet und danach nur abgespielt
// (pro Treffer nur 1 Quelle + 1 Regler, das schont schwache Laptops).
// Kette: Klänge -> Kompressor -> weicher Begrenzer (nie über 0,92) -> Ziel (sfxMasterGain in main.js).
const TAU = Math.PI * 2;
const MAX_VOICES = 14;            // gleichzeitig klingende Treffer
const HARD_VOICES = 18;           // wichtige Klänge (Kasse, Presse) dürfen etwas mehr
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16]; // Kombo-Tonleiter (Dur-Pentatonik) in Halbtönen

let seed = 1337;
const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 1073741823.5 - 1; };

// Zustandsfilter: gibt je nach out Tief- (0) oder Bandpass (1) zurück
function filter(out) {
  let lp = 0, bp = 0;
  return (x, hz, sr, damp) => {
    const f = 2 * Math.sin(Math.PI * Math.min(0.16, hz / sr));
    lp += f * bp;
    bp += f * (x - lp - damp * bp);
    return out ? bp : lp;
  };
}
// Angeschlagenes Metall: Teiltöne mit eigenem Ausklang
function ring(t, partials, decay) {
  if (t < 0) return 0;
  let s = 0;
  for (let i = 0; i < partials.length; i++) s += Math.sin(TAU * partials[i] * t) * Math.exp(-t * decay * (1 + i * 0.45)) / (1 + i * 0.6);
  return s;
}
const thump = (t, from, to, fall, decay) => Math.sin(TAU * (to * t + (from - to) / fall * (1 - Math.exp(-t * fall)))) * Math.exp(-t * decay);

const BITE = {
  stahl:      { band: 760,  damp: 0.5, bass: 1.0,  clink: 0.34, decay: 17, partials: [1320, 2114, 3437, 5230], hits: [0.015, 0.085, 0.15] },
  kupfer:     { band: 470,  damp: 0.6, bass: 1.15, clink: 0.42, decay: 11, partials: [610, 987, 1706, 2590],   hits: [0.01, 0.12] },
  elektronik: { band: 1650, damp: 0.4, bass: 0.75, clink: 0.30, decay: 26, partials: [2790, 4190, 5870, 7430], hits: [0.01, 0.05, 0.08, 0.13, 0.17, 0.21] },
};

function biteRecipe(mat, variant) {
  const b = BITE[mat];
  return { dur: 0.36, peak: 0.85, make() {
    const f = filter(1), rattle = 34 + variant * 6, det = 1 + (variant - 1) * 0.055;
    const parts = b.partials.map((p) => p * det);
    return (t, sr) => {
      const teeth = 0.35 + 0.65 * Math.pow(Math.abs(Math.sin(Math.PI * rattle * t)), 3);
      let s = Math.tanh(thump(t, 135, 44, 28, 13) * 1.8) * 0.75 * b.bass;
      s += f(noise(), b.band * det * (1 - t), sr, b.damp) * teeth * Math.exp(-t * 9) * Math.min(1, t * 250) * 0.6;
      for (let i = 0; i < b.hits.length; i++) s += ring(t - b.hits[i] * det, parts, b.decay) * b.clink / (1 + i * 0.5);
      return s;
    };
  } };
}

const RECIPES = {
  plopp: { dur: 0.14, peak: 0.8, make() {
    const f = filter(1);
    let ph = 0;
    return (t, sr) => {
      ph += TAU * (190 + 620 * Math.min(1, t / 0.07) ** 2) / sr;
      return Math.sin(ph) * Math.min(1, t * 400) * Math.exp(-t * 26) + f(noise(), 1500, sr, 0.8) * Math.exp(-t * 90) * 0.5;
    };
  } },
  schuss: { dur: 0.17, peak: 0.75, make() {
    const f = filter(1);
    return (t, sr) => f(noise(), 1500 * Math.exp(-t * 11) + 260, sr, 0.7) * Math.exp(-t * 20) * Math.min(1, t * 500) + thump(t, 210, 70, 40, 24) * 0.7;
  } },
  kasse: { dur: 0.5, peak: 0.7, make() {
    const f = filter(1);
    return (t, sr) => {
      const ka = f(noise(), 2600, sr, 0.5) * (Math.exp(-t * 95) + (t > 0.045 ? Math.exp(-(t - 0.045) * 120) * 0.7 : 0)) * 0.5;
      return ka + thump(t, 260, 120, 50, 40) * 0.35 + ring(t - 0.05, [1046.5, 1568, 2093, 3140], 8) * 0.42 + ring(t - 0.085, [1318.5, 2637], 9) * 0.3;
    };
  } },
  crit: { dur: 0.62, peak: 0.8, make() {
    const f = filter(1), n = [587.33, 739.99, 880, 1174.66, 1760];
    return (t, sr) => {
      let s = f(noise(), 2600, sr, 0.5) * Math.exp(-t * 60) * 0.5 + thump(t, 180, 60, 30, 14) * 0.6;
      for (let i = 0; i < n.length; i++) s += ring(t - i * 0.036, [n[i], n[i] * 2.002, n[i] * 3.01], 8) * 0.32;
      return s;
    };
  } },
  bitcoin: { dur: 0.95, peak: 0.8, make() {
    const n = [523.25, 659.25, 783.99, 1046.5, 1318.5, 2093];
    return (t) => {
      let s = thump(t, 150, 55, 24, 10) * 0.5;
      for (let i = 0; i < n.length; i++) s += ring(t - i * 0.06, [n[i], n[i] * 2.004, n[i] * 2.99, n[i] * 4.2], 5.5) * 0.3;
      return s * (1 + 0.12 * Math.sin(TAU * 11 * t));
    };
  } },
  presse: { dur: 0.8, peak: 0.95, make() {
    const f = filter(0), h = filter(1);
    return (t, sr) => Math.tanh(thump(t, 150, 33, 17, 6.5) * 2.2) * 0.85
      + f(noise(), 380, sr, 0.9) * Math.exp(-t * 16) * 0.9
      + ring(t - 0.012, [212, 347, 561, 1180], 9) * 0.22
      + (t > 0.16 ? h(noise(), 3600, sr, 0.9) * Math.exp(-(t - 0.16) * 7) * Math.min(1, (t - 0.16) * 30) * 0.12 : 0);
  } },
  rumpeln: { dur: 2.3, peak: 0.85, make() {
    const a = filter(0), b = filter(1);
    const parts = [540, 865, 1390, 2210];
    return (t, sr) => {
      const env = Math.min(1, t * 6) * Math.min(1, (2.3 - t) * 1.6);
      let s = a(noise(), 95, sr, 0.55) * 1.7 + Math.sin(TAU * 41 * t + Math.sin(t * 9) * 0.8) * 0.22;
      s += b(noise(), 620, sr, 0.35) * Math.pow(Math.abs(Math.sin(Math.PI * 9 * t)), 10) * 0.22;
      s += ring((t + 0.03) % 0.222, parts, 34) * 0.10;
      return s * env;
    };
  } },
  schritt: { dur: 0.11, peak: 0.6, make() {
    const f = filter(0);
    return (t, sr) => f(noise(), 520 * Math.exp(-t * 18) + 90, sr, 0.8) * Math.exp(-t * 42) * Math.min(1, t * 600) + thump(t, 120, 62, 50, 38) * 0.5;
  } },
  aufprall: { dur: 0.22, peak: 0.7, make() {
    const f = filter(1);
    return (t, sr) => thump(t, 170, 70, 45, 26) * 0.7 + f(noise(), 900, sr, 0.5) * Math.exp(-t * 34) * 0.4 + ring(t - 0.006, [730, 1190, 1930], 24) * 0.25;
  } },
  hammer: { dur: 0.42, peak: 0.95, make() {
    const f = filter(1);
    return (t, sr) => Math.tanh(thump(t, 190, 48, 34, 15) * 2) * 0.8 + f(noise(), 1100, sr, 0.5) * Math.exp(-t * 38) * 0.7
      + ring(t - 0.004, [418, 733, 1279, 2166, 3390], 12) * 0.34;
  } },
  krach: { dur: 1.15, peak: 0.95, make() {
    const f = filter(1), g = filter(0), falls = [0.09, 0.17, 0.24, 0.35, 0.47, 0.62];
    return (t, sr) => {
      let s = Math.tanh(thump(t, 150, 34, 18, 6) * 2.2) * 0.85 + g(noise(), 420, sr, 0.8) * Math.exp(-t * 7) * 0.8
        + f(noise(), 1500, sr, 0.4) * Math.exp(-t * 11) * 0.5;
      for (let i = 0; i < falls.length; i++) s += ring(t - falls[i], [690 + i * 170, 1230 + i * 210, 2480], 17) * 0.24;
      return s;
    };
  } },
  fund: { dur: 1.2, peak: 0.75, make() {
    const n = [392, 523.25, 659.25, 783.99, 1046.5];
    return (t) => { let s = 0; for (let i = 0; i < n.length; i++) s += ring(t - i * 0.09, [n[i], n[i] * 2.003, n[i] * 3.01], 4.2) * 0.32; return s; };
  } },
};
for (const mat of Object.keys(BITE)) for (let v = 0; v < 3; v++) RECIPES[`biss_${mat}_${v}`] = biteRecipe(mat, v);
export const SOUND_NAMES = Object.keys(RECIPES);

/** Berechnet einen Klang als Float32Array (ohne Audio-Gerät, daher überall prüfbar). */
export function renderSound(name, sr = 44100) {
  const r = RECIPES[name];
  const n = Math.floor(r.dur * sr);
  const out = new Float32Array(n);
  const fn = r.make();
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const s = fn(i / sr, sr);
    out[i] = s;
    const a = Math.abs(s);
    if (a > peak) peak = a;
  }
  const k = peak > 0 ? r.peak / peak : 0;
  const fade = Math.floor(sr * 0.012);
  for (let i = 0; i < n; i++) out[i] *= k * Math.min(1, (n - 1 - i) / fade);
  return out;
}

export function createSfx() {
  let ctx = null, bus = null, vac = null, offline = false;
  const buffers = new Map();
  const ends = new Float64Array(HARD_VOICES);
  const lastAt = Object.create(null);
  let plopStep = 0, plopAt = -9, cashStep = 0, cashAt = -9;
  let gateWas = 0, stepWas = 0, vacSetAt = -9, vacOn = false;

  function buffer(name) {
    let b = buffers.get(name);
    if (!b) {
      const data = renderSound(name, ctx.sampleRate);
      b = ctx.createBuffer(1, data.length, ctx.sampleRate);
      b.copyToChannel(data, 0);
      buffers.set(name, b);
    }
    return b;
  }

  function attach(context, dest, opts = {}) {
    ctx = context;
    offline = Boolean(opts.offline);
    buffers.clear();
    bus = ctx.createGain();
    bus.gain.value = 0.62;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 8;
    comp.attack.value = 0.003; comp.release.value = 0.14;
    const limit = ctx.createWaveShaper();
    const curve = new Float32Array(1025);
    for (let i = 0; i < curve.length; i++) curve[i] = 0.92 * Math.tanh((i / 512 - 1) * 1.35) / Math.tanh(1.35);
    limit.curve = curve;
    bus.connect(comp).connect(limit).connect(dest);

    // Sauger: Rauschen (Luft) + zwei Motor-Töne, alles leise gestellt bis gesaugt wird
    const len = Math.floor(ctx.sampleRate * 1.7);
    const nb = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = nb.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = noise();
    for (let i = 0; i < 800; i++) ch[len - 1 - i] = ch[len - 1 - i] * (i / 800) + ch[i] * (1 - i / 800); // Naht glätten
    const air = ctx.createBufferSource();
    air.buffer = nb; air.loop = true;
    const airBand = ctx.createBiquadFilter();
    airBand.type = 'bandpass'; airBand.frequency.value = 820; airBand.Q.value = 0.8;
    const airGain = ctx.createGain(); airGain.gain.value = 0.34;
    const motorA = ctx.createOscillator(), motorB = ctx.createOscillator();
    motorA.type = 'sawtooth'; motorB.type = 'triangle';
    motorA.frequency.value = 92; motorB.frequency.value = 184;
    const motorLow = ctx.createBiquadFilter();
    motorLow.type = 'lowpass'; motorLow.frequency.value = 520; motorLow.Q.value = 2.2;
    const motorGain = ctx.createGain(); motorGain.gain.value = 0.22;
    const out = ctx.createGain(); out.gain.value = 0;
    air.connect(airBand).connect(airGain).connect(out);
    motorA.connect(motorLow); motorB.connect(motorLow);
    motorLow.connect(motorGain).connect(out);
    out.connect(bus);
    air.start(); motorA.start(); motorB.start();
    vac = { airBand, motorA, motorB, motorLow, out };
    vacOn = false; vacSetAt = -9;

    // Klänge nach und nach vorbereiten, damit der erste Treffer nicht ruckelt
    if (!offline) {
      let i = 0;
      const warm = () => { if (ctx !== context || i >= SOUND_NAMES.length) return; buffer(SOUND_NAMES[i++]); setTimeout(warm, 40); };
      setTimeout(warm, 60);
    }
  }

  function claim(t, dur, important) {
    let used = 0, free = -1;
    for (let i = 0; i < HARD_VOICES; i++) { if (ends[i] > t) used++; else free = i; }
    if (free < 0 || used >= (important ? HARD_VOICES : MAX_VOICES)) return false;
    ends[free] = t + dur;
    return true;
  }
  function play(name, vol = 0.5, rate = 1, { at = null, gap = 0, important = false } = {}) {
    if (!ctx || (!offline && ctx.state !== 'running')) return false;
    const t = at ?? ctx.currentTime;
    const key = name.startsWith('biss_') ? 'biss' : name;
    if (gap && lastAt[key] !== undefined && t - lastAt[key] < gap && t >= lastAt[key]) return false;
    const b = buffer(name);
    if (!claim(t, b.duration / rate, important)) return false;
    lastAt[key] = t;
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(g).connect(bus);
    src.start(t);
    return true;
  }
  const vary = (a) => 1 + (Math.random() - 0.5) * a;

  return {
    attach, play,
    /** Sauger-Dauerton. fill 0..1 = Tankfüllung (höherer Ton, engere Luft). */
    vacuum(active, fill = 0, at = null) {
      if (!vac) return;
      const t = at ?? ctx.currentTime;
      if (active === vacOn && (!active || t - vacSetAt < 0.08)) return;
      vacOn = active; vacSetAt = t;
      const f = Math.max(0, Math.min(1, fill));
      vac.out.gain.setTargetAtTime(active ? 0.42 : 0, t, active ? 0.05 : 0.09);
      const hz = active ? 88 * Math.pow(2, f * 1.05) : 55;
      vac.motorA.frequency.setTargetAtTime(hz, t, active ? 0.12 : 0.2);
      vac.motorB.frequency.setTargetAtTime(hz * 2.01, t, active ? 0.12 : 0.2);
      vac.motorLow.frequency.setTargetAtTime(480 + f * 700, t, 0.12);
      vac.airBand.frequency.setTargetAtTime(700 + f * 1500, t, 0.12);
    },
    /** Einsaug-Plopp, in Serie steigt die Tonhöhe leicht an. */
    plop(at = null) {
      if (!ctx) return;
      const t = at ?? ctx.currentTime;
      plopStep = t - plopAt < 0.9 ? Math.min(14, plopStep + 1) : 0;
      plopAt = t;
      play('plopp', 0.55, Math.pow(2, plopStep * 0.7 / 12) * vary(0.03), { at, gap: 0.035 });
    },
    /** Schredder-Biss je Material (stahl, kupfer, elektronik) oder 'schuss' beim Abfeuern. */
    bite(mat = 'stahl', vol = 1, at = null) {
      if (mat === 'schuss') { play('schuss', 0.5 * vol, vary(0.12), { at, gap: 0.05 }); return; }
      const m = BITE[mat] ? mat : 'stahl';
      play(`biss_${m}_${(Math.random() * 3) | 0}`, 0.6 * vol, vary(0.1), { at, gap: 0.11 });
    },
    /** Kasse: normal, crit, bitcoin. Ohne step zählt die Serie selbst die Tonleiter hoch. */
    cash(kind = 'normal', step = null, at = null) {
      if (!ctx) return;
      const t = at ?? ctx.currentTime;
      if (t - cashAt > 0.05) cashStep = t - cashAt < 1.6 ? Math.min(SCALE.length - 1, cashStep + 1) : 0;
      cashAt = t;
      const s = step ?? cashStep;
      const rate = Math.pow(2, SCALE[Math.max(0, Math.min(SCALE.length - 1, s | 0))] / 12);
      if (kind === 'bitcoin') play('bitcoin', 0.7, 1, { at, gap: 0.08, important: true });
      else if (kind === 'crit') play('crit', 0.62, Math.sqrt(rate), { at, gap: 0.06, important: true });
      else play('kasse', 0.5, rate, { at, gap: 0.055, important: true });
    },
    press(vol = 1, at = null) { play('presse', 0.85 * vol, vary(0.06), { at, gap: 0.12, important: true }); },
    /** Pro Frame aufrufen: rumpelt, wenn das Tor auf- oder zugeht. */
    gate(target) {
      if (target === gateWas) return;
      gateWas = target;
      play('rumpeln', target ? 0.6 : 0.36, target ? 1 : 1.15, { important: true });
    },
    /** Pro Frame aufrufen: leiser Schritt bei jedem Kopfwippen (bob = Gehphase). */
    walk(bob) {
      const n = Math.floor(bob / Math.PI);
      if (n === stepWas) return;
      stepWas = n;
      play('schritt', 0.15, (n & 1 ? 1.08 : 0.94) * vary(0.08));
    },
    hammer(weak) { play('hammer', weak ? 0.8 : 0.6, vary(0.12) * (weak ? 1.18 : 1), { important: true }); },
    crash() { play('krach', 0.85, vary(0.1), { important: true }); },
    find() { play('fund', 0.7, 1, { important: true }); },
    land() { play('aufprall', 0.3, vary(0.35), { gap: 0.07 }); },
    blip(freq, dur = 0.08, vol = 0.12) {
      if (!ctx || ctx.state !== 'running' || !claim(ctx.currentTime, dur, false)) return;
      const t = ctx.currentTime;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(bus);
      o.start(t); o.stop(t + dur + 0.01);
    },
    get voices() { let u = 0; if (ctx) for (const e of ends) if (e > ctx.currentTime) u++; return u; },
  };
}
