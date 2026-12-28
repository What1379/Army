// FRONTLINE client: menus, networking, deployment UI, battle playback and rendering.
(function () {
  'use strict';
  const G = window.ArmyGame;
  const { W, H, UNITS, UNIT_ORDER, DT, BRIDGES, BRIDGE_HALF, RIVER_TOP, RIVER_BOT } = G;
  const $ = (id) => document.getElementById(id);

  const COL_ME = '#3d8bfd', COL_FOE = '#e5484d';
  const BODY_ME = '#55703a', BODY_FOE = '#9a7b4f';
  const ROMAN = ['', 'I', 'II', 'III'];

  // ---------- App state ----------
  let mode = null;          // 'cpu' | 'online'
  let runner = null;        // local MatchRunner for CPU games
  let botLevel = 1;
  let S = null;             // latest state view from the runner/server
  let deadline = 0;
  let buyType = null;       // shop troop selected for buy-and-place
  let selId = null;         // army unit selected for placing/moving
  let drag = null;
  let hover = null;
  let battle = null;
  let shownSummary = 0;
  let speed = 1;
  let myName = '';

  // ---------- Sound ----------
  const Snd = {
    ctx: null, buf: null, last: {}, muted: false,
    init() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      try {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        const len = this.ctx.sampleRate;
        this.buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const d = this.buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      } catch (e) { this.ctx = null; }
    },
    noise(dur, freq, type, gain) {
      const c = this.ctx, t = c.currentTime;
      const src = c.createBufferSource(); src.buffer = this.buf;
      const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq;
      const g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(f).connect(g).connect(c.destination);
      src.start(t, Math.random() * 0.5, dur + 0.05);
    },
    tone(f1, f2, dur, gain, type = 'sine') {
      const c = this.ctx, t = c.currentTime;
      const o = c.createOscillator(); o.type = type;
      o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
      const g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
    },
    play(k) {
      if (this.muted || !this.ctx) return;
      const now = performance.now(), gap = { gun: 45, boom: 90, big: 150 }[k] || 60;
      if (this.last[k] && now - this.last[k] < gap) return;
      this.last[k] = now;
      switch (k) {
        case 'gun': this.noise(0.05, 1800, 'bandpass', 0.12); break;
        case 'snipe': this.noise(0.12, 2500, 'highpass', 0.3); break;
        case 'boom': this.noise(0.45, 500, 'lowpass', 0.45); break;
        case 'big': this.noise(0.9, 220, 'lowpass', 0.8); this.tone(90, 30, 0.6, 0.3); break;
        case 'flame': this.noise(0.25, 900, 'lowpass', 0.08); break;
        case 'rocket': this.noise(0.3, 1200, 'bandpass', 0.12); break;
        case 'heal': this.tone(700, 1100, 0.15, 0.04); break;
        case 'click': this.tone(520, 380, 0.06, 0.08, 'square'); break;
        case 'buy': this.tone(500, 900, 0.1, 0.07, 'triangle'); break;
        case 'horn': this.tone(220, 330, 0.5, 0.12, 'sawtooth'); break;
        case 'win': [523, 659, 784].forEach((f, i) => setTimeout(() => this.tone(f, f, 0.3, 0.1, 'triangle'), i * 150)); break;
      }
    },
  };
  try { Snd.muted = localStorage.getItem('fl_mute') === '1'; } catch (e) {}

  // ---------- Canvas & view transform ----------
  const cv = $('cv'), ctx = cv.getContext('2d');
  let ts = 20, ox = 0, oy = 0, dpr = 1, flip = false;
  let bgCanvas = null;

  function resize() {
    // Whole CSS pixels and a whole-pixel tile size keep the canvas 1:1 with the screen (no resampling blur).
    const r = $('fieldWrap').getBoundingClientRect();
    const w = Math.max(1, Math.floor(r.width)), h = Math.max(1, Math.floor(r.height));
    dpr = Math.min(3, window.devicePixelRatio || 1);
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    const top = Math.round(54 * dpr);
    ts = Math.max(1, Math.floor(Math.min(cv.width / W, (cv.height - top - 6 * dpr) / H)));
    ox = Math.round((cv.width - ts * W) / 2);
    oy = Math.round(top + (cv.height - top - ts * H) / 2);
    bgCanvas = null;
  }
  window.addEventListener('resize', resize);

  const sx = (x) => ox + (flip ? W - x : x) * ts;
  const sy = (y) => oy + (flip ? H - y : y) * ts;
  function toWorld(px, py) {
    let x = (px - ox) / ts, y = (py - oy) / ts;
    if (flip) { x = W - x; y = H - y; }
    return { x, y };
  }

  // Deterministic pseudo-random for decoration.
  function prng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

  function buildBackground() {
    const c = document.createElement('canvas');
    c.width = cv.width; c.height = cv.height;
    const g = c.getContext('2d');
    g.fillStyle = '#12150e'; g.fillRect(0, 0, c.width, c.height);
    // Grass checker.
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      g.fillStyle = (x + y) % 2 ? '#62873a' : '#6b9140';
      g.fillRect(ox + x * ts, oy + y * ts, ts, ts);
    }
    const rnd = prng(7);
    // Dirt lanes: bunker -> bridge -> enemy bunker.
    g.strokeStyle = 'rgba(122,96,60,.55)'; g.lineCap = 'round'; g.lineWidth = ts * 1.5;
    for (const bx of BRIDGES) {
      g.beginPath(); g.moveTo(ox + bx * ts, oy + 3 * ts); g.lineTo(ox + bx * ts, oy + 29 * ts); g.stroke();
    }
    g.beginPath(); g.moveTo(ox + 3.5 * ts, oy + 6 * ts); g.lineTo(ox + 9 * ts, oy + 3 * ts); g.lineTo(ox + 14.5 * ts, oy + 6 * ts); g.stroke();
    g.beginPath(); g.moveTo(ox + 3.5 * ts, oy + 26 * ts); g.lineTo(ox + 9 * ts, oy + 29 * ts); g.lineTo(ox + 14.5 * ts, oy + 26 * ts); g.stroke();
    // Grass tufts & old craters.
    for (let i = 0; i < 140; i++) {
      const x = rnd() * W, y = rnd() * H;
      if (y > RIVER_TOP - 0.3 && y < RIVER_BOT + 0.3) continue;
      g.fillStyle = rnd() < 0.5 ? 'rgba(40,70,20,.35)' : 'rgba(150,170,80,.25)';
      g.beginPath(); g.arc(ox + x * ts, oy + y * ts, ts * (0.08 + rnd() * 0.12), 0, 7); g.fill();
    }
    for (let i = 0; i < 6; i++) {
      const x = 1 + rnd() * (W - 2), y = [8, 11, 21, 24][i % 4] + rnd() * 2;
      g.fillStyle = 'rgba(70,52,30,.35)';
      g.beginPath(); g.ellipse(ox + x * ts, oy + y * ts, ts * 0.6, ts * 0.45, 0, 0, 7); g.fill();
      g.fillStyle = 'rgba(40,30,18,.35)';
      g.beginPath(); g.ellipse(ox + x * ts, oy + y * ts, ts * 0.35, ts * 0.25, 0, 0, 7); g.fill();
    }
    // River (muddy water).
    const ry = oy + RIVER_TOP * ts, rh = (RIVER_BOT - RIVER_TOP) * ts;
    g.fillStyle = '#6e5a3a'; g.fillRect(ox, ry - ts * 0.15, W * ts, rh + ts * 0.3);
    const wg = g.createLinearGradient(0, ry, 0, ry + rh);
    wg.addColorStop(0, '#3f6170'); wg.addColorStop(0.5, '#4d7686'); wg.addColorStop(1, '#3f6170');
    g.fillStyle = wg; g.fillRect(ox, ry + ts * 0.1, W * ts, rh - ts * 0.2);
    g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = Math.max(1, ts * 0.05);
    for (let i = 0; i < 26; i++) {
      const x = ox + rnd() * W * ts, y = ry + ts * 0.3 + rnd() * (rh - ts * 0.6);
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + ts * 0.3, y - ts * 0.12, x + ts * 0.6, y); g.stroke();
    }
    // Barbed wire along both banks, except at the bridges.
    for (const by of [RIVER_TOP - 0.35, RIVER_BOT + 0.35]) {
      const yy = oy + by * ts;
      let x = 0.2;
      while (x < W - 0.2) {
        const nearBridge = BRIDGES.some((b) => Math.abs(x - b) < BRIDGE_HALF + 0.4);
        if (!nearBridge) {
          g.fillStyle = '#4a3a24'; g.fillRect(ox + x * ts - 1, yy - ts * 0.18, Math.max(2, ts * 0.08), ts * 0.36);
          g.strokeStyle = 'rgba(40,40,40,.85)'; g.lineWidth = Math.max(1, ts * 0.04);
          g.beginPath();
          for (let k = 0; k <= 6; k++) {
            const px = ox + (x + k * 0.1) * ts, py = yy + (k % 2 ? -1 : 1) * ts * 0.1;
            k ? g.lineTo(px, py) : g.moveTo(px, py);
          }
          g.stroke();
        }
        x += 0.6;
      }
    }
    // Bridges.
    for (const bx of BRIDGES) {
      const x0 = ox + (bx - BRIDGE_HALF) * ts, w = BRIDGE_HALF * 2 * ts;
      const y0 = ry - ts * 0.5, h = rh + ts;
      g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(x0 + ts * 0.1, y0 + ts * 0.12, w, h);
      g.fillStyle = '#8a6a42'; g.fillRect(x0, y0, w, h);
      g.strokeStyle = '#5e4628'; g.lineWidth = Math.max(1, ts * 0.05);
      for (let k = 0; k <= h / (ts * 0.3); k++) { const yy = y0 + k * ts * 0.3; g.beginPath(); g.moveTo(x0, yy); g.lineTo(x0 + w, yy); g.stroke(); }
      g.fillStyle = '#4a3820'; g.fillRect(x0 - ts * 0.08, y0, ts * 0.14, h); g.fillRect(x0 + w - ts * 0.06, y0, ts * 0.14, h);
    }
    // Trees & sandbag clutter around the edges.
    for (let i = 0; i < 18; i++) {
      const left = i % 2 === 0, x = left ? 0.1 + rnd() * 0.5 : W - 0.1 - rnd() * 0.5, y = 1 + rnd() * (H - 2);
      if (y > RIVER_TOP - 0.6 && y < RIVER_BOT + 0.6) continue;
      const r = ts * (0.4 + rnd() * 0.25);
      g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.arc(ox + x * ts + r * 0.25, oy + y * ts + r * 0.3, r, 0, 7); g.fill();
      g.fillStyle = '#3d5a24'; g.beginPath(); g.arc(ox + x * ts, oy + y * ts, r, 0, 7); g.fill();
      g.fillStyle = '#4f7030'; g.beginPath(); g.arc(ox + x * ts - r * 0.25, oy + y * ts - r * 0.25, r * 0.55, 0, 7); g.fill();
    }
    // Field border.
    g.strokeStyle = '#2b3620'; g.lineWidth = ts * 0.15; g.strokeRect(ox, oy, W * ts, H * ts);
    bgCanvas = c;
  }

  // ---------- Sprites ----------
  function shadow(g, x, y, rx, ry) {
    g.fillStyle = 'rgba(0,0,0,.28)';
    g.beginPath(); g.ellipse(x + rx * 0.15, y + ry * 0.35, rx, ry, 0, 0, 7); g.fill();
  }
  function rrect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }

  // Draws one troop centred at (x, y) in pixels, facing angle a (radians, 0 = +x).
  function drawUnit(g, type, x, y, s, a, team, body, t) {
    const d = UNITS[type];
    const kind = d.kind;
    g.save();
    if (kind !== 'inf') s *= 1.15;
    if (kind === 'inf') {
      const r = s * 0.4;
      shadow(g, x, y, r * 1.1, r * 0.8);
      g.fillStyle = team; g.beginPath(); g.arc(x, y, r * 1.18, 0, 7); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = Math.max(1, s * 0.035); g.stroke();
      g.translate(x, y); g.rotate(a);
      // Back gear
      if (type === 'flamer') { g.fillStyle = '#b5462b'; g.beginPath(); g.arc(-r * 0.75, -r * 0.3, r * 0.32, 0, 7); g.arc(-r * 0.75, r * 0.3, r * 0.32, 0, 7); g.fill(); }
      if (type === 'demo') { g.fillStyle = '#c0392b'; g.fillRect(-r * 1.15, -r * 0.45, r * 0.5, r * 0.9); g.fillStyle = '#222'; g.fillRect(-r * 1.15, -r * 0.05, r * 0.5, r * 0.1); }
      if (type === 'medic') { g.fillStyle = '#ddd'; g.fillRect(-r * 1.05, -r * 0.4, r * 0.45, r * 0.8); }
      // Shoulders
      g.fillStyle = body; g.beginPath(); g.ellipse(0, 0, r * 0.62, r * 0.95, 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = Math.max(1, s * 0.03); g.stroke();
      // Weapon
      const wpn = { rifleman: [0.95, 0.1], assault: [0.75, 0.16], mg: [1.15, 0.2], sniper: [1.55, 0.08], grenadier: [0.8, 0.24], bazooka: [1.2, 0.26], flamer: [0.95, 0.14], demo: [0.5, 0.12] }[type];
      if (wpn) {
        g.fillStyle = type === 'bazooka' ? '#4b5a2a' : '#1d1d1d';
        const back = type === 'bazooka' ? -r * 0.9 : r * 0.1;
        g.fillRect(back, r * 0.28 - r * wpn[1], r * wpn[0] + r * 0.4 - back, r * wpn[1] * 2);
        if (type === 'mg') { g.fillStyle = '#6b5a2a'; g.fillRect(r * 0.2, r * 0.45, r * 0.35, r * 0.3); }
        if (type === 'flamer' && t !== undefined) { g.fillStyle = '#ffb030'; g.beginPath(); g.arc(r * 1.4, r * 0.28, r * 0.09, 0, 7); g.fill(); }
      }
      // Helmet
      const helm = type === 'medic' ? '#e8e8e8' : type === 'sniper' ? '#3e5226' : type === 'demo' ? '#7a2a2a' : shade(body, -18);
      g.fillStyle = helm; g.beginPath(); g.arc(0, 0, r * 0.5, 0, 7); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = Math.max(1, s * 0.025); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.arc(-r * 0.12, -r * 0.15, r * 0.22, 0, 7); g.fill();
      if (type === 'medic') { g.fillStyle = '#d22'; g.fillRect(-r * 0.32, -r * 0.09, r * 0.64, r * 0.18); g.fillRect(-r * 0.09, -r * 0.32, r * 0.18, r * 0.64); }
      if (type === 'sniper') { g.fillStyle = '#2f4019'; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(Math.cos(i * 1.3) * r * 0.45, Math.sin(i * 1.3) * r * 0.45, r * 0.16, 0, 7); g.fill(); } }
    } else if (type === 'jeep') {
      const L = s * 1.15, Wd = s * 0.68;
      shadow(g, x, y, L * 0.55, Wd * 0.55);
      g.translate(x, y); g.rotate(a);
      g.fillStyle = '#1a1a1a';
      for (const [wx, wy] of [[-0.32, -0.5], [0.3, -0.5], [-0.32, 0.5], [0.3, 0.5]]) g.fillRect(L * wx - L * 0.11, Wd * wy - Wd * 0.13, L * 0.22, Wd * 0.26);
      g.fillStyle = body; rrect(g, -L / 2, -Wd / 2, L, Wd, s * 0.12); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = Math.max(1, s * 0.03); g.stroke();
      g.fillStyle = team; g.fillRect(-L * 0.45, -Wd * 0.12, L * 0.25, Wd * 0.24);
      g.fillStyle = '#9fc3d8'; g.fillRect(L * 0.12, -Wd * 0.38, L * 0.07, Wd * 0.76);
      g.fillStyle = shade(body, -25); g.fillRect(L * 0.25, -Wd * 0.4, L * 0.22, Wd * 0.8);
      g.fillStyle = '#1d1d1d'; g.fillRect(-L * 0.12, -s * 0.04, L * 0.45, s * 0.08);
      g.fillStyle = shade(body, -10); g.beginPath(); g.arc(-L * 0.1, 0, s * 0.12, 0, 7); g.fill();
    } else if (type === 'tank') {
      const L = s * 1.5, Wd = s * 1.05;
      shadow(g, x, y, L * 0.55, Wd * 0.55);
      g.translate(x, y); g.rotate(a);
      g.fillStyle = '#262626'; g.fillRect(-L / 2, -Wd / 2, L, Wd * 0.26); g.fillRect(-L / 2, Wd / 2 - Wd * 0.26, L, Wd * 0.26);
      g.strokeStyle = '#444'; g.lineWidth = Math.max(1, s * 0.03);
      const off = t ? ((t * 6) % 1) * L * 0.1 : 0;
      for (let k = 0; k < 10; k++) { const xx = -L / 2 + ((k * L * 0.1 + off) % L); g.beginPath(); g.moveTo(xx, -Wd / 2); g.lineTo(xx, -Wd / 2 + Wd * 0.26); g.moveTo(xx, Wd / 2); g.lineTo(xx, Wd / 2 - Wd * 0.26); g.stroke(); }
      g.fillStyle = body; rrect(g, -L * 0.46, -Wd * 0.36, L * 0.92, Wd * 0.72, s * 0.08); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.4)'; g.stroke();
      g.fillStyle = team; g.fillRect(-L * 0.44, -Wd * 0.3, L * 0.08, Wd * 0.6);
      g.fillStyle = '#1d1d1d'; g.fillRect(s * 0.1, -s * 0.08, L * 0.62, s * 0.16);
      g.fillStyle = shade(body, -15); g.beginPath(); g.arc(-s * 0.05, 0, Wd * 0.3, 0, 7); g.fill(); g.stroke();
      g.fillStyle = shade(body, 12); g.beginPath(); g.arc(-s * 0.15, -s * 0.08, Wd * 0.1, 0, 7); g.fill();
    } else if (type === 'aa') {
      const L = s * 1.25, Wd = s * 0.95;
      shadow(g, x, y, L * 0.55, Wd * 0.55);
      g.translate(x, y); g.rotate(a);
      g.fillStyle = '#262626'; g.fillRect(-L / 2, -Wd / 2, L, Wd * 0.22); g.fillRect(-L / 2, Wd / 2 - Wd * 0.22, L, Wd * 0.22);
      g.fillStyle = body; rrect(g, -L * 0.45, -Wd * 0.36, L * 0.9, Wd * 0.72, s * 0.08); g.fill();
      g.fillStyle = team; g.fillRect(-L * 0.43, -Wd * 0.3, L * 0.08, Wd * 0.6);
      g.fillStyle = '#1d1d1d'; g.fillRect(0, -s * 0.2, L * 0.6, s * 0.08); g.fillRect(0, s * 0.12, L * 0.6, s * 0.08);
      g.fillStyle = shade(body, -15); rrect(g, -s * 0.3, -s * 0.3, s * 0.55, s * 0.6, s * 0.08); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = Math.max(1, s * 0.03); g.stroke();
    } else if (type === 'artillery') {
      const L = s * 1.3;
      shadow(g, x, y, L * 0.5, s * 0.4);
      g.translate(x, y); g.rotate(a);
      g.fillStyle = shade(body, -20); g.beginPath(); g.moveTo(-L * 0.1, 0); g.lineTo(-L * 0.6, -s * 0.35); g.lineTo(-L * 0.6, -s * 0.25); g.lineTo(-L * 0.15, 0.05 * s); g.lineTo(-L * 0.6, s * 0.25); g.lineTo(-L * 0.6, s * 0.35); g.closePath(); g.fill();
      g.fillStyle = '#1a1a1a'; g.fillRect(-s * 0.18, -s * 0.48, s * 0.36, s * 0.16); g.fillRect(-s * 0.18, s * 0.32, s * 0.36, s * 0.16);
      g.fillStyle = '#222'; g.fillRect(0, -s * 0.08, L * 0.75, s * 0.16);
      g.fillStyle = '#333'; g.fillRect(L * 0.68, -s * 0.11, L * 0.08, s * 0.22);
      g.fillStyle = body; rrect(g, -s * 0.12, -s * 0.36, s * 0.3, s * 0.72, s * 0.05); g.fill();
      g.fillStyle = team; g.beginPath(); g.arc(-L * 0.25, 0, s * 0.12, 0, 7); g.fill();
    } else if (type === 'heli') {
      const L = s * 1.6;
      g.fillStyle = 'rgba(0,0,0,.22)';
      g.beginPath(); g.ellipse(x + s * 0.5, y + s * 0.9, L * 0.45, s * 0.3, 0, 0, 7); g.fill();
      g.translate(x, y); g.rotate(a);
      g.fillStyle = body; g.fillRect(-L * 0.75, -s * 0.07, L * 0.5, s * 0.14);
      g.fillRect(-L * 0.8, -s * 0.22, s * 0.1, s * 0.44);
      g.beginPath(); g.ellipse(0, 0, L * 0.33, s * 0.3, 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = Math.max(1, s * 0.03); g.stroke();
      g.fillStyle = '#1d1d1d'; g.fillRect(-s * 0.1, -s * 0.42, s * 0.4, s * 0.1); g.fillRect(-s * 0.1, s * 0.32, s * 0.4, s * 0.1);
      g.fillStyle = '#9fc3d8'; g.beginPath(); g.ellipse(L * 0.2, 0, s * 0.17, s * 0.17, 0, -1.2, 1.2); g.fill();
      g.fillStyle = team; g.fillRect(-L * 0.6, -s * 0.07, s * 0.2, s * 0.14);
      const rot = (t || 0) * 25;
      g.fillStyle = 'rgba(30,30,30,.18)'; g.beginPath(); g.arc(0, 0, L * 0.55, 0, 7); g.fill();
      g.strokeStyle = 'rgba(20,20,20,.8)'; g.lineWidth = Math.max(1.5, s * 0.07);
      for (let k = 0; k < 4; k++) { const ang = rot + k * Math.PI / 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(ang) * L * 0.55, Math.sin(ang) * L * 0.55); g.stroke(); }
      g.fillStyle = '#222'; g.beginPath(); g.arc(0, 0, s * 0.07, 0, 7); g.fill();
    }
    g.restore();
  }

  function shade(hex, amt) {
    const n = parseInt(hex.slice(1), 16);
    const c = (v) => Math.max(0, Math.min(255, v + amt));
    return '#' + ((c(n >> 16) << 16) | (c((n >> 8) & 255) << 8) | c(n & 255)).toString(16).padStart(6, '0');
  }

  function drawStruct(g, kind, x, y, s, hp, maxHp, team, aim, t) {
    const r = s * (kind === 'hq' ? 1.5 : 1.1);
    if (hp <= 0) {
      g.fillStyle = 'rgba(30,25,20,.6)'; g.beginPath(); g.arc(x, y, r * 0.95, 0, 7); g.fill();
      const rnd = prng(Math.round(x * 13 + y * 7));
      for (let i = 0; i < 14; i++) {
        g.fillStyle = i % 3 ? '#5b5650' : '#3d3a35';
        const a = rnd() * 6.3, d = rnd() * r * 0.8;
        g.fillRect(x + Math.cos(a) * d - s * 0.12, y + Math.sin(a) * d - s * 0.1, s * (0.15 + rnd() * 0.2), s * (0.12 + rnd() * 0.15));
      }
      // Smoke wisps.
      for (let i = 0; i < 3; i++) {
        const p = ((t || 0) * 0.4 + i / 3) % 1;
        g.fillStyle = `rgba(60,60,60,${0.35 * (1 - p)})`;
        g.beginPath(); g.arc(x + Math.sin(i * 2 + p * 3) * s * 0.3, y - p * s * 1.6, s * (0.2 + p * 0.4), 0, 7); g.fill();
      }
      return;
    }
    shadow(g, x, y, r, r * 0.8);
    // Sandbag ring.
    const bags = kind === 'hq' ? 20 : 14;
    for (let i = 0; i < bags; i++) {
      const a = (i / bags) * Math.PI * 2;
      g.save(); g.translate(x + Math.cos(a) * r * 0.85, y + Math.sin(a) * r * 0.85); g.rotate(a + Math.PI / 2);
      g.fillStyle = i % 2 ? '#b39a68' : '#a38b5c';
      g.beginPath(); g.ellipse(0, 0, r * 0.2, r * 0.12, 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 1; g.stroke();
      g.restore();
    }
    if (kind === 'bunker') {
      g.fillStyle = '#8d8d86'; rrect(g, x - r * 0.55, y - r * 0.55, r * 1.1, r * 1.1, r * 0.2); g.fill();
      g.fillStyle = '#a3a39b'; rrect(g, x - r * 0.42, y - r * 0.42, r * 0.84, r * 0.84, r * 0.15); g.fill();
      g.save(); g.translate(x, y); g.rotate(aim);
      g.fillStyle = '#1d1d1d'; g.fillRect(0, -s * 0.07, r * 0.9, s * 0.14);
      g.restore();
      g.fillStyle = team; g.beginPath(); g.arc(x, y, r * 0.16, 0, 7); g.fill();
    } else {
      g.fillStyle = '#7d7a70'; rrect(g, x - r * 0.62, y - r * 0.62, r * 1.24, r * 1.24, r * 0.12); g.fill();
      g.fillStyle = '#95928a'; rrect(g, x - r * 0.5, y - r * 0.5, r * 1.0, r * 1.0, r * 0.1); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.2)'; g.lineWidth = 1;
      for (let k = 1; k < 4; k++) { g.beginPath(); g.moveTo(x - r * 0.5, y - r * 0.5 + k * r * 0.25); g.lineTo(x + r * 0.5, y - r * 0.5 + k * r * 0.25); g.stroke(); }
      // Cannon
      g.save(); g.translate(x, y); g.rotate(aim);
      g.fillStyle = '#2a2a2a'; g.beginPath(); g.arc(0, 0, r * 0.25, 0, 7); g.fill();
      g.fillRect(0, -s * 0.1, r * 0.95, s * 0.2);
      g.restore();
      // Radar dish
      const ra = (t || 0) * 1.5;
      g.save(); g.translate(x - r * 0.3, y - r * 0.3); g.rotate(ra);
      g.fillStyle = '#c8c8c0'; g.beginPath(); g.ellipse(0, 0, r * 0.16, r * 0.07, 0, 0, 7); g.fill();
      g.restore();
      // Flag
      const fx = x + r * 0.35, fy = y - r * 0.35;
      g.strokeStyle = '#ddd'; g.lineWidth = Math.max(1.5, s * 0.05);
      g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx, fy - r * 0.9); g.stroke();
      g.fillStyle = team; g.beginPath(); g.moveTo(fx, fy - r * 0.9);
      const wave = Math.sin((t || 0) * 5) * r * 0.06;
      g.quadraticCurveTo(fx + r * 0.25, fy - r * 0.9 + wave, fx + r * 0.5, fy - r * 0.8);
      g.quadraticCurveTo(fx + r * 0.25, fy - r * 0.62 - wave, fx, fy - r * 0.58); g.fill();
    }
  }

  function hpBar(g, x, y, w, frac, team, big, label) {
    x = Math.round(x); y = Math.round(y); w = Math.round(w);
    const h = Math.round(big ? Math.max(9, ts * 0.42) : Math.max(3, ts * 0.13));
    g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2);
    g.fillStyle = frac > 0.5 ? team : frac > 0.25 ? '#e0a030' : '#e04030';
    g.fillRect(x - w / 2, y, w * Math.max(0, frac), h);
    if (label) {
      g.fillStyle = '#fff'; g.font = `700 ${Math.round(h * 0.85)}px Inter, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(label, x, y + h / 2 + 0.5);
    }
  }

  // Shop/bench icons rendered once.
  const iconCache = {};
  function icon(type) {
    if (iconCache[type]) return iconCache[type];
    const c = document.createElement('canvas'); c.width = c.height = 200;
    const g = c.getContext('2d');
    g.scale(2, 2);
    const s = UNITS[type].kind === 'inf' ? 84 : type === 'heli' ? 47 : 54;
    drawUnit(g, type, 50, 52, s, -Math.PI / 2 + (UNITS[type].kind === 'inf' ? 0.35 : 0), COL_ME, BODY_ME, 0.3);
    return (iconCache[type] = c.toDataURL());
  }

  // ---------- Battle playback ----------
  function startBattle(init, res) {
    const sim = new G.Battle(init);
    battle = { sim, init, res, acc: 0, ft: 0, fx: [], decals: [], done: false, doneAt: 0, shake: 0, sentViewed: false };
    buyType = null; selId = null; drag = null;
    closeOverlay();
    showBanner('BATTLE!', 1100);
    Snd.play('horn');
    updateHUD();
  }

  function entPos(e, alpha) { return { x: e.px + (e.x - e.px) * alpha, y: e.py + (e.y - e.py) * alpha }; }

  function handleEvents(evs) {
    const b = battle, sim = b.sim, now = b.ft;
    for (const ev of evs) {
      if (ev.t === 'shot') {
        const a = sim.byId.get(ev.a), t = sim.byId.get(ev.b);
        if (!a || !t) continue;
        const ax = a.x + (a.fx || 0) * a.size * 0.9, ay = a.y + (a.fy || 0) * a.size * 0.9;
        const tx = t.x, ty = t.y;
        const splash = a.struct ? 0 : (UNITS[a.type].splash || 0);
        switch (ev.k) {
          case 'bullet': case 'buck': case 'flak':
            b.fx.push({ k: 'line', x1: ax, y1: ay, x2: tx + jit(0.2), y2: ty + jit(0.2), t0: now, life: 0.07, c: '#ffe28a', w: 0.05 });
            if (ev.k === 'buck') for (let i = 0; i < 2; i++) b.fx.push({ k: 'line', x1: ax, y1: ay, x2: tx + jit(0.5), y2: ty + jit(0.5), t0: now, life: 0.07, c: '#ffe28a', w: 0.04 });
            if (ev.k === 'flak') b.fx.push({ k: 'puff', x: tx + jit(0.3), y: ty + jit(0.3), t0: now, life: 0.4, r: 0.35, c: '90,90,90' });
            b.fx.push({ k: 'flash', x: ax, y: ay, t0: now, life: 0.05, r: 0.18 });
            Snd.play('gun');
            break;
          case 'snipe':
            b.fx.push({ k: 'line', x1: ax, y1: ay, x2: tx, y2: ty, t0: now, life: 0.3, c: '#ffffff', w: 0.06 });
            b.fx.push({ k: 'flash', x: ax, y: ay, t0: now, life: 0.08, r: 0.3 });
            Snd.play('snipe');
            break;
          case 'cannon': case 'shell':
            b.fx.push({ k: 'line', x1: ax, y1: ay, x2: tx, y2: ty, t0: now, life: 0.1, c: '#ffcf6a', w: 0.12 });
            b.fx.push({ k: 'flash', x: ax, y: ay, t0: now, life: 0.1, r: 0.45 });
            boom(tx, ty, Math.max(0.6, splash), now + 0.04, false);
            break;
          case 'rocket':
            b.fx.push({ k: 'proj', x1: ax, y1: ay, x2: tx, y2: ty, t0: now, life: 0.3, arc: 0, c: '#d8d0b0', trail: true, end: [0.7, false] });
            Snd.play('rocket');
            break;
          case 'grenade':
            b.fx.push({ k: 'proj', x1: ax, y1: ay, x2: tx, y2: ty, t0: now, life: 0.4, arc: 1.2, c: '#3a4a20', end: [splash, false] });
            break;
          case 'art':
            b.fx.push({ k: 'flash', x: ax, y: ay, t0: now, life: 0.12, r: 0.6 });
            b.fx.push({ k: 'proj', x1: ax, y1: ay, x2: tx, y2: ty, t0: now, life: 0.75, arc: 3, c: '#222', trail: true, end: [splash, true] });
            Snd.play('boom');
            break;
          case 'flame':
            for (let i = 0; i < 6; i++) b.fx.push({ k: 'fire', x1: ax, y1: ay, x2: tx + jit(0.6), y2: ty + jit(0.6), t0: now + i * 0.03, life: 0.35 });
            Snd.play('flame');
            break;
          case 'tnt':
            boom(tx, ty, 0.9, now + 0.05, true);
            break;
        }
      } else if (ev.t === 'heal') {
        const t = sim.byId.get(ev.b);
        if (t) b.fx.push({ k: 'plus', x: t.x + jit(0.2), y: t.y, t0: now, life: 0.7 });
        Snd.play('heal');
      } else if (ev.t === 'die') {
        const e = sim.byId.get(ev.id);
        if (!e) continue;
        if (e.struct) { boom(e.x, e.y, 2.2, now, true); b.shake = 1; }
        else if (UNITS[e.type].kind !== 'inf') {
          boom(e.x, e.y, 1.1, now, true);
          if (!e.air) b.decals.push({ k: 'wreck', x: e.x, y: e.y, fx: e.fx, fy: e.fy, type: e.type, t0: now });
        } else {
          b.decals.push({ k: 'fallen', x: e.x, y: e.y, t0: now, side: e.side });
          b.fx.push({ k: 'puff', x: e.x, y: e.y, t0: now, life: 0.5, r: 0.4, c: '140,120,90' });
        }
      }
    }
  }
  function jit(r) { return (Math.random() - 0.5) * r * 2; }
  function boom(x, y, r, t0, big) {
    const b = battle;
    b.fx.push({ k: 'boom', x, y, r, t0, life: 0.7 });
    for (let i = 0; i < (big ? 10 : 5); i++) {
      const a = Math.random() * 6.3, sp = (0.5 + Math.random()) * r * 2;
      b.fx.push({ k: 'debris', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t0, life: 0.5 + Math.random() * 0.3 });
    }
    b.decals.push({ k: 'crater', x, y, r: r * 0.7, t0 });
    if (big || r >= 1.5) { b.shake = Math.max(b.shake, big ? 0.6 : 0.35); Snd.play('big'); } else Snd.play('boom');
  }

  function stepBattle(dt) {
    const b = battle;
    if (!b) return 1;
    const adv = Math.min(dt, 0.25) * speed;
    b.ft += adv;
    if (!b.sim.over) {
      b.acc += adv;
      while (b.acc >= DT && !b.sim.over) {
        b.acc -= DT;
        handleEvents(b.sim.step());
      }
      if (b.sim.over) { b.done = true; b.doneAt = b.ft; b.acc = DT; }
    }
    // Pending projectile impacts.
    for (const f of b.fx) {
      if (f.k === 'proj' && f.end && b.ft >= f.t0 + f.life) { const [r, big] = f.end; f.end = null; boom(f.x2, f.y2, r || 0.6, b.ft, big); }
    }
    b.fx = b.fx.filter((f) => b.ft < f.t0 + f.life + 0.05);
    b.shake *= Math.pow(0.02, adv);
    if (b.done && !b.sentViewed && b.ft - b.doneAt > 1.6) {
      b.sentViewed = true;
      const mine = b.res.survivors.filter((id) => b.sim.byId.get(id).side === S.you).length;
      showBanner('CEASEFIRE', 1400);
      send({ type: 'viewed' });
      $('phaseLbl').textContent = mine ? `${mine} survived` : 'Waiting…';
    }
    return b.sim.over ? 1 : b.acc / DT;
  }

  // ---------- Frame ----------
  let lastT = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = (now - lastT) / 1000; lastT = now;
    if ($('game').classList.contains('hidden')) return;
    const alpha = stepBattle(dt);
    draw(alpha, now / 1000);
    updateTimer();
  }

  function draw(alpha, wall) {
    if (!bgCanvas) buildBackground();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    const sh = battle ? battle.shake * ts * 0.35 : 0;
    if (sh > 0.5) ctx.translate(Math.round(jit(sh)), Math.round(jit(sh)));
    ctx.drawImage(bgCanvas, 0, 0);
    if (!S) return;
    const t = battle ? battle.ft : wall;
    const me = S.you;

    // Decals
    if (battle) for (const d of battle.decals) {
      const x = sx(d.x), y = sy(d.y), age = battle.ft - d.t0;
      if (age < 0) continue;
      if (d.k === 'crater') {
        ctx.fillStyle = 'rgba(55,40,25,.45)'; ctx.beginPath(); ctx.ellipse(x, y, d.r * ts, d.r * ts * 0.8, 0, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(30,22,14,.4)'; ctx.beginPath(); ctx.ellipse(x, y, d.r * ts * 0.5, d.r * ts * 0.4, 0, 0, 7); ctx.fill();
      } else if (d.k === 'fallen') {
        const a = Math.max(0, 1 - age / 5);
        if (a <= 0) continue;
        ctx.globalAlpha = a * 0.8;
        ctx.strokeStyle = d.side === me ? COL_ME : COL_FOE; ctx.lineWidth = Math.max(2, ts * 0.08);
        const r = ts * 0.15;
        ctx.beginPath(); ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r); ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (d.k === 'wreck') {
        ctx.save(); ctx.globalAlpha = 0.85;
        drawUnit(ctx, d.type, x, y, ts, screenAngle(d.fx, d.fy), '#222', '#2b2b26', 0);
        ctx.restore();
        const p = (battle.ft * 0.5) % 1;
        ctx.fillStyle = `rgba(50,50,50,${0.4 * (1 - p)})`;
        ctx.beginPath(); ctx.arc(x, y - p * ts * 1.2, ts * (0.15 + p * 0.3), 0, 7); ctx.fill();
      }
    }

    // Deployment zones (prep).
    const prep = S.phase === 'prep' && !battle;
    if (prep) {
      const y0 = me === 0 ? 18 : 0.5, y1 = me === 0 ? H - 0.5 : 14;
      const active = buyType || selId || drag;
      ctx.fillStyle = active ? 'rgba(255,255,255,.12)' : 'rgba(255,255,255,.05)';
      const ya = Math.min(sy(y0), sy(y1)), yb = Math.max(sy(y0), sy(y1));
      ctx.fillRect(sx(0.5) < sx(W - 0.5) ? sx(0.5) : sx(W - 0.5), ya, (W - 1) * ts, yb - ya);
      ctx.setLineDash([ts * 0.3, ts * 0.2]); ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = Math.max(1, ts * 0.06);
      ctx.beginPath(); const ly = sy(me === 0 ? 18 : 14); ctx.moveTo(ox, ly); ctx.lineTo(ox + W * ts, ly); ctx.stroke(); ctx.setLineDash([]);
      // Enemy half under fog of war.
      const fy0 = sy(me === 0 ? 0 : RIVER_BOT + 0.6), fy1 = sy(me === 0 ? RIVER_TOP - 0.6 : H);
      ctx.fillStyle = 'rgba(10,14,8,.38)'; ctx.fillRect(ox, Math.min(fy0, fy1), W * ts, Math.abs(fy1 - fy0));
      ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = `${Math.round(ts * 0.7)}px 'Black Ops One', Impact, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(S.opp.ready ? 'ENEMY READY' : 'ENEMY DEPLOYING…', ox + W * ts / 2, oy + 8 * ts);
    }

    // Gather renderables.
    const list = [];
    if (battle) {
      for (const e of battle.sim.ents) {
        if (e.struct) { list.push({ struct: true, e, x: e.x, y: e.y }); continue; }
        if (e.hp <= 0) continue;
        const p = entPos(e, alpha);
        list.push({ e, x: p.x, y: p.y });
      }
    } else {
      for (const side of [0, 1]) {
        const structs = side === me ? S.me.structs : S.opp.structs;
        for (const st of G.structLayout(side)) list.push({ struct: true, e: { side, kind: st.kind, hp: structs[st.key], maxHp: st.maxHp, x: st.x, y: st.y, size: st.size }, x: st.x, y: st.y });
      }
      for (const u of S.me.army) {
        if (u.x === null) continue;
        if (drag && drag.id === u.id && drag.moved) continue;
        list.push({ e: { id: u.id, type: u.type, side: me, fx: 0, fy: me === 0 ? -1 : 1, hp: 1, maxHp: 1, lvl: S.me.levels[u.type], size: UNITS[u.type].size || 0.38, air: !!UNITS[u.type].air }, x: u.x, y: u.y });
      }
    }
    list.sort((a, b) => (a.e.air ? 1 : 0) - (b.e.air ? 1 : 0) || sy(a.y) - sy(b.y));

    const ground = list.filter((r) => !r.e.air), air = list.filter((r) => r.e.air);
    for (const r of ground) drawEnt(r, t, prep);
    if (battle) drawFx(false);
    for (const r of air) drawEnt(r, t, prep);
    if (battle) drawFx(true);
    for (const r of list) drawBars(r);

    // Selection, range rings, placement ghost.
    if (prep) {
      const sel = selId && S.me.army.find((u) => u.id === selId);
      if (sel && sel.x !== null && !(drag && drag.moved)) ring(sel.x, sel.y, UNITS[sel.type].range, '#fff');
      const ghostType = drag && drag.moved ? S.me.army.find((u) => u.id === drag.id)?.type : (buyType || (sel && sel.type));
      const gp = drag && drag.moved ? drag : hover;
      if (ghostType && gp) {
        const ok = G.inDeployZone(me, gp.x, gp.y);
        ctx.globalAlpha = 0.65;
        drawUnit(ctx, ghostType, sx(gp.x), sy(gp.y), ts, -Math.PI / 2, ok ? COL_ME : '#888', BODY_ME, t);
        ctx.globalAlpha = 1;
        ring(gp.x, gp.y, UNITS[ghostType].range, ok ? '#fff' : '#f55');
        if (!ok) { ctx.strokeStyle = '#f55'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx(gp.x), sy(gp.y), ts * 0.45, 0, 7); ctx.stroke(); }
      }
    }
  }

  function ring(x, y, r, c) {
    ctx.strokeStyle = c; ctx.globalAlpha = 0.45; ctx.lineWidth = Math.max(1, ts * 0.05); ctx.setLineDash([ts * 0.2, ts * 0.15]);
    ctx.beginPath(); ctx.arc(sx(x), sy(y), r * ts, 0, 7); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  }

  function screenAngle(fx, fy) { return Math.atan2(flip ? -fy : fy, flip ? -fx : fx); }

  function drawEnt(r, t, prep) {
    const e = r.e, x = sx(r.x), y = sy(r.y);
    const mine = e.side === S.you;
    const team = mine ? COL_ME : COL_FOE;
    if (r.struct) {
      let aim = mine ? -Math.PI / 2 : Math.PI / 2;
      if (e.target && e.target.hp > 0) aim = Math.atan2(sy(e.target.y) - y, sx(e.target.x) - x);
      drawStruct(ctx, e.kind, x, y, ts, e.hp, e.maxHp, team, aim, t);
      return;
    }
    const bob = e.moving && UNITS[e.type].kind === 'inf' ? Math.sin(t * 14 + e.id) * ts * 0.03 : 0;
    const hy = e.air ? -ts * 0.5 + Math.sin(t * 2 + e.id) * ts * 0.06 : 0;
    drawUnit(ctx, e.type, x, y + bob + hy, ts, screenAngle(e.fx, e.fy), team, mine ? BODY_ME : BODY_FOE, e.moving || e.air ? t : 0);
    if (prep && e.id === selId) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, ts * 0.5, 0, 7); ctx.stroke(); }
  }

  function drawBars(r) {
    const e = r.e, x = sx(r.x), y = sy(r.y);
    const team = e.side === S.you ? COL_ME : COL_FOE;
    if (r.struct) {
      if (e.hp <= 0) return;
      const rr = e.size * ts;
      hpBar(ctx, x, y - rr - ts * 0.5, rr * 1.9, e.hp / e.maxHp, team, true, String(Math.ceil(e.hp)));
      return;
    }
    const lvl = e.lvl || 1;
    const hy = e.air ? -ts * 0.5 : 0;
    if (battle && e.hp < e.maxHp) hpBar(ctx, x, y - e.size * ts - ts * 0.3 + hy, ts * 0.8, e.hp / e.maxHp, team, false);
    if (lvl > 1) {
      ctx.fillStyle = '#f5c542'; ctx.font = `800 ${Math.round(ts * 0.32)}px Inter, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('★'.repeat(lvl - 1), x, y + e.size * ts + ts * 0.25 + hy);
    }
  }

  function drawFx(airLayer) {
    const b = battle, now = b.ft;
    for (const f of b.fx) {
      const age = now - f.t0;
      if (age < 0) continue;
      const p = Math.min(1, age / f.life);
      if (airLayer !== (f.k === 'line' || f.k === 'flash' || f.k === 'proj' || f.k === 'plus')) continue;
      switch (f.k) {
        case 'line':
          ctx.strokeStyle = f.c; ctx.globalAlpha = 1 - p; ctx.lineWidth = Math.max(1, f.w * ts);
          ctx.beginPath(); ctx.moveTo(sx(f.x1), sy(f.y1)); ctx.lineTo(sx(f.x2), sy(f.y2)); ctx.stroke(); ctx.globalAlpha = 1;
          break;
        case 'flash':
          ctx.fillStyle = `rgba(255,230,140,${1 - p})`; ctx.beginPath(); ctx.arc(sx(f.x), sy(f.y), f.r * ts * (1 - p * 0.5), 0, 7); ctx.fill();
          break;
        case 'proj': {
          const x = f.x1 + (f.x2 - f.x1) * p, y = f.y1 + (f.y2 - f.y1) * p, lift = Math.sin(p * Math.PI) * f.arc;
          if (f.trail) {
            for (let k = 1; k <= 4; k++) {
              const q = Math.max(0, p - k * 0.06), tx = f.x1 + (f.x2 - f.x1) * q, ty = f.y1 + (f.y2 - f.y1) * q, tl = Math.sin(q * Math.PI) * f.arc;
              ctx.fillStyle = `rgba(200,200,200,${0.35 - k * 0.07})`; ctx.beginPath(); ctx.arc(sx(tx), sy(ty) - tl * ts, ts * (0.08 + k * 0.03), 0, 7); ctx.fill();
            }
          }
          ctx.fillStyle = f.c; ctx.beginPath(); ctx.arc(sx(x), sy(y) - lift * ts, ts * (0.1 + lift * 0.03), 0, 7); ctx.fill();
          break;
        }
        case 'fire': {
          const x = f.x1 + (f.x2 - f.x1) * p, y = f.y1 + (f.y2 - f.y1) * p;
          ctx.fillStyle = `rgba(255,${Math.round(200 - p * 150)},40,${0.85 * (1 - p)})`;
          ctx.beginPath(); ctx.arc(sx(x), sy(y), ts * (0.12 + p * 0.3), 0, 7); ctx.fill();
          break;
        }
        case 'boom': {
          const r = f.r * ts;
          if (p < 0.35) {
            const q = p / 0.35;
            ctx.fillStyle = `rgba(255,240,180,${1 - q})`; ctx.beginPath(); ctx.arc(sx(f.x), sy(f.y), r * (0.4 + q * 0.8), 0, 7); ctx.fill();
            ctx.fillStyle = `rgba(255,140,30,${0.9 - q * 0.5})`; ctx.beginPath(); ctx.arc(sx(f.x), sy(f.y), r * (0.3 + q * 0.6), 0, 7); ctx.fill();
          }
          ctx.fillStyle = `rgba(70,65,60,${0.55 * (1 - p)})`;
          for (let k = 0; k < 4; k++) { const a = k * 1.6 + f.x; ctx.beginPath(); ctx.arc(sx(f.x) + Math.cos(a) * r * 0.5 * p, sy(f.y) + Math.sin(a) * r * 0.5 * p - p * ts * 0.4, r * (0.3 + p * 0.5), 0, 7); ctx.fill(); }
          break;
        }
        case 'debris':
          ctx.fillStyle = `rgba(60,45,30,${1 - p})`;
          ctx.fillRect(sx(f.x + f.vx * age) - 1.5, sy(f.y + f.vy * age) - 1.5, Math.max(2, ts * 0.09), Math.max(2, ts * 0.09));
          break;
        case 'puff':
          ctx.fillStyle = `rgba(${f.c},${0.5 * (1 - p)})`; ctx.beginPath(); ctx.arc(sx(f.x), sy(f.y), f.r * ts * (0.5 + p), 0, 7); ctx.fill();
          break;
        case 'plus': {
          const x = sx(f.x), y = sy(f.y) - p * ts * 0.8, s = ts * 0.14;
          ctx.fillStyle = `rgba(90,230,120,${1 - p})`; ctx.fillRect(x - s, y - s * 0.35, s * 2, s * 0.7); ctx.fillRect(x - s * 0.35, y - s, s * 0.7, s * 2);
          break;
        }
      }
    }
  }

  // ---------- Input on the field ----------
  function evPos(e) {
    const r = cv.getBoundingClientRect();
    return toWorld((e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr);
  }
  function unitAt(p) {
    let best = null, bd = 0.6;
    for (const u of S.me.army) {
      if (u.x === null) continue;
      const d = Math.hypot(u.x - p.x, u.y - p.y);
      if (d < bd) { bd = d; best = u; }
    }
    return best;
  }
  function canEdit() { return S && S.phase === 'prep' && !battle; }

  cv.addEventListener('pointerdown', (e) => {
    Snd.init();
    if (!canEdit()) return;
    const p = evPos(e);
    hover = p;
    if (e.button === 2) return;
    const u = unitAt(p);
    if (u) {
      drag = { id: u.id, x: p.x, y: p.y, sx: p.x, sy: p.y, moved: false };
      selId = u.id; buyType = null;
      cv.setPointerCapture(e.pointerId);
      renderPanel();
      return;
    }
    if (!G.inDeployZone(S.you, p.x, p.y)) { if (buyType || selId) toast('Deploy on your side of the river'); return; }
    if (buyType) {
      const d = UNITS[buyType];
      if (S.me.coins < d.cost) { toast('Not enough coins'); return; }
      if (S.me.army.length >= G.MAX_UNITS) { toast('Army is full'); return; }
      send({ type: 'buy', unit: buyType, x: round2(p.x), y: round2(p.y) });
      Snd.play('buy');
      return;
    }
    if (selId) {
      placeLocal(selId, p.x, p.y);
      const next = S.me.army.find((v) => v.x === null && v.id !== selId);
      selId = next ? next.id : null;
      renderPanel();
    }
  });
  cv.addEventListener('pointermove', (e) => {
    if (!S) return;
    const p = evPos(e);
    hover = p;
    if (drag) {
      drag.x = p.x; drag.y = p.y;
      if (Math.hypot(p.x - drag.sx, p.y - drag.sy) > 0.25) drag.moved = true;
    }
  });
  cv.addEventListener('pointerleave', () => { if (!drag) hover = null; });
  cv.addEventListener('pointerup', (e) => {
    if (!drag) return;
    const d = drag; drag = null;
    if (!d.moved || !canEdit()) return;
    if (G.inDeployZone(S.you, d.x, d.y)) placeLocal(d.id, d.x, d.y);
    else { unplaceLocal(d.id); }
  });
  cv.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (!canEdit()) return;
    const u = unitAt(evPos(e));
    if (u) unplaceLocal(u.id);
    else { buyType = null; selId = null; renderPanel(); }
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { buyType = null; selId = null; renderPanel(); }
    if ((e.key === 'Delete' || e.key === 'Backspace') && selId && canEdit() && document.activeElement.tagName !== 'INPUT') unplaceLocal(selId);
  });

  function round2(v) { return Math.round(v * 100) / 100; }
  function placeLocal(id, x, y) {
    const u = S.me.army.find((v) => v.id === id);
    if (u) { u.x = round2(x); u.y = round2(y); }
    send({ type: 'place', id, x: round2(x), y: round2(y) });
    Snd.play('click');
  }
  function unplaceLocal(id) {
    const u = S.me.army.find((v) => v.id === id);
    if (u) { u.x = null; u.y = null; }
    send({ type: 'unplace', id });
    renderPanel();
  }

  // ---------- Panel ----------
  function statLine(type) {
    const d = UNITS[type], m = G.LEVEL_MULT[S.me.levels[type]];
    const hp = Math.round(d.hp * m);
    if (d.support) return `❤ ${hp} · ✚ ${Math.round(d.heal * m / d.rate)}/s · ◎ ${d.range}`;
    const dps = Math.round((d.dmg * m) / d.rate);
    const tags = [];
    if (d.air) tags.push('air');
    if (d.armored) tags.push('armored');
    if (d.hitAir && !d.air) tags.push('anti-air');
    if (d.splash) tags.push('splash');
    return `❤ ${hp} · ⚔ ${dps}/s · ◎ ${d.range}${tags.length ? ' · ' + tags.join(', ') : ''}`;
  }

  function renderPanel() {
    if (!S) return;
    const me = S.me;
    $('coins').textContent = '💰 ' + me.coins;
    $('techLbl').textContent = 'TECH ' + ROMAN[me.tech];
    const ready = $('readyBtn');
    const editing = canEdit();
    ready.disabled = !editing;
    ready.classList.toggle('on', me.ready);
    ready.textContent = !editing ? (S.phase === 'over' ? 'GAME OVER' : 'BATTLE IN PROGRESS') : me.ready ? 'READY ✓  (tap to cancel)' : 'READY FOR BATTLE';
    $('panelBody').classList.toggle('locked', !editing);
    $('oppLine').textContent = `${S.opp.name}: ${S.opp.armySize} troops · Tech ${ROMAN[S.opp.tech]}${S.phase === 'prep' ? (S.opp.ready ? ' · READY' : ' · deploying') : ''}`;

    const unplaced = me.army.filter((u) => u.x === null).length;
    $('armyLbl').textContent = `Your army ${me.army.length}/${G.MAX_UNITS}`;
    $('hint').innerHTML = buyType
      ? `Tap your zone to deploy a <b>${UNITS[buyType].name}</b> (${UNITS[buyType].cost} 💰). Esc or right-click to stop.`
      : selId ? `Tap your zone to place the selected troop.`
      : unplaced ? `<b style="color:var(--gold)">${unplaced} troop${unplaced > 1 ? 's' : ''} in reserve</b> — select one and tap the field, or use Auto-deploy. Troops in reserve don't fight.`
      : me.army.length ? 'Drag troops to reposition them. Pick a troop in the shop to reinforce.' : 'Pick a troop in the shop below, then tap your half of the field.';

    // Bench
    const bench = $('bench');
    bench.innerHTML = '';
    if (!me.army.length) bench.innerHTML = '<div class="emptyBench">No troops yet</div>';
    for (const u of me.army) {
      const c = document.createElement('div');
      c.className = 'chip' + (u.x === null ? ' unplaced' : '') + (u.id === selId ? ' sel' : '');
      c.title = UNITS[u.type].name + (u.x === null ? ' (reserve)' : '');
      c.innerHTML = `<img src="${icon(u.type)}" alt=""><div class="lv">${'★'.repeat(me.levels[u.type] - 1)}</div><button class="sell" title="Sell for ${G.sellValue(u.type)}">✕</button>`;
      c.onclick = (ev) => {
        if (ev.target.classList.contains('sell')) {
          send({ type: 'sell', id: u.id });
          if (selId === u.id) selId = null;
          return;
        }
        buyType = null;
        selId = selId === u.id ? null : u.id;
        Snd.play('click');
        renderPanel();
      };
      bench.appendChild(c);
    }

    // Tech
    const tb = $('techBox');
    if (me.tech < 3) {
      const next = me.tech + 1, cost = G.TECH_COST[next];
      const names = UNIT_ORDER.filter((t) => UNITS[t].tier === next).map((t) => UNITS[t].name).join(', ');
      tb.innerHTML = `<div class="tech"><div><b>Tech ${ROMAN[next]}</b><small>Unlocks ${names}</small></div><button class="gold" ${me.coins < cost ? 'disabled' : ''}>${cost} 💰</button></div>`;
      tb.querySelector('button').onclick = () => { send({ type: 'tech' }); Snd.play('buy'); };
    } else tb.innerHTML = '';

    // Shop
    const shop = $('shop');
    shop.innerHTML = '';
    let tier = 0;
    for (const type of UNIT_ORDER) {
      const d = UNITS[type];
      if (d.tier !== tier) {
        tier = d.tier;
        const h = document.createElement('div'); h.className = 'tierHdr';
        h.textContent = `Tech ${ROMAN[tier]}` + (tier > me.tech ? ' — locked' : '');
        shop.appendChild(h);
      }
      const locked = d.tier > me.tech;
      const lvl = me.levels[type];
      const upCost = lvl < 3 ? G.upgradeCost(type, lvl) : 0;
      const card = document.createElement('div');
      card.className = 'ucard' + (locked ? ' locked' : '') + (buyType === type ? ' sel' : '');
      card.innerHTML = `<img src="${icon(type)}" alt="">
        <div><div class="nm">${d.name}<span class="stars">${'★'.repeat(lvl - 1)}</span></div><div class="st">${statLine(type)}</div><div class="ds">${d.desc}</div></div>
        <div class="btns">
          <button class="${buyType === type ? 'gold' : 'primary'} buy" ${locked || me.coins < d.cost ? 'disabled' : ''}>${d.cost} 💰</button>
          ${lvl < 3 ? `<button class="up" title="Train: +${Math.round((G.LEVEL_MULT[lvl + 1] / G.LEVEL_MULT[lvl] - 1) * 100)}% HP and damage for every ${d.name}" ${locked || me.coins < upCost ? 'disabled' : ''}>▲ Lv${lvl + 1} ${upCost}</button>` : '<button disabled>MAX</button>'}
        </div>`;
      if (!locked) {
        card.onclick = (ev) => {
          if (ev.target.closest('.up')) { send({ type: 'upgrade', unit: type }); Snd.play('buy'); return; }
          if (me.coins < d.cost && buyType !== type) { toast('Not enough coins'); return; }
          buyType = buyType === type ? null : type;
          selId = null;
          Snd.play('click');
          renderPanel();
        };
      }
      shop.appendChild(card);
    }
  }

  $('readyBtn').onclick = () => {
    Snd.init();
    if (!canEdit()) return;
    const unplaced = S.me.army.filter((u) => u.x === null).length;
    const placed = S.me.army.length - unplaced;
    if (!S.me.ready && !placed && S.me.coins >= 30) { toast('Deploy some troops first!'); return; }
    send({ type: 'ready', value: !S.me.ready });
    buyType = null; selId = null;
  };
  $('autoBtn').onclick = () => {
    if (!canEdit()) return;
    const todo = S.me.army.filter((u) => u.x === null);
    if (!todo.length) { toast('Everyone is already deployed'); return; }
    for (const pl of G.autoPlace(S.you, todo, 'split')) placeLocal(pl.id, pl.x, pl.y);
    selId = null; renderPanel();
  };
  $('clearBtn').onclick = () => {
    if (!canEdit()) return;
    for (const u of S.me.army) if (u.x !== null) { u.x = null; u.y = null; send({ type: 'unplace', id: u.id }); }
    renderPanel();
  };

  // ---------- HUD ----------
  function updateHUD() {
    if (!S) return;
    $('roundLbl').textContent = `ROUND ${S.round}/${S.maxRounds}`;
    $('vsLbl').textContent = `${S.me.name} vs ${S.opp.name}`;
    $('battleCtl').classList.toggle('hidden', !battle);
    $('muteBtn').textContent = Snd.muted ? '🔇' : '🔊';
  }
  function updateTimer() {
    if (!S) return;
    const el = $('timer'), lbl = $('phaseLbl');
    if (battle) {
      const left = Math.max(0, G.MAX_BATTLE - battle.sim.t);
      el.textContent = fmt(left); el.classList.toggle('low', left < 10);
      if (!battle.done) lbl.textContent = 'Battle';
    } else if (S.phase === 'prep') {
      const left = Math.max(0, (deadline - performance.now()) / 1000);
      el.textContent = fmt(left); el.classList.toggle('low', left < 10);
      lbl.textContent = S.me.ready ? 'Waiting for enemy' : 'Deploy';
    } else if (S.phase === 'over') { el.textContent = '—'; lbl.textContent = 'Game over'; }
  }
  function fmt(s) { s = Math.ceil(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }

  let toastT = 0;
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2200);
  }
  let bannerT = 0;
  function showBanner(msg, ms) {
    const b = $('banner'); b.textContent = msg; b.classList.add('show');
    clearTimeout(bannerT); bannerT = setTimeout(() => b.classList.remove('show'), ms);
  }

  function openOverlay(html) { $('ovBox').innerHTML = html; $('overlay').classList.remove('hidden'); }
  function closeOverlay() { $('overlay').classList.add('hidden'); }

  function showSummary(sum) {
    const me = sum.sides[S.you], op = sum.sides[1 - S.you];
    openOverlay(`
      <h1 class="stencil">ROUND ${sum.round} REPORT</h1>
      <table>
        <tr><td></td><td><b style="color:${COL_ME}">You</b></td><td><b style="color:${COL_FOE}">${esc(S.opp.name)}</b></td></tr>
        <tr><td>Enemies killed</td><td>${me.kills}</td><td>${op.kills}</td></tr>
        <tr><td>Building damage</td><td>${me.structDmg}</td><td>${op.structDmg}</td></tr>
        <tr><td>Buildings destroyed</td><td>${me.destroyed}</td><td>${op.destroyed}</td></tr>
        <tr><td>Veterans returning</td><td>${me.survivors}</td><td>${op.survivors}</td></tr>
      </table>
      <div class="note">Pay ${me.base} · Kill bounty ${me.killBonus} · Demolition ${me.demoBonus}</div>
      <div class="earn stencil">+${me.total} 💰</div>
      <button class="primary" id="ovOk" style="width:100%">Back to deployment</button>`);
    $('ovOk').onclick = closeOverlay;
  }

  function showGameOver() {
    const w = S.winner;
    const res = w === -1 ? 'DRAW' : w === S.you ? 'VICTORY' : 'DEFEAT';
    const col = w === -1 ? 'var(--khaki)' : w === S.you ? 'var(--good)' : 'var(--bad)';
    const destroyed = (st) => ['b0', 'b1', 'hq'].filter((k) => st[k] <= 0).length;
    openOverlay(`
      <h1 class="stencil" style="color:${col};font-size:48px">${res}</h1>
      <div class="note">${w === -1 ? 'Neither side could break through.' : w === S.you ? 'The enemy front has collapsed.' : 'Your lines have fallen.'}</div>
      <table>
        <tr><td>Enemy buildings destroyed</td><td>${destroyed(S.opp.structs)}/3</td></tr>
        <tr><td>Your buildings lost</td><td>${destroyed(S.me.structs)}/3</td></tr>
        <tr><td>Rounds fought</td><td>${S.round}</td></tr>
      </table>
      <div class="col">
        <button class="primary" id="againBtn">${mode === 'cpu' ? 'Play again' : 'Back to room'}</button>
        <button class="ghost" id="menuBtn">Main menu</button>
      </div>`);
    Snd.play(w === S.you ? 'win' : 'horn');
    $('againBtn').onclick = () => { if (mode === 'cpu') startCpu(); else { inMatch = false; socket.emit('toLobby'); } };
    $('menuBtn').onclick = quitToMenu;
  }

  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  // ---------- Events from the runner / server ----------
  function onState(v) {
    const prevPhase = S && S.phase;
    const prevIds = S ? new Set(S.me.army.map((u) => u.id)) : new Set();
    S = v;
    flip = S.you === 1;
    deadline = performance.now() + (v.timeLeft || 0);
    if (v.phase === 'prep' && battle && (battle.done || prevPhase === 'battle')) battle = null;
    if (v.phase === 'over') battle = null;
    if (selId && !S.me.army.some((u) => u.id === selId)) selId = null;
    // Just bought into reserve without a spot? Select it.
    const fresh = S.me.army.find((u) => !prevIds.has(u.id));
    if (fresh && fresh.x === null && prevIds.size + 1 === S.me.army.length && !buyType) selId = fresh.id;
    if (v.phase === 'prep' && v.lastRound && v.lastRound.round !== shownSummary && v.round > 1) {
      shownSummary = v.lastRound.round;
      showSummary(v.lastRound);
      showBanner(`ROUND ${v.round}`, 1200);
    }
    if (v.phase === 'over' && prevPhase !== 'over') { shownSummary = v.lastRound ? v.lastRound.round : 0; showGameOver(); }
    updateHUD();
    renderPanel();
  }
  function onBattle({ init, res }) { startBattle(init, res); renderPanel(); }
  function onError(msg) { toast(msg); }

  function dispatch(ev, data) {
    if (ev === 'state') onState(data);
    else if (ev === 'battle') onBattle(data);
    else if (ev === 'notice') onError(data);
  }

  function send(a) {
    if (mode === 'cpu') runner && runner.action(0, a);
    else if (mode === 'online' && socket) socket.emit('act', a);
  }

  // ---------- Screens ----------
  function show(id) {
    for (const s of ['menu', 'lobby', 'game']) $(s).classList.toggle('hidden', s !== id);
    if (id === 'game') { resize(); }
  }

  function resetGame() {
    S = null; battle = null; buyType = null; selId = null; drag = null; shownSummary = 0; speed = 1;
    document.querySelectorAll('#battleCtl [data-s]').forEach((b) => b.classList.toggle('sel', b.dataset.s === '1'));
    closeOverlay();
  }

  function getName() {
    const n = ($('nameIn').value || '').trim().slice(0, 16) || 'Commander';
    try { localStorage.setItem('fl_name', n); } catch (e) {}
    return n;
  }

  const BOT_NAMES = ['Sgt. Bolt', 'Col. Granite', 'Gen. Ironside'];
  function startCpu() {
    if (runner) runner.stop();
    resetGame();
    mode = 'cpu';
    myName = getName();
    runner = new G.MatchRunner([myName, BOT_NAMES[botLevel]], (side, ev, data) => {
      if (side === 0) dispatch(ev, JSON.parse(JSON.stringify(data)));
    }, { bots: [1], botLevel });
    show('game');
    runner.start();
  }

  function quitToMenu() {
    if (runner) { runner.stop(); runner = null; }
    if (mode === 'online' && socket) socket.emit('leave');
    mode = null; inMatch = false;
    resetGame();
    show('menu');
    history.replaceState(null, '', location.pathname);
  }

  $('diff').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    botLevel = +b.dataset.l;
    document.querySelectorAll('#diff button').forEach((x) => x.classList.toggle('sel', x === b));
  });
  $('cpuBtn').onclick = () => { Snd.init(); startCpu(); };
  $('quitBtn').onclick = () => { if (S && S.phase !== 'over' && !confirm('Leave this battle?')) return; quitToMenu(); };
  $('muteBtn').onclick = () => { Snd.muted = !Snd.muted; try { localStorage.setItem('fl_mute', Snd.muted ? '1' : '0'); } catch (e) {} updateHUD(); };
  document.querySelectorAll('#battleCtl [data-s]').forEach((b) => (b.onclick = () => {
    speed = +b.dataset.s;
    document.querySelectorAll('#battleCtl [data-s]').forEach((x) => x.classList.toggle('sel', x === b));
  }));
  $('skipBtn').onclick = () => {
    if (!battle) return;
    while (!battle.sim.over) battle.sim.step();
    battle.fx = []; battle.done = true; battle.doneAt = battle.ft - 1.6;
  };
  $('overlay').addEventListener('click', (e) => { if (e.target.id === 'overlay' && S && S.phase !== 'over') closeOverlay(); });

  // ---------- Online ----------
  let socket = null;
  let lobbyState = null;
  let inMatch = false;
  function setupOnline() {
    if (typeof io !== 'function' || location.protocol === 'file:') {
      $('netNote').textContent = 'Online play needs the server (npm start). CPU battles work offline.';
      $('createBtn').disabled = $('joinBtn').disabled = true;
      return;
    }
    socket = io();
    socket.on('connect', () => {
      $('netNote').textContent = 'Connected. Share the room code with a friend.';
      $('createBtn').disabled = $('joinBtn').disabled = false;
    });
    socket.on('disconnect', () => {
      $('netNote').textContent = 'Disconnected — reconnecting…';
      if (mode === 'online') { toast('Connection lost'); quitToMenu(); }
    });
    socket.on('fail', (msg) => { if (!$('menu').classList.contains('hidden')) $('netNote').textContent = msg; else toast(msg); });
    socket.on('lobby', (l) => {
      lobbyState = l;
      mode = 'online';
      if (!l.playing && !inMatch) { resetGame(); show('lobby'); }
      renderLobby();
      history.replaceState(null, '', '?room=' + l.code);
    });
    socket.on('matchStart', () => { resetGame(); mode = 'online'; inMatch = true; show('game'); });
    socket.on('opponentLeft', () => {
      if (!$('game').classList.contains('hidden')) {
        battle = null;
        openOverlay(`<h1 class="stencil" style="color:var(--good)">ENEMY RETREATED</h1><div class="note">Your opponent left the battle.</div><br><button class="primary" id="olOk" style="width:100%">Back to room</button>`);
        $('olOk').onclick = () => { inMatch = false; resetGame(); show('lobby'); renderLobby(); };
      }
    });
    socket.on('state', (v) => dispatch('state', v));
    socket.on('battle', (v) => dispatch('battle', v));
    socket.on('notice', (v) => dispatch('notice', v));
    $('createBtn').disabled = $('joinBtn').disabled = true;
  }

  function renderLobby() {
    const l = lobbyState; if (!l) return;
    $('lobbyCode').textContent = l.code;
    const host = l.hostId === socket.id;
    const pl = $('plist'); pl.innerHTML = '';
    for (let i = 0; i < 2; i++) {
      const p = l.players[i];
      const d = document.createElement('div');
      d.className = 'pslot' + (p ? '' : ' empty');
      d.innerHTML = p ? `<span><b style="color:${i ? COL_FOE : COL_ME}">●</b> ${esc(p.name)}${p.id === socket.id ? ' (you)' : ''}</span><span class="note">${p.id === l.hostId ? 'HOST' : ''}</span>` : 'Waiting for opponent…';
      pl.appendChild(d);
    }
    $('startBtn').classList.toggle('hidden', !host);
    $('startBtn').disabled = l.players.length < 2;
    $('lobbyNote').textContent = host ? (l.players.length < 2 ? 'Send the code or invite link to a friend.' : 'Both commanders present. Start when ready!') : 'Waiting for the host to start…';
  }

  $('createBtn').onclick = () => { Snd.init(); socket && socket.emit('create', { name: getName() }); };
  $('joinBtn').onclick = () => {
    Snd.init();
    const code = $('codeIn').value.trim().toUpperCase();
    if (code.length < 4) { $('netNote').textContent = 'Enter the 5-letter room code'; return; }
    socket && socket.emit('join', { code, name: getName() });
  };
  $('codeIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('joinBtn').click(); });
  $('startBtn').onclick = () => socket.emit('start');
  $('leaveBtn').onclick = () => { socket.emit('leave'); lobbyState = null; mode = null; show('menu'); history.replaceState(null, '', location.pathname); };
  $('copyBtn').onclick = async () => {
    const url = location.origin + location.pathname + '?room=' + lobbyState.code;
    try { await navigator.clipboard.writeText(url); $('copyBtn').textContent = 'Copied!'; }
    catch (e) { prompt('Invite link:', url); }
    setTimeout(() => ($('copyBtn').textContent = 'Copy invite link'), 1500);
  };

  // ---------- Boot ----------
  try { $('nameIn').value = localStorage.getItem('fl_name') || ''; } catch (e) {}
  setupOnline();
  const qRoom = new URLSearchParams(location.search).get('room');
  if (qRoom) {
    $('codeIn').value = qRoom.toUpperCase();
    if (socket) socket.once('connect', () => { if (($('nameIn').value || '').trim()) $('joinBtn').click(); else $('netNote').textContent = 'Enter your name and press Join.'; });
  }
  resize();
  requestAnimationFrame(frame);
})();
