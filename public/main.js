// FRONTLINE client: Rocket League–style home screen, armory, parties/matchmaking, and the first-person battle.
import * as THREE from '/vendor/three/three.module.js';

const FL = window.FL;
const { WEAPONS, PHYS } = FL;
const $ = (id) => document.getElementById(id);
const now = () => performance.now() / 1000;
const lerp = (a, b, t) => a + (b - a) * t;
const TEAM_HEX = ['#2f8cff', '#ff4b3e'];

// ======================= Profile & settings =======================
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
};
const profile = Object.assign({ name: 'Soldier' + ((Math.random() * 900 + 100) | 0), coins: 500, xp: 0, owned: ['carbine'], primary: 'carbine' }, store.get('fl3_profile', {}));
const settings = Object.assign({ sens: 1, fov: 80, vol: 0.7, shadows: true }, store.get('fl3_settings', {}));
const saveProfile = () => { store.set('fl3_profile', profile); syncProfile(); renderTopbar(); };
const saveSettings = () => store.set('fl3_settings', settings);
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

// ======================= Renderer =======================
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = settings.shadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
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
  renderer.setSize(w, h, false);
  for (const c of [camera, vmCam, homeCam]) { c.aspect = w / h; c.updateProjectionMatrix(); }
  placeHomeCamera();
}
addEventListener('resize', resize);

// ======================= Textures =======================
const maxAniso = renderer.capabilities.getMaxAnisotropy();
function canvasTex(size, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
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
  crate: mat(TEX.crate), concrete: mat(TEX.concrete), wall: mat(TEX.wall), building: mat(TEX.building), sandbag: mat(TEX.sandbag),
  container: [mat(containerTex('#8a3b24'), { metalness: 0.3, roughness: 0.6 }), mat(containerTex('#3b5a3a'), { metalness: 0.3, roughness: 0.6 }), mat(containerTex('#2f4a6b'), { metalness: 0.3, roughness: 0.6 })],
};
const TEX_SCALE = { crate: 0, concrete: 2.5, wall: 3.5, building: 4, sandbag: 1.1, container: 2.6 };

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
    const bar = M(cyl(0.013, 0.013, s.bar, 8), '#1c1d20'); bar.rotation.x = Math.PI / 2; bar.position.set(0, 0.035, -(L - 0.08) - s.bar / 2); g.add(bar);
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
  return g;
}

const TEAM_STYLE = [
  { cloth: '#40597a', vest: '#2d3f57', helmet: '#3a5170', band: '#2f8cff' },
  { cloth: '#7a5440', vest: '#573a2d', helmet: '#6e4b38', band: '#ff4b3e' },
];
function nameSprite(text, color) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = '600 36px Rajdhani, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.8)'; g.strokeText(text, 128, 32);
  g.fillStyle = color; g.fillText(text, 128, 32);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  sp.scale.set(1.6, 0.4, 1); sp.renderOrder = 10;
  return sp;
}

