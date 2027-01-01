// FRONTLINE client: Rocket League–style home screen, armory, parties/matchmaking, and the first-person battle.
import * as THREE from '/vendor/three/three.module.js';
import { meshify, meshifyGun, meshifySoldier, animateSoldier } from './meshy.js';
import { buildWarBackdrop, themeSky, skyEnvironment, tintGround, grassTufts } from './atmosphere.js';

const FL = window.FL;
const { WEAPONS, PHYS } = FL;
const $els = new Map();
const $ = (id) => {
  let e = $els.get(id);
  if (!e || !e.isConnected) { e = document.getElementById(id); if (e) $els.set(id, e); }
  return e;
};
// Per-frame HUD writes: only touch the DOM when the value changed (every write makes the browser redo layout).
const setText = (id, v) => { const e = $(id); v = String(v); if (e._txt !== v) { e._txt = v; e.textContent = v; } };
const setHtml = (id, v) => { const e = $(id); if (e._html !== v) { e._html = v; e.innerHTML = v; } };
const setStyle = (id, k, v) => { const st = $(id).style; v = String(v); if (st[k] !== v) st[k] = v; };
const now = () => performance.now() / 1000;
const lerp = (a, b, t) => a + (b - a) * t;
const TEAM_HEX = ['#2f8cff', '#ff4b3e'];

// ======================= Profile & settings =======================
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
};
const profile = Object.assign({ uid: Math.random().toString(36).slice(2, 12) + Date.now().toString(36), name: 'Soldier' + ((Math.random() * 900 + 100) | 0), coins: 500, xp: 0, owned: ['carbine'], primary: 'carbine', mapPref: 'any' }, store.get('fl3_profile', {}));
const touchDevice = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
// Phones and tablets start with lighter graphics so everything (tanks and planes included) renders smoothly.
const settings = Object.assign({ sens: 1, scopeToggle: true, fov: 80, vol: 0.7, shadows: !touchDevice, sharp: !touchDevice }, store.get('fl3_settings', {}));
// Sharp: up to 1.5× on Retina screens (never supersampled). perf.scale lowers it while frames run slow.
const perf = { scale: 1, cap: 1, acc: 0, n: 0, calm: 0 };
const pixelRatio = () => (settings.sharp ? Math.min(devicePixelRatio, 1.5) : Math.min(devicePixelRatio, 1)) * perf.scale;
const saveProfile = () => { store.set('fl3_profile', profile); syncProfile(); renderTopbar(); };
const saveSettings = () => store.set('fl3_settings', settings);
// Touch controls vs mouse + keyboard. Starts from the device type, then follows whatever input the player actually uses
// (a Bluetooth mouse on an iPad, a touchscreen laptop...): see the input-mode section below.
let isTouch = touchDevice;
// Rebindable controls (Settings → Controls). Values are KeyboardEvent.code strings.
const DEFAULT_KEYS = { forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', crouch: 'KeyC', sprint: 'ShiftLeft', reload: 'KeyR',
  primary: 'Digit1', secondary: 'Digit2', swap: 'KeyQ', interact: 'KeyE', grenade: 'KeyF', zoom: 'KeyZ', scoreboard: 'Tab', orders: 'KeyG', recruit: 'KeyB' };
const KEY_LABELS = { forward: 'Move forward / speed up', back: 'Move back / slow down', left: 'Move left / turn left', right: 'Move right / turn right', jump: 'Jump / drop bomb',
  crouch: 'Duck', sprint: 'Sprint', reload: 'Reload', primary: 'Primary weapon', secondary: 'Secondary weapon', swap: 'Quick swap', interact: 'Enter / exit vehicle',
  grenade: 'Throw grenade', zoom: 'Zoom', scoreboard: 'Scoreboard', orders: 'Give orders (1v1)', recruit: 'Recruit menu (1v1)' };
settings.keys = Object.assign({}, DEFAULT_KEYS, settings.keys || {});
const keyIs = (code, action) => code === settings.keys[action] || (action === 'sprint' && settings.keys.sprint === 'ShiftLeft' && code === 'ShiftRight');
const down = (action) => input.keys.has(settings.keys[action]) || (action === 'sprint' && settings.keys.sprint === 'ShiftLeft' && input.keys.has('ShiftRight'));
const keyName = (code) => ({ ShiftLeft: 'Shift', ShiftRight: 'R-Shift', ControlLeft: 'Ctrl', ControlRight: 'R-Ctrl', AltLeft: 'Alt', AltRight: 'R-Alt', Space: 'Space', Tab: 'Tab', CapsLock: 'Caps' }[code] || code.replace(/^Key|^Digit|^Numpad/, '').replace(/^Arrow/, 'Arrow '));

// ======================= Renderer =======================
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(pixelRatio());
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = settings.shadows;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.autoClear = false;

const camera = new THREE.PerspectiveCamera(settings.fov, 1, 0.05, 600);
camera.rotation.order = 'YXZ';
const vmScene = new THREE.Scene();
const vmCam = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
const homeScene = new THREE.Scene();
const homeCam = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
const scene = new THREE.Scene();

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(pixelRatio());
  renderer.setSize(w, h, false);
  for (const c of [camera, vmCam, homeCam]) { c.aspect = w / h; c.updateProjectionMatrix(); }
  placeHomeCamera();
}
addEventListener('resize', resize);
// If the graphics card drops the 3D view (low memory, app switching), don't stay blank:
// wait briefly for the browser to restore it, otherwise reload (you're put back into your match).
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  console.warn('WebGL context lost');
  centerMsg('GRAPHICS RESET', 'Recovering…', 5);
  setTimeout(() => { if (renderer.getContext().isContextLost()) location.reload(); }, 3000);
}, false);
canvas.addEventListener('webglcontextrestored', () => { console.warn('WebGL context restored'); world.id = null; if (G.active && G.map) buildWorld(G.map.id); }, false);

// ======================= Textures =======================
const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
// Textures are drawn at 2× their logical size so edges stay crisp up close.
function canvasTex(size, draw, srgb = true, res = 2) {
  const c = document.createElement('canvas'); c.width = c.height = size * res;
  const g = c.getContext('2d'); g.scale(res, res);
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function noise(g, s, n, cols, rmin, rmax) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = cols[(Math.random() * cols.length) | 0];
    g.globalAlpha = 0.25 + Math.random() * 0.5;
    const r = rmin + Math.random() * (rmax - rmin);
    g.fillRect(Math.random() * s, Math.random() * s, r, r);
  }
  g.globalAlpha = 1;
}
const TEX = {
  grass: canvasTex(512, (g, s) => {
    g.fillStyle = '#4f6b2c'; g.fillRect(0, 0, s, s);
    noise(g, s, 5000, ['#5c7a33', '#435d25', '#6b8a3c', '#3d5421', '#7a8f45'], 1, 4);
    for (let i = 0; i < 14; i++) { g.fillStyle = 'rgba(110,90,55,.22)'; g.beginPath(); g.ellipse(Math.random() * s, Math.random() * s, 20 + Math.random() * 40, 12 + Math.random() * 30, Math.random() * 3, 0, 7); g.fill(); }
  }),
  dirt: canvasTex(256, (g, s) => {
    g.fillStyle = '#7a6347'; g.fillRect(0, 0, s, s);
    noise(g, s, 3000, ['#6b553b', '#8a7254', '#5e4a33', '#9a8262'], 1, 4);
  }),
  crate: canvasTex(256, (g, s) => {
    g.fillStyle = '#8a6a3e'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#7d5f36' : '#916f42'; g.fillRect(0, i * s / 6, s, s / 6 - 3); }
    noise(g, s, 800, ['#6b5030', '#a07a4a'], 1, 3);
    g.strokeStyle = '#4e3a1f'; g.lineWidth = 22; g.strokeRect(11, 11, s - 22, s - 22);
    g.beginPath(); g.moveTo(16, 16); g.lineTo(s - 16, s - 16); g.stroke();
    g.fillStyle = '#c9c0a0'; g.font = 'bold 34px sans-serif'; g.globalAlpha = .55; g.fillText('AMMO', s * 0.3, s * 0.62); g.globalAlpha = 1;
  }),
  concrete: canvasTex(256, (g, s) => {
    g.fillStyle = '#8c8c86'; g.fillRect(0, 0, s, s);
    noise(g, s, 4000, ['#7d7d78', '#9a9a94', '#6f6f6a', '#a6a59e'], 1, 3);
    g.strokeStyle = 'rgba(40,40,40,.35)'; g.lineWidth = 3; g.strokeRect(0, 0, s, s);
    g.beginPath(); g.moveTo(0, s / 2); g.lineTo(s, s / 2); g.stroke();
  }),
  wall: canvasTex(256, (g, s) => {
    g.fillStyle = '#5f625e'; g.fillRect(0, 0, s, s);
    noise(g, s, 4000, ['#54574f', '#6c6f68', '#4a4c46'], 1, 3);
    g.strokeStyle = 'rgba(20,20,20,.4)'; g.lineWidth = 4; g.strokeRect(0, 0, s, s);
    g.fillStyle = 'rgba(200,170,40,.6)'; for (let i = 0; i < 8; i++) g.fillRect(i * 32, s - 20, 16, 20);
  }),
  building: canvasTex(256, (g, s) => {
    g.fillStyle = '#9a9384'; g.fillRect(0, 0, s, s);
    noise(g, s, 3000, ['#8b8476', '#a8a192', '#7c7668'], 1, 3);
    g.fillStyle = '#2b2f33'; g.fillRect(s * 0.25, s * 0.25, s * 0.5, s * 0.38);
    g.fillStyle = 'rgba(120,160,190,.35)'; g.fillRect(s * 0.27, s * 0.27, s * 0.22, s * 0.16);
    g.strokeStyle = '#5e594f'; g.lineWidth = 6; g.strokeRect(s * 0.25, s * 0.25, s * 0.5, s * 0.38);
  }),
  sandbag: canvasTex(256, (g, s) => {
    g.fillStyle = '#9d8a62'; g.fillRect(0, 0, s, s);
    for (let r = 0; r < 4; r++) for (let c = -1; c < 4; c++) {
      const x = c * 80 + (r % 2) * 40, y = r * 64;
      g.fillStyle = ['#b09c70', '#a48f63', '#b8a578'][(r + c + 3) % 3];
      g.beginPath(); g.ellipse(x + 40, y + 32, 38, 28, 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(60,45,20,.5)'; g.lineWidth = 3; g.stroke();
    }
  }),
  sand: canvasTex(512, (g, s) => {
    g.fillStyle = '#d3b47c'; g.fillRect(0, 0, s, s);
    noise(g, s, 5000, ['#c9a86e', '#dcc08c', '#bf9d63', '#e3c999'], 1, 3);
    g.strokeStyle = 'rgba(150,115,60,.18)'; g.lineWidth = 3;
    for (let i = 0; i < 14; i++) { g.beginPath(); const y = Math.random() * s; g.moveTo(0, y); g.bezierCurveTo(s * 0.3, y - 20, s * 0.6, y + 20, s, y); g.stroke(); }
  }),
  track: canvasTex(256, (g, s) => {
    g.fillStyle = '#b48f5a'; g.fillRect(0, 0, s, s);
    noise(g, s, 2500, ['#a7834f', '#c19c66', '#9b794a'], 1, 3);
    g.fillStyle = 'rgba(90,65,35,.25)'; for (let i = 0; i < 16; i++) { g.fillRect(i * 16, s * 0.2, 8, s * 0.12); g.fillRect(i * 16, s * 0.68, 8, s * 0.12); }
  }),
  snow: canvasTex(512, (g, s) => {
    g.fillStyle = '#e8edf2'; g.fillRect(0, 0, s, s);
    noise(g, s, 4500, ['#dfe6ee', '#f4f7fa', '#d3dce6', '#ffffff'], 1, 4);
    for (let i = 0; i < 10; i++) { g.fillStyle = 'rgba(160,180,200,.12)'; g.beginPath(); g.ellipse(Math.random() * s, Math.random() * s, 30 + Math.random() * 40, 15 + Math.random() * 20, Math.random() * 3, 0, 7); g.fill(); }
  }),
  slush: canvasTex(256, (g, s) => {
    g.fillStyle = '#9ba3a9'; g.fillRect(0, 0, s, s);
    noise(g, s, 3000, ['#8b939a', '#b3bac0', '#7d858c', '#d6dce1'], 1, 4);
  }),
  barn: canvasTex(256, (g, s) => {
    g.fillStyle = '#8e2f23'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? 'rgba(0,0,0,.12)' : 'rgba(255,255,255,.05)'; g.fillRect(i * 16, 0, 3, s); }
    noise(g, s, 900, ['#7a281e', '#a3392b', '#6b2219'], 1, 3);
    g.strokeStyle = '#efe7d6'; g.lineWidth = 10; g.strokeRect(5, 5, s - 10, s - 10);
    g.beginPath(); g.moveTo(10, 10); g.lineTo(s - 10, s - 10); g.moveTo(s - 10, 10); g.lineTo(10, s - 10); g.stroke();
  }),
  hay: canvasTex(256, (g, s) => {
    g.fillStyle = '#d6b45a'; g.fillRect(0, 0, s, s);
    g.strokeStyle = 'rgba(150,115,40,.5)'; g.lineWidth = 2;
    for (let i = 0; i < 260; i++) { const x = Math.random() * s, y = Math.random() * s; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 30, y + (Math.random() - 0.5) * 8); g.stroke(); }
    g.fillStyle = 'rgba(120,80,30,.5)'; g.fillRect(0, s * 0.3, s, 5); g.fillRect(0, s * 0.68, s, 5);
  }),
  wood: canvasTex(256, (g, s) => {
    g.fillStyle = '#8a6a44'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 30; i++) { g.strokeStyle = `rgba(60,40,20,${0.15 + Math.random() * 0.2})`; g.lineWidth = 1 + Math.random() * 2; g.beginPath(); const y = Math.random() * s; g.moveTo(0, y); g.lineTo(s, y + (Math.random() - 0.5) * 10); g.stroke(); }
  }),
  crops: canvasTex(256, (g, s) => {
    g.fillStyle = '#6d5a35'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#7f9a3a' : '#5f7a2a'; g.fillRect(i * 16 + 3, 0, 9, s); }
    noise(g, s, 1200, ['#8fae46', '#4f6a22'], 1, 3);
  }),
  cliff: canvasTex(256, (g, s) => {
    g.fillStyle = '#6b6f73'; g.fillRect(0, 0, s, s);
    noise(g, s, 4000, ['#5b5f63', '#7c8085', '#4e5256', '#8a8e92'], 2, 6);
    g.strokeStyle = 'rgba(30,30,35,.35)'; g.lineWidth = 3;
    for (let i = 0; i < 12; i++) { g.beginPath(); let x = Math.random() * s, y = 0; g.moveTo(x, y); while (y < s) { x += (Math.random() - 0.5) * 30; y += 20 + Math.random() * 20; g.lineTo(x, y); } g.stroke(); }
  }),
  asphalt: canvasTex(512, (g, s) => {
    g.fillStyle = '#4a4c4f'; g.fillRect(0, 0, s, s);
    noise(g, s, 6000, ['#3f4144', '#55575a', '#5f6164', '#38393b'], 1, 3);
    g.strokeStyle = 'rgba(25,25,28,.45)'; g.lineWidth = 2;
    for (let i = 0; i < 8; i++) { g.beginPath(); let x = Math.random() * s, y = Math.random() * s; g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (Math.random() - 0.5) * 60; y += (Math.random() - 0.5) * 60; g.lineTo(x, y); } g.stroke(); }
  }),
  road: canvasTex(256, (g, s) => {
    g.fillStyle = '#333538'; g.fillRect(0, 0, s, s);
    noise(g, s, 2500, ['#2c2e30', '#3c3e41', '#45474a'], 1, 3);
    g.fillStyle = 'rgba(230,200,90,.7)'; for (let i = 0; i < 4; i++) g.fillRect(i * 64 + 8, s / 2 - 5, 40, 10);
  }),
  jungle: canvasTex(512, (g, s) => {
    g.fillStyle = '#34501f'; g.fillRect(0, 0, s, s);
    noise(g, s, 6000, ['#2b4419', '#3f5f26', '#4a6b2b', '#253a15', '#5a5530'], 1, 5);
    for (let i = 0; i < 260; i++) { g.fillStyle = ['#5a4a2a', '#6b5a30', '#2f4a1c'][i % 3]; g.globalAlpha = 0.5; g.beginPath(); g.ellipse(Math.random() * s, Math.random() * s, 3 + Math.random() * 4, 1.5 + Math.random() * 2, Math.random() * 3, 0, 7); g.fill(); }
    g.globalAlpha = 1;
  }),
  redsand: canvasTex(512, (g, s) => {
    g.fillStyle = '#b8714a'; g.fillRect(0, 0, s, s);
    noise(g, s, 5000, ['#a9653f', '#c47f56', '#9c5a37', '#cf8f66'], 1, 3);
    g.strokeStyle = 'rgba(120,60,30,.18)'; g.lineWidth = 3;
    for (let i = 0; i < 12; i++) { g.beginPath(); const y = Math.random() * s; g.moveTo(0, y); g.bezierCurveTo(s * 0.3, y - 18, s * 0.6, y + 18, s, y); g.stroke(); }
  }),
  rock: canvasTex(256, (g, s) => {
    g.fillStyle = '#b5885a'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? 'rgba(120,80,45,.25)' : 'rgba(230,190,140,.2)'; g.fillRect(0, i * s / 9 + Math.random() * 6, s, 6 + Math.random() * 10); }
    noise(g, s, 2500, ['#a57a4d', '#c59a69', '#94693f'], 1, 4);
  }),
};
function containerTex(col) {
  return canvasTex(256, (g, s) => {
    g.fillStyle = col; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 16; i++) { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(i * 16, 0, 6, s); g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(i * 16 + 8, 0, 3, s); }
    noise(g, s, 600, ['rgba(80,40,20,.6)', 'rgba(30,30,30,.5)'], 1, 5);
  });
}
const glowTex = canvasTex(128, (g, s) => {
  const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,220,150,.85)'); gr.addColorStop(1, 'rgba(255,140,40,0)');
  g.fillStyle = gr; g.fillRect(0, 0, s, s);
});
const smokeTex = canvasTex(128, (g, s) => {
  const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, s, s);
});

function mat(map, extra = {}) { return new THREE.MeshStandardMaterial(Object.assign({ map, roughness: 0.9, metalness: 0.05 }, extra)); }
const MATS = {
  crate: mat(TEX.crate), concrete: mat(TEX.concrete), wall: mat(TEX.wall), building: mat(TEX.building), sandbag: mat(TEX.sandbag), rock: mat(TEX.rock),
  barn: mat(TEX.barn), hay: mat(TEX.hay), fence: mat(TEX.wood), cliff: mat(TEX.cliff, { flatShading: true }),
  container: [mat(containerTex('#8a3b24'), { metalness: 0.3, roughness: 0.6 }), mat(containerTex('#3b5a3a'), { metalness: 0.3, roughness: 0.6 }), mat(containerTex('#2f4a6b'), { metalness: 0.3, roughness: 0.6 })],
};
const TEX_SCALE = { crate: 0, concrete: 2.5, wall: 3.5, building: 4, sandbag: 1.1, container: 2.6, rock: 3, barn: 4, hay: 1.4, fence: 2, cliff: 6 };

// Box geometry with UVs scaled to world size so textures don't stretch.
function boxGeo(w, h, d, scale) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (!scale) return g;
  const uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0] / scale, uv.getY(k) * dims[f][1] / scale); }
  return g;
}

// ======================= Models =======================
const M = (geo, color, opts = {}) => {
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.75, metalness: 0.1 }, opts)));
  m.castShadow = true; m.receiveShadow = true;
  return m;
};
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (r1, r2, h, s = 12) => new THREE.CylinderGeometry(r1, r2, h, s);

const GUNSPEC = {
  pistol:  { L: 0.2,  bar: 0.05, stock: 0,    mag: 0.09, acc: '#2b2b2b' },
  carbine: { L: 0.42, bar: 0.22, stock: 0.2,  mag: 0.16, acc: '#4b5a33' },
  smg:     { L: 0.32, bar: 0.1,  stock: 0.14, mag: 0.22, acc: '#1f1f1f' },
  shotgun: { L: 0.5,  bar: 0.32, stock: 0.24, mag: 0,    acc: '#6b4a2b', pump: true },
  rifle:   { L: 0.46, bar: 0.26, stock: 0.22, mag: 0.17, acc: '#3b4030', scope: 0.12 },
  dmr:     { L: 0.55, bar: 0.34, stock: 0.24, mag: 0.12, acc: '#6a5a40', scope: 0.18 },
  sniper:  { L: 0.62, bar: 0.5,  stock: 0.28, mag: 0.08, acc: '#3a4a30', scope: 0.3 },
  lmg:     { L: 0.56, bar: 0.36, stock: 0.22, mag: 0,    acc: '#2a2a2a', box: true },
  rocket:  { tube: true },
  revolver: { L: 0.24, bar: 0.1,  stock: 0,    mag: 0,    acc: '#5a4030', drum: 0.05 },
  mpistol: { L: 0.22, bar: 0.05, stock: 0,    mag: 0.17, acc: '#1f1f1f' },
  scout:   { L: 0.5,  bar: 0.3,  stock: 0.22, mag: 0.1,  acc: '#5d6a3a', scope: 0.1 },
  burst:   { L: 0.46, bar: 0.24, stock: 0.2,  mag: 0.15, acc: '#2b3b4b', scope: 0.1 },
  auto12:  { L: 0.5,  bar: 0.26, stock: 0.2,  mag: 0,    acc: '#3a3a3a', box: true, barR: 0.022 },
  gl:      { L: 0.4,  bar: 0.26, stock: 0.2,  mag: 0,    acc: '#4b5a33', drum: 0.08, barR: 0.042 },
  minigun: { L: 0.5,  bar: 0.42, stock: 0,    mag: 0,    acc: '#2a2a2a', box: true, mini: true },
  amr:     { L: 0.72, bar: 0.62, stock: 0.3,  mag: 0.1,  acc: '#2f3328', scope: 0.34, barR: 0.022 },
  srecruit: { L: 0.58, bar: 0.42, stock: 0.26, mag: 0.08, acc: '#55603a', scope: 0.24 },
  ghost:   { L: 0.56, bar: 0.5,  stock: 0.26, mag: 0.12, acc: '#2a2e30', scope: 0.24, barR: 0.03 },
  hunter:  { L: 0.64, bar: 0.52, stock: 0.3,  mag: 0.08, acc: '#6b5236', scope: 0.3 },
  longshot: { L: 0.78, bar: 0.7, stock: 0.32, mag: 0.1,  acc: '#3b4a5a', scope: 0.4, barR: 0.02 },
  bpistol: { L: 0.22, bar: 0.06, stock: 0,    mag: 0.12, acc: '#3b4b5b' },
  sawnoff: { L: 0.28, bar: 0.14, stock: 0.08, mag: 0,    acc: '#6b4a2b', barR: 0.024 },
  pdw:     { L: 0.3,  bar: 0.08, stock: 0.12, mag: 0.26, acc: '#4a3a2a' },
  dbarrel: { L: 0.48, bar: 0.34, stock: 0.26, mag: 0,    acc: '#7a5530', barR: 0.026 },
  bullpup: { L: 0.4,  bar: 0.18, stock: 0.06, mag: 0.15, acc: '#5a5040', scope: 0.1 },
  slug:    { L: 0.52, bar: 0.36, stock: 0.24, mag: 0,    acc: '#3a3a3a', pump: true, barR: 0.02, scope: 0.08 },
  battle:  { L: 0.52, bar: 0.3,  stock: 0.24, mag: 0.14, acc: '#4b3a26', scope: 0.14 },
  hmg:     { L: 0.62, bar: 0.44, stock: 0.18, mag: 0,    acc: '#30352a', box: true, barR: 0.026 },
  mrl:     { tube: true },
  rail:    { L: 0.66, bar: 0.5,  stock: 0.28, mag: 0.1,  acc: '#2a4a6a', scope: 0.22, barR: 0.028 },
  vulture: { L: 0.62, bar: 0.48, stock: 0.28, mag: 0.14, acc: '#3a3a30', scope: 0.3 },
  hawk50:  { L: 0.26, bar: 0.08, stock: 0,    mag: 0.1,  acc: '#9a9ea3' },
  apistol: { L: 0.24, bar: 0.06, stock: 0,    mag: 0.2,  acc: '#2b2b2b' },
  talon:   { L: 0.42, bar: 0.2,  stock: 0.18, mag: 0.16, acc: '#6b5a3a' },
  wasp:    { L: 0.28, bar: 0.06, stock: 0.1,  mag: 0.24, acc: '#c9a227' },
  kite:    { L: 0.56, bar: 0.36, stock: 0.24, mag: 0.12, acc: '#4a5a6a', scope: 0.2 },
  brute:   { L: 0.5,  bar: 0.26, stock: 0.24, mag: 0.2,  acc: '#5a3a26', scope: 0.1 },
  saw:     { L: 0.56, bar: 0.36, stock: 0.2,  mag: 0,    acc: '#3a4030', box: true },
  mauler:  { L: 0.5,  bar: 0.26, stock: 0.22, mag: 0,    acc: '#4a2a2a', drum: 0.09, barR: 0.024 },
  spear:   { tube: true },
  marlin:  { L: 0.56, bar: 0.4,  stock: 0.28, mag: 0,    acc: '#7a5530', scope: 0.22, barR: 0.02 },
  pilgrim: { L: 0.62, bar: 0.48, stock: 0.3,  mag: 0.06, acc: '#5c4630', scope: 0.28 },
  falcon:  { L: 0.5,  bar: 0.34, stock: 0.2,  mag: 0.12, acc: '#3d4652', scope: 0.22 },
  frost:   { L: 0.64, bar: 0.5,  stock: 0.3,  mag: 0.08, acc: '#d8dde2', scope: 0.3 },
  duet:    { L: 0.58, bar: 0.44, stock: 0.28, mag: 0,    acc: '#6b4a2b', scope: 0.22, barR: 0.026 },
  mirage:  { L: 0.62, bar: 0.54, stock: 0.28, mag: 0.1,  acc: '#b49a6a', scope: 0.28, barR: 0.032 },
  blitz:   { L: 0.6,  bar: 0.42, stock: 0.26, mag: 0.18, acc: '#b33a2a', scope: 0.26 },
  tempo:   { L: 0.6,  bar: 0.44, stock: 0.26, mag: 0.14, acc: '#2a5a4a', scope: 0.26 },
  titan:   { L: 0.84, bar: 0.74, stock: 0.32, mag: 0.1,  acc: '#26292c', scope: 0.42, barR: 0.026 },
  wraith:  { L: 0.66, bar: 0.56, stock: 0.3,  mag: 0.08, acc: '#1f2326', scope: 0.32, barR: 0.034 },
};
function makeGun(id) {
  const s = GUNSPEC[id], g = new THREE.Group(), metal = '#2a2d31';
  const muzzle = new THREE.Object3D();
  if (s.tube) {
    const tube = M(cyl(0.065, 0.065, 1.05, 14), '#4b5a33'); tube.rotation.x = Math.PI / 2; tube.position.set(0, 0.06, -0.22); g.add(tube);
    const war = M(new THREE.ConeGeometry(0.08, 0.22, 12), '#6b6b5a'); war.rotation.x = -Math.PI / 2; war.position.set(0, 0.06, -0.86); g.add(war);
    const grip = M(box(0.04, 0.12, 0.05), metal); grip.position.set(0, -0.04, 0.02); g.add(grip);
    const sight = M(box(0.02, 0.07, 0.04), metal); sight.position.set(-0.07, 0.12, -0.2); g.add(sight);
    muzzle.position.set(0, 0.06, -0.98);
  } else {
    const L = s.L;
    const rec = M(box(0.06, 0.085, L), metal); rec.position.set(0, 0.03, -L / 2 + 0.08); g.add(rec);
    const hg = M(box(0.066, 0.065, L * 0.38), s.acc); hg.position.set(0, 0.025, -L + 0.08 + L * 0.19); g.add(hg);
    if (s.mini) {
      // Six spinning barrels around the axis.
      const spin = new THREE.Group(); spin.position.set(0, 0.035, -(L - 0.08) - s.bar / 2);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; const b = M(cyl(0.011, 0.011, s.bar, 6), '#1c1d20'); b.rotation.x = Math.PI / 2; b.position.set(Math.cos(a) * 0.03, Math.sin(a) * 0.03, 0); spin.add(b); }
      g.add(spin); g.userData.spin = spin;
    } else {
      const r = s.barR || 0.013;
      const bar = M(cyl(r, r, s.bar, 10), '#1c1d20'); bar.rotation.x = Math.PI / 2; bar.position.set(0, 0.035, -(L - 0.08) - s.bar / 2); g.add(bar);
    }
    if (s.drum) { const dr = M(cyl(s.drum, s.drum, 0.09, 10), s.acc); dr.rotation.x = Math.PI / 2; dr.position.set(0, 0.0, -L * 0.25); g.add(dr); }
    if (s.stock) { const st = M(box(0.05, 0.09, s.stock), s.acc); st.position.set(0, 0.01, 0.08 + s.stock / 2); g.add(st); }
    const grip = M(box(0.04, 0.1, 0.05), metal); grip.position.set(0, -0.055, 0.04); grip.rotation.x = 0.25; g.add(grip);
    if (s.mag) { const mg = M(box(0.035, s.mag, 0.06), metal); mg.position.set(0, -0.02 - s.mag / 2, -L * 0.3); mg.rotation.x = -0.1; g.add(mg); }
    if (s.box) { const bx = M(box(0.1, 0.09, 0.1), '#3a3f2a'); bx.position.set(0.04, -0.05, -L * 0.3); g.add(bx); }
    if (s.pump) { const p = M(box(0.05, 0.045, 0.16), s.acc); p.position.set(0, -0.025, -L + 0.12); g.add(p); }
    if (s.scope) {
      const sc = M(cyl(0.022 + s.scope * 0.04, 0.022 + s.scope * 0.04, s.scope + 0.08, 12), '#151617', { metalness: 0.5, roughness: 0.4 });
      sc.rotation.x = Math.PI / 2; sc.position.set(0, 0.1, -L * 0.35); g.add(sc);
    } else {
      const sight = M(box(0.012, 0.03, 0.02), metal); sight.position.set(0, 0.085, -L + 0.12); g.add(sight);
    }
    muzzle.position.set(0, 0.035, -(L - 0.08) - s.bar - 0.02);
  }
  g.add(muzzle);
  g.userData.muzzle = muzzle;
  return meshifyGun(g, id);
}

const TEAM_STYLE = [
  { cloth: '#40597a', vest: '#2d3f57', helmet: '#3a5170', band: '#2f8cff' },
  { cloth: '#7a5440', vest: '#573a2d', helmet: '#6e4b38', band: '#ff4b3e' },
];
// Name tag that keeps a fixed on-screen size, so it stays readable at any distance.
function nameSprite(text, color, friend) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 192;
  const g = c.getContext('2d');
  g.font = `700 ${friend ? 96 : 84}px Rajdhani, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  if (friend) {
    const w = g.measureText(text).width + 60;
    g.fillStyle = 'rgba(30,22,0,.7)'; g.beginPath(); g.roundRect(512 - w / 2, 30, w, 132, 30); g.fill();
    g.strokeStyle = color; g.lineWidth = 6; g.stroke();
  }
  g.lineWidth = 14; g.strokeStyle = 'rgba(0,0,0,.85)'; g.strokeText(text, 512, 98);
  g.fillStyle = color; g.fillText(text, 512, 98);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true, sizeAttenuation: false }));
  const k = friend ? 0.14 : 0.1;
  sp.scale.set(k, k * 0.1875, 1); sp.renderOrder = 10;
  return sp;
}

// Camo patterns for the uniform (null = team colours).
const CAMO_STYLE = {
  jungle: { cloth: '#355a2a', dark: '#1d3a18' }, navy: { cloth: '#2c3e66', dark: '#1a2744' }, night: { cloth: '#26282c', dark: '#111214' },
  crimson: { cloth: '#7a1f24', dark: '#4a1014' }, diamond: { cloth: '#9fe8f2', dark: '#5fc4d6', metal: true },
  team: null, woodland: { cloth: '#4b5a32', dark: '#2f3a20' }, desert: { cloth: '#b59a6b', dark: '#8c7448' }, urban: { cloth: '#7d8085', dark: '#4e5155' },
  arctic: { cloth: '#dfe5ea', dark: '#aeb7bf' }, tiger: { cloth: '#c27a2c', dark: '#2a2018' }, gold: { cloth: '#d9a520', dark: '#a87b10', metal: true },
};
const GUN_SKIN = { standard: null, olive: '#55603a', sand: '#b59a6b', chrome: '#d8dde2', gold: '#e0b022', neon: '#39ff88',
  carbon: '#1a1b1d', ruby: '#b3122a', ice: '#9fdcff', lava: '#ff5a1a', diamond: '#b8f4ff' };

// A soldier with a face, wearing cosmetics (hat, face item, camo). The team vest and armband always stay team-coloured.
function makeSoldier(team, cos) {
  cos = cos || {};
  const st = TEAM_STYLE[team], camo = CAMO_STYLE[cos.camo] || null;
  const cloth = camo ? camo.cloth : st.cloth, clothDark = camo ? camo.dark : st.vest;
  const clothOpts = camo && camo.metal ? { metalness: 0.7, roughness: 0.3 } : {};
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const legs = [];
  for (const sx of [-0.13, 0.13]) {
    const hip = new THREE.Group(); hip.position.set(sx, 0.92, 0);
    const leg = M(box(0.2, 0.82, 0.22), cloth, clothOpts); leg.position.y = -0.41; hip.add(leg);
    if (camo) { const patch = M(box(0.205, 0.22, 0.225), clothDark, clothOpts); patch.position.y = -0.3 - (sx > 0 ? 0.25 : 0); hip.add(patch); }
    const boot = M(box(0.22, 0.14, 0.3), '#1e1c1a'); boot.position.set(0, -0.86, -0.03); hip.add(boot);
    body.add(hip); legs.push(hip);
  }
  const torso = M(box(0.5, 0.62, 0.3), cloth, clothOpts); torso.position.y = 1.22; body.add(torso);
  const vest = M(box(0.54, 0.42, 0.36), st.vest); vest.position.y = 1.26; body.add(vest);
  const band = M(box(0.52, 0.06, 0.37), st.band, { emissive: st.band, emissiveIntensity: 0.25 }); band.position.y = 1.08; body.add(band);
  const pack = M(box(0.4, 0.42, 0.18), camo ? clothDark : '#3d3a2c', clothOpts); pack.position.set(0, 1.25, 0.24); body.add(pack);
  // Head with a face (the soldier faces -z).
  const head = new THREE.Group(); head.position.y = 1.56; body.add(head);
  const skin = '#c99573';
  const face = M(box(0.25, 0.27, 0.25), skin); face.position.y = 0.14; head.add(face);
  const fz = -0.128; // front of the face
  const flat = (w, h, color, x, y, z = fz) => { const m = new THREE.Mesh(box(w, h, 0.012), new THREE.MeshStandardMaterial({ color, roughness: 0.6 })); m.position.set(x, y, z); head.add(m); return m; };
  for (const ex of [-0.055, 0.055]) { flat(0.06, 0.04, '#f4f1ea', ex, 0.165); flat(0.026, 0.03, '#2a2018', ex, 0.163, fz - 0.004); flat(0.07, 0.014, '#3b2a1c', ex, 0.205); }
  const nose = M(box(0.04, 0.06, 0.04), '#b9845f'); nose.position.set(0, 0.12, fz - 0.015); head.add(nose);
  flat(0.09, 0.016, '#7a3b30', 0, 0.072);
  // Face cosmetics
  switch (cos.face) {
    case 'paint': flat(0.24, 0.035, '#1f2a14', 0, 0.12, fz - 0.002); flat(0.24, 0.025, '#3d4a20', 0, 0.2, fz - 0.002); break;
    case 'shades': flat(0.22, 0.05, '#0d0d0d', 0, 0.168, fz - 0.01); break;
    case 'mustache': flat(0.12, 0.03, '#3b2a1c', 0, 0.092, fz - 0.012); break;
    case 'beard': { const b = M(box(0.26, 0.11, 0.06), '#4a3322'); b.position.set(0, 0.05, fz + 0.01); head.add(b); flat(0.1, 0.025, '#3b2a1c', 0, 0.094, fz - 0.03); break; }
    case 'gasmask': { const m = M(box(0.24, 0.17, 0.05), '#2c2f2a'); m.position.set(0, 0.11, fz - 0.02); head.add(m);
      for (const ex of [-0.055, 0.055]) flat(0.06, 0.06, '#8fb3c4', ex, 0.16, fz - 0.05);
      const can = M(cyl(0.04, 0.05, 0.08, 10), '#3d4230'); can.rotation.x = Math.PI / 2; can.position.set(0, 0.07, fz - 0.08); head.add(can); break; }
    case 'skull': { const m = M(box(0.24, 0.2, 0.03), '#e8e4d8'); m.position.set(0, 0.12, fz - 0.012); head.add(m);
      for (const ex of [-0.055, 0.055]) flat(0.05, 0.05, '#111', ex, 0.16, fz - 0.03);
      flat(0.1, 0.03, '#111', 0, 0.07, fz - 0.03); break; }
    case 'eyepatch': flat(0.065, 0.055, '#111', 0.055, 0.166, fz - 0.01); flat(0.25, 0.012, '#111', 0, 0.2, fz - 0.008); break;
    case 'balaclava': { const m = M(box(0.262, 0.2, 0.262), '#1c1d1f'); m.position.y = 0.1; head.add(m); flat(0.18, 0.05, skin, 0, 0.165, fz - 0.007);
      for (const ex of [-0.055, 0.055]) flat(0.026, 0.03, '#2a2018', ex, 0.163, fz - 0.009); break; }
    case 'goggles': { for (const ex of [-0.06, 0.06]) { const l = M(cyl(0.04, 0.04, 0.04, 12), '#5a3a22'); l.rotation.x = Math.PI / 2; l.position.set(ex, 0.17, fz - 0.02); head.add(l); flat(0.055, 0.055, '#9fd0e8', ex, 0.17, fz - 0.042); }
      flat(0.26, 0.02, '#5a3a22', 0, 0.17, fz - 0.005); break; }
    case 'monocle': { const r = M(new THREE.TorusGeometry(0.03, 0.006, 6, 16), '#e0b022', { metalness: 0.9, roughness: 0.2 }); r.position.set(0.055, 0.165, fz - 0.012); head.add(r);
      flat(0.004, 0.12, '#e0b022', 0.08, 0.1, fz - 0.012); break; }
    case 'nvg': { const mount = M(box(0.08, 0.05, 0.06), '#222'); mount.position.set(0, 0.25, fz - 0.03); head.add(mount);
      for (const ex of [-0.05, 0.05]) { const t = M(cyl(0.028, 0.032, 0.1, 10), '#2a2d2a'); t.rotation.x = Math.PI / 2; t.position.set(ex, 0.18, fz - 0.06); head.add(t); flat(0.04, 0.04, '#39ff6a', ex, 0.18, fz - 0.112).material.emissive = new THREE.Color('#39ff6a'); } break; }
  }
  // Hats
  const hatFrom = head.children.length;
  const helmColor = camo ? clothDark : st.helmet;
  switch (cos.hat) {
    case 'beret': { const b = M(cyl(0.16, 0.15, 0.06, 16), '#7a1f24'); b.position.set(0.02, 0.29, 0.01); b.rotation.z = 0.2; head.add(b); break; }
    case 'cap': { const c = M(cyl(0.14, 0.14, 0.07, 16), helmColor); c.position.y = 0.3; head.add(c); const brim = M(box(0.18, 0.02, 0.12), helmColor); brim.position.set(0, 0.27, -0.17); head.add(brim); break; }
    case 'bandana': { const b = M(box(0.27, 0.07, 0.27), '#b0272b'); b.position.y = 0.26; head.add(b); const knot = M(box(0.06, 0.08, 0.06), '#b0272b'); knot.position.set(0, 0.24, 0.15); head.add(knot); break; }
    case 'cowboy': { const brim = M(cyl(0.3, 0.3, 0.025, 20), '#7a5230'); brim.position.y = 0.28; head.add(brim); const top = M(cyl(0.13, 0.15, 0.16, 16), '#7a5230'); top.position.y = 0.36; head.add(top); break; }
    case 'tophat': { const brim = M(cyl(0.22, 0.22, 0.02, 20), '#151515'); brim.position.y = 0.28; head.add(brim); const top = M(cyl(0.14, 0.14, 0.3, 16), '#151515'); top.position.y = 0.43; head.add(top); const rib = M(cyl(0.142, 0.142, 0.05, 16), '#7a1f24'); rib.position.y = 0.32; head.add(rib); break; }
    case 'viking': { const h = M(new THREE.SphereGeometry(0.18, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), '#8a8f94', { metalness: 0.6, roughness: 0.4 }); h.position.y = 0.2; h.scale.set(1.08, 1, 1.12); head.add(h);
      for (const sx of [-1, 1]) { const horn = M(new THREE.ConeGeometry(0.045, 0.22, 8), '#efe7d6'); horn.position.set(sx * 0.2, 0.33, 0); horn.rotation.z = -sx * 0.6; head.add(horn); } break; }
    case 'crown': { const c = M(cyl(0.15, 0.15, 0.1, 10, true), '#f2c230', { metalness: 0.9, roughness: 0.2, side: THREE.DoubleSide }); c.position.y = 0.32; head.add(c);
      for (let i = 0; i < 5; i++) { const sp = M(new THREE.ConeGeometry(0.03, 0.09, 6), '#f2c230', { metalness: 0.9, roughness: 0.2 }); const a = (i / 5) * Math.PI * 2; sp.position.set(Math.cos(a) * 0.14, 0.41, Math.sin(a) * 0.14); head.add(sp); } break; }
    case 'beanie': { const b = M(new THREE.SphereGeometry(0.15, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), '#2f4a6b'); b.position.y = 0.24; b.scale.set(0.95, 0.9, 0.95); head.add(b);
      const cuff = M(cyl(0.142, 0.142, 0.06, 16), '#26405e'); cuff.position.y = 0.25; head.add(cuff); const pom = M(new THREE.SphereGeometry(0.04, 8, 6), '#d8d8d8'); pom.position.y = 0.39; head.add(pom); break; }
    case 'ushanka': { const top = M(cyl(0.16, 0.16, 0.12, 16), '#5a4632'); top.position.y = 0.32; head.add(top); const fur = M(cyl(0.17, 0.17, 0.06, 16), '#8a7a66'); fur.position.y = 0.27; head.add(fur);
      for (const sx of [-1, 1]) { const flap = M(box(0.04, 0.16, 0.14), '#8a7a66'); flap.position.set(sx * 0.15, 0.17, 0); head.add(flap); } break; }
    case 'pilot': { const c = M(new THREE.SphereGeometry(0.16, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), '#6b4a2b'); c.position.y = 0.22; c.scale.set(1, 0.9, 1.08); head.add(c);
      for (const sx of [-1, 1]) { const flap = M(box(0.03, 0.12, 0.1), '#6b4a2b'); flap.position.set(sx * 0.14, 0.15, 0.01); head.add(flap); }
      for (const ex of [-0.055, 0.055]) { const l = M(cyl(0.035, 0.035, 0.03, 10), '#9fd0e8', { metalness: 0.5, roughness: 0.2 }); l.rotation.x = Math.PI / 2 - 0.5; l.position.set(ex, 0.31, -0.1); head.add(l); } break; }
    case 'santa': { const brim = M(cyl(0.155, 0.155, 0.06, 16), '#f2f2f2'); brim.position.y = 0.27; head.add(brim); const cone = M(new THREE.ConeGeometry(0.14, 0.3, 14), '#c0262c'); cone.position.set(0, 0.43, 0.03); cone.rotation.x = 0.35; head.add(cone);
      const pom = M(new THREE.SphereGeometry(0.045, 8, 6), '#f2f2f2'); pom.position.set(0, 0.56, 0.1); head.add(pom); break; }
    case 'pirate': { const h = M(cyl(0.16, 0.16, 0.12, 16), '#151515'); h.position.y = 0.31; head.add(h); const brim = M(box(0.46, 0.08, 0.2), '#151515'); brim.position.set(0, 0.36, 0); head.add(brim);
      const sk = M(box(0.06, 0.06, 0.01), '#f2f2f2'); sk.position.set(0, 0.34, -0.105); head.add(sk); break; }
    case 'goldhelm': { const helm = M(new THREE.SphereGeometry(0.18, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), '#e0b022', { metalness: 0.95, roughness: 0.2 }); helm.position.y = 0.2; helm.scale.set(1.08, 0.95, 1.12); head.add(helm);
      const rim = M(cyl(0.2, 0.2, 0.03, 16), '#e0b022', { metalness: 0.95, roughness: 0.2 }); rim.position.y = 0.2; head.add(rim); break; }
    default: { const helm = M(new THREE.SphereGeometry(0.18, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), helmColor); helm.position.y = 0.2; helm.scale.set(1.08, 0.95, 1.12); head.add(helm);
      const rim = M(cyl(0.2, 0.2, 0.03, 16), helmColor); rim.position.y = 0.2; head.add(rim);
      helm.userData.stdHelmet = rim.userData.stdHelmet = true; }
  }
  const hats = head.children.slice(hatFrom);
  const upper = new THREE.Group(); upper.position.y = 1.42; body.add(upper);
  const armR = M(box(0.12, 0.12, 0.46), cloth, clothOpts); armR.position.set(0.24, -0.1, -0.16); armR.rotation.y = 0.15; upper.add(armR);
  const armL = M(box(0.12, 0.12, 0.52), cloth, clothOpts); armL.position.set(-0.17, -0.1, -0.24); armL.rotation.y = -0.45; upper.add(armL);
  const hand = M(box(0.09, 0.09, 0.09), skin); hand.position.set(0.12, -0.14, -0.38); upper.add(hand);
  const gunHolder = new THREE.Group(); gunHolder.position.set(0.1, -0.12, -0.36); upper.add(gunHolder);
  // Accessories
  const gearFrom = body.children.length;
  switch (cos.gear) {
    case 'scarf': { const s = M(box(0.34, 0.08, 0.34), '#b0272b'); s.position.y = 1.5; body.add(s); const tail = M(box(0.08, 0.26, 0.03), '#b0272b'); tail.position.set(0.1, 1.36, 0.18); tail.rotation.x = 0.3; body.add(tail); break; }
    case 'bandolier': { const b = M(box(0.07, 0.75, 0.38), '#5a3a22'); b.position.y = 1.25; b.rotation.z = 0.75; body.add(b);
      for (let i = -2; i <= 2; i++) { const sh = M(box(0.03, 0.06, 0.03), '#d4a017', { metalness: 0.8, roughness: 0.3 }); sh.position.set(i * 0.08, 1.25 + i * -0.075, -0.2); body.add(sh); } break; }
    case 'radio': { const r = M(box(0.34, 0.38, 0.16), '#3d4430'); r.position.set(0, 1.27, 0.38); body.add(r); const ant = M(cyl(0.008, 0.008, 0.8, 4), '#222'); ant.position.set(0.12, 1.8, 0.4); body.add(ant); break; }
    case 'medals': for (let i = 0; i < 3; i++) { const rb = M(box(0.05, 0.05, 0.01), ['#2f8cff', '#c0262c', '#39a845'][i]); rb.position.set(-0.17 + i * 0.06, 1.38, -0.185); body.add(rb);
      const md = M(cyl(0.022, 0.022, 0.01, 10), '#e0b022', { metalness: 0.9, roughness: 0.2 }); md.rotation.x = Math.PI / 2; md.position.set(-0.17 + i * 0.06, 1.32, -0.185); body.add(md); } break;
    case 'cape': { const c = M(box(0.56, 0.95, 0.03), '#7a1f24', { side: THREE.DoubleSide }); c.position.set(0, 1.05, 0.36); c.rotation.x = 0.12; body.add(c);
      const clasp = M(box(0.5, 0.05, 0.05), '#e0b022', { metalness: 0.9, roughness: 0.2 }); clasp.position.set(0, 1.5, 0.2); body.add(clasp); break; }
    case 'parrot': { const p = new THREE.Group(); p.position.set(0.24, 1.6, 0.02); body.add(p);
      const b = M(box(0.08, 0.14, 0.1), '#2aa84a'); b.position.y = 0.07; p.add(b); const h = M(box(0.07, 0.07, 0.07), '#e0302a'); h.position.set(0, 0.17, -0.02); p.add(h);
      const beak = M(new THREE.ConeGeometry(0.02, 0.05, 6), '#e8c040'); beak.rotation.x = -Math.PI / 2; beak.position.set(0, 0.16, -0.07); p.add(beak);
      const tail = M(box(0.05, 0.12, 0.03), '#2f6fd0'); tail.position.set(0, 0, 0.06); tail.rotation.x = 0.5; p.add(tail); break; }
    case 'jetpack': for (const sx of [-0.1, 0.1]) { const t = M(cyl(0.08, 0.08, 0.46, 12), '#9aa0a6', { metalness: 0.7, roughness: 0.3 }); t.position.set(sx, 1.25, 0.38); body.add(t);
      const n = M(new THREE.ConeGeometry(0.07, 0.1, 10), '#333'); n.rotation.x = Math.PI; n.position.set(sx, 0.98, 0.38); body.add(n);
      const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffb060', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); fl.scale.setScalar(0.22); fl.position.set(sx, 0.88, 0.38); body.add(fl); } break;
  }
  const gearRoots = body.children.slice(gearFrom), gear = [];
  for (const c of gearRoots) c.traverse((o) => o.isMesh && gear.push(o));
  const flagSlot = new THREE.Group(); flagSlot.position.set(0, 1.3, 0.3); body.add(flagSlot);
  root.userData = { body, legs, head, upper, gunHolder, flagSlot, hats, gear, gearRoots, gunId: null, gun: null, gunSkin: cos.gun || 'standard' };
  return root;
}
// Recolour a gun's body parts for a gun skin.
function skinGun(gun, skin) {
  const col = GUN_SKIN[skin];
  if (!col) return gun;
  gun.userData.onMeshy = (model) => skinGun(model, skin);
  gun.traverse((o) => {
    if (!o.isMesh) return;
    o.material = o.material.clone();
    o.material.color.set(col);
    if (skin === 'chrome' || skin === 'gold' || skin === 'ruby' || skin === 'diamond') { o.material.metalness = 0.95; o.material.roughness = 0.18; }
    if (skin === 'carbon') { o.material.metalness = 0.4; o.material.roughness = 0.35; }
    if (skin === 'neon' || skin === 'ice' || skin === 'lava') { o.material.emissive = new THREE.Color(col); o.material.emissiveIntensity = 0.5; }
  });
  return gun;
}
function setSoldierGun(s, id) {
  const u = s.userData;
  if (u.gunId === id) return;
  if (u.gun) u.gunHolder.remove(u.gun);
  u.gun = skinGun(makeGun(id), u.gunSkin); u.gunId = id;
  u.gunHolder.add(u.gun);
}

function makeFlag(team) {
  const g = new THREE.Group();
  const pole = M(cyl(0.04, 0.04, 2.8, 8), '#d8d8d8', { metalness: 0.6, roughness: 0.3 }); pole.position.y = 1.4; g.add(pole);
  const geo = new THREE.PlaneGeometry(1.3, 0.8, 10, 4);
  const cloth = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: TEAM_HEX[team], side: THREE.DoubleSide, emissive: TEAM_HEX[team], emissiveIntensity: 0.35, roughness: 0.8 }));
  cloth.position.set(0.68, 2.35, 0); cloth.castShadow = true; g.add(cloth);
  const star = new THREE.Mesh(new THREE.CircleGeometry(0.16, 5), new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide }));
  star.position.set(0.55, 2.35, 0.01); g.add(star);
  g.userData = { cloth, base: geo.attributes.position.array.slice() };
  return g;
}
function waveFlag(f, t) {
  const pos = f.userData.cloth.geometry.attributes.position, b = f.userData.base;
  for (let i = 0; i < pos.count; i++) {
    const x = b[i * 3] + 0.65;
    pos.setZ(i, Math.sin(t * 6 + x * 4) * 0.08 * x);
  }
  pos.needsUpdate = true;
}

// ======================= Home showcase =======================
const home = { soldiers: [], platforms: [], gun: null, spin: 0, drag: null, armory: false };
(function buildHome() {
  const bg = canvasTex(512, (g, s) => {
    const gr = g.createLinearGradient(0, 0, 0, s);
    gr.addColorStop(0, '#0b1a33'); gr.addColorStop(0.55, '#08101f'); gr.addColorStop(1, '#020408');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 18; i++) { g.strokeStyle = `rgba(80,140,255,${0.03 + Math.random() * 0.05})`; g.lineWidth = 1 + Math.random() * 6; g.beginPath(); const x = Math.random() * s; g.moveTo(x, 0); g.lineTo(x - 120, s); g.stroke(); }
  });
  homeScene.background = bg;
  homeScene.add(new THREE.HemisphereLight('#7f93b8', '#2a160a', 0.55));
  const key = new THREE.SpotLight('#ffffff', 60, 30, 0.6, 0.5, 1.2);
  key.position.set(-3, 7, 6); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); homeScene.add(key); homeScene.add(key.target);
  const rimB = new THREE.PointLight('#2f8cff', 30, 14); rimB.position.set(-4, 2.5, -3); homeScene.add(rimB);
  const rimR = new THREE.PointLight('#ff8a3d', 18, 14); rimR.position.set(5, 2, -3); homeScene.add(rimR);
  // Churned mud out to the burning skyline (buildWarBackdrop adds the rest on the first home frame).
  TEX.dirt.repeat.set(30, 30);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 64), new THREE.MeshStandardMaterial({ map: TEX.dirt, color: '#3a3128', roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; homeScene.add(floor);
  const SLOTS = [[0, 0], [-2.1, -1], [2.1, -1], [-4, -2.2], [4, -2.2]];
  SLOTS.forEach(([x, z], i) => {
    const p = new THREE.Group(); p.position.set(x, 0, z);
    const disc = new THREE.Mesh(cyl(1.05, 1.15, 0.14, 40), new THREE.MeshStandardMaterial({ color: '#1a2333', metalness: 0.7, roughness: 0.3 }));
    disc.position.y = 0.07; disc.receiveShadow = true; p.add(disc);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.025, 8, 64), new THREE.MeshBasicMaterial({ color: i ? '#3a6fb8' : '#2f8cff' }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.145; p.add(ring);
    homeScene.add(p); home.platforms.push(p);
  });
})();

function placeHomeCamera() {
  const wide = innerWidth / innerHeight;
  // Keep the lineup to the right of the menu, like a garage showcase.
  const shift = home.armory || home.shopOpen ? -1.3 : wide > 1.2 ? -1.1 : 0;
  homeCam.position.set(shift, 1.75, wide > 1 ? 7.4 : 10.5);
  homeCam.lookAt(shift, 1.05, -0.6);
}

function refreshLineup(members) {
  for (const s of home.soldiers) s.parent && s.parent.remove(s);
  home.soldiers = [];
  const list = members && members.length ? members : [{ name: profile.name, primary: profile.primary, level: FL.levelFor(profile.xp), me: true }];
  for (const m of list) if (m.me) m.cos = home.cosPreview || profile.cos;
  list.slice(0, 5).forEach((m, i) => {
    const s = meshifySoldier(makeSoldier(0, m.cos), TEAM_HEX[0]);
    setSoldierGun(s, home.armory && m.me && GUNSPEC[home.preview] ? home.preview : (m.me ? profile.primary : m.primary) || 'carbine');
    s.position.y = 0.14;
    s.rotation.y = i ? (i % 2 ? 0.35 : -0.35) : 0.25;
    s.userData.label = m;
    home.platforms[i].add(s);
    home.soldiers.push(s);
  });
  home.platforms.forEach((p, i) => (p.visible = i < Math.max(1, list.length)));
}

function updateHome(dt, t) {
  // Built here rather than in buildHome: the wrecked tank needs the vehicle code, which loads later in this file.
  if (!home.war) home.war = buildWarBackdrop(homeScene, renderer, { glowTex, smokeTex, canvasTex, makeVehicle });
  home.war(dt, t);
  const me = home.soldiers[0];
  if (me && !home.drag) home.platforms[0].rotation.y += dt * 0.25;
  for (const s of home.soldiers) {
    const u = s.userData;
    u.upper.rotation.x = -0.35 + Math.sin(t * 1.6 + s.id) * 0.02;
    u.body.position.y = Math.sin(t * 1.6 + s.id) * 0.01;
    u.head.rotation.y = Math.sin(t * 0.5 + s.id) * 0.25;
    animateSoldier(s, { dist: 0, moving: false, speed: 0, crouch: 0, pitch: -0.15, alive: true }, dt);
  }
  if (home.gun) { home.gun.rotation.y += dt * 0.6; home.gun.position.y = 1.4 + Math.sin(t * 1.5) * 0.04; }
  // Name plates
  const pl = $('plates'); let html = '';
  const v = new THREE.Vector3();
  home.soldiers.forEach((s, i) => {
    s.getWorldPosition(v); v.y += 2.25; v.project(homeCam);
    if (v.z > 1) return;
    const m = s.userData.label, x = (v.x * 0.5 + 0.5) * innerWidth, y = (-v.y * 0.5 + 0.5) * innerHeight;
    html += `<div class="plate" style="left:${x}px;top:${y}px"><div class="n">${esc(m.name)}${m.leader ? ' <span style="color:var(--gold)">♛</span>' : ''}</div><div class="g">LVL ${m.level || 1} · ${WEAPONS[m.primary || 'carbine'].name}</div></div>`;
  });
  pl.innerHTML = html;
}

canvas.addEventListener('pointerdown', (e) => { if (!G.active) home.drag = { x: e.clientX, r: home.platforms[0].rotation.y }; });
addEventListener('pointermove', (e) => { if (home.drag) home.platforms[0].rotation.y = home.drag.r + (e.clientX - home.drag.x) * 0.01; });
addEventListener('pointerup', () => (home.drag = null));

// ======================= Battlefield =======================
const THEMES = {
  grass: { sky: '#a9c4dc', fog: [70, 300], ground: TEX.grass, lane: TEX.dirt, hemi: ['#dbe8ff', '#4a4030', 1.0], sun: ['#fff3dc', 2.4], deco: 'pine', roof: '#5d5850' },
  sand:  { sky: '#e6d3ab', fog: [80, 340], ground: TEX.sand, lane: TEX.track, hemi: ['#fff1d6', '#6b5233', 1.1], sun: ['#ffe9c4', 2.7], deco: 'rocks', roof: '#a08a68' },
  ocean: { sky: '#9fd3ef', fog: [90, 380], ground: TEX.sand, lane: TEX.track, hemi: ['#f2fbff', '#6b5233', 1.1], sun: ['#fff4dc', 2.6], deco: 'palms', roof: '#a08a68' },
  beach: { sky: '#b4c4cf', fog: [80, 330], ground: TEX.sand, lane: TEX.dirt, hemi: ['#e8eef4', '#5b4a33', 1.05], sun: ['#fff0d8', 2.3], deco: 'rocks', roof: '#6b5a48' },
  city:  { sky: '#9aa3ab', fog: [60, 270], ground: TEX.asphalt, lane: TEX.road, hemi: ['#d8dde4', '#4a4a4c', 1.0], sun: ['#f0ece4', 1.9], deco: 'ruins', roof: '#55595e', mini: '#3d3f42' },
  jungle: { sky: '#a9c2a0', fog: [40, 210], ground: TEX.jungle, lane: TEX.dirt, hemi: ['#e2f0d8', '#3a4a26', 1.0], sun: ['#fff2d0', 2.1], deco: 'jungle', roof: '#8a6a3a', mini: '#24391c', boulder: '#5f6a52' },
  canyon: { sky: '#eda874', fog: [80, 330], ground: TEX.redsand, lane: TEX.track, hemi: ['#ffe0c4', '#6b3a22', 1.05], sun: ['#ffb27a', 2.3], deco: 'mesas', roof: '#8a5a3c', mini: '#6b3d26', redRock: true, boulder: '#a2583a' },
  docks: { sky: '#6a6f8c', fog: [70, 300], ground: TEX.asphalt, lane: TEX.road, hemi: ['#aab4d4', '#3a3440', 0.85], sun: ['#ffb37a', 1.7], deco: 'cranes', roof: '#4a4e58', mini: '#3a3d44' },
  snow:  { sky: '#c4ced8', fog: [45, 230], ground: TEX.snow, lane: TEX.slush, hemi: ['#e6eef8', '#5a6070', 1.15], sun: ['#f4f6ff', 1.8], deco: 'snowpine', roof: '#eef2f6', snow: true },
};
// Small seeded random generator so map decoration looks the same for everyone.
function prng(seed) { let x = (seed >>> 0) || 1; return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296); }

// Smooth, repeatable bumpiness from a position: the same point always moves the same way, so faces stay joined.
function bump(x, y, z) { return Math.sin(x * 0.9 + z * 0.37) * 0.5 + Math.sin(y * 1.3 + x * 0.55) * 0.35 + Math.sin(z * 1.1 - y * 0.6) * 0.3; }
const ROCK_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, metalness: 0 });
const ROCK_COLS = ['#5d6369', '#6b7177', '#565a5f', '#787d83', '#646a70'].map((c) => new THREE.Color(c));
const SNOW_COL = new THREE.Color('#eef3f7');
const RED_COLS = ['#9a4a2c', '#b05a34', '#8a4028', '#c26a3e', '#a5532f'].map((c) => new THREE.Color(c));
// Colour each triangle: snow where it faces up and sits above snowY (in local coordinates), varied rock greys elsewhere.
function paintRock(geo, snowY, seed, capY = Infinity, cols = ROCK_COLS) {
  const g2 = geo.index ? geo.toNonIndexed() : geo;
  const pos = g2.attributes.position, col = new Float32Array(pos.count * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), e = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    n.subVectors(b, a).cross(e.subVectors(c, a)).normalize();
    const cy = (a.y + b.y + c.y) / 3, h = Math.abs(Math.sin((a.x + b.z + c.y) * 12.9898 + seed) * 43758.5453) % 1;
    const snowy = (n.y > 0.3 && cy > snowY) || cy > capY; // snow settles on slopes facing up, and covers the peak
    const color = snowy ? SNOW_COL : cols[(h * cols.length) | 0];
    for (let j = 0; j < 3; j++) { col[(i + j) * 3] = color.r; col[(i + j) * 3 + 1] = color.g; col[(i + j) * 3 + 2] = color.b; }
  }
  g2.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g2.computeVertexNormals();
  return g2;
}

const JT_MATS = { trunk: new THREE.MeshStandardMaterial({ color: '#5b4632', roughness: 1 }), leaf: new THREE.MeshStandardMaterial({ color: '#2f5a24', roughness: 0.95, flatShading: true }), leaf2: new THREE.MeshStandardMaterial({ color: '#3d6e2a', roughness: 0.95, flatShading: true }) };
// Meshes for map pieces that aren't plain boxes (collision still uses the box).
function specialBox(b, th) {
  const g = new THREE.Group();
  g.position.set(b.x, 0, b.z);
  const rnd = prng(Math.round(b.x * 31 + b.z * 17 + b.h * 7));
  switch (b.kind) {
    case 'hedgehog': {
      // Czech hedgehog: three crossed steel beams.
      const steel = new THREE.MeshStandardMaterial({ color: '#4a4440', metalness: 0.6, roughness: 0.6 });
      for (let i = 0; i < 3; i++) { const bm = new THREE.Mesh(box(0.22, 2.3, 0.22), steel); bm.position.y = 0.75; bm.rotation.set(i === 0 ? 0.95 : i === 1 ? -0.95 : 0, rnd() * 0.3, i === 2 ? 0.95 : 0); bm.castShadow = true; g.add(bm); }
      return g;
    }
    case 'wire': {
      // Barbed wire on wooden stakes.
      const along = b.d > b.w, len = Math.max(b.w, b.d);
      for (let k = -len / 2; k <= len / 2; k += 2) { const st = M(box(0.1, 1, 0.1), '#5b4630'); st.position.set(along ? 0 : k, 0.5, along ? k : 0); g.add(st); }
      for (const y of [0.35, 0.65, 0.9]) { const w = M(box(along ? 0.04 : len, 0.04, along ? len : 0.04), '#5a5a58', { metalness: 0.7 }); w.position.y = y; g.add(w); }
      return g;
    }
    case 'pillbox': {
      // Concrete bunker with a dark firing slit.
      const bx = new THREE.Mesh(boxGeo(b.w, b.h, b.d, 2.5), MATS.concrete); bx.position.y = b.h / 2; bx.castShadow = bx.receiveShadow = true; g.add(bx);
      const top = new THREE.Mesh(boxGeo(b.w + 0.6, 0.5, b.d + 0.6, 2.5), MATS.concrete); top.position.y = b.h + 0.2; top.castShadow = true; g.add(top);
      const slit = M(box(0.05, 0.35, b.d * 0.7), '#111'); slit.position.set(-b.w / 2 - 0.01, b.h * 0.65, 0); g.add(slit);
      return g;
    }
    case 'hay': {
      // Round bales lying on their side, stacked to the box size.
      const r = Math.min(b.h / 2, 0.75), along = b.w >= b.d, len = along ? b.w : b.d, n = Math.max(1, Math.round(len / 1.6)), rows = Math.max(1, Math.round(b.h / (r * 2)));
      for (let row = 0; row < rows; row++) for (let i = 0; i < n; i++) {
        const bale = new THREE.Mesh(cyl(r, r, Math.min(along ? b.d : b.w, 1.6), 16), MATS.hay);
        bale.rotation[along ? 'x' : 'z'] = Math.PI / 2;
        const o = -len / 2 + (i + 0.5) * (len / n);
        bale.position.set(along ? o : 0, r + row * r * 2, along ? 0 : o);
        bale.castShadow = bale.receiveShadow = true; g.add(bale);
      }
      return g;
    }
    case 'fence': {
      const along = b.w >= b.d, len = along ? b.w : b.d;
      for (let i = 0; i <= Math.round(len / 1.5); i++) { const post = new THREE.Mesh(box(0.15, b.h, 0.15), MATS.fence); const o = -len / 2 + i * 1.5; post.position.set(along ? o : 0, b.h / 2, along ? 0 : o); post.castShadow = true; g.add(post); }
      for (const y of [0.4, 0.85]) { const rail = new THREE.Mesh(box(along ? len : 0.08, 0.12, along ? 0.08 : len), MATS.fence); rail.position.y = y; rail.castShadow = true; g.add(rail); }
      return g;
    }
    case 'silo': {
      const body = new THREE.Mesh(cyl(b.w / 2, b.w / 2, b.h, 20), new THREE.MeshStandardMaterial({ color: '#b8bcc0', metalness: 0.5, roughness: 0.45 }));
      body.position.y = b.h / 2; body.castShadow = true; g.add(body);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(b.w / 2, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#8e2f23', roughness: 0.6 }));
      dome.position.y = b.h; g.add(dome);
      return g;
    }
    case 'cliff': {
      // Low-poly rock: a subdivided box, narrowed toward the top and bumped by position (so faces stay joined),
      // coloured per facet with snow on the slopes that face up.
      const seg = (v) => Math.max(2, Math.round(v / 3));
      const geo = new THREE.BoxGeometry(b.w, b.h, b.d, seg(b.w), seg(b.h), seg(b.d));
      const pos = geo.attributes.position, ox = b.x, oz = b.z;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), ny = (y + b.h / 2) / b.h;
        const taper = 1 - ny * 0.45, k = ny > 0.02 ? 1 : 0.25;
        pos.setXYZ(i, x * taper + bump(x + ox, y, z + oz) * 0.9 * k, y + (ny > 0.02 ? bump(x + ox + 7, y, z + oz) * 0.9 : 0), z * taper + bump(z + oz, y + 3, x + ox) * 0.9 * k);
      }
      const rock = new THREE.Mesh(th.redRock ? paintRock(geo, Infinity, ox + oz, Infinity, RED_COLS) : paintRock(geo, -b.h * 0.1, ox + oz, b.h * 0.32), ROCK_MAT); rock.position.y = b.h / 2; rock.castShadow = rock.receiveShadow = true; g.add(rock);
      return g;
    }
    case 'trench': {
      // Earth berm with sandbags on top and a plank revetment on the inside.
      const berm = new THREE.Mesh(box(b.w + 0.6, b.h, b.d), new THREE.MeshStandardMaterial({ map: TEX.dirt, roughness: 1 }));
      berm.position.y = b.h / 2 - 0.05; berm.castShadow = berm.receiveShadow = true; g.add(berm);
      const bags = new THREE.Mesh(boxGeo(b.w + 0.3, 0.35, b.d, 1.1), MATS.sandbag); bags.position.y = b.h + 0.1; bags.castShadow = true; g.add(bags);
      for (let z = -b.d / 2 + 1; z < b.d / 2; z += 2.2) { const post = new THREE.Mesh(box(0.12, b.h, 0.12), MATS.fence); post.position.set(0, b.h / 2, z); g.add(post); }
      return g;
    }
    case 'jtree': {
      // Jungle tree: a thick trunk (the solid part) with buttress roots and a wide, layered canopy.
      const trunk = new THREE.Mesh(cyl(b.w * 0.35, b.w * 0.5, b.h, 8), JT_MATS.trunk); trunk.position.y = b.h / 2; trunk.castShadow = true; g.add(trunk);
      for (let k = 0; k < 4; k++) { const root = new THREE.Mesh(box(0.25, 1.2, 1.4), JT_MATS.trunk); const a = k * Math.PI / 2 + rnd(); root.position.set(Math.sin(a) * b.w * 0.55, 0.5, Math.cos(a) * b.w * 0.55); root.rotation.y = a; g.add(root); }
      for (let k = 0; k < 3; k++) {
        const c = new THREE.Mesh(new THREE.SphereGeometry(2.6 + rnd() * 1.4, 8, 6), k % 2 ? JT_MATS.leaf2 : JT_MATS.leaf);
        c.scale.y = 0.55; c.position.set((rnd() - 0.5) * 2.5, b.h - 0.5 + k * 0.9, (rnd() - 0.5) * 2.5); c.castShadow = true; g.add(c);
      }
      return g;
    }
    case 'boulder': {
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: th.boulder || '#777b80', roughness: 1, flatShading: true }));
      r.scale.set(b.w / 2, b.h / 2, b.d / 2); r.position.y = b.h / 2; r.rotation.y = rnd() * 6; r.castShadow = r.receiveShadow = true; g.add(r);
      if (th.snow) { const sn = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 3), new THREE.MeshStandardMaterial({ color: '#f3f6f9' })); sn.scale.set(b.w / 2.4, b.h / 3, b.d / 2.4); sn.position.y = b.h * 0.55; g.add(sn); }
      return g;
    }
    case 'wreck': {
      // Burned-out tank.
      const t = makeTank(rnd() < 0.5 ? 0 : 1, 'tank');
      t.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.setHex(0x2b2a28); o.material.roughness = 1; } });
      t.userData.turret.rotation.y = 0.6 + rnd(); t.userData.gunPivot.rotation.x = -0.12;
      t.rotation.y = b.w >= b.d ? Math.PI / 2 : 0; t.rotation.z = 0.06;
      g.add(t); g.userData.smoke = true;
      return g;
    }
    case 'pwreck': {
      // Crashed plane: broken fuselage, a snapped wing, a tail fin.
      const dark = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 1 });
      const fus = new THREE.Mesh(cyl(0.6, 0.4, 5, 12), dark('#3a3d3a')); fus.rotation.set(Math.PI / 2, 0, 0.15); fus.position.set(0, 0.55, 0); fus.rotation.z = 0.3; g.add(fus);
      const wing = new THREE.Mesh(box(4.5, 0.16, 1.7), dark('#454843')); wing.position.set(-1.6, 0.3, -0.6); wing.rotation.set(0.1, 0.4, -0.2); g.add(wing);
      const wing2 = new THREE.Mesh(box(2.6, 0.16, 1.6), dark('#454843')); wing2.position.set(2.2, 0.15, 1.2); wing2.rotation.set(-0.1, -0.7, 0.35); g.add(wing2);
      const fin = new THREE.Mesh(box(0.12, 1.3, 1.1), dark('#2f312e')); fin.position.set(0.4, 0.9, 2.4); fin.rotation.z = 0.5; g.add(fin);
      for (const m of [fus, wing, wing2, fin]) { m.castShadow = true; m.receiveShadow = true; }
      if (b.w >= b.d) g.rotation.y = Math.PI / 2;
      g.userData.smoke = true;
      return g;
    }
    case 'rubble': {
      const mats = ['#6f6b64', '#5c5852', '#807a71', '#4d4a45'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 1, flatShading: true }));
      for (let i = 0; i < 14; i++) {
        const sz = 0.3 + rnd() * 0.8, p = new THREE.Mesh(box(sz * (1 + rnd()), sz * 0.6, sz), mats[i % 4]);
        p.position.set((rnd() - 0.5) * b.w, sz * 0.3 + rnd() * (b.h - sz * 0.3) * 0.6, (rnd() - 0.5) * b.d); p.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
        p.castShadow = p.receiveShadow = true; g.add(p);
      }
      return g;
    }
  }
  return null;
}
const SHADOW_R = 75; // half-size of the shadow box around the camera, metres (see followShadow)
const world = { id: null, group: null, flags: [], rings: [], banners: [], snow: null };
// Builds (or reuses) the 3D battlefield for a map. Returns the compiled map.
function buildWorld(mapId) {
  const map = FL.MAPS[mapId] || FL.MAPS.fields;
  if (world.id === map.id) return map;
  if (world.group) { scene.remove(world.group); world.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
  const g = new THREE.Group();
  Object.assign(world, { id: map.id, group: g, flags: [], rings: [], banners: [], snow: null, smokers: [], sea: null, sky: null });
  const th = THEMES[map.theme];
  scene.background = new THREE.Color(th.sky);
  scene.fog = new THREE.Fog(th.sky, th.fog[0], th.fog[1]);
  // The sky's reflections now light things too, so the flat ambient fill is turned down to match.
  g.add(new THREE.HemisphereLight(th.hemi[0], th.hemi[1], th.hemi[2] * 0.7));
  const sun = new THREE.DirectionalLight(th.sun[0], th.sun[1]);
  // The shadow box follows the camera (followShadow), so only what's near you is drawn into the shadow map.
  const sunR = 160;
  sun.position.set(-50, 90, 35).setLength(sunR); sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -SHADOW_R, right: SHADOW_R, top: SHADOW_R, bottom: -SHADOW_R, near: 5, far: sunR * 2 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  g.add(sun, sun.target);
  world.sun = sun; world.sunOff = sun.position.clone();
  perf.cap = 1; // a new map gets another go at full resolution
  // Gradient sky with the sun and drifting clouds; its horizon is the fog colour, so distant ground fades into it.
  world.sky = themeSky(th, sun.position, map.theme);
  g.add(world.sky);
  if (scene.environment) scene.environment.dispose(); // the previous map's
  scene.environment = skyEnvironment(renderer, world.sky);
  scene.environmentIntensity = 0.45;

  const GW = map.cliffs ? map.hx * 2 + 0.5 : map.hx * 2 + 260, GH = map.hz * 2 + 260;
  th.ground.repeat.set(GW / 4.4, GH / 4.4);
  const groundGeo = new THREE.PlaneGeometry(GW, GH, 64, 64);
  tintGround(groundGeo, map.id.length);
  const ground = new THREE.Mesh(groundGeo, mat(th.ground));
  ground.material = ground.material.clone(); ground.material.vertexColors = true; // its own copy: the tint is ground-only
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  g.add(ground);
  const tufts = { grass: ['#b4d070', 9000], jungle: ['#8fbf5a', 9000], beach: ['#d8c88a', 2500] }[map.theme]; // light: the upright blades catch less sun than the ground
  if (tufts && !map.sea) g.add(grassTufts(map, tufts[0], tufts[1], canvasTex));
  const laneLen = map.laneXs[map.laneXs.length - 1] - map.laneXs[0] + 40;
  th.lane.repeat.set(laneLen / 4, 1.5);
  const laneMat = mat(th.lane, { polygonOffset: true, polygonOffsetFactor: -2 });
  for (const z of map.sea ? [] : map.lanes) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(laneLen, 6), laneMat);
    strip.rotation.x = -Math.PI / 2; strip.position.set(0, 0.01, z); strip.receiveShadow = true; g.add(strip);
  }
  let ci = 0;
  const roofMat = new THREE.MeshStandardMaterial({ color: th.roof, roughness: 0.9 });
  for (const b of map.boxes) {
    if (map.sea && b.kind === 'wall' && b.x < -map.hx) continue; // open sea behind the landing beach (still solid)
    if (map.cliffs && b.kind === 'wall' && Math.abs(b.x) > map.hx) continue; // the cliff edge (still solid)
    const special = specialBox(b, th);
    if (special) { g.add(special); if (special.userData.smoke) world.smokers.push(special.position.clone()); continue; }
    const m = b.kind === 'container' ? MATS.container[ci++ % 3] : MATS[b.kind];
    const mesh = new THREE.Mesh(boxGeo(b.w, b.h, b.d, TEX_SCALE[b.kind]), m);
    mesh.position.set(b.x, b.h / 2, b.z);
    mesh.castShadow = true; mesh.receiveShadow = true;
    g.add(mesh);
    if (b.kind === 'building' || b.kind === 'barn' || (th.snow && b.kind !== 'wall' && b.kind !== 'sandbag')) {
      const roof = new THREE.Mesh(box(b.w + 0.4, b.kind === 'building' ? 0.25 : 0.12, b.d + 0.4), b.kind === 'building' ? roofMat : new THREE.MeshStandardMaterial({ color: '#f2f5f8', roughness: 0.95 }));
      roof.position.set(b.x, b.h + 0.06, b.z); roof.castShadow = true; g.add(roof);
    }
  }
  // Trench floors: a muddy strip between each pair of berms.
  const mudMat = new THREE.MeshStandardMaterial({ color: map.theme === 'snow' ? '#7d756a' : '#5a4630', roughness: 1, polygonOffset: true, polygonOffsetFactor: -3 });
  for (const tr of map.trenches) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(2.6, tr.z1 - tr.z0), mudMat); f.rotation.x = -Math.PI / 2; f.position.set(tr.x, 0.02, (tr.z0 + tr.z1) / 2); f.receiveShadow = true; g.add(f);
  }
  if (map.cliffs) {
    // Ladder Addition: the battlefield is a plateau; at each end a sheer rock face drops to the valley.
    const H = map.cliffs;
    for (const sx of [-1, 1]) {
      const valley = new THREE.Mesh(new THREE.PlaneGeometry(300, GH), mat(TEX.snow)); TEX.snow.repeat.set(60, 80);
      valley.rotation.x = -Math.PI / 2; valley.position.set(sx * (map.hx + 150), -H, 0); valley.receiveShadow = true; g.add(valley);
      const geo = new THREE.BoxGeometry(6, H, GH, 2, 10, 90), pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), ox = sx * map.hx;
        pos.setXYZ(i, x + bump(ox, y * 0.7, z * 0.6) * 1.6, y, z + bump(z * 0.5, y, ox) * 0.6);
      }
      const face = new THREE.Mesh(paintRock(geo, H, sx * 31, H / 2 - 0.8), ROCK_MAT);
      face.position.set(sx * (map.hx - 3.8), -H / 2 + 0.02, 0); face.castShadow = face.receiveShadow = true; g.add(face); // outer surface at the edge, so ladders lean on it
    }
  }
  world.cap = null;
  if (map.capture) {
    // D-Day objective: the defenders' flag on a pole inside a big capture ring.
    const C = map.capture;
    const ring = new THREE.Mesh(new THREE.RingGeometry(C.r - 0.5, C.r, 64), new THREE.MeshBasicMaterial({ color: TEAM_HEX[1], transparent: true, opacity: 0.75, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(C.x, 0.05, C.z); g.add(ring);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(C.r - 0.5, 64), new THREE.MeshBasicMaterial({ color: TEAM_HEX[0], transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }));
    disc.rotation.x = -Math.PI / 2; disc.position.set(C.x, 0.04, C.z); disc.scale.setScalar(0.001); g.add(disc);
    const f = makeFlag(1); f.position.set(C.x, 0, C.z); f.scale.setScalar(1.8); g.add(f); world.banners.push(f);
    world.cap = { ring, disc, flag: f };
  }
  world.mines = [];
  if (map.mines && map.mines.length) {
    // Landmines: just a rusty disc and a pressure prong poking out of the sand.
    const mineMat = new THREE.MeshStandardMaterial({ color: '#4d4a3e', metalness: 0.5, roughness: 0.7 });
    for (const mn of map.mines) {
      const g2 = new THREE.Group();
      const disc = new THREE.Mesh(cyl(0.3, 0.34, 0.1, 12), mineMat); disc.position.y = 0.03; g2.add(disc);
      const prong = new THREE.Mesh(cyl(0.04, 0.04, 0.12, 6), mineMat); prong.position.y = 0.12; g2.add(prong);
      g2.position.set(mn.x, 0, mn.z); g.add(g2); world.mines.push(g2);
    }
  }
  if (map.sea) {
    // D-Day: open sea to the west of the beach, out to the horizon.
    const x1 = map.water.x1, ww = 420, wd = map.hz * 2 + 400;
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(ww, wd, 60, 40), new THREE.MeshStandardMaterial({ color: '#3d6f86', roughness: 0.3, metalness: 0.15, transparent: true, opacity: 0.95 }));
    sea.rotation.x = -Math.PI / 2; sea.position.set(x1 - ww / 2, 0.12, 0); g.add(sea);
    world.sea = sea; world.seaBase = sea.geometry.attributes.position.array.slice();
    const surf = new THREE.Mesh(new THREE.PlaneGeometry(4, wd), new THREE.MeshBasicMaterial({ color: '#e9f2f4', transparent: true, opacity: 0.6 }));
    surf.rotation.x = -Math.PI / 2; surf.position.set(x1 + 1, 0.14, 0); g.add(surf);
    // Grass inland, behind the seawall.
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(map.hx + 200, wd), mat(TEX.grass, { polygonOffset: true, polygonOffsetFactor: -1 }));
    TEX.grass.repeat.set(60, 80);
    grass.rotation.x = -Math.PI / 2; grass.position.set(-54 + (map.hx + 200) / 2, 0.01, 0); grass.receiveShadow = true; g.add(grass);
    // Warships offshore, shelling the coast.
    for (let i = 0; i < 4; i++) { const sh = makeShip(0, i % 2 ? 'destroyer' : 'battleship'); sh.position.set(x1 - 120 - i * 25, 0, -120 + i * 80); sh.rotation.y = Math.PI / 2 * (i % 2 ? 1 : -1); g.add(sh); }
  } else if (map.water) {
    const W = map.water, ww = W.x1 - W.x0, wd = map.hz * 2;
    // Beaches along both shores.
    for (const x of [W.x0, W.x1]) {
      const beach = new THREE.Mesh(new THREE.PlaneGeometry(14, wd), new THREE.MeshStandardMaterial({ color: '#e2cf9c', roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 }));
      beach.rotation.x = -Math.PI / 2; beach.position.set(x, 0.015, 0); beach.receiveShadow = true; g.add(beach);
    }
    // The sea (gently waving, see updateFx).
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(ww, wd, 48, 32), new THREE.MeshStandardMaterial({ color: '#2a7fb0', roughness: 0.25, metalness: 0.15, transparent: true, opacity: 0.92 }));
    sea.rotation.x = -Math.PI / 2; sea.position.set(0, 0.12, 0); sea.receiveShadow = true; g.add(sea); // waves stay above the ground below
    world.sea = sea; world.seaBase = sea.geometry.attributes.position.array.slice();
    // Causeways across the water: a concrete deck with rails and pillars.
    const deckMat = new THREE.MeshStandardMaterial({ map: TEX.concrete, roughness: 0.9 });
    for (const bz of W.bridges) {
      const deck = new THREE.Mesh(box(ww + 10, 0.3, W.bw * 2), deckMat); deck.position.set(0, 0.15, bz); deck.receiveShadow = true; g.add(deck);
      for (const sz of [-1, 1]) { const rail = M(box(ww + 10, 0.5, 0.15), '#8d8a80'); rail.position.set(0, 0.55, bz + sz * (W.bw - 0.2)); g.add(rail); }
      for (let x = W.x0 + 6; x < W.x1; x += 14) for (const sz of [-1, 1]) { const pil = M(box(0.8, 3, 0.8), '#6f6c64'); pil.position.set(x, -1.2, bz + sz * (W.bw - 1)); g.add(pil); }
    }
  }
  if (map.theme === 'grass') {
    // Farmland: crop fields between the lanes.
    const cropMat = mat(TEX.crops, { polygonOffset: true, polygonOffsetFactor: -1 });
    TEX.crops.repeat.set(4, 3);
    for (const [x, z, w, d] of [[-60, -44, 26, 14], [60, 44, 26, 14], [-60, 44, 26, 14], [60, -44, 26, 14], [-20, 16, 18, 10], [20, -16, 18, 10], [-75, 16, 14, 10], [75, -16, 14, 10]]) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(w * map.scale, d * map.scale), cropMat); f.rotation.x = -Math.PI / 2; f.position.set(x * map.scale, 0.012, z * map.scale); f.receiveShadow = true; g.add(f);
    }
  }
  // Scenery outside the walls.
  if (th.snow) {
    // Mountain range around the pass: the same low-poly rock with snowy upper slopes.
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2, rx = map.hx + 30 + Math.random() * 50, rz = map.hz + 30 + Math.random() * 40;
      const hgt = 35 + Math.random() * 55, rad = 18 + Math.random() * 22;
      const geo = new THREE.ConeGeometry(rad, hgt, 9, 5);
      const pos = geo.attributes.position, cx = Math.cos(a) * rx, cz = Math.sin(a) * rz;
      for (let k = 0; k < pos.count; k++) {
        const x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k), top = y > hgt / 2 - 0.01;
        if (!top) pos.setXYZ(k, x + bump(x + cx, y, z + cz) * rad * 0.08, y + bump(x + cx + 3, y, z + cz) * 2, z + bump(z + cz, y, x + cx) * rad * 0.08);
      }
      const mtn = new THREE.Mesh(paintRock(geo, -hgt * 0.05, cx + cz, hgt * 0.18), ROCK_MAT);
      if (map.cliffs && Math.abs(cx) > map.hx && Math.abs(cx) - rad < map.hx + 70) continue; // open valley below the cliffs
      mtn.position.set(cx, hgt / 2 - 2 - (map.cliffs && Math.abs(cx) > map.hx ? map.cliffs : 0), cz); mtn.rotation.y = Math.random() * 6; g.add(mtn);
    }
  }
  if (th.deco === 'palms') {
    // Palm trees around the coast.
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#8a6a44', roughness: 1 }), leafMat = new THREE.MeshStandardMaterial({ color: '#3f8a3a', roughness: 0.9, side: THREE.DoubleSide });
    for (let i = 0; i < 110; i++) {
      const a = (i / 110) * Math.PI * 2, rx = map.hx + 12 + Math.random() * 35, rz = map.hz + 12 + Math.random() * 35;
      const x = Math.cos(a) * rx, z = Math.sin(a) * rz, h = 6 + Math.random() * 5, palm = new THREE.Group();
      const trunk = new THREE.Mesh(cyl(0.25, 0.4, h, 7), trunkMat); trunk.position.y = h / 2; trunk.rotation.z = (Math.random() - 0.5) * 0.3; palm.add(trunk);
      for (let k = 0; k < 6; k++) { const leaf = new THREE.Mesh(box(0.9, 0.06, 3.6), leafMat); const ang = (k / 6) * Math.PI * 2; leaf.position.set(Math.sin(ang) * 1.6, h - 0.3, Math.cos(ang) * 1.6); leaf.rotation.set(-0.45, ang, 0); palm.add(leaf); }
      palm.position.set(x, 0, z); g.add(palm);
    }
  } else if (th.deco === 'ruins') {
    // Ruined city blocks all around: broken buildings of different heights.
    const ruinMats = ['#7c7a74', '#8f8b82', '#6a6862', '#9a8f80'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 }));
    for (let i = 0; i < 70; i++) {
      const a = (i / 70) * Math.PI * 2, rx = map.hx + 18 + Math.random() * 45, rz = map.hz + 18 + Math.random() * 40;
      const w = 8 + Math.random() * 10, d = 8 + Math.random() * 10, h = 6 + Math.random() * 22;
      const b = new THREE.Mesh(box(w, h, d), ruinMats[i % 4]); b.position.set(Math.cos(a) * rx, h / 2, Math.sin(a) * rz); b.rotation.y = Math.random() * 0.3; b.castShadow = true; g.add(b);
      if (i % 3 === 0) { const top = new THREE.Mesh(box(w * 0.5, h * 0.3, d * 0.6), ruinMats[(i + 1) % 4]); top.position.set(b.position.x + w * 0.2, h + h * 0.15, b.position.z); top.rotation.z = 0.25; g.add(top); } // broken top
      for (let k = 0; k < Math.floor(h / 4); k++) { const win = M(box(w * 0.7, 0.9, d + 0.05), '#2a2c30'); win.position.set(b.position.x, 2.5 + k * 4, b.position.z); win.rotation.y = b.rotation.y; win.castShadow = false; g.add(win); }
    }
  } else if (th.deco === 'jungle') {
    // Dense jungle all the way round, palms mixed in.
    const trunkMat = JT_MATS.trunk, palmLeaf = new THREE.MeshStandardMaterial({ color: '#3f8a3a', roughness: 0.9, side: THREE.DoubleSide });
    const canopyGeo = new THREE.SphereGeometry(4, 8, 6);
    for (let i = 0; i < 170; i++) {
      const a = (i / 170) * Math.PI * 2, rx = map.hx + 8 + Math.random() * 45, rz = map.hz + 8 + Math.random() * 40;
      const x = Math.cos(a) * rx, z = Math.sin(a) * rz, h = 8 + Math.random() * 8;
      if (i % 4 === 0) {
        const palm = new THREE.Group();
        const trunk = new THREE.Mesh(cyl(0.25, 0.4, h, 7), trunkMat); trunk.position.y = h / 2; trunk.rotation.z = (Math.random() - 0.5) * 0.3; palm.add(trunk);
        for (let k = 0; k < 6; k++) { const leaf = new THREE.Mesh(box(0.9, 0.06, 3.6), palmLeaf); const ang = (k / 6) * Math.PI * 2; leaf.position.set(Math.sin(ang) * 1.6, h - 0.3, Math.cos(ang) * 1.6); leaf.rotation.set(-0.45, ang, 0); palm.add(leaf); }
        palm.position.set(x, 0, z); g.add(palm);
        continue;
      }
      const tr = new THREE.Mesh(cyl(0.5, 0.8, h, 7), trunkMat); tr.position.set(x, h / 2, z); g.add(tr);
      const c = new THREE.Mesh(canopyGeo, i % 2 ? JT_MATS.leaf : JT_MATS.leaf2); c.position.set(x, h + 1, z); c.scale.set(1 + Math.random() * 0.6, 0.6, 1 + Math.random() * 0.6); g.add(c);
    }
  } else if (th.deco === 'mesas') {
    // Towering red mesas around the canyon.
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2, rx = map.hx + 30 + Math.random() * 50, rz = map.hz + 30 + Math.random() * 40;
      const hgt = 25 + Math.random() * 40, rad = 14 + Math.random() * 18, cx = Math.cos(a) * rx, cz = Math.sin(a) * rz;
      const geo = new THREE.CylinderGeometry(rad * 0.75, rad, hgt, 9, 4), pos = geo.attributes.position;
      for (let k = 0; k < pos.count; k++) { const x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k); pos.setXYZ(k, x + bump(x + cx, y, z + cz) * rad * 0.07, y, z + bump(z + cz, y, x + cx) * rad * 0.07); }
      const mesa = new THREE.Mesh(paintRock(geo, Infinity, cx + cz, Infinity, RED_COLS), ROCK_MAT); mesa.position.set(cx, hgt / 2 - 1, cz); mesa.rotation.y = Math.random() * 6; g.add(mesa);
    }
  } else if (th.deco === 'cranes') {
    // Shipyard: container stacks and gantry cranes all around, lamp posts glowing in the dusk.
    const yellow = new THREE.MeshStandardMaterial({ color: '#d9a62a', roughness: 0.6, metalness: 0.4 });
    for (let i = 0; i < 80; i++) {
      const a = (i / 80) * Math.PI * 2, rx = map.hx + 14 + Math.random() * 40, rz = map.hz + 14 + Math.random() * 35;
      const n = 1 + ((Math.random() * 3) | 0), c = new THREE.Mesh(boxGeo(6, 2.6 * n, 2.6, 2.6), MATS.container[i % 3]);
      c.position.set(Math.cos(a) * rx, 1.3 * n, Math.sin(a) * rz); c.rotation.y = Math.round(Math.random()) * Math.PI / 2; c.castShadow = true; g.add(c);
    }
    for (let i = 0; i < 8; i++) {
      const x = (i % 4 - 1.5) * map.hx * 0.55, z = (i < 4 ? -1 : 1) * (map.hz + 26), crane = new THREE.Group();
      for (const lx of [-5, 5]) for (const lz of [-4, 4]) { const leg = new THREE.Mesh(box(0.8, 24, 0.8), yellow); leg.position.set(lx, 12, lz); crane.add(leg); }
      const beam = new THREE.Mesh(box(1.2, 1.6, 34), yellow); beam.position.set(0, 24.5, (i < 4 ? 8 : -8)); crane.add(beam);
      for (const lx of [-5, 5]) { const top = new THREE.Mesh(box(0.8, 1, 10), yellow); top.position.set(lx, 23.5, 0); crane.add(top); }
      const cab = M(box(3, 2.5, 3), '#3a3d44'); cab.position.set(0, 22, 0); crane.add(cab);
      crane.position.set(x, 0, z); g.add(crane);
    }
    const bulb = new THREE.MeshBasicMaterial({ color: '#ffd89a' });
    for (let i = 0; i < 24; i++) {
      const x = (i % 12 - 5.5) * map.hx / 6, z = (i < 12 ? -1 : 1) * (map.hz + 5); // just outside the walls
      const pole = M(cyl(0.12, 0.15, 7, 6), '#2a2c30'); pole.position.set(x, 3.5, z); g.add(pole);
      const lamp = new THREE.Mesh(box(0.8, 0.3, 0.5), bulb); lamp.position.set(x, 7, z); g.add(lamp);
    }
  } else if (th.deco === 'rocks') {
    const rockMat = new THREE.MeshStandardMaterial({ color: '#b08458', roughness: 1, flatShading: true });
    const duneMat = new THREE.MeshStandardMaterial({ color: '#d6b67e', roughness: 1 });
    for (let i = 0; i < 70; i++) {
      const a = (i / 70) * Math.PI * 2, rx = map.hx + 16 + Math.random() * 40, rz = map.hz + 16 + Math.random() * 40;
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(2 + Math.random() * 4, 0), i % 3 ? rockMat : duneMat);
      r.position.set(Math.cos(a) * rx, i % 3 ? 1.5 : -1, Math.sin(a) * rz);
      r.scale.set(1 + Math.random() * 2, i % 3 ? 0.6 + Math.random() : 0.5, 1 + Math.random() * 2);
      r.rotation.y = Math.random() * 6;
      if (map.sea && r.position.x < map.water.x1 + 10) continue; // nothing sticking out of the D-Day sea
      g.add(r);
    }
  } else {
    const leaf = th.deco === 'snowpine' ? '#e9eef2' : '#2f4a24';
    const treeMat = new THREE.MeshStandardMaterial({ color: leaf, roughness: 1 });
    const treeMat2 = new THREE.MeshStandardMaterial({ color: '#2c4428', roughness: 1 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#4a3826', roughness: 1 });
    const treeGeo = new THREE.ConeGeometry(2.2, 7, 7), trunkGeo = cyl(0.25, 0.3, 2, 6);
    for (let i = 0; i < 130; i++) {
      const a = (i / 130) * Math.PI * 2, rx = map.hx + 14 + Math.random() * 30, rz = map.hz + 14 + Math.random() * 30;
      const x = Math.cos(a) * rx, z = Math.sin(a) * rz, sc = 0.8 + Math.random() * 0.8, dy = map.cliffs && Math.abs(x) > map.hx ? -map.cliffs : 0;
      if (dy && Math.abs(x) < map.hx + 34) continue; // keep the foot of the cliff clear
      const t = new THREE.Mesh(treeGeo, th.deco === 'snowpine' && i % 3 ? treeMat2 : treeMat); t.position.set(x, 4.5 * sc + dy, z); t.scale.setScalar(sc); g.add(t);
      const tr = new THREE.Mesh(trunkGeo, trunkMat); tr.position.set(x, 1 * sc + dy, z); tr.scale.setScalar(sc); g.add(tr);
    }
  }
  // Bases: capture rings + flags (CTF only), banners, vehicle pads.
  for (let t = 0; t < 2; t++) {
    const B = map.base[t];
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.2, 40), new THREE.MeshBasicMaterial({ color: TEAM_HEX[t], transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(B.x, 0.03, B.z); g.add(ring); world.rings.push(ring);
    const f = makeFlag(t); g.add(f); world.flags.push(f);
    const fp = new THREE.Mesh(cyl(0.6, 0.7, 0.2, 16), new THREE.MeshStandardMaterial({ color: '#555', metalness: 0.5 }));
    fp.position.set(B.x, 0.1, B.z); g.add(fp); world.rings.push(fp);
    for (const z of [-map.spawn[2] + 2, map.spawn[2] - 2]) {
      const b = makeFlag(t); b.position.set((t ? 1 : -1) * (map.spawn[1] + 2), 0, z); b.scale.setScalar(1.6); g.add(b);
      world.banners.push(b);
    }
    // Air base behind the wall: runway, hangars, control tower.
    const A = map.air[t], sx = t ? 1 : -1, rl = A.z1 - A.z0;
    if (!map.noAir) {
    const runway = new THREE.Mesh(new THREE.PlaneGeometry(16, rl), new THREE.MeshStandardMaterial({ color: '#3b3d40', roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2 }));
    runway.rotation.x = -Math.PI / 2; runway.position.set(A.x, 0.02, (A.z0 + A.z1) / 2); runway.receiveShadow = true; g.add(runway);
    for (let z = A.z0 + 8; z < A.z1 - 4; z += 9) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 4.5), new THREE.MeshBasicMaterial({ color: '#e8e8e8' }));
      dash.rotation.x = -Math.PI / 2; dash.position.set(A.x, 0.04, z); g.add(dash);
    }
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(22, 30), new THREE.MeshStandardMaterial({ color: '#55585b', roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1 }));
    apron.rotation.x = -Math.PI / 2; apron.position.set(A.x + sx * 17, 0.015, A.z0 + 14); g.add(apron);
    for (const hz of [A.z0 + 34, A.z0 + 58]) {
      const hangar = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 14, 16, 1, false, 0, Math.PI), new THREE.MeshStandardMaterial({ color: '#7d8178', metalness: 0.3, roughness: 0.6, side: THREE.DoubleSide }));
      hangar.rotation.z = Math.PI / 2; hangar.rotation.y = Math.PI / 2; hangar.position.set(A.x + sx * 24, 0, hz); hangar.castShadow = true; g.add(hangar);
    }
    const tower = M(box(4, 12, 4), '#8d8a80'); tower.position.set(A.x + sx * 22, 6, A.z0 + 80 > A.z1 ? A.z1 - 10 : A.z0 + 80); g.add(tower);
    const cab = M(box(5.5, 3, 5.5), '#6fa3c4', { metalness: 0.5, roughness: 0.2 }); cab.position.set(tower.position.x, 13.5, tower.position.z); g.add(cab);
    const sock = makeFlag(t); sock.position.set(A.x - sx * 12, 0, A.z0 + 20); g.add(sock); world.banners.push(sock);
    }
    // Outposts: forward spawn points (sandbags + team flag).
    for (const o of map.outposts[t]) {
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        if (Math.abs(a - (t ? Math.PI : 0)) < 0.5) continue; // opening toward the front
        const bag = M(box(1.4, 0.7, 0.7), '#a38b5c'); bag.position.set(o.x + Math.cos(a) * 4, 0.35, o.z + Math.sin(a) * 4); bag.rotation.y = -a + Math.PI / 2; g.add(bag);
      }
      const f = makeFlag(t); f.position.set(o.x, 0, o.z); g.add(f); world.banners.push(f);
    }
    for (const pd of map.pads[t]) {
      if (pd.air || pd.type === 'aa' || pd.ship) continue;
      const big = pd.type === 'plane';
      const slab = new THREE.Mesh(box(big ? 11 : 7, 0.06, big ? 11 : 7), new THREE.MeshStandardMaterial({ color: '#6b6b66', roughness: 0.9 }));
      slab.position.set(pd.x, 0.03, pd.z); slab.receiveShadow = true; g.add(slab);
      const mark = new THREE.Mesh(new THREE.RingGeometry(big ? 4.2 : 2.7, big ? 4.6 : 3, 32), new THREE.MeshBasicMaterial({ color: '#f2c94c', side: THREE.DoubleSide }));
      mark.rotation.x = -Math.PI / 2; mark.position.set(pd.x, 0.07, pd.z); g.add(mark);
    }
  }
  if (th.snow) {
    const n = 2500, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - 0.5) * 120; pos[i * 3 + 1] = Math.random() * 40; pos[i * 3 + 2] = (Math.random() - 0.5) * 120; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    // Fixed on-screen size, so a flake right next to the camera can't blot out the view.
    world.snow = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#ffffff', size: 1.7 * Math.min(2, devicePixelRatio || 1), sizeAttenuation: false, transparent: true, opacity: 0.8, depthWrite: false }));
    g.add(world.snow);
  }
  scene.add(g);
  return map;
}

// ======================= Effects =======================
const fx = { tracers: [], sprites: [], rockets: new Map(), shake: 0 };
const tracerGeo = cyl(1, 1, 1, 5); tracerGeo.rotateX(Math.PI / 2); tracerGeo.translate(0, 0, 0.5);
function tracer(from, to, color = '#ffd98a', width = 0.018) {
  let t = fx.tracers.find((x) => !x.visible);
  if (!t) {
    if (fx.tracers.length > 120) return;
    t = new THREE.Mesh(tracerGeo, new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    scene.add(t); fx.tracers.push(t);
  }
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, len = Math.hypot(dx, dy, dz);
  if (len < 0.01) return;
  t.visible = true; t.material.color.set(color); t.material.opacity = 1;
  t.position.copy(from); t.lookAt(to); t.scale.set(width, width, len);
  t.userData.life = 0.07;
}
function sprite(tex, pos, size, life, opts = {}) {
  let s = fx.sprites.find((x) => !x.visible && x.userData.tex === tex);
  if (!s) {
    if (fx.sprites.length > 260) return null;
    s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    s.userData.tex = tex; scene.add(s); fx.sprites.push(s);
  }
  s.visible = true;
  s.position.copy(pos);
  s.material.blending = opts.add ? THREE.AdditiveBlending : THREE.NormalBlending;
  s.material.color.set(opts.color || '#ffffff');
  s.material.opacity = opts.opacity ?? 1;
  Object.assign(s.userData, { life, max: life, size, grow: opts.grow || 0, rise: opts.rise || 0, op: opts.opacity ?? 1 });
  s.scale.setScalar(size);
  return s;
}
function explosion(p, r = 5.5) {
  const v = new THREE.Vector3(p[0], p[1], p[2]), k = r / 5.5;
  sprite(glowTex, v, 3 * k, 0.35 + 0.1 * k, { add: true, grow: 9 * k });
  for (let i = 0; i < 6 + 3 * k; i++) sprite(smokeTex, v.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2 * k, Math.random() * 1.5 * k, (Math.random() - 0.5) * 2 * k)), 1.5 * k, 1.6 + k * 0.5, { color: '#3d3a36', opacity: 0.75, grow: 2.5 * k, rise: 1.2 });
  const d = camera.position.distanceTo(v);
  fx.shake = Math.max(fx.shake, Math.max(0, 1 - d / (30 * k)));
  Snd.boom(d / k);
}
function updateFx(dt) {
  for (const t of fx.tracers) if (t.visible) { t.userData.life -= dt; t.material.opacity = Math.max(0, t.userData.life / 0.07); if (t.userData.life <= 0) t.visible = false; }
  for (const s of fx.sprites) {
    if (!s.visible) continue;
    const u = s.userData; u.life -= dt;
    if (u.life <= 0) { s.visible = false; continue; }
    const k = u.life / u.max;
    s.material.opacity = u.op * k;
    s.scale.setScalar(u.size + u.grow * (1 - k));
    s.position.y += u.rise * dt;
  }
  fx.shake *= Math.pow(0.02, dt);
  if (world.sea) {
    const pos = world.sea.geometry.attributes.position, b = world.seaBase, t = now();
    for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(t * 1.2 + b[i * 3] * 0.12) * 0.055 + Math.cos(t * 0.9 + b[i * 3 + 1] * 0.15) * 0.045);
    pos.needsUpdate = true;
  }
  // Wrecks smoulder.
  for (const p of world.smokers || []) if (Math.random() < dt * 1.2) sprite(smokeTex, p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, 1.5, (Math.random() - 0.5) * 2)), 1.2, 3, { color: '#3a3836', opacity: 0.45, grow: 3, rise: 1.6 });
  if (world.snow) {
    const pos = world.snow.geometry.attributes.position, c = camera.position;
    world.snow.position.set(Math.round(c.x / 4) * 4, 0, Math.round(c.z / 4) * 4);
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) - dt * (2 + (i % 5) * 0.3);
      if (y < 0) y += 40;
      pos.setY(i, y); pos.setX(i, pos.getX(i) + Math.sin(y + i) * dt * 0.3);
    }
    pos.needsUpdate = true;
  }
}

// ======================= Sound =======================
const Snd = {
  ctx: null, buf: null, recent: 0, recentT: 0,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      const n = this.ctx.sampleRate * 2;
      this.buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
      const d = this.buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { this.ctx = null; }
  },
  out(gain, pan) {
    const c = this.ctx, g = c.createGain(); g.gain.value = gain;
    if (c.createStereoPanner && pan) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(c.destination); }
    else g.connect(c.destination);
    return g;
  },
  noise(dest, dur, type, freq, vol, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay;
    const src = c.createBufferSource(); src.buffer = this.buf;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random(), dur + 0.05);
  },
  thump(dest, f1, f2, dur, vol) {
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(); o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(dest); o.start(t); o.stop(t + dur + 0.02);
  },
  budget(d) {
    const t = now();
    if (t - this.recentT > 0.05) { this.recentT = t; this.recent = 0; }
    if (this.recent > 10 && d > 8) return false;
    this.recent++;
    return true;
  },
  spatial(pos) {
    const d = camera.position.distanceTo(pos);
    const v = pos.clone().sub(camera.position).normalize();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    return { d, pan: d < 1 ? 0 : Math.max(-0.85, Math.min(0.85, v.dot(right))) };
  },
  gun(kind, d = 0, pan = 0) {
    if (!this.ctx || settings.vol <= 0 || !this.budget(d)) return;
    const vol = settings.vol / (1 + d / 14);
    if (vol < 0.01) return;
    const far = d > 40 ? 0.45 : 1;
    const o = this.out(vol, pan);
    const P = {
      pistol: [0.12, 3200, 0.55, 150], rifle: [0.17, 2500, 0.65, 120], smg: [0.1, 3600, 0.45, 160], shotgun: [0.38, 1500, 0.95, 85],
      dmr: [0.26, 2200, 0.75, 110], sniper: [0.65, 1300, 1, 70], lmg: [0.15, 2100, 0.65, 110], rocket: [0.55, 700, 0.6, 60], gl: [0.22, 900, 0.55, 95], flak: [0.2, 1500, 0.7, 95],
    }[kind] || [0.15, 2500, 0.6, 120];
    this.noise(o, P[0], 'lowpass', P[1] * far, P[2]);
    this.thump(o, P[3] * 1.6, P[3] * 0.5, Math.min(0.25, P[0]), P[2] * 0.7);
    if (kind === 'sniper' || kind === 'dmr') this.noise(o, 0.05, 'highpass', 3000, 0.5);
  },
  boom(d) {
    if (!this.ctx) return;
    const o = this.out(settings.vol * 1.3 / (1 + d / 18));
    this.noise(o, 1.2, 'lowpass', 380, 1); this.thump(o, 120, 30, 0.8, 0.9);
  },
  tone(f1, f2, dur, vol, type = 'sine', delay = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + delay;
    const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(vol * settings.vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
  },
  hit(head) { head ? this.tone(1800, 1700, 0.09, 0.25, 'square') : this.tone(1200, 1100, 0.05, 0.18, 'square'); },
  kill() { [880, 1320].forEach((f, i) => this.tone(f, f, 0.14, 0.2, 'triangle', i * 0.07)); },
  hurt() { if (this.ctx) this.noise(this.out(settings.vol * 0.5), 0.15, 'lowpass', 600, 0.6); },
  horn(good) { good ? [523, 659, 784].forEach((f, i) => this.tone(f, f, 0.25, 0.2, 'triangle', i * 0.12)) : [392, 311].forEach((f, i) => this.tone(f, f, 0.35, 0.22, 'sawtooth', i * 0.2)); },
  ui() { this.tone(700, 900, 0.05, 0.08, 'triangle'); },
  reload() { if (this.ctx) { this.noise(this.out(settings.vol * 0.4), 0.05, 'bandpass', 2500, 0.6); this.noise(this.out(settings.vol * 0.4), 0.05, 'bandpass', 1800, 0.6, 0.35); } },
};
addEventListener('pointerdown', () => Snd.init(), { capture: true });
addEventListener('keydown', () => Snd.init(), { capture: true });

// ======================= Networking =======================
const socket = typeof io === 'function' ? io({ transports: ['websocket', 'polling'] }) : null;
let local = null; // offline training: { match, timer }
const net = {
  send(type, data) {
    if (local) {
      const m = local.match;
      if (type === 'in') m.input('me', data);
      else if (type === 'shot') m.shot('me', data);
      else if (type === 'enter') m.enterVehicle('me', data);
      else if (type === 'side') m.setSide('me', data);
      else if (type === 'deploy') m.deploy('me', data && data.veh, data && data.spawn, data && data.role, data && data.gun);
      else if (type === 'exit') m.exitVehicle('me');
      else if (type === 'crash') m.crash('me');
      else if (type === 'order') { const e = m.byCid('me'); if (e) m.order(e.team, data); }
      else if (type === 'recruit') { const e = m.byCid('me'); const err = e && m.recruit(e.team, data); if (err) toast(err); }
    } else if (socket) socket.emit(type, data);
  },
};
function syncProfile() {
  if (socket && socket.connected) socket.emit('profile', { uid: profile.uid, name: profile.name, level: FL.levelFor(profile.xp), primary: profile.primary, secondary: profile.secondary, cos: profile.cos });
}

// ======================= Game state =======================
const G = {
  active: false, mode: 'ctf', team: 0, myId: 0, roster: new Map(), snaps: [], offset: null, views: new Map(),
  stats: new Map(), score: [0, 0], timeLeft: 0, flags: null, over: false, paused: false, alive: false, deadAt: 0, killer: null,
  lastFired: new Map(), feed: [], scoreboard: false, endData: null, earn: {}, streak: 0, crates: [], hitOn: new Map(), hitVeh: new Map(), map: null, vviews: new Map(), cp: [0, 0], ord: ['attack', 'attack'], rc: [0, 0],
};
const P = { x: 0, y: 0, z: 0, vx: 0, vz: 0, vy: 0, yaw: 0, pitch: 0, onGround: true, ads: 0, bob: 0, sendT: 0, crouch: false, cro: 0, slideT: 0, wasSprint: false, sprintK: 0, veh: null, chute: false };
const SLIDE = 0.7;
const Wp = { slots: ['carbine', 'pistol'], cur: 0, mag: {}, reloadEnd: 0, nextFire: 0, held: false, fired: false, bloom: 0, recoil: 0, kick: 0, swapEnd: 0, burstLeft: 0, spinT: 0 };
const curW = () => Wp.slots[Wp.cur];

const input = { keys: new Set(), fire: false, aim: false, locked: false, mx: 0, my: 0, stick: { x: 0, y: 0 }, touchAim: false, touchCrouch: false, touchSprint: false };

function enterGame(mode, team, mapId) {
  if (G.landing) { scene.remove(G.landing.boat); G.landing = null; $('landing').classList.add('hidden'); }
  if (G.climb) { scene.remove(G.climb.group); G.climb = null; $('landing').classList.add('hidden'); }
  const map = buildWorld(mapId);
  for (const mn of world.mines || []) mn.visible = true; // the map is reused between matches
  clearGameObjects();
  Object.assign(G, { active: true, mode, team, map, myId: 0, roster: new Map(), snaps: [], offset: null, stats: new Map(), score: [0, 0], flags: null, over: false, paused: false, alive: false, killer: null, feed: [], endData: null, cp: [0, 0], rc: [0, 0] });
  P.veh = null; P.chute = false;
  G.earn = {}; G.streak = 0; G.bestStreak = 0; G.crates = []; G.hitOn = new Map(); G.hitVeh = new Map(); G.firstBlood = false; G.multi = 0; G.lastKillAt = -9;
  Wp.slots = [profile.primary, profile.secondary || 'pistol']; Wp.cur = 0; Wp.reloadEnd = 0; Wp.nextFire = 0; Wp.recoil = 0; Wp.bloom = 0; Wp.burstLeft = 0; Wp.spinT = 0;
  for (const w of Wp.slots) Wp.mag[w] = WEAPONS[w].mag;
  for (const r of world.rings || []) r.visible = mode === 'ctf';
  for (const f of world.flags) f.visible = mode === 'ctf';
  buildViewmodel();
  $('home').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('touch').classList.toggle('hidden', !isTouch);
  $('hMode').textContent = FL.MODES[mode].short;
  $('flagst').classList.toggle('hidden', mode !== 'ctf');
  $('recruit').classList.add('hidden');
  $('cpChip').classList.toggle('hidden', mode !== 'duel');
  recruitOpenUntil = 0;
  $('vehHud').classList.add('hidden');
  if (mode === 'duel') renderRecruitBar();
  $('endScreen').classList.add('hidden');
  $('pause').classList.add('hidden');
  $('killfeed').innerHTML = '';
  const intro = {
    ctf: ['CAPTURE THE FLAG', 'Steal the enemy flag. Defend your own.'],
    warzone: ['CHARGE!', 'First team to ' + FL.MODES.warzone.killsToWin + ' eliminations wins'],
    duel: ['1V1 COMMANDER', 'Press B to recruit · G gives orders · Eliminate the enemy commander 5 times'],
    dday: team ? ['D-DAY: DEFEND', 'Keep them out of the flag ring and hold until time runs out'] : ['D-DAY', 'Reach the flag at the far end and hold its ring for ' + FL.MODES.dday.capTime + 's · 3 lives'],
  }[mode];
  $('ddLeft').classList.toggle('hidden', mode !== 'dday');
  G.landedOnce = false; G.climbedOnce = false; G.lives = undefined; G.out = false; G.dd = null; G.spectating = false; G.spec = null;
  if (G.cut) { for (const p of G.cut.planes) scene.remove(p); G.cut = null; }
  centerMsg(intro[0], intro[1] + ' · ' + map.name, 4);
  Snd.horn(true);
}

function clearGameObjects() {
  for (const v of G.views.values()) scene.remove(v.model);
  G.views.clear();
  for (const v of G.vviews.values()) scene.remove(v.model);
  G.vviews.clear();
  for (const r of fx.rockets.values()) scene.remove(r);
  fx.rockets.clear();
  for (const m of crateMeshes.values()) scene.remove(m);
  crateMeshes.clear();
}

function exitGame() {
  G.active = false;
  if (local) { clearInterval(local.timer); local = null; }
  clearGameObjects();
  if (document.pointerLockElement) document.exitPointerLock();
  $('hud').classList.add('hidden'); $('touch').classList.add('hidden');
  $('pause').classList.add('hidden'); $('endScreen').classList.add('hidden'); $('scoreboard').classList.add('hidden');
  $('home').classList.remove('hidden');
  showNav('main');
  refreshLineup(partyState ? partyState.members.map(memberLabel) : null);
}

function leaveMatch() {
  if (!G.over) { const r = bankMatch(false); saveProfile(); if (r.total) toast(`Banked ${r.total} coins from this match`); }
  if (!local && socket) socket.emit('leaveMatch');
  exitGame();
}

function startTraining(mode, side) {
  if (socket) socket.emit('queue:cancel');
  const m = new FL.Match({ mode, map: profile.mapPref !== 'any' ? profile.mapPref : null, broadcast: (t, d) => onGame(t, d), send: (cid, t, d) => onGame(t, d) });
  local = { match: m, timer: 0 };
  const pick = side === 0 || side === 1 ? side : profile.side;
  const team = pick === 1 ? 1 : 0;
  onGame('joined', { mode, team, map: m.map.id });
  const e = m.addHuman('me', profile.name, team, profile.primary, null, profile.secondary, profile.cos);
  onGame('you', { id: e.id, team });
  local.timer = setInterval(() => { if (local && !local.match.over) local.match.tick(FL.TICK); }, FL.TICK * 1000);
}

function onGame(type, d) {
  switch (type) {
    case 'joined': enterGame(d.mode, d.team, d.map); break;
    case 'veh': onVehMsg(d); break;
    case 'deploy': G.lives = d.lives; showDeploy(d); break;
    case 'outlives': onOutOfLives(); break;
    case 'note': toast(d); break;
    case 'you': G.myId = d.id; G.team = d.team; break;
    case 'spawn':
      Object.assign(P, { x: d.x, y: d.y, z: d.z, yaw: d.yaw, pitch: 0, vx: 0, vz: 0, vy: 0 });
      G.alive = true; G.killer = null; P.veh = null; P.chute = false;
      for (const w of Wp.slots) Wp.mag[w] = WEAPONS[w].mag;
      Wp.reloadEnd = 0;
      $('deadScr').classList.add('hidden');
      $('deploy').classList.add('hidden'); G.deploying = false;
      if (G.mode === 'dday' && G.team === 0 && !G.deployVeh) startLanding(); // tanks skip the boat ride
      else if (G.map.cliffs && !G.climbedOnce) startClimb();
      break;
    case 'roster': onRoster(d); break;
    case 'snap': onSnap(d); break;
    case 'end': onEnd(d); break;
  }
}
if (socket) for (const t of ['joined', 'you', 'spawn', 'roster', 'snap', 'end', 'veh', 'deploy', 'outlives']) socket.on(t, (d) => {
  // Your party leader started an online match while you were in offline Training: leave Training and join them.
  if (t === 'joined' && local) { clearInterval(local.timer); local = null; toast('Your party is going into battle!'); }
  if (t === 'joined') G.reconnecting = false;
  if (!local) onGame(t, d);
});

function onRoster(list) {
  const ids = new Set();
  for (const r of list) {
    ids.add(r.id);
    G.roster.set(r.id, r);
    let v = G.views.get(r.id);
    if (v && v.team !== r.team) { scene.remove(v.model); G.views.delete(r.id); v = null; }
    if (!v) {
      const model = meshifySoldier(makeSoldier(r.team, r.cos), TEAM_HEX[r.team]);
      const v2 = { id: r.id, team: r.team, model, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, alive: true, moving: false, w: 'carbine', hp: 100, fall: 0, tag: null, walk: Math.random() * 6 };
      scene.add(model);
      G.views.set(r.id, v2);
    }
    const vv = G.views.get(r.id);
    if (vv.tag) { vv.model.remove(vv.tag); vv.tag = null; }
    vv.friend = isFriend(r);
    if (r.team === G.team && r.id !== G.myId) { vv.tag = nameSprite(vv.friend ? '★ ' + r.name : r.name, vv.friend ? '#ffd45a' : '#cfe6ff', vv.friend); vv.tag.position.y = 2.3; vv.model.add(vv.tag); }
  }
  for (const [id, v] of G.views) if (!ids.has(id)) { scene.remove(v.model); G.views.delete(id); G.roster.delete(id); }
}

function onSnap(s) {
  const t = now();
  s.recv = t;
  s.map = new Map(s.e.map((a) => [a[0], a]));
  s.vmap = new Map((s.v || []).map((a) => [a[0], a]));
  if (s.cp) { G.cp = s.cp; G.ord = s.ord; G.rc = s.rc; }
  if (s.dd) G.dd = s.dd;
  if (s.mx) for (const i of s.mx) if (world.mines[i]) world.mines[i].visible = false;
  G.crates = s.cr || [];
  const off = s.t - t;
  G.offset = G.offset === null || Math.abs(off - G.offset) > 1 ? off : lerp(G.offset, off, 0.05);
  G.snaps.push(s);
  if (G.snaps.length > 40) G.snaps.shift();
  G.score = s.sc; G.timeLeft = s.tl;
  if (s.f) G.flags = s.f;
  if (s.st) for (const r of s.st) G.stats.set(r[0], r);
  const me = s.map.get(G.myId);
  if (me) {
    G.hp = me[8];
    const alive = !!(me[6] & 1);
    if (G.alive && !alive) onDeath();
  }
  G.rockets = s.p || [];
  G.rocketT = t;
  for (const ev of s.ev) handleEvent(ev);
}

function isFriend(r) { return !!(r && r.p && partyState && r.p === partyState.code && r.id !== G.myId); }
function nameOf(id) { const r = G.roster.get(id); return r ? r.name : '?'; }
function teamOf(id) { const r = G.roster.get(id); return r ? r.team : 0; }

function handleEvent(ev) {
  const me = G.myId;
  switch (ev.k) {
    case 's': {
      if (ev.id === me) break;
      const v = G.views.get(ev.id);
      if (!v) break;
      G.lastFired.set(ev.id, now());
      const from = muzzleOf(v), to = new THREE.Vector3(ev.e[0], ev.e[1], ev.e[2]);
      // Skip tracers that pass right by the camera; up close they smear across the whole screen.
      if (segDist(camera.position, from, to) > 1.2) tracer(from, to, v.team === G.team ? '#ffe7a8' : '#ffb59a');
      const sv = v.veh && G.vviews.get(v.veh);
      if (sv && isFlak(sv.type)) sprite(smokeTex, to, 1.8, 0.9, { color: '#1c1c1c', opacity: 0.75, grow: 2.5 });
      sprite(glowTex, from, 0.5, 0.05, { add: true });
      const sp = Snd.spatial(from);
      Snd.gun(WEAPONS[v.w].sound, sp.d, sp.pan);
      // Near-miss whizz.
      if (v.team !== G.team) {
        const dd = to.distanceTo(camera.position);
        if (dd < 1.5 && Math.random() < 0.5) Snd.tone(2400, 900, 0.08, 0.06, 'sine');
      }
      break;
    }
    case 'r': {
      const v = G.views.get(ev.id);
      if (v && ev.id !== me && !(FL.WEAPONS[ev.w] || {}).vel) { const sp = Snd.spatial(muzzleOf(v)); Snd.gun(/cannon/.test(ev.w) ? 'cannon' : ev.w === 'gl' || ev.w === 'grenade' ? 'gl' : 'rocket', sp.d, sp.pan); }
      if (v) G.lastFired.set(ev.id, now());
      break;
    }
    case 'x': explosion(ev.p, ev.r); break;
    case 'vx':
      if (ev.fall) { explosion(ev.p, 3); if (G.vviews.get(ev.v) && G.vviews.get(ev.v).team !== G.team && ev.a === me) popup('PLANE SHOT DOWN!'); }
      else explosion(ev.p, ev.impact ? 11 : 9);
      if (ev.v === (P.veh && P.veh.id)) P.veh = null;
      if (ev.a !== me && now() - (G.hitVeh.get(ev.v) || -99) < 15) { const vv = G.vviews.get(ev.v); if (vv && vv.team !== G.team) earn('assist', Math.round(FL.vehReward(vv.type).coins / 3), 'VEHICLE ASSIST'); }
      if (ev.a === me) {
        const vv = G.vviews.get(ev.v);
        if (vv && vv.team !== G.team) {
          const kind = FL.VEHICLES[vv.type].kind, rw = FL.vehReward(vv.type);
          earn('veh', rw.coins, `${FL.VEHICLES[vv.type].name.toUpperCase()} DESTROYED · +${rw.pts} POINTS`); questEvent('vehkill');
          if (kind === 'plane') { questEvent('planedown'); if (P.veh && FL.VEHICLES[P.veh.type].main === 'flak') questEvent('flakdown'); }
          if (kind === 'tank') questEvent('tankkill');
        }
      }
      break;
    case 'cs': popup('SUPPLY CRATE DROPPED'); break;
    case 'para': startParaCut(); break;
    case 'capst': if (G.team) { centerMsg('FLAG UNDER ATTACK!', 'Get to the ring and stop them', 3); Snd.horn(false); } else popup('CAPTURING THE FLAG!'); break;
    case 'mine': if (world.mines[ev.i]) world.mines[ev.i].visible = false; break;
    case 'wave': popup(G.team ? `ENEMY LANDING: ${ev.n} MORE ATTACKERS` : `REINFORCEMENTS LANDING: ${ev.n}`); break;
    case 'pk':
      if (ev.id === me) {
        earn('crates', 50, 'SUPPLY CRATE');
        questEvent('crate');
        for (const w of Wp.slots) Wp.mag[w] = WEAPONS[w].mag;
        Snd.tone(660, 990, 0.2, 0.15, 'triangle');
      }
      break;
    case 'vd': if (ev.a === me) { hitmark(false); G.hitVeh.set(ev.v, now()); } break;
    case 'heal': if (ev.id === me) earn('heal', 15, 'TEAMMATES HEALED'); break;
    case 'rc': {
      const R = FL.RECRUITS[ev.r];
      if (ev.t === G.team) { popup('RECRUITED: ' + R.name.toUpperCase()); questEvent('recruit'); }
      else if (R.veh) centerMsg('ENEMY ' + (R.veh === 'tank' ? 'TANK' : 'BOMBER') + ' INCOMING', 'Get a rocket trooper on it', 2.5);
      if (G.mode === 'duel') renderRecruitBar();
      break;
    }
    case 'or': if (ev.t === G.team) { popup('ORDERS: ' + ev.o.toUpperCase()); renderRecruitBar(); } break;
    case 'd':
      if (ev.a === me) G.hitOn.set(ev.v, now());
      if (ev.v === me) {
        const a = G.views.get(ev.a);
        if (a) showDamageDir(a.x, a.z);
        $('vig').style.transition = 'none'; $('vig').style.opacity = Math.min(1, 0.3 + ev.n / 60);
        requestAnimationFrame(() => { $('vig').style.transition = 'opacity .8s'; $('vig').style.opacity = 0; });
        Snd.hurt();
      }
      break;
    case 'k': {
      addFeed(ev);
      if (ev.a === me && ev.v !== me) {
        popup(`+${ev.h ? 125 : 100}  ${ev.h ? 'HEADSHOT · ' : ''}ELIMINATED ${nameOf(ev.v).toUpperCase()}`);
        Snd.kill();
        const vv = G.views.get(ev.v), dist = vv ? Math.hypot(vv.x - P.x, vv.z - P.z) : 0;
        const W = WEAPONS[ev.w] || {};
        earn('kills', 10);
        const t = now();
        if (!G.firstBlood) { G.firstBlood = true; earn('bonus', 25, 'FIRST BLOOD'); }
        G.multi = t - (G.lastKillAt || -9) < 4 ? (G.multi || 1) + 1 : 1; G.lastKillAt = t;
        if (G.multi === 2) earn('bonus', 15, 'DOUBLE KILL'); else if (G.multi === 3) earn('bonus', 30, 'TRIPLE KILL'); else if (G.multi >= 4) earn('bonus', 50, 'MULTI KILL');
        if (G.killer && G.killer.id === ev.v) { earn('bonus', 20, 'REVENGE'); G.killer = null; }
        if (dist >= 60 && !(W.hidden && !W.thrown)) earn('bonus', 10, 'LONG SHOT');
        const vr = G.roster.get(ev.v);
        if (vr && !vr.bot) earn('bonus', 15, 'PLAYER ELIMINATED'); // real players are worth more than bots
        const tags = { cls: (W.hidden && !W.thrown) ? 'Vehicle' : W.thrown ? 'Grenade' : W.cls, role: G.kit, mode: G.mode, map: G.map && G.map.id };
        if (ev.h) { earn('heads', 5); questEvent('head', 1, tags); }
        G.streak++; G.bestStreak = Math.max(G.bestStreak, G.streak);
        if (G.streak === 5) earn('streak', 25, 'KILLSTREAK ×5');
        if (G.streak === 10) earn('streak', 75, 'KILLSTREAK ×10');
        if (G.streak === 15) earn('streak', 150, 'KILLSTREAK ×15');
        questEvent('streak', G.streak);
        const fromVeh = W.hidden && !W.thrown;
        questEvent('kill', 1, tags);
        if (W.thrown) questEvent('nadekill');
        if (fromVeh && P.veh) questEvent(isPlane(P.veh.type) ? 'planeelim' : FL.VEHICLES[P.veh.type].kind === 'tank' ? 'tankelim' : 'aaelim');
        if (dist >= 60) questEvent('long');
        if (P.crouch && !P.veh) questEvent('duck');
        const r = G.roster.get(ev.v);
        if (r && r.c && G.mode === 'duel') { earn('cmdr', 60, 'COMMANDER DOWN'); questEvent('cmdr'); }
      }
      else if (ev.v !== me && now() - (G.hitOn.get(ev.v) || -99) < 10 && G.views.get(ev.v) && G.views.get(ev.v).team !== G.team) earn('assist', 5, 'ASSIST');
      if (ev.v === me) { G.killer = { id: ev.a, w: ev.w, h: ev.h }; G.streak = 0; questEvent('death'); }
      const v = G.views.get(ev.v);
      if (v) v.deadAt = now();
      break;
    }
    case 'f': flagEvent(ev); break;
  }
}

function flagEvent(ev) {
  const mine = ev.t === G.team; // whose flag
  const who = ev.id === G.myId ? 'YOU' : nameOf(ev.id).toUpperCase();
  if (ev.id === G.myId && ev.a === 'take') { questEvent('take'); earn('flag', 10, 'FLAG TAKEN'); }
  if (ev.id === G.myId && ev.a === 'ret') questEvent('ret');
  if (ev.a === 'take') {
    if (ev.id === G.myId) centerMsg('YOU HAVE THE FLAG!', 'Bring it back to your base', 3);
    else centerMsg(mine ? 'YOUR FLAG WAS TAKEN' : 'ENEMY FLAG TAKEN', `${who} has it`, 2.5);
    Snd.horn(!mine);
  } else if (ev.a === 'cap') {
    centerMsg(mine ? 'ENEMY CAPTURED YOUR FLAG' : 'FLAG CAPTURED!', `${who} scored`, 3);
    Snd.horn(!mine);
    if (ev.id === G.myId) { popup('+500  FLAG CAPTURE'); earn('caps', 60); questEvent('cap'); }
  } else if (ev.a === 'drop') {
    centerMsg(mine ? 'YOUR FLAG WAS DROPPED' : 'ENEMY FLAG DROPPED', mine ? 'Touch it to return it' : 'Grab it!', 2);
  } else if (ev.a === 'ret') {
    centerMsg(mine ? 'YOUR FLAG RETURNED' : 'ENEMY FLAG RETURNED', '', 1.8);
    if (ev.id === G.myId) earn('ret', 15, 'FLAG RETURNED');
  }
}

function onDeath() {
  G.alive = false; G.deadAt = now();
  if (P.veh) { P.x = P.veh.x; P.y = P.veh.y; P.z = P.veh.z; P.veh = null; }
  P.chute = false;
  Wp.reloadEnd = 0; input.fire = false; input.aim = false;
  $('deadScr').classList.remove('hidden');
  G.killcamUntil = now() + FL.MODES[G.mode].respawn + 0.5;
}

// ======================= Snapshot interpolation =======================
function angLerp(a, b, t) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + d * t; }
function updateViews(dt, t) {
  const sn = G.snaps;
  if (!sn.length) return;
  const rt = now() + G.offset - 0.1;
  let a = sn[0], b = sn[sn.length - 1];
  for (let i = sn.length - 1; i > 0; i--) if (sn[i - 1].t <= rt) { a = sn[i - 1]; b = sn[i]; break; }
  const span = b.t - a.t, k = span > 0 ? Math.max(0, Math.min(1, (rt - a.t) / span)) : 1;
  for (const v of G.views.values()) {
    const ea = a.map.get(v.id), eb = b.map.get(v.id) || ea;
    if (!eb) { v.model.visible = false; continue; }
    const e0 = ea || eb;
    const alive = !!(eb[6] & 1);
    const teleport = Math.hypot(eb[1] - e0[1], eb[3] - e0[3]) > 8;
    const kk = teleport ? 1 : k;
    v.x = lerp(e0[1], eb[1], kk); v.y = lerp(e0[2], eb[2], kk); v.z = lerp(e0[3], eb[3], kk);
    v.yaw = angLerp(e0[4], eb[4], kk); v.pitch = lerp(e0[5], eb[5], kk);
    v.moving = !!(eb[6] & 2); v.firing = !!(eb[6] & 4); v.crouch = !!(eb[6] & 16);
    v.cro = lerp(v.cro || 0, v.crouch ? 1 : 0, Math.min(1, dt * 10));
    v.w = FL.WEAPON_IDS[eb[7]] || 'carbine'; v.hp = eb[8]; v.veh = eb[9] || 0;
    if (alive && !v.alive) v.fall = 0;
    v.alive = alive;
    const m = v.model, u = m.userData;
    if (v.veh) { m.visible = false; continue; } // inside a tank or plane
    if (v.id === G.myId) { m.visible = !G.alive; if (G.alive) continue; }
    m.visible = v.alive || now() - (v.deadAt || 0) < 4;
    if (v.y > 1.5 && !u.chute) { u.chute = makeChute(); m.add(u.chute); }
    if (u.chute) u.chute.visible = v.y > 1.5;
    if (m.visible && G.mode === 'dday' && Math.hypot(v.x - camera.position.x, v.z - camera.position.z) > 150) m.visible = false; // 175 soldiers: skip far ones
    if (!m.visible) continue;
    m.position.set(v.x, v.y, v.z);
    m.rotation.y = v.yaw;
    setSoldierGun(m, v.w);
    u.upper.rotation.x = v.pitch;
    u.head.rotation.x = v.pitch * 0.5;
    if (v.alive) {
      if (v.moving) v.walk += dt * 11;
      const sw = v.moving ? Math.sin(v.walk) * 0.6 : 0;
      u.legs[0].rotation.x = lerp(u.legs[0].rotation.x, sw, 0.3);
      u.legs[1].rotation.x = lerp(u.legs[1].rotation.x, -sw, 0.3);
      // Crouch: shorten the legs and lower the body so the feet stay on the ground.
      u.body.rotation.x = 0; u.body.position.y = (v.moving ? Math.abs(Math.cos(v.walk)) * 0.04 : 0) - 0.42 * v.cro;
      for (const l of u.legs) l.scale.y = 1 - 0.45 * v.cro;
    } else {
      v.fall = Math.min(1, v.fall + dt * 3);
      u.body.rotation.x = v.fall * 1.45; u.body.position.y = 0;
    }
    v.spd = lerp(v.spd || 0, teleport ? 0 : Math.hypot(v.x - (v.px ?? v.x), v.z - (v.pz ?? v.z)) / Math.max(dt, 1e-3), Math.min(1, dt * 6));
    v.px = v.x; v.pz = v.z;
    animateSoldier(m, { dist: Math.hypot(v.x - camera.position.x, v.z - camera.position.z), moving: v.moving, speed: v.spd, crouch: v.cro, pitch: v.pitch, alive: v.alive }, dt);
    // Friends' tags show at any range; other teammates' only up close.
    if (v.tag) v.tag.visible = v.alive && (v.friend || Math.hypot(v.x - P.x, v.z - P.z) < 45);
    if (v.firing && v.alive && v.id !== G.myId && Math.random() < 0.5) sprite(glowTex, muzzleOf(v), 0.45, 0.04, { add: true });
  }
  updateVehicleViews(a, b, k, dt, t);
  updateCrates(t);
  // Flags
  if (G.mode === 'ctf' && G.flags) {
    G.flags.forEach((f, i) => {
      const fl = world.flags[i];
      if (f[0] === 1) {
        const c = G.views.get(f[3]);
        if (c && (c.id !== G.myId || !G.alive)) { fl.position.set(c.x, c.y + 0.4, c.z); fl.scale.setScalar(0.65); fl.visible = true; }
        else if (c && c.id === G.myId) fl.visible = false;
      } else {
        fl.visible = true; fl.scale.setScalar(1);
        fl.position.set(f[1], 0, f[2]);
      }
      waveFlag(fl, t);
    });
  }
  for (const b of world.banners || []) waveFlag(b, t + b.position.z);
  // Rockets (extrapolated).
  const seen = new Set();
  const age = now() - (G.rocketT || 0);
  for (const r of G.rockets || []) {
    seen.add(r[0]);
    let m = fx.rockets.get(r[0]);
    const kind = FL.WEAPON_IDS[r[7]];
    if (!m) {
      m = new THREE.Group();
      if (kind === 'gl' || kind === 'grenade') {
        m.add(M(new THREE.SphereGeometry(kind === 'grenade' ? 0.07 : 0.09, 10, 8), '#3d4a2a'));
      } else if (kind === 'bomb' || kind === 'salvo') {
        const body = M(cyl(0.22, 0.22, 1.1, 10), '#3a3d32'); body.rotation.x = Math.PI / 2; m.add(body);
        const fin = M(box(0.7, 0.05, 0.3), '#3a3d32'); fin.position.z = 0.6; m.add(fin);
      } else {
        const body = M(cyl(0.06, 0.06, 0.5, 8), /cannon/.test(kind) ? '#c8a040' : '#5a5a4a'); body.rotation.x = Math.PI / 2; m.add(body);
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); glow.scale.setScalar(kind === 'vcannon' ? 1.2 : 0.8); glow.position.z = 0.3; m.add(glow);
      }
      m.userData.kind = kind;
      scene.add(m); fx.rockets.set(r[0], m);
    }
    const grav = (FL.WEAPONS[kind] && FL.WEAPONS[kind].grav) || 0;
    m.position.set(r[1] + r[4] * age, r[2] + r[5] * age - 0.5 * grav * age * age, r[3] + r[6] * age);
    m.lookAt(m.position.x + r[4], m.position.y + r[5] - grav * age, m.position.z + r[6]);
    if ((kind === 'rocket' || kind === 'mrl') && Math.random() < 0.6) sprite(smokeTex, m.position, 0.6, 0.8, { color: '#bdbdbd', opacity: 0.5, grow: 1.4, rise: 0.4 });
  }
  for (const [id, m] of fx.rockets) if (!seen.has(id)) { scene.remove(m); fx.rockets.delete(id); }
}
const _v = new THREE.Vector3();
function segDist(p, a, b) {
  const ab = _v.copy(b).sub(a), t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / (ab.lengthSq() || 1)));
  return p.distanceTo(a.clone().addScaledVector(ab, t));
}
function muzzleOf(v) {
  if (v.veh && G.vviews.get(v.veh)) return vehMuzzle(G.vviews.get(v.veh));
  const u = v.model.userData;
  if (u.gun && v.model.visible) { v.model.updateMatrixWorld(true); return u.gun.userData.muzzle.getWorldPosition(new THREE.Vector3()); }
  return new THREE.Vector3(v.x, v.y + 1.4, v.z);
}

// ======================= Viewmodel =======================
const vm = { group: new THREE.Group(), gun: null, gunId: null, muzzle: null, flash: null };
vmScene.add(vm.group);
vmScene.add(new THREE.HemisphereLight('#e8f0ff', '#4a4030', 1.6));
const vmSun = new THREE.DirectionalLight('#fff3dc', 1.6); vmSun.position.set(-1, 2, 1); vmScene.add(vmSun);
vmScene.add(vmCam);
function buildViewmodel() {
  vm.group.clear();
  const st = TEAM_STYLE[G.team];
  const g = new THREE.Group();
  const gun = skinGun(makeGun(curW()), profile.cos.gun);
  g.add(gun);
  const sleeveR = M(box(0.1, 0.1, 0.42), st.cloth); sleeveR.position.set(0.05, -0.1, 0.22); sleeveR.rotation.x = 0.3; g.add(sleeveR);
  const handR = M(box(0.08, 0.09, 0.1), '#c99573'); handR.position.set(0.0, -0.06, 0.04); g.add(handR);
  const fwd = WEAPONS[curW()].slot === 'secondary' ? -0.1 : GUNSPEC[curW()].tube ? -0.45 : -GUNSPEC[curW()].L * 0.65;
  const sleeveL = M(box(0.1, 0.1, 0.5), st.cloth); sleeveL.position.set(-0.14, -0.12, fwd + 0.25); sleeveL.rotation.set(0.25, -0.5, 0); g.add(sleeveL);
  const handL = M(box(0.08, 0.08, 0.1), '#c99573'); handL.position.set(-0.03, -0.035, fwd); g.add(handL);
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  flash.scale.setScalar(0.25); flash.visible = false;
  gun.userData.muzzle.add(flash);
  for (const o of [gun, sleeveR, handR, sleeveL, handL]) o.traverse((m) => { if (m.isMesh) { m.castShadow = false; m.receiveShadow = false; } });
  g.scale.setScalar(0.8);
  vm.group.add(g);
  Object.assign(vm, { gun: g, gunId: curW(), muzzle: gun.userData.muzzle, flash });
}

// ======================= Vehicles =======================
const CAMO = [{ hull: '#4f6274', dark: '#36444f' }, { hull: '#6e5a3e', dark: '#4c3e2a' }];
function makeTank(team, type = 'tank') {
  const c = CAMO[team], g = new THREE.Group(), heavy = type === 'htank' || type === 'behemoth', light = type === 'ltank' || type === 'apc';
  const hull = M(box(3.4, 1.1, 5.2), c.hull); hull.position.y = 0.95; g.add(hull);
  const glacis = M(box(3.3, 0.5, 1.2), c.hull); glacis.position.set(0, 1.2, -2.6); glacis.rotation.x = -0.5; g.add(glacis);
  for (const sx of [-1.65, 1.65]) {
    if (type === 'apc') { for (const z of [-1.8, -0.6, 0.6, 1.8]) { const wh = M(cyl(0.6, 0.6, 0.55, 14), '#1d1e20'); wh.rotation.z = Math.PI / 2; wh.position.set(sx, 0.6, z); g.add(wh); } continue; } // armored car: big wheels, no tracks
    const tr = M(box(0.9, 1.0, 5.7), '#26282a'); tr.position.set(sx, 0.55, 0); g.add(tr);
    for (let i = 0; i < 6; i++) { const wh = M(cyl(0.38, 0.38, 0.92, 12), '#3a3c3e'); wh.rotation.z = Math.PI / 2; wh.position.set(sx, 0.45, -2.2 + i * 0.88); g.add(wh); }
  }
  const stripe = M(box(3.44, 0.14, 0.7), TEAM_HEX[team], { emissive: TEAM_HEX[team], emissiveIntensity: 0.3 }); stripe.position.set(0, 1.42, 1.5); g.add(stripe);
  const turret = new THREE.Group(); turret.position.y = 1.5; g.add(turret);
  const tb = M(box(2.3, 0.85, 2.6), c.dark); tb.position.y = 0.42; turret.add(tb);
  const hatch = M(cyl(0.42, 0.42, 0.18, 14), c.hull); hatch.position.set(0.5, 0.92, 0.4); turret.add(hatch);
  const gunPivot = new THREE.Group(); gunPivot.position.set(0, 0.45, -1.2); turret.add(gunPivot);
  const mantlet = M(box(0.9, 0.6, 0.5), c.dark); gunPivot.add(mantlet);
  const barrel = M(cyl(light ? 0.08 : heavy ? 0.17 : 0.12, light ? 0.1 : heavy ? 0.19 : 0.14, light ? 3.6 : 3.3, 10), '#2a2c2e'); barrel.rotation.x = Math.PI / 2; barrel.position.z = -1.8; gunPivot.add(barrel);
  if (heavy) {
    for (const sx of [-1.75, 1.75]) { const sk = M(box(0.12, 0.7, 5.4), c.dark); sk.position.set(sx * 1.08, 0.9, 0); g.add(sk); }
    const bustle = M(box(2.0, 0.6, 1.0), c.dark); bustle.position.set(0, 0.45, 1.6); turret.add(bustle);
  }
  if (light) { const ant = M(cyl(0.02, 0.02, 1.6, 4), '#222'); ant.position.set(-0.8, 1.6, 0.8); turret.add(ant); }
  const brake = M(cyl(0.2, 0.2, 0.35, 10), '#2a2c2e'); brake.rotation.x = Math.PI / 2; brake.position.z = -3.4; gunPivot.add(brake);
  const muzzle = new THREE.Object3D(); muzzle.position.z = -3.65; gunPivot.add(muzzle);
  // Variant tweaks go after every part exists.
  if (type === 'td') {
    // Tank destroyer: low turret, very long gun.
    barrel.scale.set(1, 1.35, 1); barrel.position.z = -2.4; brake.position.z = -4.6; muzzle.position.z = -4.9; tb.scale.y = 0.7;
  }
  if (type === 'aatank') {
    // AA tank: twin flak barrels pointing up, radar dish on the back.
    barrel.visible = false; brake.visible = false; mantlet.visible = false;
    for (const sx of [-0.35, 0.35]) { const b = M(cyl(0.08, 0.1, 2.8, 10), '#222'); b.rotation.x = Math.PI / 2; b.position.set(sx, 0, -1.4); gunPivot.add(b); }
    muzzle.position.z = -2.9;
    const dish = M(new THREE.CylinderGeometry(0.5, 0.1, 0.2, 14), '#9aa0a6'); dish.rotation.x = 1.2; dish.position.set(0, 1.2, 1.0); turret.add(dish);
    gunPivot.rotation.x = 0.5;
  }
  if (type === 'apc') { tb.scale.set(0.7, 0.7, 0.6); barrel.scale.set(0.8, 0.75, 0.8); barrel.position.z = -1.4; brake.position.z = -2.75; muzzle.position.z = -3; }
  if (type === 'rtank') {
    // Rocket tank: a box of launch tubes instead of a gun.
    barrel.visible = false; brake.visible = false;
    const rack = M(box(1.8, 0.9, 2.2), '#3a3f2a'); rack.position.z = -0.6; gunPivot.add(rack);
    for (let i = 0; i < 8; i++) { const tube = M(cyl(0.16, 0.16, 0.05, 10), '#151515'); tube.rotation.x = Math.PI / 2; tube.position.set(-0.6 + (i % 4) * 0.4, -0.2 + ((i / 4) | 0) * 0.4, -1.72); gunPivot.add(tube); }
    muzzle.position.z = -1.9;
  }
  if (type === 'arty') {
    // Self-propelled gun: big boxy casemate and a very long, thick barrel.
    tb.scale.set(1.1, 1.25, 1.4); tb.position.z = 0.5;
    barrel.scale.set(1.5, 1.6, 1.5); barrel.position.z = -2.6; brake.scale.setScalar(1.5); brake.position.z = -5; muzzle.position.z = -5.4;
  }
  if (type === 'behemoth') {
    // Super-heavy: twin barrels side by side and a second hull plate.
    barrel.position.x = -0.32; brake.position.x = -0.32;
    const b2 = barrel.clone(); b2.position.x = 0.32; gunPivot.add(b2); const br2 = brake.clone(); br2.position.x = 0.32; gunPivot.add(br2);
    mantlet.scale.x = 1.8;
    const plate = M(box(3.5, 0.5, 4.6), c.dark); plate.position.set(0, 1.55, 0.2); g.add(plate); turret.position.y = 1.85;
  }
  g.scale.setScalar(FL.VEHICLES[type].scale || 1);
  g.userData = { turret, gunPivot, muzzle };
  return g;
}
function makePlane(team, type = 'plane') {
  if (type === 'jet') return makeJet(team);
  if (type === 'stealth') return makeStealth(team);
  if (type === 'raptor') { const j = makeJet(team); for (const sx of [-0.7, 0.7]) { const f = M(box(0.1, 1.3, 1.3), CAMO[team].dark); f.position.set(sx, 0.75, 3); f.rotation.z = sx * 0.4; j.userData.body.add(f); } j.userData.body.scale.set(1, 0.9, 1.05); return j; }
  if (type === 'zephyr') {
    const j = makeJet(team); j.userData.body.scale.setScalar(1.6);
    for (const sx of [-2.2, 2.2]) { const pod = M(cyl(0.35, 0.3, 2.2, 10), '#5d666e'); pod.rotation.x = Math.PI / 2; pod.position.set(sx, -0.35, 0.6); j.userData.body.add(pod); }
    return j;
  }
  if (type === 'comet') { const j = makeJet(team); j.userData.body.scale.set(0.85, 0.85, 1.15); const st = M(box(0.3, 0.05, 6), '#c0392b'); st.position.set(0, 0.45, 0); j.userData.body.add(st); return j; }
  const c = CAMO[team], g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  if (type === 'bomber') body.scale.setScalar(1.45);
  if (type === 'hawk') body.scale.setScalar(0.82);
  if (type === 'warthog') {
    body.scale.setScalar(1.2);
    for (const sx of [-0.9, 0.9]) { const eng = M(cyl(0.38, 0.38, 1.6, 12), '#4a4f52'); eng.rotation.x = Math.PI / 2; eng.position.set(sx, 0.7, 1.8); body.add(eng); }
  }
  const fus = M(cyl(0.6, 0.35, 7, 14), c.hull); fus.rotation.x = Math.PI / 2; body.add(fus);
  const nose = M(cyl(0.45, 0.6, 0.8, 14), '#2a2c2e'); nose.rotation.x = Math.PI / 2; nose.position.z = -3.8; body.add(nose);
  const canopy = M(new THREE.SphereGeometry(0.5, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), '#9fc3d8', { metalness: 0.6, roughness: 0.15 }); canopy.position.set(0, 0.45, -0.6); canopy.scale.set(0.9, 0.9, 1.8); body.add(canopy);
  const wing = M(box(9.6, 0.16, 1.9), c.hull); wing.position.set(0, -0.15, -0.4); body.add(wing);
  const tailW = M(box(3.4, 0.12, 1.0), c.hull); tailW.position.set(0, 0.05, 3.2); body.add(tailW);
  const fin = M(box(0.12, 1.4, 1.2), c.dark); fin.position.set(0, 0.75, 3.2); body.add(fin);
  for (const sx of [-3.4, 3.4]) {
    const r = new THREE.Mesh(new THREE.CircleGeometry(0.55, 20), new THREE.MeshBasicMaterial({ color: TEAM_HEX[team] }));
    r.rotation.x = -Math.PI / 2; r.position.set(sx, -0.06, -0.4); body.add(r);
    const pod = M(cyl(0.12, 0.12, 0.8, 8), '#222'); pod.rotation.x = Math.PI / 2; pod.position.set(sx * 0.5, -0.4, -0.9); body.add(pod);
  }
  const prop = new THREE.Group(); prop.position.z = -4.25; body.add(prop);
  for (let i = 0; i < 3; i++) { const b = M(box(0.18, 1.6, 0.06), '#1c1c1c'); b.position.y = 0.8; const arm = new THREE.Group(); arm.rotation.z = (i * Math.PI * 2) / 3; arm.add(b); prop.add(arm); }
  const blur = new THREE.Mesh(new THREE.CircleGeometry(1.7, 24), new THREE.MeshBasicMaterial({ color: '#222', transparent: true, opacity: 0.18, side: THREE.DoubleSide })); prop.add(blur);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, -0.3, -4.4); body.add(muzzle);
  let prop2 = null;
  const makeProp = (r) => { const pg = new THREE.Group(); for (let i = 0; i < 3; i++) { const b = M(box(0.14, r, 0.05), '#1c1c1c'); b.position.y = r / 2; const arm = new THREE.Group(); arm.rotation.z = (i * Math.PI * 2) / 3; arm.add(b); pg.add(arm); } pg.add(new THREE.Mesh(new THREE.CircleGeometry(r, 20), new THREE.MeshBasicMaterial({ color: '#222', transparent: true, opacity: 0.18, side: THREE.DoubleSide }))); return pg; };
  if (type === 'biplane') {
    // Second wing on struts, open cockpit look, spoked wheels.
    body.scale.setScalar(0.85);
    const top = M(box(9.6, 0.14, 1.7), c.hull); top.position.set(0, 1.5, -0.5); body.add(top);
    for (const sx of [-3.2, -1.2, 1.2, 3.2]) { const strut = M(box(0.08, 1.6, 0.08), '#3b2f22'); strut.position.set(sx, 0.7, -0.5); body.add(strut); }
    for (const sx of [-0.8, 0.8]) { const leg = M(box(0.08, 1, 0.08), '#222'); leg.position.set(sx, -0.8, -1.4); body.add(leg); const wh = M(cyl(0.35, 0.35, 0.15, 14), '#1a1a1a'); wh.rotation.z = Math.PI / 2; wh.position.set(sx, -1.3, -1.4); body.add(wh); }
    canopy.visible = false;
  }
  if (type === 'twin') {
    // Engines on the wings instead of the nose.
    prop.visible = false; nose.scale.set(0.8, 1, 0.8);
    const props = [];
    for (const sx of [-2, 2]) {
      const nac = M(cyl(0.38, 0.3, 2.6, 12), c.dark); nac.rotation.x = Math.PI / 2; nac.position.set(sx, -0.1, -0.9); body.add(nac);
      const pp = makeProp(1.2); pp.position.set(sx, -0.1, -2.3); body.add(pp); props.push(pp);
    }
    for (const sx of [-1.2, 1.2]) { const f2 = M(box(0.12, 1.1, 1.0), c.dark); f2.position.set(sx, 0.6, 3.2); body.add(f2); }
    fin.visible = false;
    g.userData.props = props;
    prop2 = props;
  }
  if (type === 'kestrel') {
    // Slim fighter: rounded wingtips and four wing guns.
    body.scale.set(0.9, 0.9, 1);
    for (const sx of [-4.9, 4.9]) { const tip = M(cyl(0.9, 0.9, 0.16, 16), c.hull); tip.position.set(sx, -0.15, -0.4); body.add(tip); }
    for (const sx of [-2.6, -1.8, 1.8, 2.6]) { const gun = M(cyl(0.05, 0.05, 0.9, 6), '#222'); gun.rotation.x = Math.PI / 2; gun.position.set(sx, -0.2, -1.6); body.add(gun); }
  }
  if (type === 'albatross') {
    // High wing on struts and two floats.
    wing.position.y = 1.1;
    for (const sx of [-1, 1]) {
      const strut = M(box(0.1, 1.3, 0.1), c.dark); strut.position.set(sx * 1.2, 0.5, -0.4); body.add(strut);
      const flt = M(cyl(0.35, 0.25, 4.5, 10), '#d8d8d0'); flt.rotation.x = Math.PI / 2; flt.position.set(sx * 1.6, -1.5, -0.6); body.add(flt);
      const leg = M(box(0.08, 1.2, 0.08), '#555'); leg.position.set(sx * 1.6, -0.9, -0.6); body.add(leg);
    }
    const torp = M(cyl(0.16, 0.16, 2.6, 8), '#4a4d44'); torp.rotation.x = Math.PI / 2; torp.position.set(0, -0.8, -0.3); body.add(torp);
  }
  if (type === 'titan' || type === 'colossus') {
    // Heavy aircraft: bigger body, extra engines on the wings.
    body.scale.setScalar(type === 'titan' ? 1.7 : 1.9);
    prop.visible = false;
    const props = [];
    for (const sx of type === 'titan' ? [-2.2, 2.2] : [-3.6, -1.8, 1.8, 3.6]) {
      const nac = M(cyl(0.34, 0.28, 2, 10), c.dark); nac.rotation.x = Math.PI / 2; nac.position.set(sx, -0.1, -0.9); body.add(nac);
      const pp = makeProp(1); pp.position.set(sx, -0.1, -2); body.add(pp); props.push(pp);
    }
    if (type === 'titan') for (let i = 0; i < 3; i++) { const g2 = M(cyl(0.08, 0.1, 1.2, 8), '#1d1d1d'); g2.rotation.z = Math.PI / 2; g2.position.set(-0.8, -0.1, -1 + i * 0.8); body.add(g2); }
    g.userData.props = props; prop2 = props;
  }
  if (type === 'mustang') {
    // Sleek escort fighter: red spinner, belly scoop and bubble canopy.
    body.scale.set(0.95, 0.9, 1.05);
    const spin = M(new THREE.ConeGeometry(0.32, 0.6, 12), '#c0262c'); spin.rotation.x = -Math.PI / 2; spin.position.z = -4.45; body.add(spin);
    const scoop = M(box(0.6, 0.4, 1.4), c.dark); scoop.position.set(0, -0.6, 0.6); body.add(scoop);
    canopy.position.z = -0.2;
  }
  if (type === 'dive' || type === 'corsair') {
    // Gull wings, fixed landing gear and a big bomb under the belly.
    wing.visible = false;
    for (const sx of [-1, 1]) {
      const inner = M(box(2.4, 0.16, 1.9), c.hull); inner.position.set(sx * 1.4, -0.45, -0.4); inner.rotation.z = sx * 0.32; body.add(inner);
      const outer = M(box(3.2, 0.16, 1.7), c.hull); outer.position.set(sx * 4, -0.62, -0.4); outer.rotation.z = -sx * 0.1; body.add(outer);
      const leg = M(box(0.18, 1.1, 0.4), c.dark); leg.position.set(sx * 1.5, -1.1, -0.6); body.add(leg);
      const wh = M(cyl(0.3, 0.3, 0.18, 12), '#1a1a1a'); wh.rotation.z = Math.PI / 2; wh.position.set(sx * 1.5, -1.6, -0.6); body.add(wh);
    }
    if (type === 'corsair') { nose.scale.set(1.1, 1, 1.4); for (const sx of [-3.6, -3, 3, 3.6]) { const r = M(cyl(0.07, 0.07, 1, 6), '#555'); r.rotation.x = Math.PI / 2; r.position.set(sx, -0.85, -0.6); body.add(r); } }
    else { const bomb = M(cyl(0.3, 0.3, 1.8, 12), '#3a3d32'); bomb.rotation.x = Math.PI / 2; bomb.position.set(0, -0.85, -0.2); body.add(bomb); }
    if (type === 'dive') { const siren = M(cyl(0.12, 0.12, 0.2, 8), '#222'); siren.position.set(1.4, -1.6, -1.1); body.add(siren); }
  }
  g.rotation.order = 'YXZ';
  g.userData = Object.assign(g.userData || {}, { body, prop, muzzle, props: prop2 });
  return g;
}
// Stealth: a flat, dark flying wedge with hidden engines.
function makeStealth(team) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const shape = new THREE.Shape(); shape.moveTo(0, -4.4); shape.lineTo(4.6, 2.2); shape.lineTo(2.2, 1.6); shape.lineTo(0, 2.6); shape.lineTo(-2.2, 1.6); shape.lineTo(-4.6, 2.2); shape.closePath();
  const wedge = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.35, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.15, bevelSegments: 1 }), new THREE.MeshStandardMaterial({ color: '#23272b', roughness: 0.4, metalness: 0.4 }));
  wedge.rotation.x = Math.PI / 2; wedge.position.y = 0.2; wedge.castShadow = true; body.add(wedge);
  const canopy = M(new THREE.SphereGeometry(0.45, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#c8a040', { metalness: 0.8, roughness: 0.1 }); canopy.position.set(0, 0.35, -2); canopy.scale.set(1, 0.6, 2); body.add(canopy);
  for (const sx of [-1.2, 1.2]) { const fin = M(box(0.08, 0.9, 1.1), '#1c1f22'); fin.position.set(sx, 0.6, 1.8); fin.rotation.z = sx * 0.5; body.add(fin); }
  const stripe = new THREE.Mesh(new THREE.CircleGeometry(0.35, 16), new THREE.MeshBasicMaterial({ color: TEAM_HEX[team] })); stripe.rotation.x = -Math.PI / 2; stripe.position.set(2.6, 0.12, 0.8); body.add(stripe);
  for (const sx of [-0.6, 0.6]) { const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#7fb6ff', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); glow.scale.setScalar(0.9); glow.position.set(sx, 0.15, 2.7); body.add(glow); }
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, -0.1, -4.6); body.add(muzzle);
  g.rotation.order = 'YXZ';
  g.userData = { body, prop: new THREE.Group(), muzzle };
  return g;
}
function makeJet(team) {
  const c = CAMO[team], g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const fus = M(cyl(0.5, 0.45, 7.5, 12), '#7f8a93'); fus.rotation.x = Math.PI / 2; body.add(fus);
  const nose = M(new THREE.ConeGeometry(0.5, 1.6, 12), '#5d666e'); nose.rotation.x = -Math.PI / 2; nose.position.z = -4.5; body.add(nose);
  const canopy = M(new THREE.SphereGeometry(0.45, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), '#9fc3d8', { metalness: 0.6, roughness: 0.15 }); canopy.position.set(0, 0.4, -1.8); canopy.scale.set(0.9, 0.9, 2.2); body.add(canopy);
  const wingShape = new THREE.Shape(); wingShape.moveTo(0, -1.5); wingShape.lineTo(4.2, 1.6); wingShape.lineTo(4.2, 2.3); wingShape.lineTo(0, 2.3); wingShape.closePath();
  for (const sx of [1, -1]) {
    const w = new THREE.Mesh(new THREE.ExtrudeGeometry(wingShape, { depth: 0.12, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: '#76818a', roughness: 0.6 }));
    w.rotation.x = Math.PI / 2; w.scale.x = sx; w.position.set(0, 0, -0.2); w.castShadow = true; body.add(w);
    const r = new THREE.Mesh(new THREE.CircleGeometry(0.4, 20), new THREE.MeshBasicMaterial({ color: TEAM_HEX[team] })); r.rotation.x = -Math.PI / 2; r.position.set(sx * 2.4, 0.08, 1.2); body.add(r);
  }
  const fin = M(box(0.1, 1.5, 1.4), c.dark); fin.position.set(0, 0.8, 3.1); fin.rotation.x = 0.35; body.add(fin);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffb060', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); glow.scale.setScalar(1.4); glow.position.z = 3.9; body.add(glow);
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, -0.3, -5.2); body.add(muzzle);
  g.rotation.order = 'YXZ';
  g.userData = { body, prop: new THREE.Group(), muzzle };
  return g;
}
function makeFlak(team) {
  const g = new THREE.Group();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, bag = M(box(1.2, 0.9, 0.7), i % 2 ? '#a38b5c' : '#b39a68');
    bag.position.set(Math.cos(a) * 2.6, 0.45, Math.sin(a) * 2.6); bag.rotation.y = -a + Math.PI / 2; g.add(bag);
  }
  const base = M(cyl(0.9, 1.1, 0.6, 14), '#3d4430'); base.position.y = 0.3; g.add(base);
  const turret = new THREE.Group(); turret.position.y = 0.8; g.add(turret);
  const ped = M(box(1.4, 0.8, 1.4), '#4f5a3c'); ped.position.y = 0.3; turret.add(ped);
  const shield = M(box(2.2, 1.2, 0.12), '#4f5a3c'); shield.position.set(0, 0.9, -0.8); turret.add(shield);
  const stripe = M(box(2.22, 0.15, 0.14), TEAM_HEX[team], { emissive: TEAM_HEX[team], emissiveIntensity: 0.3 }); stripe.position.set(0, 1.3, -0.8); turret.add(stripe);
  const seat = M(box(0.5, 0.15, 0.5), '#222'); seat.position.set(0, 0.8, 0.5); turret.add(seat);
  const gunPivot = new THREE.Group(); gunPivot.position.set(0, 1.0, -0.3); turret.add(gunPivot);
  for (const sx of [-0.25, 0.25]) { const bar = M(cyl(0.07, 0.09, 3, 10), '#222'); bar.rotation.x = Math.PI / 2; bar.position.set(sx, 0, -1.5); gunPivot.add(bar); }
  const breech = M(box(0.8, 0.45, 0.8), '#30352a'); gunPivot.add(breech);
  const muzzle = new THREE.Object3D(); muzzle.position.z = -3.1; gunPivot.add(muzzle);
  g.userData = { turret, gunPivot, muzzle };
  return g;
}
// Warships: pointed hull, superstructure and a turret (turret/gunPivot/muzzle like a tank so aiming code is shared).
function makeShip(team, type) {
  const V = FL.VEHICLES[type], L = V.len, B = L * (type === 'carrier' ? 0.24 : type === 'gunboat' ? 0.32 : type === 'corvette' ? 0.26 : 0.2), g = new THREE.Group();
  const grey = type === 'gunboat' ? '#6d7680' : '#7b848c', dark = '#4c535a';
  const hull = new THREE.Shape(); hull.moveTo(0, -L / 2); hull.lineTo(B / 2, -L * 0.25); hull.lineTo(B / 2, L / 2); hull.lineTo(-B / 2, L / 2); hull.lineTo(-B / 2, -L * 0.25); hull.closePath();
  const hh = type === 'gunboat' ? 1.4 : type === 'carrier' ? 4 : 2.6;
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(hull, { depth: hh, bevelEnabled: false }), new THREE.MeshStandardMaterial({ color: grey, roughness: 0.7 }));
  body.rotation.x = -Math.PI / 2; body.position.y = -0.6; body.castShadow = body.receiveShadow = true; g.add(body);
  const boot = M(box(B * 0.98, 0.5, L * 0.74), '#7a2a24'); boot.position.set(0, -0.35, L * 0.12); g.add(boot);
  const stripe = M(box(B * 1.01, 0.3, 1.2), TEAM_HEX[team], { emissive: TEAM_HEX[team], emissiveIntensity: 0.3 }); stripe.position.set(0, hh - 0.9, L * 0.35); g.add(stripe);
  const deckY = hh - 0.6;
  const turret = new THREE.Group(), gunPivot = new THREE.Group(), muzzle = new THREE.Object3D();
  if (type === 'carrier') {
    // Flight deck with markings and an island tower on the starboard side.
    const deck = M(box(B * 1.25, 0.3, L * 1.02), '#3c4044'); deck.position.set(0, deckY + 0.15, 0); g.add(deck);
    for (let z = -L / 2 + 2; z < L / 2 - 1; z += 3) { const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 1.6), new THREE.MeshBasicMaterial({ color: '#e8e8e8' })); dash.rotation.x = -Math.PI / 2; dash.position.set(0, deckY + 0.31, z); g.add(dash); }
    const island = M(box(1.8, 4.5, 6), dark); island.position.set(B * 0.48, deckY + 2.5, 2); g.add(island);
    const mast = M(cyl(0.12, 0.12, 3, 6), '#333'); mast.position.set(B * 0.48, deckY + 6, 2); g.add(mast);
    turret.position.set(-B * 0.5, deckY + 0.4, -L * 0.35);
    for (const sx of [-0.2, 0.2]) { const b = M(cyl(0.07, 0.09, 2, 8), '#222'); b.rotation.x = Math.PI / 2; b.position.set(sx, 0, -1); gunPivot.add(b); }
    muzzle.position.z = -2.1;
  } else {
    // Bridge and funnel amidships, main gun turret on the foredeck.
    const sup = M(box(B * 0.55, type === 'gunboat' ? 1.4 : 2.6, L * 0.22), dark); sup.position.set(0, deckY + (type === 'gunboat' ? 0.7 : 1.3), L * 0.08); g.add(sup);
    if (type !== 'gunboat') { const fun = M(cyl(B * 0.12, B * 0.14, 2.6, 10), '#3a3f44'); fun.position.set(0, deckY + 3.4, L * 0.2); g.add(fun); }
    turret.position.set(0, deckY + 0.3, -L * (type === 'gunboat' ? 0.2 : 0.28));
    const tb = M(box(B * 0.42, 1, B * 0.5), dark); tb.position.y = 0.5; turret.add(tb);
    const n = type === 'battleship' ? 3 : type === 'cruiser' ? 2 : type === 'frigate' ? 0 : 1, bl = type === 'battleship' ? 5 : type === 'destroyer' || type === 'cruiser' ? 3.6 : type === 'frigate' ? 2.4 : 2;
    if (type === 'frigate') { // missile launcher box with a grid of cells
      const lb = M(box(2.2, 1.2, 2.4), '#5a6168'); lb.position.z = -1.2; gunPivot.add(lb);
      for (let i = 0; i < 6; i++) { const cell = M(box(0.5, 0.4, 0.05), '#1a1a1a'); cell.position.set(-0.6 + (i % 3) * 0.6, -0.2 + ((i / 3) | 0) * 0.45, -2.42); gunPivot.add(cell); }
      const radar = M(cyl(0.9, 0.9, 0.12, 6), '#9aa0a6'); radar.rotation.x = Math.PI / 2; radar.position.set(0, deckY + 4.2, L * 0.06); g.add(radar);
    }
    for (let i = 0; i < n; i++) { const b = M(cyl(0.14, 0.18, bl, 10), '#2a2c2e'); b.rotation.x = Math.PI / 2; b.position.set((i - (n - 1) / 2) * 0.5, 0, -bl / 2); gunPivot.add(b); }
    muzzle.position.z = -bl - 0.2;
    if (type === 'battleship' || type === 'cruiser') { const t2 = M(box(B * 0.42, 1, B * 0.5), dark); t2.position.set(0, deckY + 0.8, L * 0.34); g.add(t2);
      for (const sx of [-0.25, 0.25]) { const b = M(cyl(0.12, 0.15, 3, 8), '#2a2c2e'); b.rotation.x = Math.PI / 2; b.position.set(sx, deckY + 1, L * 0.34 + 2); g.add(b); } }
  }
  gunPivot.position.y = type === 'carrier' ? 0.3 : 0.6;
  turret.add(gunPivot); gunPivot.add(muzzle); g.add(turret);
  g.userData = { turret, gunPivot, muzzle };
  return g;
}
const isPlane = (type) => FL.VEHICLES[type].kind === 'plane';
const isFlak = (type) => FL.VEHICLES[type].kind === 'aa';
const isShip = (type) => FL.VEHICLES[type].kind === 'ship';
function makeVehicle(type, team) { return meshify(isPlane(type) ? makePlane(team, type) : isFlak(type) ? makeFlak(team) : isShip(type) ? makeShip(team, type) : makeTank(team, type), type, TEAM_HEX[team]); }

// Remote (and own) vehicles from snapshots.
function updateVehicleViews(a, b, k, dt, t) {
  const seen = new Set();
  for (const [id, vb] of b.vmap) {
    seen.add(id);
    const va = a.vmap.get(id) || vb;
    const type = FL.VEH_IDS[vb[1]], team = vb[2];
    let v = G.vviews.get(id);
    if (!v) {
      v = { id, type, team, model: makeVehicle(type, team), wreck: false };
      v.model.userData.type = type;
      scene.add(v.model); G.vviews.set(id, v);
    }
    const teleport = Math.hypot(vb[3] - va[3], vb[5] - va[5]) > 20;
    const kk = teleport ? 1 : k;
    Object.assign(v, {
      x: lerp(va[3], vb[3], kk), y: lerp(va[4], vb[4], kk), z: lerp(va[5], vb[5], kk),
      yaw: angLerp(va[6], vb[6], kk), tyaw: angLerp(va[7], vb[7], kk), tp: lerp(va[8], vb[8], kk), roll: lerp(va[9], vb[9], kk),
      hp: vb[10], driver: vb[11], alive: !!vb[12], falling: !!vb[13],
    });
    const mine = P.veh && P.veh.id === id;
    if (mine) Object.assign(v, { x: P.veh.x, y: P.veh.y, z: P.veh.z, yaw: P.veh.yaw, tyaw: P.veh.tyaw, tp: P.veh.tp, roll: P.veh.roll, driver: G.myId });
    const m = v.model, u = m.userData;
    m.position.set(v.x, v.y, v.z);
    if (!isPlane(type)) {
      m.rotation.y = v.yaw;
      if (isShip(type)) { m.position.y = v.y + Math.sin(t * 1.2 + id) * 0.15; m.rotation.z = Math.sin(t * 0.9 + id) * 0.03; }
      u.turret.rotation.y = v.tyaw - v.yaw;
      u.gunPivot.rotation.x = v.tp;
    } else {
      m.rotation.set(v.tp, v.yaw, v.roll);
      m.position.y = v.y + 1.1;
      if (v.driver || v.y > 1) { u.prop.rotation.z += dt * 40; if (u.props) for (const pp of u.props) pp.rotation.z += dt * 40; }
    }
    if (v.model.userData.type !== type) { scene.remove(m); v.model = makeVehicle(type, team); v.model.userData.type = type; scene.add(v.model); v.type = type; continue; }
    if (!v.alive && !v.wreck) { v.wreck = true; m.traverse((o) => { if (o.isMesh && o.material.color) { o.material = o.material.clone(); o.material.color.multiplyScalar(0.25); } }); }
    if (v.alive && v.wreck) { scene.remove(m); v.model = makeVehicle(type, team); v.model.userData.type = type; scene.add(v.model); v.wreck = false; }
    if (v.falling) {
      // Shot down: on fire, trailing black smoke.
      const p = new THREE.Vector3(v.x, v.y + 1.2, v.z);
      for (let i = 0; i < 2; i++) sprite(glowTex, p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5), (Math.random() - 0.5) * 2)), 1.6 + Math.random(), 0.25, { add: true, color: Math.random() < 0.5 ? '#ff8a2a' : '#ffcc55', grow: 1 });
      sprite(smokeTex, p, 1.6, 2.4, { color: '#1e1c1a', opacity: 0.8, grow: 4, rise: 0.6 });
    } else if (!v.alive && Math.random() < 0.15) sprite(smokeTex, new THREE.Vector3(v.x, v.y + 1.5, v.z), 1.5, 2, { color: '#2e2c2a', opacity: 0.6, grow: 3, rise: 2 });
    else if (v.alive && v.hp < FL.VEHICLES[type].hp * 0.35 && Math.random() < 0.2) sprite(smokeTex, new THREE.Vector3(v.x, v.y + 1.6, v.z), 0.8, 1.2, { color: '#3a3a3a', opacity: 0.5, grow: 1.5, rise: 1.5 });
  }
  for (const [id, v] of G.vviews) if (!seen.has(id)) { scene.remove(v.model); G.vviews.delete(id); }
}

const crateTex = canvasTex(128, (g, s) => {
  g.fillStyle = '#3f6b3a'; g.fillRect(0, 0, s, s);
  g.strokeStyle = '#2a4626'; g.lineWidth = 10; g.strokeRect(5, 5, s - 10, s - 10);
  g.fillStyle = '#f4f4f4'; g.fillRect(s * 0.4, s * 0.2, s * 0.2, s * 0.6); g.fillRect(s * 0.2, s * 0.4, s * 0.6, s * 0.2);
});
const crateMeshes = new Map();
function updateCrates(t) {
  const seen = new Set();
  for (const [id, x, z] of G.crates) {
    seen.add(id);
    let m = crateMeshes.get(id);
    if (!m) {
      m = new THREE.Group();
      const c = new THREE.Mesh(box(1, 1, 1), new THREE.MeshStandardMaterial({ map: crateTex, roughness: 0.8 })); c.castShadow = true; c.position.y = 0.7; m.add(c);
      const beam = new THREE.Mesh(cyl(0.35, 0.35, 40, 10, true), new THREE.MeshBasicMaterial({ color: '#ffd45a', transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false }));
      beam.position.y = 20; m.add(beam);
      m.userData.crate = c;
      scene.add(m); crateMeshes.set(id, m);
    }
    m.position.set(x, 0, z);
    m.userData.crate.rotation.y = t * 1.2; m.userData.crate.position.y = 0.7 + Math.sin(t * 2.5) * 0.12;
  }
  for (const [id, m] of crateMeshes) if (!seen.has(id)) { scene.remove(m); crateMeshes.delete(id); }
}

function vehMuzzle(v) {
  v.model.updateMatrixWorld(true);
  return v.model.userData.muzzle.getWorldPosition(new THREE.Vector3());
}

function onVehMsg(d) {
  if (!d) return;
  if (d.out) {
    P.veh = null;
    Object.assign(P, { x: d.x, y: d.y, z: d.z, vx: 0, vz: 0, vy: 0 });
    P.chute = d.y > 2;
    if (P.chute) centerMsg('PARACHUTE DEPLOYED', '', 1.5);
    buildViewmodel();
    $('vehHud').classList.add('hidden');
    return;
  }
  P.veh = { id: d.id, type: d.type, x: d.x, y: d.y, z: d.z, yaw: d.yaw, tyaw: d.tyaw, tp: d.tp || 0, roll: 0, speed: d.speed || 0, nextMain: 0, nextAlt: 0 };
  P.yaw = isPlane(d.type) ? d.yaw : d.tyaw; P.pitch = isPlane(d.type) ? d.tp || 0 : 0;
  input.fire = false; input.aim = false;
  $('vehHud').classList.remove('hidden');
  const hint = isTouch
    ? (!isPlane(d.type) ? 'Stick drives · drag to aim · FIRE cannon · hold ALT for machine gun' : 'Take-off is automatic · stick or drag to steer · FIRE guns · ALT for bombs/rockets')
    : (isShip(d.type) ? 'W/S sail · A/D steer · Mouse aims the guns · Left click main guns · Right click ' + (FL.VEHICLES[d.type].alt === 'flak' ? 'flak' : 'MG') + ' · E jump off' : !isPlane(d.type) ? 'W/S drive · A/D turn · Mouse aims · Left click cannon · Right click MG · E exit' : 'Take-off is automatic · Mouse steers · W/S throttle · Left click guns · Right click / Space bomb · E bail out');
  centerMsg(FL.VEHICLES[d.type].name.toUpperCase(), hint, 4);
  Snd.tone(180, 120, 0.4, 0.15, 'sawtooth');
}

function nearestVehicle() {
  let best = null, bd = Infinity;
  for (const v of G.vviews.values()) {
    if (!v.alive || v.team !== G.team) continue;
    if (v.driver) { const r = G.roster.get(v.driver); if (!r || !r.bot) continue; }
    const d = Math.hypot(v.x - P.x, v.z - P.z);
    if (d < FL.enterRange(v.type) && Math.abs(v.y - P.y) < 4 && d < bd) { bd = d; best = v; }
  }
  return best;
}

function toggleVehicle() {
  if (!G.alive || G.over) return;
  if (P.veh) { net.send('exit'); return; }
  const v = nearestVehicle();
  if (!v) return;
  const need = FL.roleFor(FL.VEHICLES[v.type].kind);
  if (need !== G.kit && !FL.anyRole(FL.VEHICLES[v.type].kind)) { toast(`Only the ${FL.ROLES[need].name} role can use that`); return; }
  net.send('enter', v.id);
}

function crashVehicle() {
  if (!P.veh) return;
  explosion([P.veh.x, P.veh.y, P.veh.z], 7);
  net.send('crash');
  P.veh = null;
}

// Drive / fly your own vehicle. The client moves it; the server trusts and relays it.
function updateDrive(dt, controlling) {
  const pv = P.veh, V = FL.VEHICLES[pv.type], k = input.keys, t = now(), map = G.map;
  const plane = isPlane(pv.type);
  const keysThr = controlling ? (down('forward') ? 1 : 0) - (down('back') ? 1 : 0) : 0;
  // In a plane the on-screen stick flies (up/down = climb/dive); on the ground it drives.
  const thr = plane ? keysThr : controlling ? keysThr - input.stick.y : 0;
  const turn = controlling ? (down('left') ? 1 : 0) - (down('right') ? 1 : 0) - input.stick.x : 0;
  if (isFlak(pv.type)) {
    // Fixed gun: the mouse (or drag) aims, high angles allowed.
    P.pitch = Math.max(-0.05, Math.min(1.35, P.pitch));
    pv.tyaw = P.yaw; pv.tp = P.pitch; pv.speed = 0;
    camera.position.set(pv.x + Math.sin(P.yaw) * 6 * Math.cos(P.pitch * 0.6), 3.4 + Math.sin(P.pitch) * 1.5, pv.z + Math.cos(P.yaw) * 6 * Math.cos(P.pitch * 0.6));
    camera.rotation.set(P.pitch - 0.08, P.yaw, 0);
  } else if (isShip(pv.type)) {
    // Ship: slow to speed up and turn; stays on the water.
    const target = thr > 0 ? V.speed * thr : V.speed * 0.4 * thr;
    pv.speed = lerp(pv.speed, target, Math.min(1, dt * 0.6));
    pv.yaw += turn * V.turn * dt * Math.min(1, Math.abs(pv.speed) / 3 + 0.3) * (pv.speed < -0.2 ? -1 : 1);
    pv.x += -Math.sin(pv.yaw) * pv.speed * dt; pv.z += -Math.cos(pv.yaw) * pv.speed * dt; pv.y = 0;
    FL.clampShip(map, pv, V.radius);
    P.pitch = Math.max(-0.2, Math.min(0.6, P.pitch));
    pv.tyaw = P.yaw; pv.tp = Math.max(-0.1, Math.min(0.5, P.pitch));
    const back = 10 + V.len * 0.7, up = 5 + V.len * 0.22;
    camera.position.set(pv.x + Math.sin(P.yaw) * back, up - P.pitch * 6, pv.z + Math.cos(P.yaw) * back);
    camera.rotation.set(P.pitch - 0.18, P.yaw, 0);
  } else if (!isPlane(pv.type)) {
    const target = thr > 0 ? V.speed * thr : V.speed * 0.5 * thr;
    pv.speed = lerp(pv.speed, target, Math.min(1, dt * 2.2));
    pv.yaw += turn * V.turn * dt * (pv.speed < -0.2 ? -1 : 1);
    pv.x += -Math.sin(pv.yaw) * pv.speed * dt; pv.z += -Math.cos(pv.yaw) * pv.speed * dt;
    const p = { x: pv.x, y: 0, z: pv.z }; FL.collide(map, p, V.radius); pv.x = p.x; pv.z = p.z; pv.y = 0;
    P.pitch = Math.max(-0.25, Math.min(0.5, P.pitch));
    pv.tyaw = P.yaw; pv.tp = Math.max(-0.15, Math.min(0.45, P.pitch));
    const back = 10.5;
    camera.position.set(pv.x + Math.sin(P.yaw) * back, pv.y + 5 - P.pitch * 5, pv.z + Math.cos(P.yaw) * back);
    camera.rotation.set(P.pitch - 0.16, P.yaw, 0);
  } else {
    const grounded = pv.y < 0.6;
    if (grounded) {
      // Automatic take-off: roll down the runway (hold S to brake) and lift off once fast enough.
      pv.speed = Math.max(0, pv.speed + (thr < 0 ? -20 : 15) * dt);
      if (pv.speed >= V.minSpeed) P.pitch = Math.max(0.22, Math.min(0.45, P.pitch));
      else P.pitch = 0;
    } else {
      if (controlling && isTouch) P.pitch -= input.stick.y * 1.1 * dt;
      // Throttle stays where you set it: W/S (or the ▲/▼ buttons) move it up and down.
      const thrIn = thr || (input.thrUp ? 1 : 0) - (input.thrDown ? 1 : 0);
      pv.throttle = Math.max(0, Math.min(1, (pv.throttle ?? 0.5) + thrIn * 0.6 * dt));
      const want = V.minSpeed + pv.throttle * (V.maxSpeed - V.minSpeed);
      pv.speed = Math.max(V.minSpeed, Math.min(V.maxSpeed, lerp(pv.speed, want, dt * 0.9)));
      P.pitch = Math.max(-1.1, Math.min(1.1, P.pitch));
    }
    const prevYaw = pv.yaw;
    P.yaw += turn * 1.1 * dt;
    // Leaving the battlefield: the plane banks back toward it.
    const out = Math.abs(pv.x) > map.hx + 75 || Math.abs(pv.z) > map.hz + 50;
    if (out) P.yaw += FL.angDiff(P.yaw, Math.atan2(pv.x, pv.z)) * dt * 1.5;
    $('vehWarn').classList.toggle('hidden', !out);
    pv.yaw = P.yaw; pv.tp = P.pitch;
    const yawRate = FL.angDiff(prevYaw, pv.yaw) / Math.max(dt, 1e-3);
    pv.roll = lerp(pv.roll, Math.max(-1, Math.min(1, -yawRate * 0.6)), Math.min(1, dt * 4));
    const c = Math.cos(pv.tp);
    pv.x += -Math.sin(pv.yaw) * c * pv.speed * dt; pv.z += -Math.cos(pv.yaw) * c * pv.speed * dt;
    pv.y = Math.min(V.ceiling, pv.y + Math.sin(pv.tp) * pv.speed * dt);
    if (pv.y <= 0) {
      if (pv.tp < -0.3 || (pv.speed > 45 && pv.tp < -0.12)) { crashVehicle(); return; }
      pv.y = 0; // touched down gently: roll along the ground
    } else if (pv.y > 0.6 && FL.solidAt(map, pv.x, pv.y, pv.z)) { crashVehicle(); return; }
    const fwd = new THREE.Vector3(...FL.dirFrom(pv.yaw, pv.tp));
    camera.position.set(pv.x - fwd.x * 15, pv.y + 1.1 + 4.2 - fwd.y * 10, pv.z - fwd.z * 15);
    camera.rotation.set(pv.tp * 0.7 - 0.14, pv.yaw, pv.roll * 0.35);
  }
  P.x = pv.x; P.y = pv.y; P.z = pv.z;
  if (fx.shake > 0.01) camera.position.add(new THREE.Vector3((Math.random() - 0.5) * fx.shake * 0.4, (Math.random() - 0.5) * fx.shake * 0.4, 0));
  // Zoom key: a closer look from vehicles too.
  camera.fov = (settings.fov + (isPlane(pv.type) ? (pv.speed - 30) * 0.25 : 0)) / (input.zoomOn ? (isPlane(pv.type) ? 1.8 : 2.6) : 1);
  camera.updateProjectionMatrix();
  // Weapons
  const mv = G.vviews.get(pv.id);
  if (controlling && mv) {
    if (input.fire) vehFire(pv, mv, V.main);
    if (!isFlak(pv.type) && V.main !== V.alt && (input.aim || (isPlane(pv.type) && down('jump')))) vehFire(pv, mv, V.alt);
  }
  P.sendT -= dt;
  if (P.sendT <= 0) {
    P.sendT = 0.05;
    const r3 = (x) => +x.toFixed(3);
    net.send('in', { x: r3(pv.x), y: r3(pv.y), z: r3(pv.z), yaw: r3(pv.yaw), pitch: r3(pv.tp), mv: Math.abs(pv.speed) > 0.5, cr: 0, w: curW(),
      v: { x: r3(pv.x), y: r3(pv.y), z: r3(pv.z), yaw: r3(pv.yaw), tyaw: r3(pv.tyaw), tp: r3(pv.tp), roll: r3(pv.roll), speed: r3(pv.speed) } });
  }
}

function vehFire(pv, mv, wid) {
  const w = WEAPONS[wid], t = now(), isMain = wid === FL.VEHICLES[pv.type].main;
  const key = isMain ? 'nextMain' : 'nextAlt';
  if (t < pv[key]) return;
  pv[key] = t + w.rate * (G.kit === 'pilot' && !isMain && isPlane(pv.type) ? 0.7 : 1);
  const o = vehMuzzle(mv);
  camera.updateMatrixWorld();
  if (w.vel) {
    const c = Math.cos(pv.tp);
    net.send('shot', { w: wid, o: [pv.x, pv.y - 0.5, pv.z], d: [-Math.sin(pv.yaw) * c * pv.speed, Math.sin(pv.tp) * pv.speed, -Math.cos(pv.yaw) * c * pv.speed] });
    Snd.tone(900, 300, 0.8, 0.08, 'sine');
    questEvent('bomb');
    return;
  }
  // Aim where the camera's centre points (tank) or straight ahead (plane).
  let dir;
  if (!isPlane(pv.type)) {
    _fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
    const co = camera.position;
    const reach = FL.raycastWorld(G.map, [co.x, co.y, co.z], [_fwd.x, _fwd.y, _fwd.z], 300);
    const aim = co.clone().addScaledVector(_fwd, Math.max(20, reach));
    dir = aim.sub(o).normalize();
  } else dir = new THREE.Vector3(...FL.dirFrom(pv.yaw, pv.tp));
  if (w.projectile) {
    net.send('shot', { w: wid, o: [o.x, o.y, o.z], d: [dir.x, dir.y, dir.z] });
    sprite(glowTex, o, 2.2, 0.12, { add: true });
    for (let i = 0; i < 4; i++) sprite(smokeTex, o.clone().addScaledVector(dir, i * 0.6), 1.2, 1, { color: '#8a8580', opacity: 0.6, grow: 2, rise: 0.5 });
    fx.shake = Math.max(fx.shake, 0.5);
    Snd.gun('cannon', 0, 0);
    return;
  }
  // Machine guns: hitscan.
  const sp = w.spread;
  const d = dir.clone().add(new THREE.Vector3((Math.random() - 0.5) * sp * 2, (Math.random() - 0.5) * sp * 2, (Math.random() - 0.5) * sp * 2)).normalize();
  const res = w.prox ? traceFlak([o.x, o.y, o.z], [d.x, d.y, d.z], w.range, w.prox) : traceShot([o.x, o.y, o.z], [d.x, d.y, d.z], w.range * 2, pv.id);
  const end = o.clone().addScaledVector(d, res.t);
  if (w.prox) sprite(smokeTex, end, res.hit ? 2.2 : 1.4, 0.9, { color: '#1c1c1c', opacity: 0.8, grow: 2.5 }); // flak burst
  tracer(o, end, '#ffd98a', 0.03);
  sprite(glowTex, o, 0.7, 0.05, { add: true });
  if (res.hit) hitmark(!!res.hit.head);
  net.send('shot', { w: wid, e: [+end.x.toFixed(2), +end.y.toFixed(2), +end.z.toFixed(2)], hits: res.hit ? [res.hit] : [] });
  Snd.gun(w.sound, 0, 0);
}

// ======================= Input =======================
// Mouse look. Where the Pointer Lock API works (desktop browsers) the cursor is captured and hidden, giving unlimited
// turning. Where it doesn't (iPadOS Safari with a Bluetooth mouse or trackpad) we fall back to "free look": the cursor
// is hidden and its relative movement turns the camera, and holding it against a screen edge keeps turning that way.
// Both modes set input.locked, so the rest of the game treats them the same.
const im = { soft: false, noLock: typeof canvas.requestPointerLock !== 'function', lockWorked: false, unlockedAt: -9, lastX: null, lastY: null, edgeX: 0, edgeY: 0, kbAt: -9 };
function lookBy(dx, dy) {
  if (!G.alive) return;
  const zoom = 1 + (WEAPONS[curW()].zoom - 1) * P.ads;
  const k = 0.0022 * settings.sens / zoom;
  P.yaw -= dx * k;
  P.pitch = Math.max(-1.5, Math.min(1.5, P.pitch - dy * k));
}
function onLockChange() {
  if (!input.locked) { input.fire = false; input.aim = false; im.unlockedAt = now(); }
  if (G.active && !G.over && !input.locked && !isTouch && !G.deploying) { G.paused = true; $('pause').classList.remove('hidden'); }
  if (input.locked) { G.paused = false; $('pause').classList.add('hidden'); }
}
function engageSoft() {
  im.soft = true; im.lastX = null; im.edgeX = im.edgeY = 0;
  input.locked = true; document.body.classList.add('nocursor');
  onLockChange();
}
function releaseSoft() {
  if (!im.soft) return;
  im.soft = false; im.edgeX = im.edgeY = 0;
  input.locked = false; document.body.classList.remove('nocursor');
  onLockChange();
}
// A lock request failed. Only switch to free look if pointer lock has never worked here: browsers also refuse
// a re-lock for a moment right after Escape, which is not a missing feature.
function lockFailed(gesture) {
  if (gesture === false || im.lockWorked || now() - im.unlockedAt < 1.5 || isTouch || !G.active) return;
  im.noLock = true; engageSoft();
}
function requestLock() {
  if (isTouch || !G.active || G.over) return;
  // Browsers only grant a lock straight after a click or key press; a refusal without one (e.g. the auto-deploy timer)
  // just leaves the "Click to fight" prompt up and says nothing about support.
  const gesture = !navigator.userActivation || navigator.userActivation.isActive;
  if (im.noLock) { if (gesture) engageSoft(); return; }
  const fail = () => lockFailed(gesture);
  let r;
  try { r = canvas.requestPointerLock({ unadjustedMovement: true }); } // raw mouse input where supported, like a native game
  catch (e) { return fail(); }
  if (r && r.catch) r.catch((err) => {
    if (err && err.name === 'NotSupportedError') { try { const r2 = canvas.requestPointerLock(); if (r2 && r2.catch) r2.catch(fail); } catch (e) { fail(); } }
    else fail();
  });
  // Some browsers expose the API but quietly do nothing.
  setTimeout(() => { if (!document.pointerLockElement && !im.soft && !input.locked) fail(); }, 1500);
}
document.addEventListener('pointerlockchange', () => {
  input.locked = document.pointerLockElement === canvas;
  // A real lock always wins over free look (even if it arrived after we'd given up on it).
  if (input.locked) { im.lockWorked = true; im.noLock = false; im.soft = false; im.edgeX = im.edgeY = 0; document.body.classList.remove('nocursor'); }
  onLockChange();
});
document.addEventListener('pointerlockerror', () => lockFailed(!navigator.userActivation || navigator.userActivation.isActive));
canvas.addEventListener('click', () => { if (G.active && !input.locked && !G.over && !isTouch) requestLock(); });
addEventListener('mousemove', (e) => {
  if (!input.locked || im.soft) return;
  lookBy(e.movementX, e.movementY);
});
// Free look (no pointer lock): relative movement from the pointer's position, plus edge turning.
addEventListener('pointermove', (e) => {
  if (!im.soft || !input.locked || e.pointerType !== 'mouse') return;
  let dx = 0, dy = 0;
  if (e.movementX || e.movementY) { dx = e.movementX; dy = e.movementY; } // keeps reporting even with the cursor pinned to an edge
  else if (im.lastX !== null) { dx = e.clientX - im.lastX; dy = e.clientY - im.lastY; }
  im.lastX = e.clientX; im.lastY = e.clientY;
  if (Math.abs(dx) < 300 && Math.abs(dy) < 300) lookBy(dx, dy); // ignore jumps (cursor re-entering the window)
  const W = innerWidth, H = innerHeight, band = Math.max(24, Math.min(W, H) * 0.07);
  im.edgeX = e.clientX < band ? -(1 - e.clientX / band) : e.clientX > W - band ? 1 - (W - e.clientX) / band : 0;
  im.edgeY = e.clientY < band ? -(1 - e.clientY / band) : e.clientY > H - band ? 1 - (H - e.clientY) / band : 0;
});
document.documentElement.addEventListener('pointerleave', () => { im.lastX = null; im.edgeX = im.edgeY = 0; });
// Called every frame: the cursor resting in an edge band keeps turning the view (iPad free look only).
function edgeLook(dt) {
  if (!im.soft || !input.locked || !G.alive || (!im.edgeX && !im.edgeY)) return;
  const rate = 900 * dt; // in "pixels per second" of mouse movement, scaled by sensitivity in lookBy
  lookBy(im.edgeX * Math.abs(im.edgeX) * rate, im.edgeY * Math.abs(im.edgeY) * rate * 0.5);
}

// Switching input methods on the fly: any mouse/trackpad pointer switches to mouse mode (touch controls hidden);
// any touch brings the touch controls straight back. Movement keys on a touch device hide just the joystick.
function setTouchMode(on) {
  if (on === isTouch) return;
  isTouch = on;
  if (on) {
    if (document.pointerLockElement) document.exitPointerLock();
    releaseSoft();
    input.fire = false; input.aim = false;
  } else {
    input.stick.x = input.stick.y = 0; input.touchAim = input.touchCrouch = input.touchSprint = false;
    for (const id of ['tCrouch', 'tSprint', 'tZoom']) $(id).classList.remove('on');
    $('tKnob').style.transform = '';
    $('touch').classList.remove('kb');
  }
  if (G.active) $('touch').classList.toggle('hidden', !on);
}
addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch') {
    setTouchMode(true);
    if (now() - im.kbAt > 1.5) $('touch').classList.remove('kb'); // not mid-keyboard: bring the joystick back too
  } else if (e.pointerType === 'mouse') setTouchMode(false);
}, true);
addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  if (isTouch) setTouchMode(false); // touches never report as 'mouse', so hovering a mouse is enough
  // No pointer lock (iPad + mouse/trackpad): just moving the mouse over the game takes control of the view, no click needed.
  if (im.noLock && !input.locked && G.active && G.alive && !G.paused && !G.over && !G.deploying && e.target === canvas) engageSoft();
}, true);
// No page scrolling or zooming from the wheel / trackpad while playing.
addEventListener('wheel', (e) => { if (G.active && !G.over && !$('home').contains(e.target)) e.preventDefault(); }, { passive: false });
addEventListener('mousedown', (e) => {
  if (!input.locked) return;
  if (G.spectating && !G.alive) { if (e.button === 0) specCycle(1); else if (e.button === 2) specCycle(-1); return; }
  if (e.button === 0) { input.fire = true; Wp.fired = false; }
  // Right click: on foot it toggles the scope (no need to hold it while you aim), unless set to hold in Settings.
  // In a vehicle it's always "hold to fire the second weapon".
  if (e.button === 2) input.aim = settings.scopeToggle && !P.veh ? !input.aim : true;
});
addEventListener('mouseup', (e) => { if (e.button === 0) input.fire = false; if (e.button === 2 && (!settings.scopeToggle || P.veh)) input.aim = false; });
addEventListener('contextmenu', (e) => { if (G.active) e.preventDefault(); });
let wheelT = 0;
addEventListener('wheel', (e) => { if (input.locked && G.alive && !P.veh && now() - wheelT > 0.15) { wheelT = now(); swapTo(Wp.cur ? 0 : 1); } }); // trackpads send many wheel events
addEventListener('keydown', (e) => {
  if (!G.active) return;
  if (keyIs(e.code, 'scoreboard')) { e.preventDefault(); G.scoreboard = true; renderScoreboard(); $('scoreboard').classList.remove('hidden'); return; }
  if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
  if (e.code === 'Escape' && im.soft) { releaseSoft(); return; } // free look: Escape lets go of the mouse
  const bound = Object.keys(settings.keys).some((a) => settings.keys[a] === e.code);
  if (bound || e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); // no page scrolling / button presses
  if (isTouch && ['forward', 'back', 'left', 'right'].some((a) => keyIs(e.code, a))) { $('touch').classList.add('kb'); im.kbAt = now(); } // a physical keyboard: hide the joystick
  input.keys.add(e.code);
  if (e.repeat) return;
  if (keyIs(e.code, 'interact')) toggleVehicle();
  if (keyIs(e.code, 'grenade')) throwGrenade();
  if (keyIs(e.code, 'zoom')) input.zoomOn = !input.zoomOn;
  if (G.mode === 'duel') {
    const n = ['Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9'].indexOf(e.code);
    if (n >= 0) recruit(FL.RECRUIT_IDS[n]);
    if (keyIs(e.code, 'recruit')) toggleRecruitMenu();
    if (keyIs(e.code, 'orders')) cycleOrders();
  }
  if (P.veh) return;
  if (keyIs(e.code, 'reload')) startReload();
  if (keyIs(e.code, 'primary')) swapTo(0);
  if (keyIs(e.code, 'secondary')) swapTo(1);
  if (keyIs(e.code, 'swap')) swapTo(Wp.cur ? 0 : 1);
});
addEventListener('keyup', (e) => {
  input.keys.delete(e.code);
  if (keyIs(e.code, 'scoreboard')) { G.scoreboard = false; $('scoreboard').classList.add('hidden'); }
});
// Never leave keys or buttons stuck down when the window loses focus.
const releaseAll = () => { input.keys.clear(); input.fire = false; input.aim = false; input.thrUp = input.thrDown = false; };
addEventListener('blur', () => { releaseAll(); releaseSoft(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { releaseAll(); releaseSoft(); } });

// Touch controls
(function touch() {
  const stick = $('tStick'), knob = $('tKnob');
  let sid = null, lid = null, lx = 0, ly = 0;
  stick.addEventListener('pointerdown', (e) => { sid = e.pointerId; stick.setPointerCapture(sid); moveStick(e); });
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === sid) moveStick(e); });
  stick.addEventListener('pointerup', () => { sid = null; input.stick.x = input.stick.y = 0; knob.style.transform = ''; });
  function moveStick(e) {
    const r = stick.getBoundingClientRect();
    let x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2);
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    input.stick.x = x; input.stick.y = y;
    knob.style.transform = `translate(${x * 45}px, ${y * 45}px)`;
  }
  const look = $('tLook');
  look.addEventListener('pointerdown', (e) => { lid = e.pointerId; lx = e.clientX; ly = e.clientY; look.setPointerCapture(lid); });
  look.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lid || !G.alive) return;
    const zoom = 1 + (WEAPONS[curW()].zoom - 1) * P.ads, k = 0.005 * settings.sens / zoom;
    P.yaw -= (e.clientX - lx) * k; P.pitch = Math.max(-1.5, Math.min(1.5, P.pitch - (e.clientY - ly) * k));
    lx = e.clientX; ly = e.clientY;
  });
  look.addEventListener('pointerup', () => (lid = null));
  const hold = (id, on, off) => { const b = $(id); b.addEventListener('pointerdown', (e) => { e.preventDefault(); on(); }); b.addEventListener('pointerup', () => off && off()); b.addEventListener('pointerleave', () => off && off()); };
  hold('tFire', () => { input.fire = true; Wp.fired = false; }, () => (input.fire = false));
  // In a vehicle the AIM button becomes the secondary weapon (machine gun, bombs, rockets): hold to fire.
  hold('tAim', () => { if (P.veh) input.aim = true; else input.touchAim = !input.touchAim; }, () => { if (P.veh) input.aim = false; });
  hold('tJump', () => input.keys.add(settings.keys.jump), () => input.keys.delete(settings.keys.jump));
  hold('tRel', () => startReload());
  hold('tSwap', () => swapTo(Wp.cur ? 0 : 1));
  hold('tNade', () => throwGrenade());
  hold('tEnter', () => toggleVehicle());
  hold('tThrUp', () => (input.thrUp = true), () => (input.thrUp = false));
  hold('tZoom', () => { input.zoomOn = !input.zoomOn; $('tZoom').classList.toggle('on', input.zoomOn); });
  hold('tThrDn', () => (input.thrDown = true), () => (input.thrDown = false));
  hold('tCrouch', () => { input.touchCrouch = !input.touchCrouch; $('tCrouch').classList.toggle('on', input.touchCrouch); });
  hold('tSprint', () => { input.touchSprint = !input.touchSprint; $('tSprint').classList.toggle('on', input.touchSprint); });
  hold('tMenu', () => { G.paused = true; $('pause').classList.remove('hidden'); });
})();

// ======================= Local player =======================
// Grenadier: throw a grenade (unlimited, short cooldown).
let nadeReady = 0;
function throwGrenade() {
  if (!G.alive || P.veh || G.kit !== 'grenadier' || G.paused) return;
  const t = now();
  if (t < nadeReady) return;
  nadeReady = t + WEAPONS.grenade.rate;
  camera.updateMatrixWorld();
  const d = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  d.y += 0.25; d.normalize(); // a little lob
  const o = camera.position.clone().addScaledVector(d, 0.6);
  net.send('shot', { w: 'grenade', o: [o.x, o.y, o.z], d: [d.x, d.y, d.z] });
  Wp.kick = 1; Snd.tone(300, 180, 0.12, 0.1, 'triangle');
}

function swapTo(i) {
  if (i === Wp.cur || !G.alive) return;
  Wp.cur = i; Wp.reloadEnd = 0; Wp.burstLeft = 0; Wp.spinT = 0; Wp.swapEnd = now() + 0.35; Wp.nextFire = Math.max(Wp.nextFire, Wp.swapEnd);
  buildViewmodel();
  Snd.ui();
}
function startReload() {
  const w = WEAPONS[curW()];
  if (!G.alive || Wp.reloadEnd || Wp.mag[curW()] >= w.mag) return;
  Wp.reloadEnd = now() + w.reload;
  Snd.reload();
}

function updatePlayer(dt) {
  const t = now();
  const w = WEAPONS[curW()];
  if (Wp.reloadEnd && t >= Wp.reloadEnd) { Wp.mag[curW()] = w.mag; Wp.reloadEnd = 0; }
  // A toggled scope switches off when you die or get in/out of a vehicle (where right click means something else).
  if (settings.scopeToggle && (!G.alive || !!P.veh !== !!im.wasVeh)) { input.aim = false; im.wasVeh = !!P.veh; }
  const controlling = G.alive && !G.paused && !G.landing && !G.climb && !G.cut && (input.locked || isTouch);
  if (P.veh && G.alive) { updateDrive(dt, controlling); vm.group.visible = false; return; }
  // Movement
  let ix = 0, iz = 0;
  if (controlling) {
    const k = input.keys;
    iz = (down('forward') ? 1 : 0) - (down('back') ? 1 : 0) - input.stick.y;
    ix = (down('right') ? 1 : 0) - (down('left') ? 1 : 0) + input.stick.x;
  }
  const len = Math.hypot(ix, iz);
  if (len > 1) { ix /= len; iz /= len; }
  const aiming = controlling && (input.aim || input.touchAim || input.zoomOn);
  P.ads = lerp(P.ads, aiming ? 1 : 0, Math.min(1, dt * 12));
  const wantCrouch = controlling && (down('crouch') || input.touchCrouch);
  const sprintKey = down('sprint') || input.touchSprint || Math.hypot(input.stick.x, input.stick.y) > 0.95;
  const sprint = controlling && sprintKey && iz > 0.3 && P.ads < 0.3 && !input.fire && !wantCrouch;
  // Ducking mid-sprint turns into a short slide.
  if (wantCrouch && !P.crouch && P.wasSprint && P.onGround) P.slideT = SLIDE;
  P.crouch = wantCrouch; P.wasSprint = sprint;
  P.cro = lerp(P.cro, P.crouch ? 1 : 0, Math.min(1, dt * 12));
  let speed = sprint ? PHYS.sprint : lerp(PHYS.walk, PHYS.ads, P.ads);
  if (P.crouch) speed = Math.min(speed, PHYS.crouch);
  speed *= w.fast || 1;
  const sin = Math.sin(P.yaw), cos = Math.cos(P.yaw);
  let tx = (ix * cos - iz * sin) * speed, tz = (-ix * sin - iz * cos) * speed;
  let accel = P.onGround ? 14 : 3;
  if (P.slideT > 0) {
    P.slideT -= dt;
    const k = Math.max(0, P.slideT / SLIDE), sp = Math.hypot(P.vx, P.vz) || 1;
    const v = PHYS.sprint * 1.3 * k + PHYS.crouch * (1 - k);
    tx = (P.vx / sp) * v; tz = (P.vz / sp) * v; accel = 30;
  }
  P.vx = lerp(P.vx, tx, Math.min(1, dt * accel)); P.vz = lerp(P.vz, tz, Math.min(1, dt * accel));
  if (G.alive) {
    P.x += P.vx * dt; P.z += P.vz * dt;
    FL.collide(G.map, P, PHYS.radius);
    if (controlling && down('jump') && P.onGround) { P.vy = PHYS.jump; P.onGround = false; }
    P.vy -= PHYS.gravity * dt;
    if (P.chute) P.vy = Math.max(P.vy, -PHYS.chute); // parachute after bailing out of a plane
    P.y += P.vy * dt;
    const gh = FL.groundHeight(G.map, P.x, P.z, Math.max(P.y, 0), PHYS.radius * 0.9);
    if (P.y <= gh) { P.y = gh; P.vy = 0; P.onGround = true; P.chute = false; } else if (P.y > gh + 0.05) P.onGround = false;
  }
  const hspeed = Math.hypot(P.vx, P.vz);
  P.bob += dt * hspeed * (sprint ? 1.6 : 1.9);
  // Shooting
  Wp.bloom = Math.max(0, Wp.bloom - dt * 0.12);
  Wp.recoil = lerp(Wp.recoil, 0, Math.min(1, dt * 7));
  Wp.kick = lerp(Wp.kick, 0, Math.min(1, dt * 14));
  const wantFire = controlling && input.fire && !Wp.reloadEnd && !sprint;
  if (w.spin) Wp.spinT = wantFire ? Math.min(w.spin, Wp.spinT + dt) : Math.max(0, Wp.spinT - dt * 2); // minigun spin-up
  if (vm.gun && vm.gun.children[0] && vm.gun.children[0].userData.spin) vm.gun.children[0].userData.spin.rotation.z += dt * Wp.spinT * 60;
  if (Wp.burstLeft > 0 && t >= Wp.nextFire && !Wp.reloadEnd) {
    if (Wp.mag[curW()] > 0) { fire(); if (--Wp.burstLeft === 0) Wp.nextFire = t + w.burstDelay; } else Wp.burstLeft = 0;
  } else if (wantFire && t >= Wp.nextFire) {
    if (Wp.mag[curW()] <= 0) startReload();
    else if (w.burst) { if (!Wp.fired) { Wp.fired = true; Wp.burstLeft = w.burst; } }
    else if (w.spin && Wp.spinT < w.spin) { /* still spinning up */ }
    else if (w.auto || !Wp.fired) { fire(); Wp.fired = true; }
  }
  // Camera
  const eye = lerp(PHYS.eye, PHYS.crouchEye, P.cro);
  camera.position.set(P.x, P.y + eye + (P.onGround ? Math.sin(P.bob * 2) * 0.03 * Math.min(1, hspeed / 6) * (1 - P.ads) : 0), P.z);
  if (fx.shake > 0.01) camera.position.add(new THREE.Vector3((Math.random() - 0.5) * fx.shake * 0.3, (Math.random() - 0.5) * fx.shake * 0.3, 0));
  camera.rotation.set(P.pitch + Wp.recoil, P.yaw, P.slideT > 0 ? -0.05 : 0);
  const zoom = 1 + (w.zoom * (G.kit === 'sniper' && w.zoom > 1.5 ? 1.3 : 1) - 1) * P.ads;
  P.sprintK = lerp(P.sprintK, sprint || P.slideT > 0 ? 1 : 0, Math.min(1, dt * 8));
  camera.fov = settings.fov / zoom + P.sprintK * 8;
  camera.updateProjectionMatrix();
  // Send state
  P.sendT -= dt;
  if (P.sendT <= 0 && G.alive) {
    P.sendT = 0.05;
    net.send('in', { x: +P.x.toFixed(2), y: +P.y.toFixed(2), z: +P.z.toFixed(2), yaw: +P.yaw.toFixed(3), pitch: +(P.pitch + Wp.recoil).toFixed(3), mv: hspeed > 0.5, cr: P.crouch ? 1 : 0, w: curW() });
  }
  updateViewmodel(dt, hspeed, sprint);
}

function updateViewmodel(dt, hspeed, sprint) {
  if (!vm.gun) return;
  if (vm.gunId !== curW()) buildViewmodel();
  const w = WEAPONS[curW()], t = now();
  const hip = new THREE.Vector3(0.17, -0.17, -0.48), ads = new THREE.Vector3(0, -0.1 - (GUNSPEC[curW()].scope ? 0.03 : 0), -0.34);
  if (GUNSPEC[curW()].tube) { hip.set(0.24, -0.18, -0.3); ads.set(0.07, -0.13, -0.26); }
  const p = hip.lerp(ads, P.ads);
  const bobK = Math.min(1, hspeed / 6) * (1 - P.ads * 0.85);
  p.x += Math.cos(P.bob) * 0.012 * bobK;
  p.y += Math.abs(Math.sin(P.bob)) * 0.014 * bobK;
  p.z += Wp.kick * 0.09;
  let rx = Wp.kick * 0.35, rz = 0, ry = 0;
  if (sprint) { p.x += 0.06; p.y -= 0.06; ry = 0.6; rz = 0.2; rx -= 0.25; }
  if (Wp.reloadEnd) { const k = 1 - (Wp.reloadEnd - t) / w.reload; const dip = Math.sin(Math.min(1, k) * Math.PI); p.y -= dip * 0.15; rx -= dip * 0.6; rz += dip * 0.4; }
  if (t < Wp.swapEnd) { const k = (Wp.swapEnd - t) / 0.35; p.y -= k * 0.3; }
  vm.gun.position.lerp(p, Math.min(1, dt * 18));
  vm.gun.rotation.set(lerp(vm.gun.rotation.x, rx, Math.min(1, dt * 16)), lerp(vm.gun.rotation.y, ry, Math.min(1, dt * 10)), lerp(vm.gun.rotation.z, rz, Math.min(1, dt * 10)));
  vmCam.fov = 60 / (1 + (w.zoom - 1) * P.ads * 0.25);
  vmCam.updateProjectionMatrix();
  vm.group.visible = G.alive && !(w.scope && P.ads > 0.85);
  if (vm.flash.visible && t - vm.flashT > 0.04) vm.flash.visible = false;
}

const _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _up = new THREE.Vector3();
function fire() {
  const wid = curW(), w = WEAPONS[wid], t = now();
  Wp.nextFire = t + w.rate;
  Wp.mag[wid]--;
  G.lastFired.set(G.myId, t);
  camera.updateMatrixWorld();
  _fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
  _right.set(1, 0, 0).applyQuaternion(camera.quaternion);
  _up.set(0, 1, 0).applyQuaternion(camera.quaternion);
  const moving = Math.hypot(P.vx, P.vz) > 1;
  let spread = w.spread * (P.ads > 0.7 ? (G.kit === 'sniper' ? 0.2 : 0.35) : 1) * (moving ? 1.6 : 1) * (P.onGround ? 1 : 2) * (P.crouch ? 0.7 : 1) + Wp.bloom;
  if (w.hipPenalty && P.ads < 0.7) spread *= w.hipPenalty * 4;
  const o = camera.position.clone();
  const muzzleW = camera.position.clone().addScaledVector(_fwd, 0.7).addScaledVector(_right, 0.18 * (1 - P.ads)).addScaledVector(_up, -0.12 * (1 - P.ads) - 0.04);
  if (w.projectile) {
    const d = _fwd.clone();
    const so = o.clone().addScaledVector(d, 0.8);
    net.send('shot', { w: wid, o: [so.x, so.y, so.z], d: [d.x, d.y, d.z] });
  } else {
    const hits = [];
    let endPt = null, headHit = false;
    for (let i = 0; i < (w.pellets || 1); i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
      const d = _fwd.clone().addScaledVector(_right, Math.cos(a) * r).addScaledVector(_up, Math.sin(a) * r).normalize();
      const res = traceShot([o.x, o.y, o.z], [d.x, d.y, d.z], w.range * 2.5);
      const end = o.clone().addScaledVector(d, res.t);
      if (res.hit) { hits.push(res.hit); headHit = headHit || res.hit.head; sprite(smokeTex, end, 0.25, 0.25, { color: '#ffb0a0', opacity: 0.8 }); }
      else if (res.t < w.range * 2.5) sprite(smokeTex, end, 0.35, 0.5, { color: '#9a8a70', opacity: 0.8, grow: 0.5 });
      if (!endPt) endPt = end;
      if (i < 3) tracer(muzzleW, end);
    }
    net.send('shot', { w: wid, e: [+endPt.x.toFixed(2), +endPt.y.toFixed(2), +endPt.z.toFixed(2)], hits });
    if (hits.length) hitmark(headHit);
  }
  vm.flash.visible = true; vm.flashT = t; vm.flash.material.rotation = Math.random() * 6;
  Wp.recoil += w.recoil * (P.ads > 0.7 ? 0.6 : 1);
  P.yaw += (Math.random() - 0.5) * w.recoil * 0.4;
  Wp.kick = Math.min(1, Wp.kick + 0.5 + w.recoil * 5);
  Wp.bloom = Math.min(0.06, Wp.bloom + w.spread * 0.25);
  Snd.gun(w.sound, 0, 0);
  if (Wp.mag[wid] <= 0) setTimeout(startReload, 150);
}

// Flak shells burst near aircraft (bigger hitbox) and also hit tanks they strike directly; otherwise they burst at max range.
function traceFlak(o, d, max, prox) {
  let t = Math.min(max, FL.raycastWorld(G.map, o, d, max)), hit = null;
  for (const vv of G.vviews.values()) {
    if (!vv.alive || vv.team === G.team) continue;
    const kind = FL.VEHICLES[vv.type].kind;
    if (kind !== 'plane' && kind !== 'tank') continue;
    const h = FL.rayVehicle(o, d, vv, t, kind === 'plane' ? prox : 0);
    if (h !== null && h < t) { t = h; hit = { vid: vv.id }; }
  }
  return { t, hit };
}
function traceShot(o, d, max, skipVid) {
  let t = FL.raycastWorld(G.map, o, d, max), hit = null;
  for (const vv of G.vviews.values()) {
    if (!vv.alive || vv.team === G.team || vv.id === skipVid) continue;
    const h = FL.rayVehicle(o, d, vv, t);
    if (h !== null && h < t) { t = h; hit = { vid: vv.id }; }
  }
  for (const v of G.views.values()) {
    if (!v.alive || v.team === G.team || v.id === G.myId || !v.model.visible || v.veh) continue;
    const h = FL.rayPlayer(o, d, v.x, v.y, v.z, t, v.crouch);
    if (h && h.t < t) { t = h.t; hit = { id: v.id, head: h.head }; }
  }
  return { t, hit };
}

// ======================= HUD =======================
let hmT = 0;
function hitmark(head) {
  const h = $('hitmark'); h.classList.toggle('head', head); h.classList.add('show');
  clearTimeout(hmT); hmT = setTimeout(() => h.classList.remove('show'), 90);
  Snd.hit(head);
}
let centerT = 0;
function centerMsg(big, sub, secs) {
  $('center').innerHTML = `<div class="big">${esc(big)}</div><div class="sub">${esc(sub || '')}</div>`;
  $('center').style.opacity = 1;
  clearTimeout(centerT); centerT = setTimeout(() => ($('center').style.opacity = 0), secs * 1000);
}
function popup(text) {
  const d = document.createElement('div'); d.className = 'pop'; d.textContent = text;
  $('popups').appendChild(d); setTimeout(() => d.remove(), 1700);
}
function addFeed(ev) {
  const a = ev.a && G.roster.get(ev.a), v = G.roster.get(ev.v);
  const d = document.createElement('div');
  d.className = 'kf' + (ev.a === G.myId || ev.v === G.myId ? ' me' : '');
  d.innerHTML = `${a ? `<span class="t${a.team}">${esc(a.name)}</span> ` : ''}<span style="color:#cfd8e6">[${esc(WEAPONS[ev.w] ? WEAPONS[ev.w].name : '?')}]${ev.h ? ' ✛' : ''}</span> <span class="t${v ? v.team : 0}">${esc(v ? v.name : '?')}</span>`;
  const kf = $('killfeed'); kf.prepend(d);
  while (kf.children.length > 6) kf.lastChild.remove();
  setTimeout(() => d.remove(), 6000);
}
function showDamageDir(ax, az) {
  const ang = Math.atan2(-(ax - P.x), -(az - P.z)) - P.yaw;
  const i = document.createElement('i'); i.style.transform = `rotate(${-ang}rad)`;
  i.style.transition = 'opacity 1s'; $('dmgdir').appendChild(i);
  requestAnimationFrame(() => (i.style.opacity = 0));
  setTimeout(() => i.remove(), 1000);
}

const mm = $('minimap'), mctx = mm.getContext('2d');
let mmT = 0, mmBase = null;
function drawMinimap() {
  const map = G.map, W = mm.width, H = mm.height, sx = W / (map.hx * 2), sz = H / (map.hz * 2);
  const X = (x) => (x + map.hx) * sx, Z = (z) => (z + map.hz) * sz;
  const t = now();
  if (t - mmT < 0.05) return;
  mmT = t;
  if (!mmBase || mmBase.map !== map || mmBase.width !== W || mmBase.height !== H) {
    const c = document.createElement('canvas'), ctx = c.getContext('2d');
    c.width = W; c.height = H; mmBase = { map, width: W, height: H, c };
    if (map.water) { const W = map.water; ctx.fillStyle = 'rgba(42,127,176,.75)'; ctx.fillRect(X(W.x0), 0, X(W.x1) - X(W.x0), H); ctx.fillStyle = 'rgba(160,160,150,.8)'; for (const bz of W.bridges) ctx.fillRect(X(W.x0), Z(bz - W.bw), X(W.x1) - X(W.x0), Math.max(2, W.bw * 2 * sz)); }
    ctx.fillStyle = 'rgba(160,170,150,.55)';
    for (const b of map.boxes) if (b.kind !== 'wall') ctx.fillRect(X(b.minx), Z(b.minz), Math.max(1, b.w * sx), Math.max(1, b.d * sz));
  }
  mctx.clearRect(0, 0, W, H);
  mctx.drawImage(mmBase.c, 0, 0);
  if (map.capture) { const C = map.capture; mctx.strokeStyle = TEAM_HEX[1]; mctx.lineWidth = 2; mctx.beginPath(); mctx.arc(X(C.x), Z(C.z), Math.max(4, C.r * sx), 0, 7); mctx.stroke(); mctx.fillStyle = '#fff'; mctx.fillRect(X(C.x) - 1, Z(C.z) - 6, 2, 7); mctx.fillStyle = TEAM_HEX[1]; mctx.fillRect(X(C.x) + 1, Z(C.z) - 6, 5, 3); }
  if (G.mode === 'ctf' && G.flags) G.flags.forEach((f, i) => {
    mctx.fillStyle = TEAM_HEX[i]; mctx.strokeStyle = '#fff'; mctx.lineWidth = 1.5;
    mctx.beginPath(); mctx.arc(X(f[1]), Z(f[2]), 4.5, 0, 7); mctx.fill(); mctx.stroke();
  });
  for (const v of G.views.values()) {
    if (!v.alive || v.id === G.myId) continue;
    const spotted = v.team !== G.team && t - (G.lastFired.get(v.id) || -9) < 2;
    if (v.team !== G.team && !spotted) continue;
    mctx.fillStyle = v.friend ? '#ffd45a' : v.team === G.team ? '#6fb3ff' : '#ff5a4c';
    mctx.beginPath(); mctx.arc(X(v.x), Z(v.z), v.friend ? 3.4 : 2.4, 0, 7); mctx.fill();
  }
  mctx.fillStyle = '#ffd45a';
  for (const [, x, z] of G.crates) mctx.fillRect(X(x) - 3, Z(z) - 3, 6, 6);
  for (const v of G.vviews.values()) {
    if (!v.alive) continue;
    mctx.fillStyle = v.team === G.team ? '#9fd0ff' : '#ff7b70'; mctx.strokeStyle = '#000'; mctx.lineWidth = 1;
    mctx.save(); mctx.translate(X(v.x), Z(v.z)); mctx.rotate(-v.yaw);
    if (isFlak(v.type)) { mctx.beginPath(); mctx.arc(0, 0, 3.5, 0, 7); mctx.fill(); mctx.stroke(); }
    else if (!isPlane(v.type)) { mctx.fillRect(-3, -4, 6, 8); mctx.strokeRect(-3, -4, 6, 8); }
    else { mctx.beginPath(); mctx.moveTo(0, -6); mctx.lineTo(6, 3); mctx.lineTo(-6, 3); mctx.closePath(); mctx.fill(); mctx.stroke(); }
    mctx.restore();
  }
  if (G.alive) {
    mctx.save(); mctx.translate(X(P.x), Z(P.z)); mctx.rotate(-(P.veh ? P.veh.yaw : P.yaw));
    mctx.fillStyle = '#fff'; mctx.beginPath(); mctx.moveTo(0, -6); mctx.lineTo(4, 4); mctx.lineTo(-4, 4); mctx.closePath(); mctx.fill();
    mctx.restore();
  }
}

function screenPos(pos) {
  const p = pos.clone().project(camera);
  let x = (p.x * 0.5 + 0.5) * innerWidth, y = (-p.y * 0.5 + 0.5) * innerHeight;
  if (p.z > 1) { x = innerWidth - x; y = innerHeight - 40; }
  return [Math.max(40, Math.min(innerWidth - 40, x)), Math.max(110, Math.min(innerHeight - 60, y))];
}
function objectiveMarkers() {
  if (G.mode === 'duel') {
    // Always show where the enemy commander is: that's the target.
    let html = '';
    for (const [id, r] of G.roster) {
      if (!r.c || r.team === G.team) continue;
      const v = G.views.get(id);
      if (!v || !v.alive) continue;
      const pos = new THREE.Vector3(v.x, v.y + 2.6, v.z);
      const [x, y] = screenPos(pos);
      html += `<div class="marker" style="left:${x | 0}px;top:${y | 0}px"><b style="background:var(--red)">♛</b>ENEMY COMMANDER<br>${Math.round(pos.distanceTo(camera.position))}m</div>`;
    }
    return html;
  }
  if (G.mode !== 'ctf' || !G.flags) return '';
  let html = '';
  G.flags.forEach((f, i) => {
    let pos;
    if (f[0] === 1) { const c = G.views.get(f[3]); if (!c || c.id === G.myId) return; pos = new THREE.Vector3(c.x, c.y + 2.9, c.z); }
    else pos = new THREE.Vector3(f[1], 3.4, f[2]);
    const d = Math.round(pos.distanceTo(camera.position));
    const p = pos.clone().project(camera);
    let x = (p.x * 0.5 + 0.5) * innerWidth, y = (-p.y * 0.5 + 0.5) * innerHeight;
    if (p.z > 1) { x = innerWidth - x; y = innerHeight - 40; }
    x = Math.max(40, Math.min(innerWidth - 40, x)); y = Math.max(110, Math.min(innerHeight - 60, y));
    const mine = i === G.team;
    const label = mine ? (f[0] === 0 ? 'DEFEND' : f[0] === 1 ? 'KILL CARRIER' : 'RETURN') : (f[0] === 1 ? 'ESCORT' : 'TAKE');
    html += `<div class="marker" style="left:${x | 0}px;top:${y | 0}px"><b style="background:${TEAM_HEX[i]}">⚑</b>${label}<br>${d}m</div>`;
  });
  // My own base when carrying.
  const carrying = G.flags[1 - G.team][0] === 1 && G.flags[1 - G.team][3] === G.myId;
  if (carrying) {
    const p = new THREE.Vector3(G.map.base[G.team].x, 3, G.map.base[G.team].z).project(camera);
    let x = (p.x * 0.5 + 0.5) * innerWidth, y = (-p.y * 0.5 + 0.5) * innerHeight;
    if (p.z > 1) { x = innerWidth - x; y = innerHeight - 40; }
    x = Math.max(40, Math.min(innerWidth - 40, x)); y = Math.max(110, Math.min(innerHeight - 60, y));
    html += `<div class="marker" style="left:${x | 0}px;top:${y | 0}px"><b style="background:var(--good)">⌂</b>CAPTURE</div>`;
  }
  return html;
}

// Tanks and planes are easy to lose track of (especially on a small phone screen): mark them.
function vehicleMarkers() {
  let html = '';
  for (const v of G.vviews.values()) {
    if (!v.alive || (P.veh && P.veh.id === v.id)) continue;
    const mine = v.team === G.team, d = Math.hypot(v.x - P.x, v.z - P.z);
    const free = mine && (!v.driver || (G.roster.get(v.driver) || {}).bot);
    if (mine ? !free || d > 160 || d < 4 : d > 260) continue;
    if (mine && !FL.anyRole(FL.VEHICLES[v.type].kind) && FL.roleFor(FL.VEHICLES[v.type].kind) !== G.kit) continue; // only show what you can use
    if (mine && isFlak(v.type) && G.kit !== 'flak' && d > 40) continue; // flak markers only up close unless you're a Flak Gunner
    const pos = new THREE.Vector3(v.x, v.y + (isPlane(v.type) ? 3.2 : 4), v.z);
    const p = pos.clone().project(camera);
    if (p.z > 1 || Math.abs(p.x) > 1.05 || Math.abs(p.y) > 1.05) continue; // only when on screen
    const x = (p.x * 0.5 + 0.5) * innerWidth, y = (-p.y * 0.5 + 0.5) * innerHeight;
    const icon = isPlane(v.type) ? '✈' : isFlak(v.type) ? '✷' : isShip(v.type) ? '⛴' : '▣';
    if (!mine && isFlak(v.type) && d > 120) continue;
    html += `<div class="marker vmark" style="left:${x | 0}px;top:${y | 0}px"><b style="background:${mine ? 'var(--good)' : 'var(--red)'}">${icon}</b>${mine ? FL.VEHICLES[v.type].name.toUpperCase() : 'ENEMY ' + (isPlane(v.type) ? 'AIRCRAFT' : isShip(v.type) ? 'SHIP' : 'ARMOR')}<br>${Math.round(d)}m</div>`;
  }
  return html;
}
function updateMarkers() { setHtml('markers', objectiveMarkers() + vehicleMarkers()); }
// Top 5 of your team, live.
let boardT = 0;
function updateTeamBoard() {
  const t = now();
  if (t - boardT < 0.5) return;
  boardT = t;
  const rows = [];
  for (const [id, r] of G.roster) {
    if (r.team !== G.team) continue;
    const st = G.stats.get(id) || [id, 0, 0, 0, 0];
    rows.push({ id, name: r.name, k: st[1], d: st[2], sc: st[4] });
  }
  rows.sort((a, b) => b.sc - a.sc || b.k - a.k);
  const mine = rows.findIndex((r) => r.id === G.myId);
  const top = rows.slice(0, 5);
  if (mine >= 5) top.push(rows[mine]);
  setHtml('teamBoard', `<div class="tbh t${G.team}">YOUR TEAM</div>` + top.map((r) => {
    const pos = rows.indexOf(r) + 1;
    return `<div class="tbr ${r.id === G.myId ? 'me' : ''}"><span>${pos}.</span><span class="n">${esc(r.name)}</span><span>${r.k}/${r.d}</span><b>${r.sc}</b></div>`;
  }).join(''));
}

function updateHUD() {
  updateTeamBoard();
  const nade = G.kit === 'grenadier' && G.alive && !P.veh;
  $('nadeHud').classList.toggle('hidden', !nade);
  if (nade) { const w = nadeReady - now(); setHtml('nadeHud', `GRENADES ∞ [${isTouch ? 'NADE' : 'F'}] ${w > 0 ? '<span style="color:var(--dim)">' + w.toFixed(1) + 's</span>' : '<b style="color:var(--good)">READY</b>'}`); }
  if (isTouch) $('tNade').classList.toggle('hidden', !nade);
  const w = WEAPONS[curW()];
  const hp = Math.max(0, Math.round(G.alive ? (G.hp ?? 100) : 0)), maxHp = FL.ROLES[G.kit || 'assault'].hp;
  setText('hpNum', hp);
  setStyle('hpFill', 'width', Math.min(100, (hp / maxHp) * 100) + '%');
  setText('roleTag', FL.ROLES[G.kit || 'assault'].icon + ' ' + FL.ROLES[G.kit || 'assault'].name.toUpperCase());
  $('hpBar').classList.toggle('low', hp < 35);
  setHtml('ammoNum', Wp.reloadEnd ? 'RELOADING' : `${Wp.mag[curW()]}<small> / ${w.mag}</small>`);
  setText('wName', w.name.toUpperCase());
  setText('wSlots', `[1] ${WEAPONS[Wp.slots[0]].name} · [2] ${WEAPONS[Wp.slots[1]].name}`);
  setText('stance', P.slideT > 0 ? 'SLIDING' : P.crouch ? 'CROUCHED' : P.sprintK > 0.5 ? 'SPRINTING' : '');
  setText('sc0', G.score[0]); setText('sc1', G.score[1]);
  $('capBar').classList.toggle('hidden', G.mode !== 'dday');
  if (G.mode === 'dday') {
    const ct = FL.MODES.dday.capTime, cp = G.dd ? G.dd[3] || 0 : 0, cs = G.dd ? G.dd[4] || 0 : 0;
    setStyle('capFill', 'width', Math.min(100, (cp / ct) * 100) + '%');
    $('capBar').classList.toggle('contested', cs === 2);
    setText('capLbl', cs === 1 ? `CAPTURING THE FLAG · ${Math.ceil(ct - cp)}s` : cs === 2 ? 'FLAG CONTESTED' : cp > 0 ? `FLAG · ${Math.ceil(ct - cp)}s LEFT TO HOLD` : (G.team ? 'DEFEND THE FLAG' : `HOLD THE FLAG RING FOR ${ct}s`));
    if (world.cap) {
      world.cap.disc.scale.setScalar(Math.max(0.001, cp / ct));
      world.cap.ring.material.color.set(cs === 2 ? '#ffb347' : cs === 1 ? TEAM_HEX[0] : TEAM_HEX[1]);
    }
  }
  if (G.mode === 'dday') {
    const D = FL.MODES.dday, left = Math.max(0, D.defenders + D.paras - G.score[0]), att = G.dd ? G.dd[0] : D.attackers;
    setText('ddLeft', `${left} DEFENDERS · ${att} ATTACKERS` + (G.team ? ' · HOLD!' : G.lives !== undefined ? ` · ♥ ${G.lives}` : ''));
  }
  const tl = G.timeLeft || 0; setText('hTime', Math.floor(tl / 60) + ':' + String(tl % 60).padStart(2, '0'));
  if (G.mode === 'ctf' && G.flags) {
    const st = (f, i) => f[0] === 0 ? 'At base' : f[0] === 1 ? `Taken by ${esc(nameOf(f[3]))}` : 'Dropped';
    setHtml('fs0', `<span class="t0">BLUE FLAG</span> · ${st(G.flags[0], 0)}`);
    setHtml('fs1', `<span class="t1">RED FLAG</span> · ${st(G.flags[1], 1)}`);
  }
  // Crosshair
  const moving = Math.hypot(P.vx, P.vz) > 1;
  const spread = (w.spread * (moving ? 1.6 : 1) * (P.onGround ? 1 : 2) * (P.crouch ? 0.7 : 1) + Wp.bloom) * (w.hipPenalty ? w.hipPenalty * 4 : 1);
  const gap = Math.round(4 + spread * innerHeight / (2 * Math.tan((camera.fov * Math.PI) / 360)));
  const show = G.alive && P.ads < 0.6 && !G.over;
  const set = (id, css) => { for (const k in css) setStyle(id, k, css[k]); };
  set('xhT', { left: '-1px', top: -(gap + 9) + 'px', width: '2px', height: '9px' });
  set('xhB', { left: '-1px', top: gap + 'px', width: '2px', height: '9px' });
  set('xhL', { top: '-1px', left: -(gap + 9) + 'px', width: '9px', height: '2px' });
  set('xhR', { top: '-1px', left: gap + 'px', width: '9px', height: '2px' });
  setStyle('xh', 'opacity', show ? 1 : P.ads > 0.6 && !w.scope ? 0.6 : 0);
  for (const id of ['xhT', 'xhB', 'xhL', 'xhR']) setStyle(id, 'display', P.ads > 0.6 ? 'none' : '');
  $('scope').classList.toggle('hidden', !(w.scope && P.ads > 0.85 && G.alive));
  // Death screen
  if (!G.alive && G.active) {
    const left = Math.max(0, FL.MODES[G.mode].respawn - (now() - G.deadAt));
    setText('deadT', left > 0 ? 'Redeploying in ' + left.toFixed(1) : 'Redeploying…');
    const k = G.killer;
    setHtml('deadBy', k && k.id ? `by <span class="t${teamOf(k.id)}">${esc(nameOf(k.id))}</span> · ${esc(WEAPONS[k.w] ? WEAPONS[k.w].name : '')}${k.h ? ' · HEADSHOT' : ''}` : '');
  }
  const spec = G.spectating && !G.alive && G.active && !G.over;
  $('specBar').classList.toggle('hidden', !spec);
  if (spec) {
    const sv = G.spec, n = specList();
    setHtml('specName', sv ? `<span class="t${sv.team}">${esc(nameOf(sv.id))}</span> · ${sv.team ? 'DEFENDER' : 'ATTACKER'}` : 'Nobody left to watch');
    setText('specHelp', `SPECTATING · ${n.length} soldiers alive · ${isTouch ? 'tap ◀ ▶' : '◀ ▶ / A D / click'} to switch` + (G.out ? ' · out of lives' : ` · ${isTouch ? 'DEPLOY' : 'Space'} to go back`));
    $('specBack').classList.toggle('hidden', !!G.out);
    $('deadScr').classList.add('hidden');
  }
  $('clickplay').classList.toggle('hidden', isTouch || input.locked || G.over || !G.active || G.paused || G.deploying || spec);
  if (G.deploying) updateDeploy();
  // Vehicles
  const pv = P.veh;
  $('xh').classList.toggle('hidden', !!pv && isPlane(pv.type));
  if (pv) {
    const V = FL.VEHICLES[pv.type], mv = G.vviews.get(pv.id), t = now();
    const hpv = mv ? Math.max(0, mv.hp) : V.hp;
    setStyle('vehHp', 'width', (hpv / V.hp) * 100 + '%');
    setText('vehName', V.name.toUpperCase() + ' · ' + Math.ceil(hpv));
    const ready = (k) => (t >= pv[k] ? '<b style="color:var(--good)">READY</b>' : '<span style="color:var(--dim)">' + (pv[k] - t).toFixed(1) + 's</span>');
    const wn = (id) => WEAPONS[id].name.toUpperCase();
    setHtml('vehWpn', isFlak(pv.type) ? `[${isTouch ? 'FIRE' : 'LMB'}] FLAK (hold)` : !isPlane(pv.type)
      ? `[${isTouch ? 'FIRE' : 'LMB'}] ${wn(V.main)} ${ready('nextMain')} · [${isTouch ? 'ALT' : 'RMB'}] ${wn(V.alt)}`
      : `[${isTouch ? 'FIRE' : 'LMB'}] ${wn(V.main)} · [${isTouch ? 'ALT' : 'RMB/SPACE'}] ${wn(V.alt)} ${ready('nextAlt')}`);
    setHtml('vehInfo', isFlak(pv.type) || V.main === 'flak' ? 'Aim at enemy planes (shells hit instantly and burst near them) or hit tanks directly' + (isFlak(pv.type) ? '' : ` · SPEED ${Math.round(Math.abs(pv.speed) * 3.6)} km/h`) : isPlane(pv.type) ? `THROTTLE <b>${Math.round((pv.throttle ?? 0.5) * 100)}%</b> (${isTouch ? '▲/▼' : 'W/S'}) · SPEED ${Math.round(pv.speed * 3.6)} km/h · ALT ${Math.round(pv.y)} m${pv.y < 0.6 ? ' · TAKING OFF…' : ''}` : `SPEED ${Math.round(Math.abs(pv.speed) * 3.6)} km/h`);
    setText('hpNum', Math.round(hpv / V.hp * 100));
    setStyle('hpFill', 'width', (hpv / V.hp) * 100 + '%');
  }
  $('vehHud').classList.toggle('hidden', !pv || !G.alive);
  document.querySelector('#hud .ammo').classList.toggle('hidden', !!pv);
  const near = G.alive && !pv && nearestVehicle();
  $('prompt').classList.toggle('hidden', !near);
  if (near) {
    const need = FL.roleFor(FL.VEHICLES[near.type].kind);
    setHtml('prompt', need !== G.kit && !FL.anyRole(FL.VEHICLES[near.type].kind)
      ? `${FL.VEHICLES[near.type].name}: only the <b>${FL.ROLES[need].name}</b> role can ${need === 'pilot' ? 'fly' : 'drive'} it`
      : `<kbd>${isTouch ? 'E button' : 'E'}</kbd> ${isPlane(near.type) ? 'Fly' : isShip(near.type) ? 'Captain' : 'Drive'} ${FL.VEHICLES[near.type].name}${near.driver ? ' (bot hops out)' : ''}`);
  }
  if (isTouch) {
    $('tEnter').classList.toggle('hidden', !near && !pv);
    setText('tEnter', pv ? 'EXIT' : 'ENTER');
    setText('tAim', pv ? 'ALT' : 'AIM');
    $('tAim').classList.toggle('hidden', !!pv && isFlak(pv.type));
    $('tThrUp').classList.toggle('hidden', !(pv && isPlane(pv.type)));
    $('tThrDn').classList.toggle('hidden', !(pv && isPlane(pv.type)));
    $('tJump').classList.toggle('hidden', !!pv);
    $('tCrouch').classList.toggle('hidden', !!pv);
    $('tSprint').classList.toggle('hidden', !!pv);
    $('tRel').classList.toggle('hidden', !!pv);
    $('tSwap').classList.toggle('hidden', !!pv);
  }
  if (G.mode === 'duel') updateRecruitBar();
  const et = earnTotal();
  setText('earnHud', et ? `⛁ +${et} this match` : '');
  if (G.scoreboard) renderScoreboard();
  drawMinimap();
  updateMarkers();
}

// ----- 1v1 recruiting -----
function recruit(kind) { if (G.active && !G.over) net.send('recruit', kind); }
function cycleOrders() {
  const o = FL.ORDERS[(FL.ORDERS.indexOf(G.ord[G.team]) + 1) % FL.ORDERS.length];
  net.send('order', o);
}
// 1v1: only a small command-points chip stays on screen; the recruit menu opens on demand (B, or tap the chip).
let recruitOpenUntil = 0;
function toggleRecruitMenu(force) {
  const open = force !== undefined ? force : !(now() < recruitOpenUntil);
  recruitOpenUntil = open ? now() + 8 : 0;
  $('recruit').classList.toggle('hidden', !open);
}
function renderRecruitBar() {
  $('cpChip').onclick = () => toggleRecruitMenu();
  const el = $('recruit');
  el.innerHTML = FL.RECRUIT_IDS.map((id, i) => `<button class="rb" data-r="${id}"><kbd>${i + 4}</kbd> ${FL.RECRUITS[id].name}<small>${FL.RECRUITS[id].cost}</small></button>`).join('') +
    `<button class="rb ord" id="ordBtn"><kbd>G</kbd> ORDERS<small id="ordTxt">ATTACK</small></button>`;
  el.querySelectorAll('[data-r]').forEach((b) => (b.onclick = () => { recruit(b.dataset.r); toggleRecruitMenu(false); }));
  $('ordBtn').onclick = cycleOrders;
}
function updateRecruitBar() {
  if (!$('ordTxt')) return;
  const cp = G.cp[G.team] || 0;
  if (recruitOpenUntil && now() > recruitOpenUntil) toggleRecruitMenu(false);
  setHtml('cpChip', `<b class="teko">${cp}</b> CP · ARMY <b class="t${G.team}">${G.rc[G.team]}</b>/${FL.MAX_RECRUITS} vs <b class="t${1 - G.team}">${G.rc[1 - G.team]}</b> · <span>[${isTouch ? 'tap' : keyName(settings.keys.recruit)}] RECRUIT</span>`);
  $('recruit').querySelectorAll('[data-r]').forEach((b) => b.classList.toggle('poor', cp < FL.RECRUITS[b.dataset.r].cost));
  setText('ordTxt', (G.ord[G.team] || 'attack').toUpperCase());
}

function renderScoreboard() {
  const rows = [[], []];
  for (const [id, r] of G.roster) {
    const s = G.stats.get(id) || [id, 0, 0, 0, 0];
    rows[r.team].push({ id, name: r.name, bot: r.bot, k: s[1], d: s[2], c: s[3], sc: s[4] });
  }
  const ctf = G.mode === 'ctf';
  $('scoreboard').innerHTML = [0, 1].map((t) => {
    rows[t].sort((a, b) => b.sc - a.sc);
    return `<div class="sbt t${t}"><h3><span>${t ? 'RED' : 'BLUE'} TEAM</span><span>${G.score[t]}</span></h3><table>
      <tr><th>Soldier</th><th>K</th><th>D</th>${ctf ? '<th>Caps</th>' : ''}<th>Score</th></tr>
      ${rows[t].map((r) => `<tr class="${r.id === G.myId ? 'me' : ''}"><td>${esc(r.name)} ${r.bot ? '<span class="bot">BOT</span>' : ''}</td><td>${r.k}</td><td>${r.d}</td>${ctf ? `<td>${r.c}</td>` : ''}<td>${r.sc}</td></tr>`).join('')}
    </table></div>`;
  }).join('');
}

// Top three of the whole match; first place is the MVP.
function podiumHtml() {
  const all = [...G.roster.entries()].map(([id, r]) => { const st = G.stats.get(id) || [id, 0, 0, 0, 0]; return { id, name: r.name, team: r.team, bot: r.bot, k: st[1], sc: st[4] }; });
  all.sort((a, b) => b.sc - a.sc || b.k - a.k);
  const top = all.slice(0, 3);
  if (!top.length) return '';
  const order = [top[1], top[0], top[2]].filter(Boolean); // 2nd, 1st, 3rd like a real podium
  return `<div class="podium">${order.map((p) => {
    const place = top.indexOf(p) + 1;
    return `<div class="pod p${place} ${p.id === G.myId ? 'me' : ''}">
      ${place === 1 ? '<div class="mvp">♛ MVP</div>' : ''}
      <div class="pn t${p.team}">${esc(p.name)}</div><div class="note">${p.k} elims · ${p.sc} pts</div>
      <div class="step">${place}</div></div>`;
  }).join('')}</div>`;
}

function onEnd(d) {
  G.over = true; G.endData = d;
  if (document.pointerLockElement) document.exitPointerLock();
  $('pause').classList.add('hidden');
  if (local) { clearInterval(local.timer); }
  for (const r of d.stats) G.stats.set(r[0], r);
  const me = G.stats.get(G.myId) || [0, 0, 0, 0, 0];
  const won = d.winner === G.team, draw = d.winner === -1;
  const tags = { mode: G.mode, map: G.map && G.map.id, role: G.kit };
  questEvent('match', 1, tags);
  if (won) { questEvent('win', 1, tags); if (G.mode === 'duel') questEvent('duelwin'); }
  questEvent('matchkills', me[1]);
  questEvent('matchscore', me[4]);
  if (!local && partyState && partyState.members.length > 1) questEvent('partymatch');
  const pay = bankMatch(true, won, draw);
  const xp = Math.round(me[4] / 2) + (won ? 300 : 120);
  const lvlBefore = FL.levelFor(profile.xp);
  profile.xp += xp;
  const lvlAfter = FL.levelFor(profile.xp);
  // Every level gained pays out too.
  if (lvlAfter > lvlBefore) { const lv = (lvlAfter - lvlBefore) * 250; pay.lines.push([`Level up (${lvlAfter})`, lv]); pay.total += lv; profile.coins += lv; }
  saveProfile();
  const coins = pay.total;
  const payRows = pay.lines.map(([l, v]) => `<tr><td>${l}</td><td style="color:var(--gold)">+${v}</td></tr>`).join('');
  const qDone = claimableCount();
  const res = draw ? 'DRAW' : won ? 'VICTORY' : 'DEFEAT';
  $('endBox').innerHTML = `
    <div class="big" style="color:${draw ? 'var(--gold)' : won ? 'var(--good)' : 'var(--red)'}">${res}</div>
    <div class="teko" style="font-size:34px"><span class="t0">${d.score[0]}</span> — <span class="t1">${d.score[1]}</span></div>
    ${podiumHtml()}
    <table>
      <tr><td>Eliminations</td><td>${me[1]}</td></tr>
      <tr><td>Deaths</td><td>${me[2]}</td></tr>
      ${G.mode === 'ctf' ? `<tr><td>Flag captures</td><td>${me[3]}</td></tr>` : ''}
      <tr><td>Score</td><td>${me[4]}</td></tr>
      <tr><td>XP</td><td>+${xp}${lvlAfter > lvlBefore ? ` · <b style="color:var(--gold)">LEVEL ${lvlAfter}!</b>` : ''}</td></tr>
    </table>
    <table class="pay">${payRows}</table>
    <div class="earn">+${coins} COINS</div>
    ${qDone ? `<div class="note" style="margin-bottom:8px">🎁 ${qDone} quest reward${qDone > 1 ? 's' : ''} ready to claim at HQ</div>` : ''}
    <button class="btn blue" id="endHome" style="width:100%">RETURN TO HQ</button>`;
  $('endScreen').classList.remove('hidden');
  $('endHome').onclick = () => { Snd.ui(); exitGame(); };
  Snd.horn(won || draw);
}

// ======================= Deploy screen =======================
// Shown when you join a match and after every death: choose to go in on foot or in one of your own tanks/planes.
profile.ownedVeh = profile.ownedVeh || ['tank', 'plane'];
profile.lastVeh = profile.lastVeh || 'foot';
profile.role = FL.ROLES[profile.role] ? profile.role : 'assault';
profile.sniperGun = FL.SNIPER_GUNS.includes(profile.sniperGun) ? profile.sniperGun : 'srecruit';
// If your normal primary is already a sniper rifle, the Sniper role starts with it.
if (profile.sniperGun === 'srecruit' && WEAPONS[profile.primary].cls === 'Sniper') profile.sniperGun = profile.primary;
G.spawnSel = 'hq';
const ownsVeh = (id) => FL.VEHICLES[id].price === 0 || profile.ownedVeh.includes(id);
function showDeploy(d) {
  G.deploying = true;
  G.vehReadyAt = now() + (d.vehIn || 0);
  G.deployShownAt = now();
  if (!ownsVeh(profile.lastVeh === 'foot' ? 'tank' : profile.lastVeh) && profile.lastVeh !== 'foot') profile.lastVeh = 'foot';
  if (document.pointerLockElement) document.exitPointerLock();
  $('deadScr').classList.add('hidden');
  $('deploy').classList.remove('hidden');
  $('dMap').textContent = `${FL.MODES[G.mode].name} · ${G.map.name}` + (G.lives !== undefined ? ` · ♥ ${G.lives} ${G.lives === 1 ? 'LIFE' : 'LIVES'} LEFT` : '');
  $('dLoadout').textContent = `${WEAPONS[profile.role === 'sniper' ? profile.sniperGun : profile.primary].name} + ${WEAPONS[profile.secondary || 'pistol'].name}`;
  $('dSpec').classList.toggle('hidden', G.mode !== 'dday');
  renderDeploy();
  drawSpawnMap();
}
function renderDeploy() {
  // Roles first: they decide which vehicles you can take.
  // Side: pick it right here, each player for themselves (party members can end up on opposite sides).
  const sideName = (t) => G.mode === 'dday' ? (t ? '🛡 DEFEND' : '⚓ ATTACK') : (t ? 'RED TEAM' : 'BLUE TEAM');
  $('dSides').classList.toggle('hidden', G.mode === 'duel');
  $('dSides').innerHTML = [0, 1].map((t) => `<button class="drole side${t} ${G.team === t ? 'sel' : ''}" data-side="${t}">${sideName(t)}</button>`).join('');
  $('dSides').querySelectorAll('[data-side]').forEach((b) => (b.onclick = () => {
    const t = +b.dataset.side;
    Snd.ui(); profile.side = t; saveProfile();
    if (t !== G.team) net.send('side', t);
  }));
  const allowed = FL.MODES[G.mode].roles;
  if (allowed && !allowed.includes(profile.role)) profile.role = 'assault';
  $('dRoles').innerHTML = FL.ROLE_IDS.filter((id) => !allowed || allowed.includes(id)).map((id) => { const R = FL.ROLES[id]; return `<button class="drole ${profile.role === id ? 'sel' : ''}" data-r="${id}" title="${R.desc}"><span>${R.icon}</span>${R.name.toUpperCase()}</button>`; }).join('');
  $('dRoles').querySelectorAll('[data-r]').forEach((b) => (b.onclick = () => {
    Snd.ui(); profile.role = b.dataset.r;
    const k = profile.lastVeh !== 'foot' && FL.VEHICLES[profile.lastVeh] ? FL.VEHICLES[profile.lastVeh].kind : null;
    if (k && !FL.anyRole(k) && FL.roleFor(k) !== profile.role) profile.lastVeh = 'foot';
    // Picking Pilot/Driver pre-selects a matching vehicle.
    if (profile.role === 'pilot' || profile.role === 'driver' || profile.role === 'flak') { const want = profile.role === 'pilot' ? 'plane' : profile.role === 'flak' ? 'aa' : 'tank'; if (profile.lastVeh === 'foot') profile.lastVeh = FL.VEH_IDS.find((id) => ownsVeh(id) && FL.VEHICLES[id].kind === want); }
    saveProfile(); renderDeploy(); drawSpawnMap();
    $('dLoadout').textContent = `${WEAPONS[profile.role === 'sniper' ? profile.sniperGun : profile.primary].name} + ${WEAPONS[profile.secondary || 'pistol'].name}`;
  }));
  $('dRoleDesc').textContent = FL.ROLES[profile.role].desc;
  const canUse = (id) => FL.anyRole(FL.VEHICLES[id].kind) || FL.roleFor(FL.VEHICLES[id].kind) === profile.role;
  const kinds = FL.MODES[G.mode].vehKinds; // D-Day: tanks and planes only
  const opts = allowed && !kinds ? ['foot'] : ['foot', ...FL.VEH_IDS.filter((id) => ownsVeh(id) && canUse(id) && (!isShip(id) || G.map.water) && (!kinds || kinds.includes(FL.VEHICLES[id].kind)))];
  if (!opts.includes(profile.lastVeh)) profile.lastVeh = 'foot';
  $('dVeh').innerHTML = opts.map((id) => {
    if (id === 'foot') return `<button class="dcard ${profile.lastVeh === 'foot' ? 'sel' : ''}" data-v="foot"><div class="di">✪</div><div class="dn">ON FOOT</div><div class="ds">${WEAPONS[profile.primary].cls}</div></button>`;
    const V = FL.VEHICLES[id];
    return `<button class="dcard ${profile.lastVeh === id ? 'sel' : ''}" data-v="${id}"><div class="di">${V.kind === 'plane' ? '✈' : '▣'}</div><div class="dn">${V.name.toUpperCase()}</div><div class="ds">${V.hp} HP · ${WEAPONS[V.main].name}</div><div class="dcd"></div></button>`;
  }).join('');
  if (G.mode === 'dday') $('dVeh').insertAdjacentHTML('beforeend', `<div class="note" style="grid-column:1/-1">D-Day: ${G.team ? 'tanks start in the village and planes fly in from behind it' : 'on foot you land by boat; tanks roll off a landing craft onto the beach and planes fly in from the sea'}.${opts.length === 1 ? ' Pick <b>Driver</b> for tanks or <b>Pilot</b> for planes.' : ''}</div>`);
  else if (opts.length === 1) $('dVeh').insertAdjacentHTML('beforeend', '<div class="note" style="grid-column:1/-1">Pick the <b>Driver</b> role for tanks or the <b>Pilot</b> role for planes.</div>');
  $('dVeh').querySelectorAll('[data-v]').forEach((b) => (b.onclick = () => { Snd.ui(); profile.lastVeh = b.dataset.v; saveProfile(); renderDeploy(); drawSpawnMap(); }));
  updateDeploy();
}
function updateDeploy() {
  const wait = Math.max(0, G.vehReadyAt - now());
  $('dVeh').querySelectorAll('[data-v]').forEach((b) => {
    if (b.dataset.v === 'foot') return;
    b.classList.toggle('cool', wait > 0);
    b.querySelector('.dcd').textContent = wait > 0 ? `READY IN ${Math.ceil(wait)}s` : '';
  });
  const veh = profile.lastVeh !== 'foot' && wait <= 0;
  $('dGo').textContent = veh ? 'DEPLOY IN ' + FL.VEHICLES[profile.lastVeh].name.toUpperCase() : profile.lastVeh !== 'foot' ? `DEPLOY ON FOOT (vehicle in ${Math.ceil(wait)}s)` : 'DEPLOY ON FOOT';
  if ((G.spawnMapT = (G.spawnMapT || 0) + 1) % 30 === 0) drawSpawnMap(); // friends move
  if (G.spectating) return; // no auto-deploy while you're watching
  const auto = 20 - (now() - G.deployShownAt);
  $('dAuto').textContent = `Auto-deploy in ${Math.max(0, Math.ceil(auto))}s`;
  if (auto <= 0) doDeploy();
}
function doDeploy() {
  if (!G.deploying) return;
  const wait = G.vehReadyAt - now();
  const veh = profile.lastVeh !== 'foot' && wait <= 0 ? profile.lastVeh : null;
  G.deploying = false; G.spectating = false; G.deployVeh = veh;
  $('deploy').classList.add('hidden');
  G.kit = profile.role;
  // The Sniper role swaps your primary for your sniper rifle.
  const prim = profile.role === 'sniper' ? profile.sniperGun : profile.primary;
  const side = profile.role === 'grenadier' ? 'pistol' : profile.secondary || 'pistol';
  if (Wp.slots[0] !== prim || Wp.slots[1] !== side) { Wp.slots = [prim, side]; Wp.mag[prim] = WEAPONS[prim].mag; Wp.mag[side] = WEAPONS[side].mag; Wp.cur = 0; buildViewmodel(); }
  net.send('deploy', { veh, spawn: G.spawnSel, role: profile.role, gun: profile.sniperGun });
  if (veh) questEvent('mount');
  else if (/^op/.test(G.spawnSel)) questEvent('opspawn');
  else if (/^f:/.test(G.spawnSel)) questEvent('fspawn');
  Snd.ui();
  requestLock();
}
$('dGo').onclick = doDeploy;
// ----- D-Day spectating: while you're down, watch any soldier on either side -----
function specList() { return [...G.views.values()].filter((v) => v.alive && v.id !== G.myId).sort((a, b) => a.team - b.team || a.id - b.id); }
function specCycle(dir) {
  const L = specList();
  if (!L.length) { G.spec = null; return; }
  const i = G.spec ? L.indexOf(G.spec) : -1;
  G.spec = L[((i < 0 ? (dir > 0 ? -1 : 0) : i) + dir + L.length) % L.length];
}
function startSpectate() {
  G.spectating = true;
  $('deploy').classList.add('hidden'); $('deadScr').classList.add('hidden');
  if (!G.spec || !G.spec.alive) specCycle(1);
}
function stopSpectate() {
  if (G.out) return; // out of lives: nothing to go back to
  G.spectating = false;
  if (G.deploying) { G.deployShownAt = now(); $('deploy').classList.remove('hidden'); drawSpawnMap(); }
}
$('dSpec').onclick = startSpectate;
$('specPrev').onclick = () => specCycle(-1);
$('specNext').onclick = () => specCycle(1);
$('specBack').onclick = stopSpectate;

// ----- Spawn map: click where to deploy -----
function spawnOptions() {
  const map = G.map, t = G.team, opts = [];
  if (G.mode === 'dday') { G.spawnSel = 'hq'; return [t ? { key: 'hq', label: 'VILLAGE (DEFEND)', x: (map.spawn[0] + map.spawn[1]) / 2, z: 0, on: true, color: TEAM_HEX[1] } : { key: 'hq', label: 'BEACH LANDING', x: map.water.x1 + 8, z: 0, on: true, color: TEAM_HEX[0] }]; }
  const planeSel = profile.lastVeh !== 'foot' && isPlane(profile.lastVeh) && G.vehReadyAt <= now();
  if (profile.lastVeh !== 'foot' && isShip(profile.lastVeh) && map.water && G.vehReadyAt <= now()) {
    const W = map.water;
    opts.push({ key: 'sea', label: 'YOUR COAST (SEA)', x: (t ? W.x1 : W.x0) + (t ? -14 : 14), z: 0, on: true, color: '#7fc7ff' });
    G.spawnSel = 'sea';
    return opts;
  }
  const carrier = [...G.vviews.values()].find((v) => v.alive && v.team === t && FL.VEHICLES[v.type].carrier);
  if (planeSel && carrier) opts.push({ key: 'carrier', label: 'CARRIER', x: carrier.x, z: carrier.z, on: true, color: '#9fd0ff' });
  if (profile.lastVeh !== 'foot' && isFlak(profile.lastVeh)) {
    // Flak gunners pick which emplacement to man.
    // Free = alive and not manned by another player (assume free until the first update arrives).
    const free = (pd) => { const v = [...G.vviews.values()].find((v) => isFlak(v.type) && v.team === t && Math.hypot(v.x - pd.x, v.z - pd.z) < 1); return !v || (v.alive && (!v.driver || (G.roster.get(v.driver) || {}).bot)); };
    map.aa[t].forEach((pd, i) => opts.push({ key: 'aa' + i, label: 'FLAK ' + (i + 1), x: pd.x, z: pd.z, on: free(pd), color: '#ffb347' }));
    if (!opts.some((o) => o.key === G.spawnSel && o.on)) { const f = opts.find((o) => o.on); G.spawnSel = f ? f.key : 'hq'; }
    return opts;
  }
  const A = map.air[t];
  if (!map.noAir) opts.push({ key: 'air', label: 'AIR BASE', x: A.x, z: (A.z0 + A.z1) / 2, on: planeSel, color: '#9fd0ff' });
  const B = map.base[t], sx = t ? 1 : -1;
  opts.push({ key: 'hq', label: 'HQ', x: sx * (map.spawn[0] + map.spawn[1]) / 2, z: 0, on: !planeSel, color: TEAM_HEX[t] });
  map.outposts[t].forEach((o, i) => opts.push({ key: 'op' + i, label: 'OUTPOST ' + 'AB'[i], x: o.x, z: o.z, on: !planeSel, color: TEAM_HEX[t] }));
  for (const v of G.views.values()) {
    if (!v.friend || !v.alive || v.veh) continue;
    opts.push({ key: 'f:' + v.id, label: '★ ' + nameOf(v.id), x: v.x, z: v.z, on: !planeSel, color: '#ffd45a' });
  }
  if (!opts.some((o) => o.key === G.spawnSel && o.on)) G.spawnSel = planeSel ? 'air' : 'hq';
  if (G.spawnSel === 'sea') G.spawnSel = planeSel ? 'air' : 'hq';
  return opts;
}
function drawSpawnMap() {
  const c = $('dMapC'), g = c.getContext('2d'), map = G.map;
  const w = c.clientWidth || 360, h = Math.round(w * (map.hz * 2 + 10) / (map.hx * 2 + 120));
  const dpr = Math.min(2, devicePixelRatio || 1);
  c.width = w * dpr; c.height = h * dpr; c.style.height = h + 'px';
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const VX = map.hx + 60, VZ = map.hz + 5, X = (x) => ((x + VX) / (2 * VX)) * w, Z = (z) => ((z + VZ) / (2 * VZ)) * h;
  g.fillStyle = '#16220f'; g.fillRect(0, 0, w, h);
  g.fillStyle = THEMES[map.theme].mini || (map.theme === 'sand' ? '#5c4d33' : map.theme === 'snow' ? '#5d6670' : '#2d4220');
  g.fillRect(X(-map.hx), Z(-map.hz), X(map.hx) - X(-map.hx), Z(map.hz) - Z(-map.hz));
  // Enemy half tinted.
  g.fillStyle = 'rgba(255,75,62,.08)'; const ex = G.team ? -map.hx : 0; g.fillRect(X(ex), Z(-map.hz), X(ex + map.hx) - X(ex), Z(map.hz) - Z(-map.hz));
  for (const b of map.boxes) { g.fillStyle = b.kind === 'wall' ? '#11140e' : 'rgba(200,200,190,.55)'; g.fillRect(X(b.minx), Z(b.minz), Math.max(1, X(b.maxx) - X(b.minx)), Math.max(1, Z(b.maxz) - Z(b.minz))); }
  if (map.water) { const W = map.water; g.fillStyle = '#2a7fb0'; g.fillRect(X(W.x0), Z(-map.hz), X(W.x1) - X(W.x0), Z(map.hz) - Z(-map.hz)); g.fillStyle = '#9a978d'; for (const bz of W.bridges) g.fillRect(X(W.x0), Z(bz - W.bw), X(W.x1) - X(W.x0), Z(bz + W.bw) - Z(bz - W.bw)); }
  for (let t = 0; t < (map.noAir ? 0 : 2); t++) { const A = map.air[t]; g.fillStyle = '#3b3d40'; g.fillRect(X(A.x - 8), Z(A.z0), X(A.x + 8) - X(A.x - 8), Z(A.z1) - Z(A.z0)); }
  const opts = spawnOptions();
  G.spawnOpts = opts.map((o) => ({ ...o, px: X(o.x), py: Z(o.z) }));
  for (const o of G.spawnOpts) {
    const sel = o.key === G.spawnSel;
    g.globalAlpha = o.on ? 1 : 0.3;
    g.fillStyle = o.color; g.strokeStyle = sel ? '#fff' : 'rgba(0,0,0,.7)'; g.lineWidth = sel ? 3 : 1.5;
    g.beginPath(); g.arc(o.px, o.py, sel ? 9 : 7, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#fff'; g.font = '700 11px Rajdhani, sans-serif'; g.textAlign = 'center';
    g.fillText(o.label, Math.max(28, Math.min(w - 28, o.px)), o.py - 12);
    g.globalAlpha = 1;
  }
  const cur = G.spawnOpts.find((o) => o.key === G.spawnSel);
  $('dSpawnTxt').textContent = cur ? 'Spawn: ' + cur.label + (cur.key === 'air' ? ' (planes take off from the runway)' : '') : '';
}
$('dMapC').addEventListener('pointerdown', (e) => {
  if (!G.spawnOpts) return;
  const r = $('dMapC').getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
  let best = null, bd = 26;
  for (const o of G.spawnOpts) { const d = Math.hypot(o.px - x, o.py - y); if (o.on && d < bd) { bd = d; best = o; } }
  if (best) { G.spawnSel = best.key; Snd.ui(); drawSpawnMap(); }
});
addEventListener('keydown', (e) => {
  if (G.spectating && !G.alive && G.active) {
    if (e.code === 'ArrowRight' || keyIs(e.code, 'right')) { e.preventDefault(); specCycle(1); }
    else if (e.code === 'ArrowLeft' || keyIs(e.code, 'left')) { e.preventDefault(); specCycle(-1); }
    else if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); stopSpectate(); }
    return;
  }
  if (G.deploying && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); doDeploy(); }
});

// ======================= Economy & quests =======================
const dayKey = (d = new Date()) => d.toLocaleDateString('en-CA'); // YYYY-MM-DD in local time
profile.career = Object.assign({ kills: 0, deaths: 0, wins: 0, matches: 0, headshots: 0, caps: 0, vehkills: 0, crates: 0, recruits: 0, bombs: 0,
  planes: 0, tanks: 0, nades: 0, steals: 0, coinsEarned: 0, cmdrs: 0, longshots: 0, mounts: 0, beststreak: 0 }, profile.career || {});
profile.claimed = profile.claimed || {};
profile.secondary = profile.secondary || 'pistol';
profile.cos = FL.cleanCos(profile.cos);
profile.ownedCos = profile.ownedCos || [];
const ownsCos = (slot, id) => FL.COSMETICS[slot][id].price === 0 || profile.ownedCos.includes(slot + ':' + id);

// Quest definitions. `per` = coins per unit of the goal. `best` quests track a best-in-one-go value instead of a total.
// `param` picks a variant when the quest is rolled (gun class, role, mode or map); `fixed` pins it.
const Q = (id, key, min, max, per, text, extra = {}) => Object.assign({ id, key, min, max, per, text }, extra);
const PICK_ROLES = ['assault', 'sniper', 'medic', 'grenadier'];
const DAILY_POOL = [
  Q('kills', 'kill', 10, 25, 14, (n) => `Eliminate ${n} enemies`, { step: 5 }),
  Q('heads', 'head', 3, 8, 45, (n) => `Land ${n} headshot eliminations`),
  Q('wins', 'win', 1, 2, 220, (n) => `Win ${n} match${n > 1 ? 'es' : ''}`),
  Q('play', 'match', 2, 3, 90, (n) => `Play ${n} matches to the end`),
  Q('caps', 'cap', 1, 2, 200, (n) => `Capture ${n} enemy flag${n > 1 ? 's' : ''}`),
  Q('take', 'take', 2, 4, 80, (n) => `Steal the enemy flag ${n} times`),
  Q('ret', 'ret', 1, 3, 70, (n) => `Return your team's flag ${n} time${n > 1 ? 's' : ''}`),
  Q('vehkill', 'vehkill', 1, 3, 150, (n) => `Destroy ${n} enemy vehicle${n > 1 ? 's' : ''}`),
  Q('planedown', 'planedown', 1, 3, 160, (n) => `Shoot down ${n} enemy plane${n > 1 ? 's' : ''}`),
  Q('tankkill', 'tankkill', 1, 2, 170, (n) => `Destroy ${n} enemy tank${n > 1 ? 's' : ''}`),
  Q('flakdown', 'flakdown', 1, 2, 180, (n) => `Shoot down ${n} plane${n > 1 ? 's' : ''} with flak`),
  Q('tankelim', 'tankelim', 3, 8, 40, (n) => `Eliminate ${n} enemies from a tank`),
  Q('planeelim', 'planeelim', 3, 6, 45, (n) => `Eliminate ${n} enemies from a plane`),
  Q('cls', 'kill', 5, 12, 25, (n, p) => `Get ${n} eliminations with a ${p}`, { param: 'cls' }),
  Q('snipehead', 'head', 2, 5, 70, (n) => `Land ${n} headshots with a sniper rifle`, { param: 'cls', fixed: 'Sniper' }),
  Q('pistol', 'kill', 3, 6, 45, (n) => `Get ${n} eliminations with a pistol`, { param: 'cls', fixed: 'Pistol' }),
  Q('crate', 'crate', 2, 4, 70, (n) => `Grab ${n} supply crates`),
  Q('duel', 'duelwin', 1, 1, 320, () => 'Win a 1v1 Commander match'),
  Q('recruit', 'recruit', 5, 10, 22, (n) => `Recruit ${n} units in 1v1 Commander`),
  Q('cmdr', 'cmdr', 1, 3, 120, (n) => `Eliminate the enemy commander ${n} time${n > 1 ? 's' : ''}`),
  Q('streak', 'streak', 3, 6, 60, (n) => `Get a ${n}-elimination streak`, { best: true }),
  Q('long', 'long', 2, 5, 60, (n) => `Get ${n} eliminations from 60 m or farther`),
  Q('duck', 'duck', 3, 6, 40, (n) => `Get ${n} eliminations while ducking`),
  Q('bomb', 'bomb', 3, 6, 30, (n) => `Drop ${n} bombs from a plane`),
  Q('nade', 'nadekill', 2, 5, 55, (n) => `Get ${n} grenade eliminations`),
  Q('rolekill', 'kill', 5, 12, 25, (n, p) => `Get ${n} eliminations as a ${p}`, { param: 'role' }),
  Q('roleplay', 'match', 1, 2, 120, (n, p) => `Play ${n} match${n > 1 ? 'es' : ''} as a ${p}`, { param: 'role', roles: 'all' }),
  Q('modewin', 'win', 1, 1, 280, (n, p) => `Win a ${p} match`, { param: 'mode' }),
  Q('modekill', 'kill', 10, 20, 15, (n, p) => `Get ${n} eliminations in ${p}`, { param: 'mode', step: 5 }),
  Q('mapwin', 'win', 1, 1, 260, (n, p) => `Win a match on ${p}`, { param: 'map' }),
  Q('mapplay', 'match', 1, 2, 110, (n, p) => `Play ${n} match${n > 1 ? 'es' : ''} on ${p}`, { param: 'map' }),
  Q('matchkills', 'matchkills', 8, 15, 25, (n) => `Get ${n} eliminations in a single match`, { best: true }),
  Q('matchscore', 'matchscore', 1000, 2500, 0.15, (n) => `Score ${n} points in a single match`, { best: true, step: 500 }),
  Q('coins', 'coins', 300, 800, 0.4, (n) => `Earn ${n} coins from matches`, { step: 100 }),
  Q('mount', 'mount', 2, 4, 50, (n) => `Deploy in a tank, plane or flak gun ${n} times`),
  Q('opspawn', 'opspawn', 2, 4, 40, (n) => `Spawn at a forward outpost ${n} times`),
  Q('fspawn', 'fspawn', 1, 3, 60, (n) => `Spawn next to a party friend ${n} time${n > 1 ? 's' : ''}`),
  Q('partymatch', 'partymatch', 1, 2, 150, (n) => `Play ${n} match${n > 1 ? 'es' : ''} with a party`),
  Q('buy', 'buy', 1, 1, 100, () => 'Buy something in the Armory or Shop'),
];
// Weekly quests: bigger goals, bigger rewards, reset every Monday.
const WEEKLY_POOL = [
  Q('w_kills', 'kill', 100, 200, 6, (n) => `Eliminate ${n} enemies`, { step: 25 }),
  Q('w_wins', 'win', 5, 8, 150, (n) => `Win ${n} matches`),
  Q('w_play', 'match', 10, 15, 50, (n) => `Play ${n} matches to the end`),
  Q('w_heads', 'head', 25, 50, 20, (n) => `Land ${n} headshot eliminations`, { step: 5 }),
  Q('w_vehkill', 'vehkill', 8, 15, 60, (n) => `Destroy ${n} enemy vehicles`),
  Q('w_planes', 'planedown', 5, 10, 80, (n) => `Shoot down ${n} enemy planes`),
  Q('w_caps', 'cap', 4, 8, 120, (n) => `Capture ${n} enemy flags`),
  Q('w_crates', 'crate', 10, 20, 30, (n) => `Grab ${n} supply crates`),
  Q('w_streak', 'streak', 8, 12, 80, (n) => `Get a ${n}-elimination streak`, { best: true }),
  Q('w_long', 'long', 15, 30, 25, (n) => `Get ${n} eliminations from 60 m or farther`, { step: 5 }),
  Q('w_nades', 'nadekill', 15, 30, 20, (n) => `Get ${n} grenade eliminations`, { step: 5 }),
  Q('w_coins', 'coins', 3000, 6000, 0.25, (n) => `Earn ${n} coins from matches`, { step: 500 }),
  Q('w_mount', 'mount', 10, 20, 20, (n) => `Deploy in a vehicle ${n} times`, { step: 5 }),
  Q('w_party', 'partymatch', 5, 10, 60, (n) => `Play ${n} matches with a party`),
  Q('w_duel', 'duelwin', 2, 4, 200, (n) => `Win ${n} 1v1 Commander matches`),
  Q('w_cls', 'kill', 30, 60, 10, (n, p) => `Get ${n} eliminations with a ${p}`, { param: 'cls', step: 10 }),
];
const ALL_QUESTS = [...DAILY_POOL, ...WEEKLY_POOL];
const MILESTONES = [
  { id: 'kills', name: 'Eliminations', key: 'kills', tiers: [25, 100, 250, 500, 1000, 2500, 5000], rewards: [150, 300, 600, 1200, 2500, 5000, 9000] },
  { id: 'wins', name: 'Victories', key: 'wins', tiers: [1, 5, 15, 40, 100, 250], rewards: [100, 300, 700, 1500, 3500, 7000] },
  { id: 'heads', name: 'Headshots', key: 'headshots', tiers: [10, 50, 150, 400, 1000], rewards: [150, 400, 900, 2000, 4500] },
  { id: 'caps', name: 'Flag captures', key: 'caps', tiers: [1, 5, 20, 50, 120], rewards: [150, 400, 1000, 2500, 5000] },
  { id: 'steals', name: 'Flag steals', key: 'steals', tiers: [3, 15, 50, 150], rewards: [120, 400, 1000, 2500] },
  { id: 'veh', name: 'Vehicles destroyed', key: 'vehkills', tiers: [1, 10, 40, 100, 250], rewards: [150, 500, 1200, 3000, 6000] },
  { id: 'planes', name: 'Planes shot down', key: 'planes', tiers: [1, 10, 30, 80], rewards: [150, 500, 1200, 3000] },
  { id: 'tanks', name: 'Tanks destroyed', key: 'tanks', tiers: [1, 10, 30, 80], rewards: [150, 500, 1200, 3000] },
  { id: 'nades', name: 'Grenade eliminations', key: 'nades', tiers: [5, 25, 100, 300], rewards: [150, 450, 1200, 3000] },
  { id: 'long', name: 'Long-range eliminations', key: 'longshots', tiers: [5, 25, 100, 300], rewards: [150, 450, 1200, 3000] },
  { id: 'streak', name: 'Best killstreak', key: 'beststreak', tiers: [5, 10, 15, 25], rewards: [200, 600, 1500, 4000] },
  { id: 'cmdrs', name: 'Commanders eliminated', key: 'cmdrs', tiers: [1, 10, 40], rewards: [200, 800, 2500] },
  { id: 'mounts', name: 'Vehicle deployments', key: 'mounts', tiers: [5, 25, 100], rewards: [150, 500, 1500] },
  { id: 'matches', name: 'Matches played', key: 'matches', tiers: [3, 10, 30, 75, 150, 300], rewards: [100, 250, 600, 1200, 2500, 5000] },
  { id: 'crates', name: 'Supply crates', key: 'crates', tiers: [5, 25, 75, 200], rewards: [150, 500, 1200, 3000] },
  { id: 'recruits', name: 'Units recruited', key: 'recruits', tiers: [10, 50, 150, 400], rewards: [150, 500, 1200, 3000] },
  { id: 'earned', name: 'Coins earned in matches', key: 'coinsEarned', tiers: [1000, 10000, 50000, 150000], rewards: [200, 1000, 4000, 10000] },
];

function questParam(def) {
  if (def.fixed) return def.fixed;
  const pick = (a) => a[(Math.random() * a.length) | 0];
  if (def.param === 'cls') return pick([...new Set([...FL.PRIMARIES, ...FL.SECONDARIES, ...FL.SNIPER_GUNS].filter((w) => WEAPONS[w].price === 0 || profile.owned.includes(w)).map((w) => WEAPONS[w].cls))]);
  if (def.param === 'role') return pick(def.roles === 'all' ? FL.ROLE_IDS : PICK_ROLES);
  if (def.param === 'mode') return pick(['ctf', 'warzone']);
  if (def.param === 'map') return pick(FL.MAP_IDS);
  return null;
}
function paramLabel(def, p) {
  if (def.param === 'role') return FL.ROLES[p].name;
  if (def.param === 'mode') return FL.MODES[p].name;
  if (def.param === 'map') return FL.MAPS[p].name;
  return p;
}
function makeQuest(def) {
  const step = def.step || 1, steps = Math.floor((def.max - def.min) / step);
  const n = def.min + Math.floor(Math.random() * (steps + 1)) * step;
  return { id: def.id, goal: n, prog: 0, claimed: false, reward: Math.max(100, Math.round((def.per * n) / 10) * 10), p: questParam(def) };
}
function rollFrom(pool, count) { return pool.slice().sort(() => Math.random() - 0.5).slice(0, count).map(makeQuest); }
function weekKey() { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return dayKey(d); } // the Monday
function ensureQuests() {
  if (!profile.quests || profile.quests.day !== dayKey() || profile.quests.list.length < 5 || !questDef(profile.quests.list[0])) profile.quests = { day: dayKey(), list: rollFrom(DAILY_POOL, 5), rerolled: false };
  if (!profile.weekly || profile.weekly.week !== weekKey()) profile.weekly = { week: weekKey(), list: rollFrom(WEEKLY_POOL, 4), rerolled: false };
}
const questDef = (q) => ALL_QUESTS.find((d) => d.id === q.id);
const questText = (q) => { const d = questDef(q); return d.text(q.goal, d.param ? paramLabel(d, q.p) : null); };

// Something happened that quests or career stats care about. info can carry cls / role / mode / map.
function questEvent(key, amount = 1, info = {}) {
  ensureQuests();
  for (const q of [...profile.quests.list, ...profile.weekly.list]) {
    const def = questDef(q);
    if (!def || def.key !== key || q.prog >= q.goal) continue;
    if (def.param && info[def.param] !== q.p) continue;
    q.prog = def.best ? Math.max(q.prog, amount) : Math.min(q.goal, q.prog + amount);
    if (q.prog >= q.goal) { q.prog = q.goal; popup('QUEST COMPLETE: ' + questText(q).toUpperCase()); Snd.horn(true); }
  }
  const C = profile.career;
  const careerKey = { kill: 'kills', head: 'headshots', win: 'wins', match: 'matches', cap: 'caps', vehkill: 'vehkills', crate: 'crates', recruit: 'recruits', bomb: 'bombs', death: 'deaths',
    planedown: 'planes', tankkill: 'tanks', nadekill: 'nades', take: 'steals', coins: 'coinsEarned', cmdr: 'cmdrs', long: 'longshots', mount: 'mounts' }[key];
  if (careerKey) C[careerKey] = (C[careerKey] || 0) + amount;
  if (key === 'streak') C.beststreak = Math.max(C.beststreak || 0, amount);
}
function claimableCount() {
  ensureQuests();
  let n = [...profile.quests.list, ...profile.weekly.list].filter((q) => q.prog >= q.goal && !q.claimed).length;
  for (const m of MILESTONES) { const i = profile.claimed[m.id] || 0; if (i < m.tiers.length && (profile.career[m.key] || 0) >= m.tiers[i]) n++; }
  return n;
}

// Daily login bonus: grows with the streak, capped at 400.
function dailyLogin() {
  const today = dayKey(), y = new Date(); y.setDate(y.getDate() - 1);
  const L = profile.login || { last: null, streak: 0 };
  if (L.last === today) return;
  L.streak = L.last === dayKey(y) ? L.streak + 1 : 1;
  L.last = today;
  profile.login = L;
  const bonus = Math.min(400, 100 + 50 * (L.streak - 1));
  profile.coins += bonus;
  saveProfile();
  $('loginBody').innerHTML = `<div class="teko" style="font-size:54px;color:var(--gold)">+${bonus} ⛁</div><div>Day <b>${L.streak}</b> login streak${L.streak < 7 ? ` · come back tomorrow for <b>+${Math.min(400, bonus + 50)}</b>` : ''}</div>`;
  $('loginM').classList.remove('hidden');
}

// ----- Coins earned during a match -----
function earn(key, amount, label) {
  G.earn[key] = (G.earn[key] || 0) + amount;
  if (label) popup(`+${amount} ⛁  ${label}`);
}
const earnTotal = () => Object.values(G.earn).reduce((a, b) => a + b, 0);
// Bank what was earned so far (also when leaving early). Returns the payout lines.
function bankMatch(final, won, draw) {
  const lines = [];
  const add = (label, v) => { if (v) lines.push([label, v]); };
  add('Eliminations', G.earn.kills); add('Headshot bonus', G.earn.heads); add('Killstreaks', G.earn.streak);
  add('Vehicles destroyed', G.earn.veh); add('Flag captures', G.earn.caps); add('Flag returns', G.earn.ret);
  add('Commander kills', G.earn.cmdr); add('Supply crates', G.earn.crates);
  add('Assists', G.earn.assist); add('Combat bonuses', G.earn.bonus); add('Healing teammates', G.earn.heal); add('Flag steals', G.earn.flag);
  if (final) {
    add(won ? 'Victory' : draw ? 'Draw' : 'Completion', won ? 150 : draw ? 90 : 60);
    if (won && profile.firstWin !== dayKey()) { profile.firstWin = dayKey(); add('First win of the day', 250); }
    const top = [...G.stats.values()].sort((a, b) => b[4] - a[4])[0];
    if (top && top[0] === G.myId && top[4] > 0) add('MVP (top score)', 100);
  }
  const total = lines.reduce((s, l) => s + l[1], 0);
  if (total) questEvent('coins', total);
  profile.coins += total;
  G.earn = {};
  return { lines, total };
}

// ======================= Home UI =======================
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
let toastT = 0;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.remove('hidden'); t.style.opacity = 1; clearTimeout(toastT); toastT = setTimeout(() => (t.style.opacity = 0), 2500); }

function renderTopbar() {
  const lvl = FL.levelFor(profile.xp), base = (lvl - 1) ** 2 * 120, next = lvl ** 2 * 120;
  $('pName').textContent = profile.name; $('pLvl').textContent = lvl;
  $('pXp').style.width = Math.round(((profile.xp - base) / (next - base)) * 100) + '%';
  $('pCoins').textContent = '⛁ ' + profile.coins.toLocaleString();
  const qn = claimableCount();
  $('qBadge').textContent = qn; $('qBadge').classList.toggle('hidden', !qn);
}

function showNav(which) {
  $('mainNav').classList.toggle('hidden', which !== 'main');
  $('playNav').classList.toggle('hidden', which !== 'play');
  $('armory').classList.toggle('hidden', which !== 'armory');
  $('shop').classList.toggle('hidden', which !== 'shop');
  home.shopOpen = which === 'shop';
  $('party').classList.toggle('hidden', which === 'armory' || which === 'shop');
  $('news').classList.toggle('hidden', which === 'armory' || which === 'shop');
  home.armory = which === 'armory';
  if (!home.armory && home.gun) { homeScene.remove(home.gun); home.gun = null; }
  placeHomeCamera();
  refreshLineup(partyState ? partyState.members.map(memberLabel) : null);
}

$('navPlay').onclick = () => { Snd.ui(); showNav('play'); };
$('playBack').onclick = () => { Snd.ui(); showNav('main'); };
$('navArmory').onclick = () => { Snd.ui(); home.tab = 'primary'; home.preview = profile.primary; showNav('armory'); renderArmory(); };
$('armBack').onclick = () => { Snd.ui(); showNav('main'); };
$('navSettings').onclick = () => { Snd.ui(); openSettings(); };
// ----- Cosmetics shop -----
const COS_LABEL = { hat: 'HATS', face: 'FACES', camo: 'CAMO', gun: 'GUN SKINS', gear: 'ACCESSORIES' };
$('navShop').onclick = () => { Snd.ui(); home.shopSlot = home.shopSlot || 'hat'; showNav('shop'); renderShop(); };
$('shopBack').onclick = () => { Snd.ui(); home.cosPreview = null; showNav('main'); };
function renderShop() {
  const slot = home.shopSlot;
  $('shopTabs').innerHTML = FL.COS_SLOTS.map((t) => `<button class="btn ${slot === t ? 'blue' : ''}" data-s="${t}">${COS_LABEL[t]}</button>`).join('');
  $('shopTabs').querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => { Snd.ui(); home.shopSlot = b.dataset.s; home.cosPreview = null; renderShop(); }));
  const items = FL.COSMETICS[slot];
  const preview = home.cosPreview || profile.cos;
  $('shopGrid').innerHTML = Object.entries(items).map(([id, it]) => {
    const owned = ownsCos(slot, id), eq = profile.cos[slot] === id, sel = preview[slot] === id;
    return `<button class="gcard ${sel ? 'sel' : ''}" data-c="${id}"><div class="nm">${it.name}</div>
      <div class="pr ${eq ? 'eq' : owned ? 'owned' : ''}">${eq ? 'EQUIPPED' : owned ? 'OWNED' : '⛁ ' + it.price.toLocaleString()}</div></button>`;
  }).join('');
  $('shopGrid').querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => {
    Snd.ui();
    const id = b.dataset.c;
    home.cosPreview = Object.assign({}, profile.cos, { [slot]: id }); // try it on
    if (ownsCos(slot, id)) { profile.cos[slot] = id; saveProfile(); home.cosPreview = null; }
    renderShop();
  }));
  const id = preview[slot], it = items[id], owned = ownsCos(slot, id);
  $('shopDetail').innerHTML = owned ? `<div class="teko" style="font-size:28px">${it.name}</div><div class="note">Equipped. Everyone in your matches sees it.</div>`
    : `<div class="row" style="justify-content:space-between"><div><div class="teko" style="font-size:28px">${it.name}</div><div class="note">Previewing on your soldier</div></div>
       <button class="btn gold" id="buyCos" ${profile.coins < it.price ? 'disabled' : ''}>BUY ⛁ ${it.price.toLocaleString()}</button></div>`;
  if ($('buyCos')) $('buyCos').onclick = () => {
    if (profile.coins < it.price) return;
    profile.coins -= it.price; profile.ownedCos.push(slot + ':' + id); profile.cos[slot] = id; home.cosPreview = null; questEvent('buy');
    saveProfile(); Snd.horn(true); renderShop();
  };
  refreshLineup(partyState ? partyState.members.map(memberLabel) : null);
  if (home.soldiers[0]) home.platforms[0].rotation.y = slot === 'face' ? 0 : home.platforms[0].rotation.y; // face the camera for faces
}
$('navQuests').onclick = () => { Snd.ui(); home.qtab = home.qtab || 'daily'; renderQuests(); $('questsM').classList.remove('hidden'); };
$('questsDone').onclick = () => { $('questsM').classList.add('hidden'); renderTopbar(); };
$('loginOk').onclick = () => { Snd.ui(); $('loginM').classList.add('hidden'); renderTopbar(); };
function renderQuests() {
  ensureQuests();
  const tab = home.qtab;
  const labels = { daily: 'DAILY', weekly: 'WEEKLY', milestones: 'MILESTONES' };
  $('qTabs').innerHTML = Object.keys(labels).map((t) => `<button class="btn ${tab === t ? 'blue' : ''}" data-q="${t}">${labels[t]}</button>`).join('');
  $('qTabs').querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => { home.qtab = b.dataset.q; renderQuests(); }));
  const bar = (p, g) => `<div class="qbar"><i style="width:${Math.min(100, (p / g) * 100)}%"></i></div>`;
  if (tab === 'daily' || tab === 'weekly') {
    const set = tab === 'daily' ? profile.quests : profile.weekly, pool = tab === 'daily' ? DAILY_POOL : WEEKLY_POOL;
    const reset = new Date();
    if (tab === 'daily') reset.setHours(24, 0, 0, 0); else { reset.setDate(reset.getDate() + (8 - (reset.getDay() || 7))); reset.setHours(0, 0, 0, 0); }
    const hrs = Math.ceil((reset - new Date()) / 3600000);
    const when = hrs > 48 ? `${Math.ceil(hrs / 24)} days` : `${hrs}h`;
    $('qBody').innerHTML = `<div class="note" style="margin-bottom:8px">New ${tab} quests in ${when} · one free reroll ${tab === 'daily' ? 'per day' : 'per week'}</div>` + set.list.map((q, i) => {
      const done = q.prog >= q.goal;
      return `<div class="qcard ${q.claimed ? 'claimed' : ''}"><div class="qt">${esc(questText(q))}</div>${bar(q.prog, q.goal)}
        <div class="row" style="justify-content:space-between"><span class="note">${q.prog}/${q.goal}</span><span class="coins" style="font-size:16px">⛁ ${q.reward.toLocaleString()}</span>
        ${q.claimed ? '<span class="note">CLAIMED</span>' : done ? `<button class="btn gold" data-claim="${i}">CLAIM</button>` : set.rerolled ? '' : `<button class="btn" data-reroll="${i}">REROLL</button>`}</div></div>`;
    }).join('');
    $('qBody').querySelectorAll('[data-claim]').forEach((b) => (b.onclick = () => {
      const q = set.list[+b.dataset.claim]; if (q.claimed || q.prog < q.goal) return;
      q.claimed = true; profile.coins += q.reward; saveProfile(); Snd.horn(true); renderQuests();
    }));
    $('qBody').querySelectorAll('[data-reroll]').forEach((b) => (b.onclick = () => {
      const i = +b.dataset.reroll, used = new Set(set.list.map((q) => q.id));
      const opts = pool.filter((d) => !used.has(d.id));
      set.list[i] = makeQuest(opts[(Math.random() * opts.length) | 0]);
      set.rerolled = true; saveProfile(); Snd.ui(); renderQuests();
    }));
  } else {
    $('qBody').innerHTML = MILESTONES.map((m) => {
      const i = profile.claimed[m.id] || 0, have = profile.career[m.key] || 0;
      if (i >= m.tiers.length) return `<div class="qcard claimed"><div class="qt">${m.name}: all tiers complete ✓</div><div class="note">${have.toLocaleString()} total</div></div>`;
      const goal = m.tiers[i], ready = have >= goal;
      return `<div class="qcard"><div class="qt">${m.name} <span class="note">tier ${i + 1}/${m.tiers.length}</span></div>${bar(have, goal)}
        <div class="row" style="justify-content:space-between"><span class="note">${Math.min(have, goal).toLocaleString()}/${goal.toLocaleString()}</span><span class="coins" style="font-size:16px">⛁ ${m.rewards[i].toLocaleString()}</span>
        ${ready ? `<button class="btn gold" data-ms="${m.id}">CLAIM</button>` : ''}</div></div>`;
    }).join('');
    $('qBody').querySelectorAll('[data-ms]').forEach((b) => (b.onclick = () => {
      const m = MILESTONES.find((x) => x.id === b.dataset.ms), i = profile.claimed[m.id] || 0;
      if ((profile.career[m.key] || 0) < m.tiers[i]) return;
      profile.claimed[m.id] = i + 1; profile.coins += m.rewards[i]; saveProfile(); Snd.horn(true); renderQuests();
    }));
  }
  $('qCoins').textContent = '⛁ ' + profile.coins.toLocaleString();
}
$('navHow').onclick = () => { Snd.ui(); $('howM').classList.remove('hidden'); };
function openName(first) {
  $('nameTitle').textContent = first ? 'CHOOSE YOUR CALLSIGN' : 'CHANGE NAME';
  $('nameIn').value = profile.name;
  $('nameM').classList.remove('hidden');
  setTimeout(() => { $('nameIn').focus(); $('nameIn').select(); }, 30);
}
function saveName() {
  const n = $('nameIn').value.replace(/[^\w \-.]/g, '').trim().slice(0, 16);
  if (!n) { toast('Use letters, numbers, spaces, - or .'); return; }
  const first = !profile.named;
  profile.name = n; profile.named = true; saveProfile();
  $('nameM').classList.add('hidden');
  if (first) dailyLogin();
  if (!partyState) refreshLineup(null);
  Snd.ui();
}
$('nameBtn').onclick = () => { Snd.ui(); openName(false); };
$('nameSave').onclick = saveName;
$('nameIn').onkeydown = (e) => { if (e.key === 'Enter') saveName(); };
$('howDone').onclick = () => $('howM').classList.add('hidden');
function queueFor(mode, side) {
  if (!socket || !socket.connected) { toast('Server offline. Try Training mode.'); return; }
  if (partyState && partyState.members.find((m) => m.id === socket.id && !m.leader)) { toast('Only the party leader can start matchmaking'); return; }
  syncProfile();
  socket.emit('queue', { mode, map: profile.mapPref, side: side === 0 || side === 1 ? side : null });
}
document.querySelectorAll('#playNav [data-mode]').forEach((b) => (b.onclick = () => {
  Snd.ui();
  queueFor(b.dataset.mode, profile.side); // you start on the side you picked last; change it on the deploy screen
}));
document.querySelectorAll('#playNav [data-train]').forEach((b) => (b.onclick = () => {
  Snd.ui();
  startTraining(b.dataset.train);
}));
function renderMapPick() {
  const el = $('mapPick');
  const btn = (id, label) => `<button data-map="${id}" class="${profile.mapPref === id ? 'sel' : ''}">${label}</button>`;
  // Land maps first; the ocean map (ships) is a separate, deliberate choice.
  el.innerHTML = 'MAP:' + btn('any', 'ANY LAND MAP') + FL.LAND_MAP_IDS.map((id) => btn(id, FL.MAPS[id].name.toUpperCase())).join('')
    + '<span class="oceanSep">OR</span>' + FL.MAP_IDS.filter((id) => FL.MAPS[id].water && !FL.MAPS[id].modeOnly).map((id) => btn(id, '⛴ ' + FL.MAPS[id].name.toUpperCase() + ' (SHIPS)')).join('');
  el.querySelectorAll('[data-map]').forEach((b) => (b.onclick = () => { Snd.ui(); profile.mapPref = b.dataset.map; saveProfile(); renderMapPick(); }));
}
renderMapPick();
$('qCancel').onclick = () => { socket && socket.emit('queue:cancel'); };

// Armory
const STAT_MAX = { dps: 330, dmg: 140, rate: 16, range: 250, mob: 1.1 };
function renderArmTabs() {
  $('armTabs').innerHTML = ['primary', 'secondary', 'sniper', 'tanks', 'planes', 'ships'].map((t) => `<button class="btn ${home.tab === t ? 'blue' : ''}" data-tab="${t}">${t.toUpperCase()}</button>`).join('');
  $('armTabs').querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => {
    Snd.ui(); home.tab = b.dataset.tab;
    home.preview = home.tab === 'tanks' ? 'tank' : home.tab === 'planes' ? 'plane' : home.tab === 'ships' ? 'gunboat' : home.tab === 'sniper' ? profile.sniperGun : profile[home.tab];
    renderArmory();
  }));
}
// Vehicle shop: bought vehicles show up on the deploy screen.
function renderVehShop() {
  renderArmTabs();
  const kind = home.tab === 'tanks' ? 'tank' : home.tab === 'ships' ? 'ship' : 'plane';
  const ids = FL.VEH_IDS.filter((id) => FL.VEHICLES[id].kind === kind);
  if (!ids.includes(home.preview)) home.preview = ids[0];
  $('gunGrid').innerHTML = ids.map((id) => {
    const V = FL.VEHICLES[id], owned = ownsVeh(id);
    return `<button class="gcard ${home.preview === id ? 'sel' : ''}" data-g="${id}"><div class="nm">${V.name}</div><div class="cl">${kind === 'tank' ? 'Tank' : kind === 'ship' ? 'Warship · Ocean Front' : 'Aircraft'}</div>
      <div class="pr ${owned ? 'owned' : ''}">${owned ? 'OWNED' : '⛁ ' + V.price.toLocaleString()}</div></button>`;
  }).join('');
  $('gunGrid').querySelectorAll('[data-g]').forEach((b) => (b.onclick = () => { Snd.ui(); home.preview = b.dataset.g; renderVehShop(); }));
  const id = home.preview, V = FL.VEHICLES[id], owned = ownsVeh(id), M1 = WEAPONS[V.main], M2 = WEAPONS[V.alt];
  const bar = (label, v, max, txt) => `<div class="stat"><span>${label}</span><div class="bar"><i style="width:${Math.min(100, (v / max) * 100)}%"></i></div><b>${txt}</b></div>`;
  const spd = kind === 'plane' ? V.maxSpeed : V.speed;
  $('gunDetail').innerHTML = `
    <div class="row" style="justify-content:space-between"><div><div class="teko" style="font-size:34px">${V.name}</div><div class="note">${V.desc}</div></div>
    ${owned ? '<button class="btn" disabled>OWNED</button>' : `<button class="btn gold" id="buyVeh" ${profile.coins < V.price ? 'disabled' : ''}>BUY ⛁ ${V.price.toLocaleString()}</button>`}</div>
    ${bar('Armor', V.hp, kind === 'ship' ? 5200 : 2400, V.hp)}
    ${bar('Top speed', spd, kind === 'tank' ? 13 : kind === 'ship' ? 16 : 78, Math.round(spd * 3.6) + ' km/h')}
    ${bar('Main weapon', M1.dmg * (M1.salvo || 1), 240, M1.name)}
    ${bar('Secondary', M2.dmg * (M2.salvo || 1), 600, M2.name + (M2.salvo ? ' ×' + M2.salvo : ''))}
    <div class="note" style="margin-top:6px">Pick it on the deploy screen before each life. If it's destroyed, it's ready again after ${FL.PERSONAL_COOLDOWN}s.</div>`;
  if ($('buyVeh')) $('buyVeh').onclick = () => {
    if (profile.coins < V.price) return;
    profile.coins -= V.price; profile.ownedVeh.push(id); profile.lastVeh = id; questEvent('buy'); saveProfile();
    Snd.horn(true); renderVehShop();
  };
  if (home.gun) homeScene.remove(home.gun);
  home.gun = makeVehicle(id, 0);
  home.gun.scale.multiplyScalar(kind === 'tank' ? 0.33 : kind === 'ship' ? 2.4 / V.len : 0.28 * Math.min(1, 3.6 / V.radius / (V.radius > 4.5 ? 1.5 : 1)));
  home.gun.position.set(1.6, kind === 'plane' ? 1.4 : 0.3, 1.2);
  homeScene.add(home.gun);
}
function renderArmory() {
  if (home.tab === 'tanks' || home.tab === 'planes' || home.tab === 'ships') return renderVehShop();
  const grid = $('gunGrid'), sec = home.tab === 'secondary', snip = home.tab === 'sniper', slotKey = sec ? 'secondary' : snip ? 'sniperGun' : 'primary';
  renderArmTabs();
  grid.innerHTML = (sec ? FL.SECONDARIES : snip ? FL.SNIPER_GUNS : FL.PRIMARIES).map((id) => {
    const w = WEAPONS[id], owned = profile.owned.includes(id) || w.price === 0, eq = profile[slotKey] === id;
    return `<button class="gcard ${home.preview === id ? 'sel' : ''}" data-g="${id}"><div class="nm">${w.name}</div><div class="cl">${w.cls}</div>
      <div class="pr ${eq ? 'eq' : owned ? 'owned' : ''}">${eq ? 'EQUIPPED' : owned ? 'OWNED' : '⛁ ' + w.price.toLocaleString()}</div></button>`;
  }).join('');
  grid.querySelectorAll('[data-g]').forEach((b) => (b.onclick = () => { Snd.ui(); home.preview = b.dataset.g; renderArmory(); }));
  const id = home.preview, w = WEAPONS[id];
  const owned = profile.owned.includes(id) || w.price === 0, eq = profile[slotKey] === id;
  const dmg = w.dmg * (w.pellets || 1), dps = Math.round(dmg / w.rate);
  const bar = (label, v, max, txt) => `<div class="stat"><span>${label}</span><div class="bar"><i style="width:${Math.min(100, (v / max) * 100)}%"></i></div><b>${txt}</b></div>`;
  $('gunDetail').innerHTML = `
    <div class="row" style="justify-content:space-between"><div><div class="teko" style="font-size:34px">${w.name}</div><div class="note">${w.cls}${w.auto ? ' · Full auto' : ''}${w.burst ? ` · ${w.burst}-round burst` : ''}${w.spin ? ' · Spins up' : ''}${w.scope ? ' · Scoped' : ''}${w.splash ? ' · Explosive' : ''}${w.av >= 1 ? ' · Anti-vehicle' : ''}${w.silent ? ' · Silent' : ''}${w.role ? ' · <b>Sniper role only</b>' : ''}</div></div>
    ${eq ? '<button class="btn" disabled>EQUIPPED</button>' : owned ? '<button class="btn blue" id="eqBtn">EQUIP</button>' : `<button class="btn gold" id="buyBtn" ${profile.coins < w.price ? 'disabled' : ''}>BUY ⛁ ${w.price.toLocaleString()}</button>`}</div>
    ${bar('Damage', dmg, STAT_MAX.dmg, w.pellets ? `${w.pellets}×${w.dmg}` : w.dmg)}
    ${bar('Damage/sec', dps, STAT_MAX.dps, dps)}
    ${bar('Fire rate', 1 / w.rate, STAT_MAX.rate, Math.round(60 / w.rate) + '/m')}
    ${bar('Range', w.range, STAT_MAX.range, w.range + 'm')}
    ${bar('Mobility', w.fast || 1, STAT_MAX.mob, Math.round((w.fast || 1) * 100) + '%')}
    ${bar('Magazine', w.mag, 100, w.mag)}`;
  if ($('eqBtn')) $('eqBtn').onclick = () => { profile[slotKey] = id; if (slotKey === 'primary' && w.cls === 'Sniper') profile.sniperGun = id; saveProfile(); Snd.ui(); renderArmory(); };
  if ($('buyBtn')) $('buyBtn').onclick = () => {
    if (profile.coins < w.price) return;
    profile.coins -= w.price; profile.owned.push(id); profile[slotKey] = id; questEvent('buy'); saveProfile();
    Snd.horn(true); renderArmory();
  };
  // 3D preview: soldier holds it, and a big copy floats beside the lineup.
  if (home.soldiers[0] && !sec) setSoldierGun(home.soldiers[0], id);
  if (home.gun) homeScene.remove(home.gun);
  home.gun = makeGun(id); home.gun.scale.setScalar(sec ? 3.4 : 2.4); home.gun.position.set(1.3, 1.4, 1.4);
  homeScene.add(home.gun);
}

// Settings
function openSettings() {
  $('sName').value = profile.name;
  const bind = (id, key, fmt) => { const el = $(id); el.value = settings[key]; $(id + 'V').textContent = fmt(settings[key]); el.oninput = () => { settings[key] = +el.value; $(id + 'V').textContent = fmt(settings[key]); saveSettings(); }; };
  bind('sSens', 'sens', (v) => v.toFixed(2));
  $('sScopeT').checked = settings.scopeToggle;
  $('sScopeT').onchange = () => { settings.scopeToggle = $('sScopeT').checked; input.aim = false; saveSettings(); };
  bind('sFov', 'fov', (v) => v);
  bind('sVol', 'vol', (v) => Math.round(v * 100) + '%');
  $('sSharp').checked = settings.sharp;
  $('sSharp').onchange = () => { settings.sharp = $('sSharp').checked; saveSettings(); resize(); };
  $('sShadow').checked = settings.shadows;
  $('sShadow').onchange = () => { settings.shadows = $('sShadow').checked; renderer.shadowMap.enabled = settings.shadows; scene.traverse((o) => o.material && (o.material.needsUpdate = true)); saveSettings(); };
  renderKeys();
  $('settingsM').classList.remove('hidden');
}
// Click an action, then press the key you want for it.
let rebinding = null;
function renderKeys() {
  $('keyList').innerHTML = Object.keys(DEFAULT_KEYS).map((a) => `<div class="krow"><span>${KEY_LABELS[a]}</span><button class="btn kbtn ${rebinding === a ? 'gold' : ''}" data-k="${a}">${rebinding === a ? 'Press a key…' : keyName(settings.keys[a])}</button></div>`).join('')
    + '<div class="note" style="margin-top:4px">Mouse: left click fire, right click aim / vehicle secondary weapon. Keys 4–9 recruit in 1v1.</div>';
  $('keyList').querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => { rebinding = b.dataset.k; renderKeys(); }));
}
addEventListener('keydown', (e) => {
  if (!rebinding) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (e.code !== 'Escape') {
    // Swap if another action already uses this key.
    const other = Object.keys(settings.keys).find((a) => a !== rebinding && settings.keys[a] === e.code);
    if (other) settings.keys[other] = settings.keys[rebinding];
    settings.keys[rebinding] = e.code;
    saveSettings();
  }
  rebinding = null; renderKeys();
}, true);
$('keysReset').onclick = () => { settings.keys = Object.assign({}, DEFAULT_KEYS); saveSettings(); renderKeys(); };
$('sDone').onclick = () => {
  const n = $('sName').value.replace(/[^\w \-.]/g, '').trim().slice(0, 16);
  if (n) { profile.name = n; profile.named = true; saveProfile(); refreshLineup(partyState ? partyState.members.map(memberLabel) : null); }
  $('settingsM').classList.add('hidden');
};

// Pause
$('resumeBtn').onclick = () => { G.paused = false; $('pause').classList.add('hidden'); requestLock(); };
$('pSettings').onclick = () => openSettings();
$('leaveBtn').onclick = () => leaveMatch();

// Party
let partyState = null;
const memberLabel = (m) => ({ name: m.name, level: m.level, primary: m.primary, cos: m.cos, leader: m.leader, me: socket && m.id === socket.id });
function renderParty() {
  const el = $('party');
  if (!socket) { el.innerHTML = '<h3>PARTY</h3><div class="note">Start the server (npm start) to play online with friends.</div>'; return; }
  if (!partyState) {
    el.innerHTML = `<h3>PARTY</h3><div class="note" style="margin-bottom:8px">Team up with friends. Everyone in a party plays on the same team.</div>
      <button class="btn blue" id="pCreate" style="width:100%;margin-bottom:8px">CREATE PARTY</button>
      <div class="row"><input id="pCode" maxlength="5" placeholder="CODE" style="width:100px;text-transform:uppercase"><button class="btn" id="pJoin">JOIN</button></div>`;
    $('pCreate').onclick = () => { Snd.ui(); syncProfile(); socket.emit('party:create'); };
    $('pJoin').onclick = () => { Snd.ui(); syncProfile(); socket.emit('party:join', $('pCode').value); };
    $('pCode').onkeydown = (e) => { if (e.key === 'Enter') $('pJoin').click(); };
    return;
  }
  const me = partyState.members.find((m) => m.id === socket.id);
  el.innerHTML = `<h3>PARTY <span class="note">${partyState.members.length}/5</span></h3>
    <div class="note">Invite code</div><div class="pcode">${partyState.code}</div>
    ${partyState.members.map((m) => `<div class="pm">${m.leader ? '<span class="crown">♛</span>' : '<span class="note">•</span>'}<span>${esc(m.name)}</span><span class="lvl" style="font-size:11px">${m.level}</span><span class="gun">${WEAPONS[m.primary] ? WEAPONS[m.primary].name : ''}</span></div>`).join('')}
    <div class="note" style="margin:6px 0">${me && me.leader ? 'You lead. Press PLAY to queue everyone.' : 'Waiting for the leader to queue.'}</div>
    <button class="btn" id="pLeave" style="width:100%">LEAVE PARTY</button>`;
  $('pLeave').onclick = () => socket.emit('party:leave');
}

if (socket) {
  socket.on('connect', () => {
    syncProfile(); renderParty();
    // If the server doesn't put us back into the match shortly, go back to HQ.
    if (G.reconnecting) setTimeout(() => { if (G.reconnecting) { G.reconnecting = false; if (G.active && !local) { toast('Lost connection to the match'); exitGame(); } } }, 4000);
  });
  socket.on('disconnect', () => {
    $('online').textContent = 'Reconnecting…'; partyState = null; renderParty();
    if (G.active && !local) { G.reconnecting = true; centerMsg('RECONNECTING…', 'Hold on, putting you back in the match', 30); }
  });
  socket.on('online', (o) => { $('online').innerHTML = `<b>●</b> ${o.players} online · ${o.inMatch} in battle`; });
  socket.on('note', (m) => toast(m));
  socket.on('party', (p) => {
    partyState = p;
    renderParty();
    if (!G.active) refreshLineup(p ? p.members.map(memberLabel) : null);
  });
  let qTimer = 0;
  socket.on('queue', (q) => {
    clearInterval(qTimer);
    $('queuebar').classList.toggle('hidden', !q);
    if (!q) return;
    const t0 = Date.now();
    $('qMode').textContent = 'SEARCHING · ' + FL.MODES[q.mode].name.toUpperCase() + (q.mode === 'duel' ? ' · AI commander if no one shows' : '');
    const tick = () => { const s = Math.floor((Date.now() - t0) / 1000); $('qTime').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} · bots will fill empty slots`; };
    tick(); qTimer = setInterval(tick, 500);
  });
} else {
  $('online').textContent = 'Offline: Training only';
}

// ======================= Main loop =======================
let last = now();
// Run one part of the frame; log a failure once instead of letting it stop rendering.
const frameErrors = new Set();
function safely(part, fn) {
  try { fn(); } catch (e) { if (!frameErrors.has(part + e.message)) { frameErrors.add(part + e.message); console.error('[frame:' + part + ']', e); } }
}
// ----- D-Day landing cinematic -----
// A landing boat full of your squad heads for the beach, the ramp drops, everyone charges out,
// and the camera flies into your soldier: then you're in control. Shorter after the first landing.
function makeLandingBoat() {
  const g = new THREE.Group(), steel = '#56604f';
  const floor = M(box(3.4, 0.3, 9), steel); floor.position.y = 0.1; g.add(floor);
  for (const sx of [-1, 1]) { const side = M(box(0.2, 1.9, 9), steel); side.position.set(sx * 1.7, 1, 0); g.add(side); }
  const back = M(box(3.4, 1.9, 0.2), steel); back.position.set(0, 1, 4.5); g.add(back);
  const cox = M(box(1, 1.3, 1), '#3c4438'); cox.position.set(1.2, 2.2, 4); g.add(cox);
  const ramp = new THREE.Group(); ramp.position.set(0, 0.2, -4.5);
  const rp = M(box(3.4, 2.1, 0.2), '#606a58'); rp.position.y = 1.05; ramp.add(rp);
  g.add(ramp);
  const squad = [];
  for (let i = 0; i < 8; i++) { const s = makeSoldier(0, i === 0 ? profile.cos : null); s.position.set((i % 2 ? 0.7 : -0.7), 0.25, -2.6 + ((i / 2) | 0) * 1.6); g.add(s); squad.push(s); }
  g.userData = { ramp, squad };
  return g;
}
// ----- D-Day paratrooper cutscene: the battle freezes while transports drop 150 paratroopers -----
function makeChute() {
  const g = new THREE.Group();
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(2.2, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2.4), new THREE.MeshStandardMaterial({ color: '#c9c3a8', roughness: 0.9, side: THREE.DoubleSide }));
  canopy.scale.y = 0.6; canopy.position.y = 5.2; g.add(canopy);
  for (const [x, z] of [[1.5, 1.5], [-1.5, 1.5], [1.5, -1.5], [-1.5, -1.5]]) {
    const line = M(box(0.03, 3.6, 0.03), '#444'); line.position.set(x * 0.5, 3.4, z * 0.5); line.rotation.set(z * 0.22, 0, -x * 0.22); g.add(line);
  }
  return g;
}
function onOutOfLives() {
  G.out = true; G.deploying = false;
  startSpectate();
  centerMsg('OUT OF LIVES', 'Spectating: ◀ ▶ to switch soldiers', 4);
}
function startParaCut() {
  const planes = [];
  for (let i = 0; i < 7; i++) {
    const p = makePlane(1, 'colossus'); p.scale.setScalar(1.4);
    p.userData.lane = { x: -10 + i * 16, z0: -170 - i * 12, sp: 42 + (i % 3) * 4 };
    scene.add(p); planes.push(p);
  }
  G.cut = { el: 0, dur: 9, planes };
  if (document.pointerLockElement && isTouch) document.exitPointerLock();
  $('hud').classList.add('hidden');
  $('landing').classList.remove('hidden', 'flash');
  $('landing').querySelector('.lt').textContent = 'ENEMY PARATROOPERS';
  $('landSub').textContent = G.team ? '150 paratroopers are coming to help you hold the beach!' : '150 more defenders are dropping in. Get ready!';
  $('landing').querySelector('.lskip').textContent = '';
  Snd.horn(false);
}
function updateParaCut(dt, t) {
  const C = G.cut; C.el += dt;
  const k = Math.min(1, C.el / C.dur);
  // End together with the server's freeze (a slow device's clock can lag behind).
  if ((C.el >= C.dur && (!G.dd || G.dd[2] === 0)) || C.el > C.dur + 6) {
    for (const p of C.planes) scene.remove(p);
    G.cut = null;
    $('landing').classList.add('hidden');
    $('landing').querySelector('.lt').textContent = 'LANDING CRAFT';
    $('landing').querySelector('.lskip').textContent = 'click / tap to skip';
    if (!G.landing) $('hud').classList.remove('hidden');
    centerMsg('FIGHT!', 'The paratroopers have landed', 2);
    return;
  }
  for (const p of C.planes) {
    const L = p.userData.lane;
    p.position.set(L.x, 78, L.z0 + C.el * L.sp);
    p.rotation.set(0, Math.PI, 0);
    if (p.userData.prop) p.userData.prop.rotation.z += dt * 40;
    for (const pr of p.userData.props || []) pr.rotation.z += dt * 40;
  }
  // A slow sweep from behind the beach, looking up at the drop over the bluff.
  const a = -0.5 + k * 0.9;
  camera.position.set(-75 + k * 20, 14 + k * 6, Math.sin(a) * 60);
  camera.lookAt(45, 30 - k * 22, Math.sin(a) * 25);
  camera.fov = settings.fov; camera.updateProjectionMatrix();
}

// ----- Ladder Addition opening: ladders drop over the cliff edge, the squad climbs up, and you take over -----
function makeLadder(len) {
  const g = new THREE.Group(), wood = '#7a5a36';
  for (const sx of [-0.28, 0.28]) { const rail = M(box(0.07, len, 0.07), wood); rail.position.set(sx, -len / 2, 0); g.add(rail); }
  for (let y = 0.4; y < len; y += 0.45) { const rung = M(box(0.56, 0.05, 0.05), wood); rung.position.y = -y; g.add(rung); }
  return g; // hangs down from its top end (the pivot)
}
function startClimb() {
  G.climbedOnce = true;
  const sx = G.team ? 1 : -1, edge = sx * G.map.hx, H = G.map.cliffs, grp = new THREE.Group();
  const len = Math.hypot(H, 6) + 1.2, lean = Math.atan2(6, H);
  const ladders = [], squad = [];
  for (let i = 0; i < 5; i++) {
    const z = P.z + (i - 2) * 3.2, lad = makeLadder(len);
    lad.position.set(edge + sx * 0.5, 0.8, z); grp.add(lad); ladders.push(lad);
    // A soldier at the top lets each ladder down.
    const top = makeSoldier(G.team, null); top.position.set(edge - sx * 1.2, 0, z + 0.9); top.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2; grp.add(top);
    const s = makeSoldier(G.team, i === 2 ? profile.cos : null); s.position.set(edge + sx * 6.4, -H, z); s.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2; grp.add(s); squad.push(s);
  }
  scene.add(grp);
  G.climb = { el: 0, dur: 11, group: grp, ladders, squad, sx, edge, H, lean, len };
  $('hud').classList.add('hidden');
  $('landing').classList.remove('hidden', 'flash');
  $('landing').querySelector('.lt').textContent = 'LADDERS DOWN!';
  $('landSub').textContent = 'Climb to the summit';
  $('landing').querySelector('.lskip').textContent = 'click / tap to skip';
  if (document.pointerLockElement && isTouch) document.exitPointerLock();
}
function updateClimb(dt, t) {
  const C = G.climb; C.el += dt;
  const k = C.el / C.dur, ease = (x) => x * x * (3 - 2 * x), sx = C.sx;
  if (k >= 1 || !G.alive) {
    scene.remove(C.group); G.climb = null;
    $('landing').classList.add('hidden'); $('landing').querySelector('.lt').textContent = 'LANDING CRAFT';
    $('hud').classList.remove('hidden');
    centerMsg('TAKE THE SUMMIT!', 'Fight!', 2); Snd.horn(true);
    return;
  }
  // 0-18%: ladders swing out over the edge and drop against the cliff.
  C.ladders.forEach((l, i) => {
    const d = ease(Math.max(0, Math.min(1, (k - i * 0.02) / 0.16)));
    l.rotation.z = sx * lerp(-Math.PI * 0.9, C.lean, d); // from pointing up/back to leaning down the rock
    if (d >= 1 && !l.userData.clack) { l.userData.clack = true; Snd.hit(false); }
  });
  // 18-80%: the squad climbs; 80-90%: over the top and onto the plateau.
  C.squad.forEach((s, i) => {
    const me = i === 2, start = 0.18 + (me ? 0 : Math.abs(i - 2) * 0.03), climb = Math.max(0, Math.min(1, (k - start) / 0.6));
    const top = Math.max(0, Math.min(1, (k - start - 0.6) / 0.1));
    const u = s.userData;
    if (top <= 0) {
      s.position.y = -C.H + climb * C.H; s.position.x = C.edge + sx * (6.4 - climb * 6) ; // up the ladder, hugging the rock
      if (climb > 0 && climb < 1) { const sw = Math.sin(t * 9 + i) * 0.6; if (u.legs) { u.legs[0].rotation.x = sw; u.legs[1].rotation.x = -sw; } }
    } else {
      const tx = me ? P.x : C.edge - sx * (4 + i), tz = me ? P.z : s.position.z;
      s.position.set(lerp(C.edge + sx * 0.4, tx, ease(top)), lerp(0, 0, top), lerp(s.position.z, tz, top * 0.2));
      if (u.legs) { const sw = Math.sin(t * 12 + i) * 0.7; u.legs[0].rotation.x = sw; u.legs[1].rotation.x = -sw; }
    }
  });
  // Camera: down in the valley watching the ladders drop, then following your climber, then into your eyes.
  const me = C.squad[2], mw = new THREE.Vector3(); me.getWorldPosition(mw);
  const eye = new THREE.Vector3(P.x, P.y + 1.62, P.z);
  const valley = new THREE.Vector3(C.edge + sx * 26, -C.H + 4, P.z + 12);
  const chase = new THREE.Vector3(mw.x + sx * 5, mw.y + 2.2, mw.z + 4);
  let cam, look;
  if (k < 0.2) { cam = valley; look = new THREE.Vector3(C.edge, -4, P.z); }
  else if (k < 0.3) { cam = valley.clone().lerp(chase, ease((k - 0.2) / 0.1)); look = new THREE.Vector3(mw.x, mw.y + 2, mw.z); }
  else if (k < 0.88) { cam = chase; look = new THREE.Vector3(mw.x - sx * 2, mw.y + 3, mw.z); }
  else cam = chase.clone().lerp(eye, ease((k - 0.88) / 0.12));
  camera.position.copy(cam);
  if (k < 0.88) camera.lookAt(look); else camera.rotation.set(P.pitch, P.yaw, 0);
  me.visible = k < 0.95;
  if (k > 0.9 && !C.flashed) { C.flashed = true; $('landing').classList.add('flash'); }
  camera.fov = settings.fov; camera.updateProjectionMatrix();
}

function startLanding() {
  const full = !G.landedOnce; G.landedOnce = true;
  const shore = G.map.water.x1, dur = full ? 10 : 5;
  const boat = makeLandingBoat(); scene.add(boat);
  // The boat lands on the waterline straight in front of where you'll stand.
  G.landing = { el: 0, dur, boat, z: P.z, from: shore - (full ? 75 : 30), to: shore - 2.5, splashT: 0 };
  boat.rotation.y = -Math.PI / 2;
  $('landing').classList.remove('hidden', 'flash');
  $('hud').classList.add('hidden');
  $('landSub').textContent = full ? 'Hold on... ramp drops on the beach' : 'Reinforcements landing';
  if (document.pointerLockElement && isTouch) document.exitPointerLock();
}
// Click or tap skips to the last moment (the camera dropping into your soldier).
for (const ev of ['mousedown', 'touchstart']) document.addEventListener(ev, () => { for (const L of [G.landing, G.climb]) if (L && L.el > 0.8 && L.el / L.dur < 0.88) L.el = L.dur * 0.9; });
function endLanding() {
  const L = G.landing; if (!L) return;
  scene.remove(L.boat); G.landing = null;
  $('landing').classList.add('hidden');
  $('hud').classList.remove('hidden');
  centerMsg('GO! GO! GO!', 'Push up the beach', 2);
  Snd.horn(true);
}
function updateLanding(dt, t) {
  const L = G.landing; L.el += dt; // frame time, so a slow frame can't skip the cinematic
  const k = L.el / L.dur, ease = (x) => x * x * (3 - 2 * x);
  if (k >= 1 || !G.alive) return endLanding();
  const boat = L.boat, u = boat.userData, me = u.squad[0];
  // 0-60%: sail in, bobbing. 60-70%: ramp drops. 70-90%: charge out. 90-100%: camera into your soldier.
  const sail = ease(Math.min(1, k / 0.6));
  boat.position.set(lerp(L.from, L.to, sail), Math.sin(t * 2.2) * 0.12 * (1 - sail * 0.7), L.z);
  boat.rotation.z = Math.sin(t * 1.7) * 0.03 * (1 - sail);
  u.ramp.rotation.x = -Math.PI / 2 * ease(Math.max(0, Math.min(1, (k - 0.6) / 0.1)));
  const run = Math.max(0, Math.min(1, (k - 0.68) / 0.22));
  u.squad.forEach((s, i) => {
    const r = Math.max(0, Math.min(1, run * 1.4 - i * 0.05));
    if (r <= 0) { s.position.y = 0.25 + Math.sin(t * 2 + i) * 0.03; return; }
    s.position.z = lerp(-2.6 + ((i / 2) | 0) * 1.6, -8 - r * (i === 0 ? 0 : 10) - i, r); s.position.y = 0.25 * (1 - r);
    const leg = s.userData.legs; if (leg) { leg[0].rotation.x = Math.sin(t * 12 + i) * 0.7; leg[1].rotation.x = -Math.sin(t * 12 + i) * 0.7; }
  });
  // Machine guns on the bluff rake the boats: tracers, muzzle flashes, splashes and pings off the hull.
  if (k < 0.72) {
    if (!L.nests) L.nests = G.map.boxes.filter((b) => b.kind === 'pillbox').map((b) => new THREE.Vector3(b.x - b.w / 2 - 0.2, b.h * 0.65, b.z));
    L.mgT = (L.mgT || 0) - dt;
    while (L.mgT <= 0 && L.nests.length) {
      L.mgT += 0.035 + Math.random() * 0.05;
      const from = L.nests[(Math.random() * L.nests.length) | 0];
      const near = Math.random() < 0.35;
      const to = new THREE.Vector3(boat.position.x + (Math.random() - 0.5) * (near ? 4 : 26), near ? 1 + Math.random() * 1.5 : 0.15, L.z + (Math.random() - 0.5) * (near ? 3 : 26));
      const r = Math.random() * 0.85, seg = Math.min(1, r + 0.12 + Math.random() * 0.06); // a short streak somewhere along the burst
      tracer(from.clone().lerp(to, r), from.clone().lerp(to, seg), Math.random() < 0.5 ? '#ffcf6b' : '#ff9a4a', 0.09);
      if (Math.random() < 0.3) sprite(glowTex, from, 1.1, 0.06, { add: true });
      if (near && Math.random() < 0.5) { sprite(glowTex, to, 0.5, 0.05, { add: true, color: '#fff2c0' }); if (Math.random() < 0.4) Snd.hit(false); }
      else if (!near) sprite(smokeTex, to, 0.5, 0.45, { color: '#eef6ff', opacity: 0.8, grow: 1.4, rise: 2.5 });
      if (Math.random() < 0.25) Snd.gun('lmg', from.distanceTo(camera.position), 0);
    }
  }
  // Shells splash around the boat on the way in.
  L.splashT -= dt;
  if (k < 0.65 && L.splashT <= 0) {
    L.splashT = 0.45 + Math.random() * 0.5;
    const v = new THREE.Vector3(boat.position.x + (Math.random() - 0.3) * 30, 0.2, L.z + (Math.random() - 0.5) * 30);
    for (let i = 0; i < 5; i++) sprite(smokeTex, v.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.5, Math.random() * 2, (Math.random() - 0.5) * 1.5)), 1.6, 1.1, { color: '#eef6ff', opacity: 0.85, grow: 2.2, rise: 5 });
    Snd.boom(boat.position.distanceTo(v) * 1.5);
  }
  // Camera: behind and above the boat, then down behind your soldier, then into their eyes.
  const meW = new THREE.Vector3(); me.getWorldPosition(meW);
  const eye = new THREE.Vector3(P.x, P.y + 1.62, P.z);
  const behind = new THREE.Vector3(boat.position.x - 11, 4.2, L.z + 2.5);
  const shoulder = new THREE.Vector3(meW.x - 2.6, meW.y + 2.1, meW.z + 0.6);
  let cam;
  if (k < 0.7) cam = behind;
  else if (k < 0.9) cam = behind.clone().lerp(shoulder, ease((k - 0.7) / 0.2));
  else cam = shoulder.clone().lerp(eye, ease((k - 0.9) / 0.1));
  camera.position.copy(cam);
  if (k < 0.9) camera.lookAt(boat.position.x + 30, 1.2, L.z);
  else { camera.rotation.set(P.pitch, P.yaw, 0); }
  me.visible = k < 0.94;
  if (k > 0.9 && !L.flashed) { L.flashed = true; $('landing').classList.add('flash'); }
  camera.fov = settings.fov; camera.updateProjectionMatrix();
}

// Shadows cover a box around the camera (biased the way you're looking). It moves in whole shadow-map texels
// in the light's view, so shadow edges don't shimmer as you walk.
const _sc = new THREE.Vector3(), _sq = new THREE.Quaternion(), _sm = new THREE.Matrix4();
function followShadow() {
  const sun = world.sun;
  if (!sun || !renderer.shadowMap.enabled) return;
  camera.getWorldDirection(_sc);
  _sc.y = 0; _sc.normalize().multiplyScalar(SHADOW_R * 0.5).add(camera.position); _sc.y = 0;
  _sq.setFromRotationMatrix(_sm.lookAt(world.sunOff, new THREE.Vector3(), camera.up));
  const step = (SHADOW_R * 2) / sun.shadow.mapSize.x;
  _sc.applyQuaternion(_sq.invert());
  _sc.x = Math.round(_sc.x / step) * step; _sc.y = Math.round(_sc.y / step) * step;
  _sc.applyQuaternion(_sq.invert());
  sun.target.position.copy(_sc);
  sun.position.copy(_sc).add(world.sunOff);
}

// Adaptive resolution: if frames average slower than ~45 fps for a second, render fewer pixels.
// It creeps back up after a stretch of smooth frames, but not to a level that already lagged.
function adaptResolution(dt) {
  if (document.hidden) return;
  perf.acc += dt; perf.n++;
  if (perf.acc < 1) return;
  const ms = (perf.acc / perf.n) * 1000;
  perf.acc = perf.n = 0;
  if (ms > 22 && perf.scale > 0.55) {
    perf.cap = perf.scale; perf.scale = Math.max(0.55, perf.scale - 0.15); perf.calm = 0; resize();
  } else if (ms < 18 && perf.scale < perf.cap - 0.01 && ++perf.calm >= 8) {
    perf.scale = Math.min(perf.cap - 0.01, perf.scale + 0.1); perf.calm = 0; resize();
  } else if (ms >= 18) perf.calm = 0;
}

function frame() {
  requestAnimationFrame(frame);
  const t = now(), dt = Math.min(0.05, t - last); last = t;
  adaptResolution(dt);
  renderer.clear();
  if (G.active) {
    // Each step is guarded: a bug in one part must never blank the whole screen.
    safely('edge', () => edgeLook(dt));
    safely('player', () => updatePlayer(dt));
    safely('views', () => updateViews(dt, t));
    safely('fx', () => updateFx(dt));
    if (G.deploying && !G.spectating) {
      const B = G.map.base[G.team], sx = G.team ? 1 : -1, a = t * 0.05;
      camera.position.set(B.x + sx * 25, 45, B.z + Math.sin(a) * 30);
      camera.lookAt(0, 0, 0);
      camera.fov = settings.fov; camera.updateProjectionMatrix();
    } else if (!G.alive) {
      // Spectating (D-Day): follow whoever you picked. Otherwise killcam: follow the player who got you (in their vehicle if they're in one).
      if (G.spectating && (!G.spec || !G.spec.alive)) specCycle(1);
      const k = G.spectating ? G.spec : G.killer && G.killer.id && G.killer.id !== G.myId ? G.views.get(G.killer.id) : null;
      const kv = k && k.veh && G.vviews.get(k.veh);
      const target = kv || (k && k.alive ? k : null);
      if (target && (G.spectating || t < G.killcamUntil)) {
        const back = kv ? 12 : 3.2, up = kv ? 5 : 1.4, yaw = kv ? kv.yaw : k.yaw;
        const want = new THREE.Vector3(target.x + Math.sin(yaw) * back, target.y + (kv ? 1 : 1.6) + up, target.z + Math.cos(yaw) * back);
        if (G.camOn !== k.id) { G.camOn = k.id; camera.position.copy(want); } // new target: cut straight to them
        else camera.position.lerp(want, Math.min(1, dt * 6));
        camera.lookAt(target.x - Math.sin(yaw) * 8, target.y + 1.2, target.z - Math.cos(yaw) * 8);
        $('killcam').classList.toggle('hidden', !!G.spectating);
        if (!G.spectating) $('killcam').innerHTML = `KILLCAM · <span class="t${teamOf(G.killer.id)}">${esc(nameOf(G.killer.id))}</span>`;
      } else {
        // Otherwise orbit above where you fell.
        G.camOn = null;
        $('killcam').classList.add('hidden');
        const a = (t - G.deadAt) * 0.4;
        camera.position.set(P.x + Math.sin(a) * 6, P.y + 4.5, P.z + Math.cos(a) * 6);
        camera.lookAt(P.x, P.y + 0.5, P.z);
      }
      camera.fov = settings.fov; camera.updateProjectionMatrix();
    }
    if (G.landing) safely('landing', () => updateLanding(dt, t));
    if (G.climb) safely('climb', () => updateClimb(dt, t));
    if (G.cut) safely('paracut', () => updateParaCut(dt, t));
    if (world.sky) world.sky.userData.uniforms.time.value = t;
    followShadow();
    safely('render', () => renderer.render(scene, camera));
    renderer.clearDepth();
    if (G.alive && !P.veh && !G.landing && !G.climb && !G.cut) safely('viewmodel', () => renderer.render(vmScene, vmCam));
    safely('hud', updateHUD);
  } else {
    safely('home', () => updateHome(dt, t));
    renderer.render(homeScene, homeCam);
  }
}

ensureQuests();
// Mobile: stop double-tap zoom, pinch zoom and the long-press magnifier from hijacking the game controls.
for (const ev of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
for (const id of ['touch', 'hud', 'gl', 'deploy']) $(id).addEventListener('touchstart', (e) => { if (e.touches.length > 1 || e.target.closest('#touch, #gl')) e.preventDefault(); }, { passive: false });
let lastTouchEnd = 0;
document.addEventListener('touchend', (e) => {
  if (!e.target.closest('#touch, #gl')) return; // menus keep normal taps
  const t = Date.now(); if (t - lastTouchEnd < 350) e.preventDefault(); lastTouchEnd = t;
}, { passive: false });

renderTopbar();
if (!profile.named) openName(true);
else dailyLogin();
renderParty();
refreshLineup(null);
resize();
frame();
window.__FL = { G, P, Wp, input, profile, startTraining, fire, toggleVehicle, recruit, get local() { return local; } }; // handy for debugging in the console