function makeSoldier(team) {
  const st = TEAM_STYLE[team];
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const legs = [];
  for (const sx of [-0.13, 0.13]) {
    const hip = new THREE.Group(); hip.position.set(sx, 0.92, 0);
    const leg = M(box(0.2, 0.82, 0.22), st.cloth); leg.position.y = -0.41; hip.add(leg);
    const boot = M(box(0.22, 0.14, 0.3), '#1e1c1a'); boot.position.set(0, -0.86, -0.03); hip.add(boot);
    body.add(hip); legs.push(hip);
  }
  const torso = M(box(0.5, 0.62, 0.3), st.cloth); torso.position.y = 1.22; body.add(torso);
  const vest = M(box(0.54, 0.42, 0.36), st.vest); vest.position.y = 1.26; body.add(vest);
  const band = M(box(0.52, 0.06, 0.37), st.band, { emissive: st.band, emissiveIntensity: 0.25 }); band.position.y = 1.08; body.add(band);
  const pack = M(box(0.4, 0.42, 0.18), '#3d3a2c'); pack.position.set(0, 1.25, 0.24); body.add(pack);
  const head = new THREE.Group(); head.position.y = 1.56; body.add(head);
  const face = M(box(0.25, 0.27, 0.25), '#c99573'); face.position.y = 0.14; head.add(face);
  const helm = M(new THREE.SphereGeometry(0.18, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), st.helmet); helm.position.y = 0.2; helm.scale.set(1.08, 0.95, 1.12); head.add(helm);
  const rim = M(cyl(0.2, 0.2, 0.03, 16), st.helmet); rim.position.y = 0.2; head.add(rim);
  const goggles = M(box(0.22, 0.05, 0.02), '#151515'); goggles.position.set(0, 0.2, -0.14); head.add(goggles);
  const upper = new THREE.Group(); upper.position.y = 1.42; body.add(upper);
  const armR = M(box(0.12, 0.12, 0.46), st.cloth); armR.position.set(0.24, -0.1, -0.16); armR.rotation.y = 0.15; upper.add(armR);
  const armL = M(box(0.12, 0.12, 0.52), st.cloth); armL.position.set(-0.17, -0.1, -0.24); armL.rotation.y = -0.45; upper.add(armL);
  const hand = M(box(0.09, 0.09, 0.09), '#c99573'); hand.position.set(0.12, -0.14, -0.38); upper.add(hand);
  const gunHolder = new THREE.Group(); gunHolder.position.set(0.1, -0.12, -0.36); upper.add(gunHolder);
  const flagSlot = new THREE.Group(); flagSlot.position.set(0, 1.3, 0.3); body.add(flagSlot);
  root.userData = { body, legs, head, upper, gunHolder, flagSlot, gunId: null, gun: null };
  return root;
}
function setSoldierGun(s, id) {
  const u = s.userData;
  if (u.gunId === id) return;
  if (u.gun) u.gunHolder.remove(u.gun);
  u.gun = makeGun(id); u.gunId = id;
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
  homeScene.add(new THREE.HemisphereLight('#9fc4ff', '#1a1208', 0.7));
  const key = new THREE.SpotLight('#ffffff', 60, 30, 0.6, 0.5, 1.2);
  key.position.set(-3, 7, 6); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); homeScene.add(key); homeScene.add(key.target);
  const rimB = new THREE.PointLight('#2f8cff', 30, 14); rimB.position.set(-4, 2.5, -3); homeScene.add(rimB);
  const rimR = new THREE.PointLight('#ff8a3d', 18, 14); rimR.position.set(5, 2, -3); homeScene.add(rimR);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(22, 48), new THREE.MeshStandardMaterial({ color: '#0d1626', roughness: 0.35, metalness: 0.4 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; homeScene.add(floor);
  const grid = new THREE.GridHelper(40, 40, '#1b3a6a', '#11203a'); grid.position.y = 0.005; homeScene.add(grid);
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
  const shift = home.armory ? -1.3 : wide > 1.2 ? -1.1 : 0;
  homeCam.position.set(shift, 1.75, wide > 1 ? 7.4 : 10.5);
  homeCam.lookAt(shift, 1.05, -0.6);
}

function refreshLineup(members) {
  for (const s of home.soldiers) s.parent && s.parent.remove(s);
  home.soldiers = [];
  const list = members && members.length ? members : [{ name: profile.name, primary: profile.primary, level: FL.levelFor(profile.xp), me: true }];
  list.slice(0, 5).forEach((m, i) => {
    const s = makeSoldier(0);
    setSoldierGun(s, home.armory && m.me ? home.preview || profile.primary : m.primary || 'carbine');
    s.position.y = 0.14;
    s.rotation.y = i ? (i % 2 ? 0.35 : -0.35) : 0.25;
    s.userData.label = m;
    home.platforms[i].add(s);
    home.soldiers.push(s);
  });
  home.platforms.forEach((p, i) => (p.visible = i < Math.max(1, list.length)));
}

function updateHome(dt, t) {
  const me = home.soldiers[0];
  if (me && !home.drag) home.platforms[0].rotation.y += dt * 0.25;
  for (const s of home.soldiers) {
    const u = s.userData;
    u.upper.rotation.x = -0.35 + Math.sin(t * 1.6 + s.id) * 0.02;
    u.body.position.y = Math.sin(t * 1.6 + s.id) * 0.01;
    u.head.rotation.y = Math.sin(t * 0.5 + s.id) * 0.25;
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
const world = { built: false, flags: [], sun: null };
function buildWorld() {
  if (world.built) return;
  world.built = true;
  const sky = '#a9c4dc';
  scene.background = new THREE.Color(sky);
  scene.fog = new THREE.Fog(sky, 70, 280);
  scene.add(new THREE.HemisphereLight('#dbe8ff', '#4a4030', 1.0));
  const sun = new THREE.DirectionalLight('#fff3dc', 2.4);
  sun.position.set(-50, 90, 35); sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -115, right: 115, top: 75, bottom: -75, near: 10, far: 250 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  world.sun = sun;

  TEX.grass.repeat.set(50, 28);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(FL.MAP_HX * 2 + 200, FL.MAP_HZ * 2 + 200), mat(TEX.grass));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
  TEX.grass.repeat.set(90, 60);
  scene.add(ground);
  const dirtMat = mat(TEX.dirt, { polygonOffset: true, polygonOffsetFactor: -2 });
  TEX.dirt.repeat.set(40, 1.5);
  for (const z of FL.LANES_Z) {
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(165, 6), dirtMat);
    strip.rotation.x = -Math.PI / 2; strip.position.set(0, 0.01, z); strip.receiveShadow = true; scene.add(strip);
  }
  let ci = 0;
  for (const b of FL.BOXES) {
    const m = b.kind === 'container' ? MATS.container[ci++ % 3] : MATS[b.kind];
    const mesh = new THREE.Mesh(boxGeo(b.w, b.h, b.d, TEX_SCALE[b.kind]), m);
    mesh.position.set(b.x, b.h / 2, b.z);
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
    if (b.kind === 'building') {
      const roof = new THREE.Mesh(box(b.w + 0.4, 0.25, b.d + 0.4), new THREE.MeshStandardMaterial({ color: '#5d5850', roughness: 0.9 }));
      roof.position.set(b.x, b.h + 0.12, b.z); roof.castShadow = true; scene.add(roof);
    }
  }
  // Distant tree line and hills outside the walls.
  const treeMat = new THREE.MeshStandardMaterial({ color: '#2f4a24', roughness: 1 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#4a3826', roughness: 1 });
  const treeGeo = new THREE.ConeGeometry(2.2, 7, 7), trunkGeo = cyl(0.25, 0.3, 2, 6);
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2, rx = FL.MAP_HX + 14 + Math.random() * 30, rz = FL.MAP_HZ + 14 + Math.random() * 30;
    const x = Math.cos(a) * rx, z = Math.sin(a) * rz, sc = 0.8 + Math.random() * 0.8;
    const t = new THREE.Mesh(treeGeo, treeMat); t.position.set(x, 4.5 * sc, z); t.scale.setScalar(sc); scene.add(t);
    const tr = new THREE.Mesh(trunkGeo, trunkMat); tr.position.set(x, 1 * sc, z); tr.scale.setScalar(sc); scene.add(tr);
  }
  // Bases: capture rings + flags.
  for (let t = 0; t < 2; t++) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.2, 40), new THREE.MeshBasicMaterial({ color: TEAM_HEX[t], transparent: true, opacity: 0.6, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.set(FL.BASE[t].x, 0.03, FL.BASE[t].z); scene.add(ring);
    ring.userData.ctfOnly = true; world.rings = (world.rings || []).concat(ring);
    const f = makeFlag(t); scene.add(f); world.flags.push(f);
    const pad = new THREE.Mesh(cyl(0.6, 0.7, 0.2, 16), new THREE.MeshStandardMaterial({ color: '#555', metalness: 0.5 }));
    pad.position.set(FL.BASE[t].x, 0.1, FL.BASE[t].z); scene.add(pad);
    world.rings.push(pad);
    // Team banners at spawn.
    for (const z of [-22, 22]) {
      const b = makeFlag(t); b.position.set(t ? 96 : -96, 0, z); b.scale.setScalar(1.6); scene.add(b);
      (world.banners = world.banners || []).push(b);
    }
  }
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
function explosion(p) {
  const v = new THREE.Vector3(p[0], p[1], p[2]);
  sprite(glowTex, v, 3, 0.35, { add: true, grow: 9 });
  for (let i = 0; i < 7; i++) sprite(smokeTex, v.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.5, (Math.random() - 0.5) * 2)), 1.5, 1.6, { color: '#3d3a36', opacity: 0.75, grow: 2.5, rise: 1.2 });
  const d = camera.position.distanceTo(v);
  fx.shake = Math.max(fx.shake, Math.max(0, 1 - d / 30));
  Snd.boom(d);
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
      dmr: [0.26, 2200, 0.75, 110], sniper: [0.65, 1300, 1, 70], lmg: [0.15, 2100, 0.65, 110], rocket: [0.55, 700, 0.6, 60],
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
      if (type === 'in') local.match.input('me', data);
      else if (type === 'shot') local.match.shot('me', data);
    } else if (socket) socket.emit(type, data);
  },
};
function syncProfile() {
  if (socket && socket.connected) socket.emit('profile', { name: profile.name, level: FL.levelFor(profile.xp), primary: profile.primary });
}

// ======================= Game state =======================
const G = {
  active: false, mode: 'ctf', team: 0, myId: 0, roster: new Map(), snaps: [], offset: null, views: new Map(),
  stats: new Map(), score: [0, 0], timeLeft: 0, flags: null, over: false, paused: false, alive: false, deadAt: 0, killer: null,
  lastFired: new Map(), feed: [], scoreboard: false, endData: null,
};
const P = { x: 0, y: 0, z: 0, vx: 0, vz: 0, vy: 0, yaw: 0, pitch: 0, onGround: true, ads: 0, bob: 0, sendT: 0 };
const Wp = { slots: ['carbine', 'pistol'], cur: 0, mag: {}, reloadEnd: 0, nextFire: 0, held: false, fired: false, bloom: 0, recoil: 0, kick: 0, swapEnd: 0 };
const curW = () => Wp.slots[Wp.cur];

const input = { keys: new Set(), fire: false, aim: false, locked: false, mx: 0, my: 0, stick: { x: 0, y: 0 }, touchAim: false };

function enterGame(mode, team) {
  buildWorld();
  clearGameObjects();
  Object.assign(G, { active: true, mode, team, myId: 0, roster: new Map(), snaps: [], offset: null, stats: new Map(), score: [0, 0], flags: null, over: false, paused: false, alive: false, killer: null, feed: [], endData: null });
  Wp.slots = [profile.primary, 'pistol']; Wp.cur = 0; Wp.reloadEnd = 0; Wp.nextFire = 0; Wp.recoil = 0; Wp.bloom = 0;
  for (const w of Wp.slots) Wp.mag[w] = WEAPONS[w].mag;
  for (const r of world.rings || []) r.visible = mode === 'ctf';
  for (const f of world.flags) f.visible = mode === 'ctf';
  buildViewmodel();
  $('home').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('touch').classList.toggle('hidden', !isTouch);
  $('hMode').textContent = FL.MODES[mode].short;
  $('flagst').classList.toggle('hidden', mode !== 'ctf');
  $('endScreen').classList.add('hidden');
  $('pause').classList.add('hidden');
  $('killfeed').innerHTML = '';
  centerMsg(mode === 'ctf' ? 'CAPTURE THE FLAG' : 'CHARGE!', mode === 'ctf' ? 'Steal the enemy flag. Defend your own.' : 'First team to ' + FL.MODES.warzone.killsToWin + ' eliminations wins', 3);
  Snd.horn(true);
  if (!isTouch) requestLock();
}

function clearGameObjects() {
  for (const v of G.views.values()) scene.remove(v.model);
  G.views.clear();
  for (const r of fx.rockets.values()) scene.remove(r);
  fx.rockets.clear();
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
  if (!local && socket) socket.emit('leaveMatch');
  exitGame();
}

function startTraining(mode) {
  if (socket) socket.emit('queue:cancel');
  const m = new FL.Match({ mode, broadcast: (t, d) => onGame(t, d), send: (cid, t, d) => onGame(t, d) });
  local = { match: m, timer: 0 };
  onGame('joined', { mode, team: 0 });
  const e = m.addHuman('me', profile.name, 0, profile.primary);
  onGame('you', { id: e.id, team: 0 });
  local.timer = setInterval(() => { if (local && !local.match.over) local.match.tick(FL.TICK); }, FL.TICK * 1000);
}

function onGame(type, d) {
  switch (type) {
    case 'joined': enterGame(d.mode, d.team); break;
    case 'you': G.myId = d.id; G.team = d.team; break;
    case 'spawn':
      Object.assign(P, { x: d.x, y: d.y, z: d.z, yaw: d.yaw, pitch: 0, vx: 0, vz: 0, vy: 0 });
      G.alive = true; G.killer = null;
      for (const w of Wp.slots) Wp.mag[w] = WEAPONS[w].mag;
      Wp.reloadEnd = 0;
      $('deadScr').classList.add('hidden');
      break;
    case 'roster': onRoster(d); break;
    case 'snap': onSnap(d); break;
    case 'end': onEnd(d); break;
  }
}
if (socket) for (const t of ['joined', 'you', 'spawn', 'roster', 'snap', 'end']) socket.on(t, (d) => { if (!local) onGame(t, d); });

function onRoster(list) {
  const ids = new Set();
  for (const r of list) {
    ids.add(r.id);
    G.roster.set(r.id, r);
    let v = G.views.get(r.id);
    if (v && v.team !== r.team) { scene.remove(v.model); G.views.delete(r.id); v = null; }
    if (!v) {
      const model = makeSoldier(r.team);
      const v2 = { id: r.id, team: r.team, model, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, alive: true, moving: false, w: 'carbine', hp: 100, fall: 0, tag: null, walk: Math.random() * 6 };
      scene.add(model);
      G.views.set(r.id, v2);
    }
    const vv = G.views.get(r.id);
    if (vv.tag) { vv.model.remove(vv.tag); vv.tag = null; }
    if (r.team === G.team && r.id !== G.myId) { vv.tag = nameSprite(r.name, '#bfe0ff'); vv.tag.position.y = 2.25; vv.model.add(vv.tag); }
  }
  for (const [id, v] of G.views) if (!ids.has(id)) { scene.remove(v.model); G.views.delete(id); G.roster.delete(id); }
}

function onSnap(s) {
  const t = now();
  s.recv = t;
  s.map = new Map(s.e.map((a) => [a[0], a]));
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
      if (v && ev.id !== me) { const sp = Snd.spatial(muzzleOf(v)); Snd.gun('rocket', sp.d, sp.pan); }
      if (v) G.lastFired.set(ev.id, now());
      break;
    }
    case 'x': explosion(ev.p); break;
    case 'd':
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
      }
      if (ev.v === me) G.killer = { id: ev.a, w: ev.w, h: ev.h };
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
  if (ev.a === 'take') {
    if (ev.id === G.myId) centerMsg('YOU HAVE THE FLAG!', 'Bring it back to your base', 3);
    else centerMsg(mine ? 'YOUR FLAG WAS TAKEN' : 'ENEMY FLAG TAKEN', `${who} has it`, 2.5);
    Snd.horn(!mine);
  } else if (ev.a === 'cap') {
    centerMsg(mine ? 'ENEMY CAPTURED YOUR FLAG' : 'FLAG CAPTURED!', `${who} scored`, 3);
    Snd.horn(!mine);
    if (ev.id === G.myId) popup('+500  FLAG CAPTURE');
  } else if (ev.a === 'drop') {
    centerMsg(mine ? 'YOUR FLAG WAS DROPPED' : 'ENEMY FLAG DROPPED', mine ? 'Touch it to return it' : 'Grab it!', 2);
  } else if (ev.a === 'ret') {
    centerMsg(mine ? 'YOUR FLAG RETURNED' : 'ENEMY FLAG RETURNED', '', 1.8);
  }
}

function onDeath() {
  G.alive = false; G.deadAt = now();
  Wp.reloadEnd = 0; input.fire = false; input.aim = false;
  $('deadScr').classList.remove('hidden');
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
    v.moving = !!(eb[6] & 2); v.firing = !!(eb[6] & 4);
    v.w = FL.WEAPON_IDS[eb[7]] || 'carbine'; v.hp = eb[8];
    if (alive && !v.alive) v.fall = 0;
    v.alive = alive;
    const m = v.model, u = m.userData;
    if (v.id === G.myId) { m.visible = !G.alive; if (G.alive) continue; }
    m.visible = v.alive || now() - (v.deadAt || 0) < 4;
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
      u.body.rotation.x = 0; u.body.position.y = v.moving ? Math.abs(Math.cos(v.walk)) * 0.04 : 0;
    } else {
      v.fall = Math.min(1, v.fall + dt * 3);
      u.body.rotation.x = v.fall * 1.45; u.body.position.y = 0;
    }
    if (v.tag) v.tag.visible = v.alive;
    if (v.firing && v.alive && v.id !== G.myId && Math.random() < 0.5) sprite(glowTex, muzzleOf(v), 0.45, 0.04, { add: true });
  }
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
    if (!m) {
      m = new THREE.Group();
      const body = M(cyl(0.06, 0.06, 0.5, 8), '#5a5a4a'); body.rotation.x = Math.PI / 2; m.add(body);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false })); glow.scale.setScalar(0.8); glow.position.z = 0.3; m.add(glow);
      scene.add(m); fx.rockets.set(r[0], m);
    }
    m.position.set(r[1] + r[4] * age, r[2] + r[5] * age, r[3] + r[6] * age);
    m.lookAt(m.position.x + r[4], m.position.y + r[5], m.position.z + r[6]);
    if (Math.random() < 0.6) sprite(smokeTex, m.position, 0.6, 0.8, { color: '#bdbdbd', opacity: 0.5, grow: 1.4, rise: 0.4 });
  }
  for (const [id, m] of fx.rockets) if (!seen.has(id)) { scene.remove(m); fx.rockets.delete(id); }
}
const _v = new THREE.Vector3();
function segDist(p, a, b) {
  const ab = _v.copy(b).sub(a), t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / (ab.lengthSq() || 1)));
  return p.distanceTo(a.clone().addScaledVector(ab, t));
}
function muzzleOf(v) {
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
  const gun = makeGun(curW());
  g.add(gun);
  const sleeveR = M(box(0.1, 0.1, 0.42), st.cloth); sleeveR.position.set(0.05, -0.1, 0.22); sleeveR.rotation.x = 0.3; g.add(sleeveR);
  const handR = M(box(0.08, 0.09, 0.1), '#c99573'); handR.position.set(0.0, -0.06, 0.04); g.add(handR);
  const fwd = curW() === 'pistol' ? -0.1 : curW() === 'rocket' ? -0.45 : -GUNSPEC[curW()].L * 0.65;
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

// ======================= Input =======================
function requestLock() {
  if (isTouch || !G.active || G.over) return;
  const r = canvas.requestPointerLock?.();
  if (r && r.catch) r.catch(() => {}); // needs a click first; the "Click to fight" prompt covers that
}
document.addEventListener('pointerlockchange', () => {
  input.locked = document.pointerLockElement === canvas;
  if (!input.locked) { input.fire = false; input.aim = false; }
  if (G.active && !G.over && !input.locked && !isTouch) { G.paused = true; $('pause').classList.remove('hidden'); }
  if (input.locked) { G.paused = false; $('pause').classList.add('hidden'); }
});
canvas.addEventListener('click', () => { if (G.active && !input.locked && !G.over && !isTouch) requestLock(); });
addEventListener('mousemove', (e) => {
  if (!input.locked || !G.alive) return;
  const zoom = 1 + (WEAPONS[curW()].zoom - 1) * P.ads;
  const k = 0.0022 * settings.sens / zoom;
  P.yaw -= e.movementX * k;
  P.pitch = Math.max(-1.5, Math.min(1.5, P.pitch - e.movementY * k));
});
addEventListener('mousedown', (e) => {
  if (!input.locked) return;
  if (e.button === 0) { input.fire = true; Wp.fired = false; }
  if (e.button === 2) input.aim = true;
});
addEventListener('mouseup', (e) => { if (e.button === 0) input.fire = false; if (e.button === 2) input.aim = false; });
addEventListener('contextmenu', (e) => { if (G.active) e.preventDefault(); });
addEventListener('wheel', (e) => { if (input.locked && G.alive) swapTo(Wp.cur ? 0 : 1); });
addEventListener('keydown', (e) => {
  if (!G.active) return;
  if (e.code === 'Tab') { e.preventDefault(); G.scoreboard = true; renderScoreboard(); $('scoreboard').classList.remove('hidden'); return; }
  if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
  input.keys.add(e.code);
  if (e.code === 'KeyR') startReload();
  if (e.code === 'Digit1') swapTo(0);
  if (e.code === 'Digit2') swapTo(1);
  if (e.code === 'KeyQ') swapTo(Wp.cur ? 0 : 1);
});
addEventListener('keyup', (e) => {
  input.keys.delete(e.code);
  if (e.code === 'Tab') { G.scoreboard = false; $('scoreboard').classList.add('hidden'); }
});
addEventListener('blur', () => { input.keys.clear(); input.fire = false; });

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
  hold('tAim', () => (input.touchAim = !input.touchAim));
  hold('tJump', () => input.keys.add('Space'), () => input.keys.delete('Space'));
  hold('tRel', () => startReload());
  hold('tSwap', () => swapTo(Wp.cur ? 0 : 1));
  hold('tMenu', () => { G.paused = true; $('pause').classList.remove('hidden'); });
})();

// ======================= Local player =======================
function swapTo(i) {
  if (i === Wp.cur || !G.alive) return;
  Wp.cur = i; Wp.reloadEnd = 0; Wp.swapEnd = now() + 0.35; Wp.nextFire = Math.max(Wp.nextFire, Wp.swapEnd);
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
  const controlling = G.alive && !G.paused && (input.locked || isTouch);
  // Movement
  let ix = 0, iz = 0;
  if (controlling) {
    const k = input.keys;
    iz = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0) - input.stick.y;
    ix = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + input.stick.x;
  }
  const len = Math.hypot(ix, iz);
  if (len > 1) { ix /= len; iz /= len; }
  const aiming = controlling && (input.aim || input.touchAim);
  P.ads = lerp(P.ads, aiming ? 1 : 0, Math.min(1, dt * 12));
  const sprint = controlling && (input.keys.has('ShiftLeft') || input.keys.has('ShiftRight') || Math.hypot(input.stick.x, input.stick.y) > 0.95) && iz > 0.3 && P.ads < 0.3 && !input.fire;
  const speed = (sprint ? PHYS.sprint : lerp(PHYS.walk, PHYS.ads, P.ads)) * (w.fast || 1);
  const sin = Math.sin(P.yaw), cos = Math.cos(P.yaw);
  const tx = (ix * cos - iz * sin) * speed, tz = (-ix * sin - iz * cos) * speed;
  const accel = P.onGround ? 14 : 3;
  P.vx = lerp(P.vx, tx, Math.min(1, dt * accel)); P.vz = lerp(P.vz, tz, Math.min(1, dt * accel));
  if (G.alive) {
    P.x += P.vx * dt; P.z += P.vz * dt;
    FL.collide(P, PHYS.radius);
    if (controlling && input.keys.has('Space') && P.onGround) { P.vy = PHYS.jump; P.onGround = false; }
    P.vy -= PHYS.gravity * dt;
    P.y += P.vy * dt;
    const gh = FL.groundHeight(P.x, P.z, Math.max(P.y, 0), PHYS.radius * 0.9);
    if (P.y <= gh) { P.y = gh; P.vy = 0; P.onGround = true; } else if (P.y > gh + 0.05) P.onGround = false;
  }
  const hspeed = Math.hypot(P.vx, P.vz);
  P.bob += dt * hspeed * (sprint ? 1.6 : 1.9);
  // Shooting
  Wp.bloom = Math.max(0, Wp.bloom - dt * 0.12);
  Wp.recoil = lerp(Wp.recoil, 0, Math.min(1, dt * 7));
  Wp.kick = lerp(Wp.kick, 0, Math.min(1, dt * 14));
  if (controlling && input.fire && t >= Wp.nextFire && !Wp.reloadEnd && !sprint) {
    if (Wp.mag[curW()] <= 0) startReload();
    else if (w.auto || !Wp.fired) { fire(); Wp.fired = true; }
  }
  // Camera
  camera.position.set(P.x, P.y + PHYS.eye + (P.onGround ? Math.sin(P.bob * 2) * 0.03 * Math.min(1, hspeed / 6) * (1 - P.ads) : 0), P.z);
  if (fx.shake > 0.01) camera.position.add(new THREE.Vector3((Math.random() - 0.5) * fx.shake * 0.3, (Math.random() - 0.5) * fx.shake * 0.3, 0));
  camera.rotation.set(P.pitch + Wp.recoil, P.yaw, 0);
  const zoom = 1 + (w.zoom - 1) * P.ads;
  camera.fov = settings.fov / zoom;
  camera.updateProjectionMatrix();
  // Send state
  P.sendT -= dt;
  if (P.sendT <= 0 && G.alive) {
    P.sendT = 0.05;
    net.send('in', { x: +P.x.toFixed(2), y: +P.y.toFixed(2), z: +P.z.toFixed(2), yaw: +P.yaw.toFixed(3), pitch: +(P.pitch + Wp.recoil).toFixed(3), mv: hspeed > 0.5, w: curW() });
  }
  updateViewmodel(dt, hspeed, sprint);
}

function updateViewmodel(dt, hspeed, sprint) {
  if (!vm.gun) return;
  if (vm.gunId !== curW()) buildViewmodel();
  const w = WEAPONS[curW()], t = now();
  const hip = new THREE.Vector3(0.17, -0.17, -0.48), ads = new THREE.Vector3(0, -0.1 - (GUNSPEC[curW()].scope ? 0.03 : 0), -0.34);
  if (curW() === 'rocket') { hip.set(0.24, -0.18, -0.3); ads.set(0.07, -0.13, -0.26); }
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
  let spread = w.spread * (P.ads > 0.7 ? 0.35 : 1) * (moving ? 1.6 : 1) * (P.onGround ? 1 : 2) + Wp.bloom;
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

function traceShot(o, d, max) {
  let t = FL.raycastWorld(o, d, max), hit = null;
  for (const v of G.views.values()) {
    if (!v.alive || v.team === G.team || v.id === G.myId || !v.model.visible) continue;
    const h = FL.rayPlayer(o, d, v.x, v.y, v.z, t);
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
function drawMinimap() {
  const W = mm.width, H = mm.height, sx = W / (FL.MAP_HX * 2), sz = H / (FL.MAP_HZ * 2);
  const X = (x) => (x + FL.MAP_HX) * sx, Z = (z) => (z + FL.MAP_HZ) * sz;
  mctx.clearRect(0, 0, W, H);
  mctx.fillStyle = 'rgba(160,170,150,.55)';
  for (const b of FL.BOXES) if (b.kind !== 'wall') mctx.fillRect(X(b.minx), Z(b.minz), Math.max(1, b.w * sx), Math.max(1, b.d * sz));
  if (G.mode === 'ctf' && G.flags) G.flags.forEach((f, i) => {
    mctx.fillStyle = TEAM_HEX[i]; mctx.strokeStyle = '#fff'; mctx.lineWidth = 1.5;
    mctx.beginPath(); mctx.arc(X(f[1]), Z(f[2]), 4.5, 0, 7); mctx.fill(); mctx.stroke();
  });
  const t = now();
  for (const v of G.views.values()) {
    if (!v.alive || v.id === G.myId) continue;
    const spotted = v.team !== G.team && t - (G.lastFired.get(v.id) || -9) < 2;
    if (v.team !== G.team && !spotted) continue;
    mctx.fillStyle = v.team === G.team ? '#6fb3ff' : '#ff5a4c';
    mctx.beginPath(); mctx.arc(X(v.x), Z(v.z), 2.4, 0, 7); mctx.fill();
  }
  if (G.alive) {
    mctx.save(); mctx.translate(X(P.x), Z(P.z)); mctx.rotate(-P.yaw);
    mctx.fillStyle = '#fff'; mctx.beginPath(); mctx.moveTo(0, -6); mctx.lineTo(4, 4); mctx.lineTo(-4, 4); mctx.closePath(); mctx.fill();
    mctx.restore();
  }
}

function updateMarkers() {
  const el = $('markers');
  if (G.mode !== 'ctf' || !G.flags) { el.innerHTML = ''; return; }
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
    html += `<div class="marker" style="left:${x}px;top:${y}px"><b style="background:${TEAM_HEX[i]}">⚑</b>${label}<br>${d}m</div>`;
  });
  // My own base when carrying.
  const carrying = G.flags[1 - G.team][0] === 1 && G.flags[1 - G.team][3] === G.myId;
  if (carrying) {
    const p = new THREE.Vector3(FL.BASE[G.team].x, 3, FL.BASE[G.team].z).project(camera);
    let x = (p.x * 0.5 + 0.5) * innerWidth, y = (-p.y * 0.5 + 0.5) * innerHeight;
    if (p.z > 1) { x = innerWidth - x; y = innerHeight - 40; }
    x = Math.max(40, Math.min(innerWidth - 40, x)); y = Math.max(110, Math.min(innerHeight - 60, y));
    html += `<div class="marker" style="left:${x}px;top:${y}px"><b style="background:var(--good)">⌂</b>CAPTURE</div>`;
  }
  el.innerHTML = html;
}

function updateHUD() {
  const w = WEAPONS[curW()];
  const hp = Math.max(0, Math.round(G.alive ? (G.hp ?? 100) : 0));
  $('hpNum').textContent = hp;
  $('hpFill').style.width = hp + '%';
  $('hpBar').classList.toggle('low', hp < 35);
  $('ammoNum').innerHTML = Wp.reloadEnd ? 'RELOADING' : `${Wp.mag[curW()]}<small> / ${w.mag}</small>`;
  $('wName').textContent = w.name.toUpperCase();
  $('wSlots').textContent = `[1] ${WEAPONS[Wp.slots[0]].name} · [2] ${WEAPONS.pistol.name}`;
  $('sc0').textContent = G.score[0]; $('sc1').textContent = G.score[1];
  const tl = G.timeLeft || 0; $('hTime').textContent = Math.floor(tl / 60) + ':' + String(tl % 60).padStart(2, '0');
  if (G.mode === 'ctf' && G.flags) {
    const st = (f, i) => f[0] === 0 ? 'At base' : f[0] === 1 ? `Taken by ${esc(nameOf(f[3]))}` : 'Dropped';
    $('fs0').innerHTML = `<span class="t0">BLUE FLAG</span> · ${st(G.flags[0], 0)}`;
    $('fs1').innerHTML = `<span class="t1">RED FLAG</span> · ${st(G.flags[1], 1)}`;
  }
  // Crosshair
  const moving = Math.hypot(P.vx, P.vz) > 1;
  const spread = (w.spread * (moving ? 1.6 : 1) * (P.onGround ? 1 : 2) + Wp.bloom) * (w.hipPenalty ? w.hipPenalty * 4 : 1);
  const gap = 4 + spread * innerHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
  const show = G.alive && P.ads < 0.6 && !G.over;
  const set = (id, css) => Object.assign($(id).style, css);
  set('xhT', { left: '-1px', top: -(gap + 9) + 'px', width: '2px', height: '9px' });
  set('xhB', { left: '-1px', top: gap + 'px', width: '2px', height: '9px' });
  set('xhL', { top: '-1px', left: -(gap + 9) + 'px', width: '9px', height: '2px' });
  set('xhR', { top: '-1px', left: gap + 'px', width: '9px', height: '2px' });
  $('xh').style.opacity = show ? 1 : P.ads > 0.6 && !w.scope ? 0.6 : 0;
  for (const id of ['xhT', 'xhB', 'xhL', 'xhR']) $(id).style.display = P.ads > 0.6 ? 'none' : '';
  $('scope').classList.toggle('hidden', !(w.scope && P.ads > 0.85 && G.alive));
  // Death screen
  if (!G.alive && G.active) {
    const left = Math.max(0, FL.MODES[G.mode].respawn - (now() - G.deadAt));
    $('deadT').textContent = left > 0 ? 'Redeploying in ' + left.toFixed(1) : 'Redeploying…';
    const k = G.killer;
    $('deadBy').innerHTML = k && k.id ? `by <span class="t${teamOf(k.id)}">${esc(nameOf(k.id))}</span> · ${esc(WEAPONS[k.w] ? WEAPONS[k.w].name : '')}${k.h ? ' · HEADSHOT' : ''}` : '';
  }
  $('clickplay').classList.toggle('hidden', isTouch || input.locked || G.over || !G.active || G.paused);
  if (G.scoreboard) renderScoreboard();
  drawMinimap();
  updateMarkers();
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

function onEnd(d) {
  G.over = true; G.endData = d;
  if (document.pointerLockElement) document.exitPointerLock();
  $('pause').classList.add('hidden');
  if (local) { clearInterval(local.timer); }
  for (const r of d.stats) G.stats.set(r[0], r);
  const me = G.stats.get(G.myId) || [0, 0, 0, 0, 0];
  const won = d.winner === G.team, draw = d.winner === -1;
  const coins = me[1] * 10 + me[3] * 50 + (won ? 150 : draw ? 90 : 60);
  const xp = Math.round(me[4] / 2) + (won ? 300 : 120);
  const lvlBefore = FL.levelFor(profile.xp);
  profile.coins += coins; profile.xp += xp;
  saveProfile();
  const lvlAfter = FL.levelFor(profile.xp);
  const res = draw ? 'DRAW' : won ? 'VICTORY' : 'DEFEAT';
  $('endBox').innerHTML = `
    <div class="big" style="color:${draw ? 'var(--gold)' : won ? 'var(--good)' : 'var(--red)'}">${res}</div>
    <div class="teko" style="font-size:34px"><span class="t0">${d.score[0]}</span> — <span class="t1">${d.score[1]}</span></div>
    <table>
      <tr><td>Eliminations</td><td>${me[1]}</td></tr>
      <tr><td>Deaths</td><td>${me[2]}</td></tr>
      ${G.mode === 'ctf' ? `<tr><td>Flag captures</td><td>${me[3]}</td></tr>` : ''}
      <tr><td>Score</td><td>${me[4]}</td></tr>
      <tr><td>XP</td><td>+${xp}${lvlAfter > lvlBefore ? ` · <b style="color:var(--gold)">LEVEL ${lvlAfter}!</b>` : ''}</td></tr>
    </table>
    <div class="earn">+${coins} COINS</div>
    <button class="btn blue" id="endHome" style="width:100%">RETURN TO HQ</button>`;
  $('endScreen').classList.remove('hidden');
  $('endHome').onclick = () => { Snd.ui(); exitGame(); };
  Snd.horn(won || draw);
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
}

function showNav(which) {
  $('mainNav').classList.toggle('hidden', which !== 'main');
  $('playNav').classList.toggle('hidden', which !== 'play');
  $('armory').classList.toggle('hidden', which !== 'armory');
  $('party').classList.toggle('hidden', which === 'armory');
  $('news').classList.toggle('hidden', which === 'armory');
  home.armory = which === 'armory';
  if (!home.armory && home.gun) { homeScene.remove(home.gun); home.gun = null; }
  placeHomeCamera();
  refreshLineup(partyState ? partyState.members.map(memberLabel) : null);
}

$('navPlay').onclick = () => { Snd.ui(); showNav('play'); };
$('playBack').onclick = () => { Snd.ui(); showNav('main'); };
$('navArmory').onclick = () => { Snd.ui(); home.preview = profile.primary; showNav('armory'); renderArmory(); };
$('armBack').onclick = () => { Snd.ui(); showNav('main'); };
$('navSettings').onclick = () => { Snd.ui(); openSettings(); };
$('navHow').onclick = () => { Snd.ui(); $('howM').classList.remove('hidden'); };
$('howDone').onclick = () => $('howM').classList.add('hidden');
document.querySelectorAll('#playNav [data-mode]').forEach((b) => (b.onclick = () => {
  Snd.ui();
  if (!socket || !socket.connected) { toast('Server offline. Try Training mode.'); return; }
  if (partyState && partyState.members.find((m) => m.id === socket.id && !m.leader)) { toast('Only the party leader can start matchmaking'); return; }
  syncProfile();
  socket.emit('queue', b.dataset.mode);
}));
document.querySelectorAll('#playNav [data-train]').forEach((b) => (b.onclick = () => { Snd.ui(); startTraining(b.dataset.train); }));
$('qCancel').onclick = () => { socket && socket.emit('queue:cancel'); };

// Armory
const STAT_MAX = { dps: 330, dmg: 140, rate: 16, range: 250, mob: 1.1 };
function renderArmory() {
  const grid = $('gunGrid');
  grid.innerHTML = FL.PRIMARIES.map((id) => {
    const w = WEAPONS[id], owned = profile.owned.includes(id) || w.price === 0, eq = profile.primary === id;
    return `<button class="gcard ${home.preview === id ? 'sel' : ''}" data-g="${id}"><div class="nm">${w.name}</div><div class="cl">${w.cls}</div>
      <div class="pr ${eq ? 'eq' : owned ? 'owned' : ''}">${eq ? 'EQUIPPED' : owned ? 'OWNED' : '⛁ ' + w.price.toLocaleString()}</div></button>`;
  }).join('');
  grid.querySelectorAll('[data-g]').forEach((b) => (b.onclick = () => { Snd.ui(); home.preview = b.dataset.g; renderArmory(); }));
  const id = home.preview, w = WEAPONS[id];
  const owned = profile.owned.includes(id) || w.price === 0, eq = profile.primary === id;
  const dmg = w.dmg * (w.pellets || 1), dps = Math.round(dmg / w.rate);
  const bar = (label, v, max, txt) => `<div class="stat"><span>${label}</span><div class="bar"><i style="width:${Math.min(100, (v / max) * 100)}%"></i></div><b>${txt}</b></div>`;
  $('gunDetail').innerHTML = `
    <div class="row" style="justify-content:space-between"><div><div class="teko" style="font-size:34px">${w.name}</div><div class="note">${w.cls}${w.auto ? ' · Full auto' : ''}${w.scope ? ' · Scoped' : ''}${w.splash ? ' · Explosive' : ''}</div></div>
    ${eq ? '<button class="btn" disabled>EQUIPPED</button>' : owned ? '<button class="btn blue" id="eqBtn">EQUIP</button>' : `<button class="btn gold" id="buyBtn" ${profile.coins < w.price ? 'disabled' : ''}>BUY ⛁ ${w.price.toLocaleString()}</button>`}</div>
    ${bar('Damage', dmg, STAT_MAX.dmg, w.pellets ? `${w.pellets}×${w.dmg}` : w.dmg)}
    ${bar('Damage/sec', dps, STAT_MAX.dps, dps)}
    ${bar('Fire rate', 1 / w.rate, STAT_MAX.rate, Math.round(60 / w.rate) + '/m')}
    ${bar('Range', w.range, STAT_MAX.range, w.range + 'm')}
    ${bar('Mobility', w.fast || 1, STAT_MAX.mob, Math.round((w.fast || 1) * 100) + '%')}
    ${bar('Magazine', w.mag, 100, w.mag)}`;
  if ($('eqBtn')) $('eqBtn').onclick = () => { profile.primary = id; saveProfile(); Snd.ui(); renderArmory(); };
  if ($('buyBtn')) $('buyBtn').onclick = () => {
    if (profile.coins < w.price) return;
    profile.coins -= w.price; profile.owned.push(id); profile.primary = id; saveProfile();
    Snd.horn(true); renderArmory();
  };
  // 3D preview: soldier holds it, and a big copy floats beside the lineup.
  if (home.soldiers[0]) setSoldierGun(home.soldiers[0], id);
  if (home.gun) homeScene.remove(home.gun);
  home.gun = makeGun(id); home.gun.scale.setScalar(2.4); home.gun.position.set(1.3, 1.4, 1.4);
  homeScene.add(home.gun);
}

// Settings
function openSettings() {
  $('sName').value = profile.name;
  const bind = (id, key, fmt) => { const el = $(id); el.value = settings[key]; $(id + 'V').textContent = fmt(settings[key]); el.oninput = () => { settings[key] = +el.value; $(id + 'V').textContent = fmt(settings[key]); saveSettings(); }; };
  bind('sSens', 'sens', (v) => v.toFixed(2));
  bind('sFov', 'fov', (v) => v);
  bind('sVol', 'vol', (v) => Math.round(v * 100) + '%');
  $('sShadow').checked = settings.shadows;
  $('sShadow').onchange = () => { settings.shadows = $('sShadow').checked; renderer.shadowMap.enabled = settings.shadows; scene.traverse((o) => o.material && (o.material.needsUpdate = true)); saveSettings(); };
  $('settingsM').classList.remove('hidden');
}
$('sDone').onclick = () => {
  const n = $('sName').value.replace(/[^\w \-.]/g, '').trim().slice(0, 16);
  if (n) { profile.name = n; saveProfile(); refreshLineup(partyState ? partyState.members.map(memberLabel) : null); }
  $('settingsM').classList.add('hidden');
};

// Pause
$('resumeBtn').onclick = () => { G.paused = false; $('pause').classList.add('hidden'); requestLock(); };
$('pSettings').onclick = () => openSettings();
$('leaveBtn').onclick = () => leaveMatch();

// Party
let partyState = null;
const memberLabel = (m) => ({ name: m.name, level: m.level, primary: m.primary, leader: m.leader, me: socket && m.id === socket.id });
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
  socket.on('connect', () => { syncProfile(); renderParty(); });
  socket.on('disconnect', () => { $('online').textContent = 'Offline'; partyState = null; renderParty(); if (G.active && !local) { toast('Lost connection to server'); exitGame(); } });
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
    $('qMode').textContent = 'SEARCHING · ' + FL.MODES[q.mode].name.toUpperCase();
    const tick = () => { const s = Math.floor((Date.now() - t0) / 1000); $('qTime').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} · bots will fill empty slots`; };
    tick(); qTimer = setInterval(tick, 500);
  });
} else {
  $('online').textContent = 'Offline: Training only';
}

// ======================= Main loop =======================
let last = now();
function frame() {
  requestAnimationFrame(frame);
  const t = now(), dt = Math.min(0.05, t - last); last = t;
  renderer.clear();
  if (G.active) {
    updatePlayer(dt);
    updateViews(dt, t);
    updateFx(dt);
    if (!G.alive) {
      // Death cam: orbit above where you fell.
      const a = (t - G.deadAt) * 0.4;
      camera.position.set(P.x + Math.sin(a) * 6, P.y + 4.5, P.z + Math.cos(a) * 6);
      camera.lookAt(P.x, P.y + 0.5, P.z);
      camera.fov = settings.fov; camera.updateProjectionMatrix();
    }
    renderer.render(scene, camera);
    renderer.clearDepth();
    if (G.alive) renderer.render(vmScene, vmCam);
    updateHUD();
  } else {
    updateHome(dt, t);
    renderer.render(homeScene, homeCam);
  }
}

renderTopbar();
renderParty();
refreshLineup(null);
resize();
frame();
window.__FL = { G, P, Wp, input, profile, startTraining, fire }; // handy for debugging in the console
