// Skies, image-based lighting and the war-torn home backdrop.
// makeSky: a gradient dome with a sun glow and drifting clouds; its horizon matches the fog so the edge of
// the world blends in. skyEnvironment turns a sky into scene.environment, which gives PBR materials
// (the Meshy models especially) proper reflections instead of looking flat and dark.
import * as THREE from '/vendor/three/three.module.js';

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww; // always at the far plane
}`;
const SKY_FRAG = /* glsl */ `
uniform vec3 top, horizon, ground, sunDir, sunColor, cloudColor;
uniform float clouds, time;
varying vec3 vDir;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = h > 0.0 ? mix(horizon, top, pow(clamp(h, 0.0, 1.0), 0.55)) : mix(horizon, ground, smoothstep(0.0, -0.25, h));
  float s = max(dot(d, sunDir), 0.0);
  col += sunColor * (pow(s, 900.0) * 6.0 + pow(s, 40.0) * 0.35 + pow(s, 6.0) * 0.12);
  if (clouds > 0.0 && h > 0.0) {
    vec2 uv = d.xz / (h + 0.12) * 1.4 + vec2(time * 0.004, time * 0.0015);
    float c = smoothstep(0.48, 0.82, fbm(uv)) * smoothstep(0.0, 0.18, h) * clouds;
    vec3 lit = mix(cloudColor, sunColor, pow(s, 4.0) * 0.5);
    col = mix(col, lit, c * 0.85);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// opts: { top, horizon, ground, sunDir (Vector3), sunColor, cloudColor, clouds (0-1), radius }
export function makeSky(opts) {
  const c = (x) => new THREE.Color(x);
  const uniforms = {
    top: { value: c(opts.top) }, horizon: { value: c(opts.horizon) }, ground: { value: c(opts.ground) },
    sunDir: { value: opts.sunDir.clone().normalize() }, sunColor: { value: c(opts.sunColor) },
    cloudColor: { value: c(opts.cloudColor || '#ffffff') }, clouds: { value: opts.clouds ?? 0.6 }, time: { value: 0 },
  };
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(opts.radius || 400, 32, 16),
    new THREE.ShaderMaterial({ uniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false }));
  mesh.frustumCulled = false; mesh.renderOrder = -1;
  mesh.onBeforeRender = (r, s, cam) => { mesh.position.copy(cam.position); mesh.updateMatrixWorld(); };
  mesh.userData.uniforms = uniforms;
  return mesh;
}

// Zenith colour per map theme: [colour, how far the horizon colour moves toward it].
// Clear daytime maps go blue overhead; overcast, sunset and evening maps keep their mood.
const ZENITH = { grass: ['#3c6db0', 0.55], sand: ['#4a7fc0', 0.6], ocean: ['#2f6fc0', 0.55], beach: ['#4a6f98', 0.45], city: ['#5a6878', 0.3],
  jungle: ['#4a7aa0', 0.4], canyon: ['#a8482a', 0.35], docks: ['#25264a', 0.55], snow: ['#7d8fa8', 0.3] };

// Sky colours for a map theme: the horizon is the theme's fog colour, so the edge of the world blends into it.
export function themeSky(th, sunPos, key) {
  const horizon = new THREE.Color(th.sky), [zc, zk] = ZENITH[key] || ['#3c6db0', 0.5];
  const top = horizon.clone().lerp(new THREE.Color(zc), zk);
  const ground = new THREE.Color(th.hemi[1]).lerp(horizon, 0.5);
  return makeSky({
    top, horizon, ground, sunDir: sunPos.clone().normalize(), sunColor: th.sun[0],
    cloudColor: horizon.clone().lerp(new THREE.Color('#ffffff'), 0.55), clouds: th.snow ? 0.8 : th.redRock || th.deco === 'rocks' ? 0.35 : 0.6,
  });
}

// Large soft patches of lighter and darker ground, baked into vertex colours (so fog still blends them).
export function tintGround(geo, seed = 1) {
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  const n = (x, y) => Math.sin(x * 0.021 + seed) * Math.cos(y * 0.017 - seed) + 0.5 * Math.sin(x * 0.053 + y * 0.041 + seed * 3);
  for (let i = 0; i < pos.count; i++) {
    const v = 0.9 + 0.1 * n(pos.getX(i), pos.getY(i)), w = 0.97 + 0.03 * Math.sin(pos.getX(i) * 0.09 + pos.getY(i) * 0.07);
    col.set([v * w, v, v * (2 - w)], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

// Grass tufts scattered over the map, off the lanes and out of buildings. One instanced draw call.
export function grassTufts(map, color, count, canvasTex) {
  const tex = canvasTex(128, (c, S) => {
    c.clearRect(0, 0, S, S);
    for (let i = 0; i < 22; i++) {
      const x = S * (0.15 + Math.random() * 0.7), h = S * (0.45 + Math.random() * 0.5), lean = (Math.random() - 0.5) * S * 0.35;
      c.strokeStyle = `rgba(${200 + Math.random() * 55},${220 + Math.random() * 35},${170 + Math.random() * 40},1)`; c.lineWidth = 2 + Math.random() * 3;
      c.beginPath(); c.moveTo(x, S); c.quadraticCurveTo(x + lean * 0.3, S - h * 0.6, x + lean, S - h); c.stroke();
    }
  }, true, 1);
  const quad = new THREE.PlaneGeometry(1, 0.8); quad.translate(0, 0.4, 0);
  const parts = [0, Math.PI / 3, -Math.PI / 3].map((a) => quad.clone().rotateY(a));
  const geo = mergeGeos(parts);
  const mat = new THREE.MeshLambertMaterial({ map: tex, color, alphaTest: 0.5, side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(geo, mat, count), m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const blocked = (x, z) => map.lanes.some((lz) => Math.abs(z - lz) < 3.6) || map.boxes.some((b) => Math.abs(x - b.x) < b.w / 2 + 0.4 && Math.abs(z - b.z) < b.d / 2 + 0.4);
  let n = 0;
  for (let tries = 0; n < count && tries < count * 4; tries++) {
    const x = (Math.random() * 2 - 1) * map.hx, z = (Math.random() * 2 - 1) * map.hz;
    if (blocked(x, z)) continue;
    const k = 0.6 + Math.random() * 0.8;
    m.compose(p.set(x, 0, z), q.setFromAxisAngle(up, Math.random() * Math.PI), sc.set(k, k * (0.8 + Math.random() * 0.5), k));
    mesh.setMatrixAt(n++, m);
  }
  mesh.count = n; mesh.receiveShadow = true;
  return mesh;
}
function mergeGeos(list) {
  const out = new THREE.BufferGeometry(), attrs = ['position', 'normal', 'uv'], idx = [];
  let off = 0;
  for (const name of attrs) out.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list.reduce((a, gg) => a + gg.attributes[name].array.length, 0)), list[0].attributes[name].itemSize));
  const fill = { position: 0, normal: 0, uv: 0 };
  for (const gg of list) {
    for (const name of attrs) { out.attributes[name].array.set(gg.attributes[name].array, fill[name]); fill[name] += gg.attributes[name].array.length; }
    for (const i of gg.index.array) idx.push(i + off);
    off += gg.attributes.position.count;
  }
  out.setIndex(idx);
  return out;
}

let pmrem = null;
// A blurred cube map of the sky, for scene.environment. Rendered once per map.
export function skyEnvironment(renderer, sky) {
  pmrem = pmrem || new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const s = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), sky.material);
  envScene.add(s);
  const rt = pmrem.fromScene(envScene, 0.04, 0.1, 200);
  s.geometry.dispose();
  return rt.texture;
}

// ---------- Home screen: a battlefield at night behind the squad ----------
// deps: { glowTex, smokeTex, canvasTex, makeVehicle, dirtTex }. Returns update(dt, t).
export function buildWarBackdrop(scene, renderer, deps) {
  const g = new THREE.Group(); scene.add(g);
  const fx = { fires: [], smoke: [], lights: [] };

  // Sky: smoke-dark overhead, burning orange haze along the horizon.
  const sky = makeSky({ top: '#05070c', horizon: '#4f210e', ground: '#0d0907', sunDir: new THREE.Vector3(0.35, 0.04, -1), sunColor: '#ff6a1f', cloudColor: '#1a1210', clouds: 0.9, radius: 90 });
  g.add(sky); fx.sky = sky;
  scene.environment = skyEnvironment(renderer, makeSky({ top: '#1a2236', horizon: '#7a3c1c', ground: '#140e0a', sunDir: new THREE.Vector3(0.35, 0.1, -1), sunColor: '#ff8a3a', clouds: 0, radius: 50 }));
  scene.environmentIntensity = 0.55;

  // Ruined skyline on a curved backdrop: broken buildings, a crane, glowing windows and fires at street level.
  const skyline = deps.canvasTex(1024, (c, S) => {
    c.clearRect(0, 0, S, S);
    const H = S, base = H * 0.98;
    let x = 0;
    while (x < S) {
      const w = 14 + Math.random() * 36, h = H * (0.12 + Math.random() * 0.42); // narrow: the texture repeats 3x around a wide arc
      c.fillStyle = `rgb(${12 + Math.random() * 10},${9 + Math.random() * 6},${8 + Math.random() * 6})`;
      c.beginPath(); c.moveTo(x, base);
      // mostly flat roofs with the odd shell-hole bitten out of them
      const steps = 2 + (Math.random() * 3) | 0, hole = Math.random() < 0.45 ? 1 + (Math.random() * (steps - 1)) | 0 : -1;
      for (let i = 0; i <= steps; i++) c.lineTo(x + (w * i) / steps, base - h + (i === hole ? h * (0.2 + Math.random() * 0.25) : (Math.random() - 0.5) * h * 0.06));
      c.lineTo(x + w, base); c.closePath(); c.fill();
      for (let i = 0; i < w * h / 900; i++) {
        if (Math.random() < 0.7) continue;
        c.fillStyle = `rgba(255,${120 + Math.random() * 80},40,${0.25 + Math.random() * 0.6})`;
        c.fillRect(x + 3 + Math.random() * (w - 7), base - h * 0.85 + Math.random() * h * 0.75, 2, 4);
      }
      x += w + Math.random() * 6;
    }
    // a crane silhouette
    c.fillStyle = '#0c0907'; const cx = S * 0.72;
    c.fillRect(cx, base - H * 0.62, 5, H * 0.62); c.fillRect(cx - 50, base - H * 0.62, 110, 5); c.fillRect(cx + 45, base - H * 0.62, 2, 60);
    // fire glow along the streets
    for (let i = 0; i < 26; i++) {
      const fx0 = Math.random() * S, r = 12 + Math.random() * 35, gr = c.createRadialGradient(fx0, base, 0, fx0, base, r);
      gr.addColorStop(0, 'rgba(255,150,40,.8)'); gr.addColorStop(0.4, 'rgba(255,80,20,.35)'); gr.addColorStop(1, 'rgba(255,60,10,0)');
      c.fillStyle = gr; c.fillRect(fx0 - r, base - r, r * 2, r);
    }
  });
  skyline.repeat.set(3, 1);
  const back = new THREE.Mesh(new THREE.CylinderGeometry(42, 42, 16, 64, 1, true, Math.PI - 1.35, 2.7),
    new THREE.MeshBasicMaterial({ map: skyline, transparent: true, side: THREE.DoubleSide, fog: false, toneMapped: false, depthWrite: false }));
  back.position.y = 7.2; back.renderOrder = 0; g.add(back);

  // Fires on the horizon (glow sprites) and two burning points closer in, each with a flickering light.
  const fireSprite = (pos, size, light) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: deps.glowTex, color: '#ff7a2a', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
    sp.position.copy(pos); sp.scale.setScalar(size); g.add(sp);
    let pl = null;
    if (light) { pl = new THREE.PointLight('#ff6a24', light, 22, 1.6); pl.position.copy(pos).add(new THREE.Vector3(0, 1, 0)); g.add(pl); }
    fx.fires.push({ sp, pl, size, base: light || 0, seed: Math.random() * 100 });
  };
  for (let i = 0; i < 9; i++) { const a = Math.PI + (Math.random() - 0.5) * 2.4; fireSprite(new THREE.Vector3(Math.sin(a) * 38, 0.8 + Math.random(), Math.cos(a) * 38), 5 + Math.random() * 6, 0); }
  fireSprite(new THREE.Vector3(-8.5, 1.4, -10), 4, 35);
  fireSprite(new THREE.Vector3(9.5, 0.9, -12), 3, 25);

  // Smoke rising from the fires.
  const smokeSources = [new THREE.Vector3(-8.5, 1.5, -10), new THREE.Vector3(9.5, 1, -12), new THREE.Vector3(-20, 2, -34), new THREE.Vector3(14, 2, -36), new THREE.Vector3(2, 2, -40)];
  for (let i = 0; i < 40; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: deps.smokeTex, color: '#2a2422', transparent: true, depthWrite: false, opacity: 0 }));
    g.add(sp);
    fx.smoke.push({ sp, src: smokeSources[i % smokeSources.length], t: Math.random() });
  }

  // Embers drifting up through the scene.
  const N = 260, pos = new Float32Array(N * 3), vel = [];
  for (let i = 0; i < N; i++) { pos.set([(Math.random() - 0.5) * 30, Math.random() * 9, -2 - Math.random() * 22], i * 3); vel.push(0.3 + Math.random() * 0.8); }
  const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const embers = new THREE.Points(eg, new THREE.PointsMaterial({ color: '#ffa040', size: 0.07, map: deps.glowTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  g.add(embers); fx.embers = { pts: embers, vel };

  // Distant artillery: a light and a flash on the horizon that fire every few seconds.
  const flashLight = new THREE.PointLight('#ffb070', 0, 120, 1.2); flashLight.position.set(0, 8, -36); g.add(flashLight);
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: deps.glowTex, color: '#ffd8a0', blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, opacity: 0 }));
  flash.scale.setScalar(14); g.add(flash);
  fx.flash = { light: flashLight, sp: flash, next: 2, k: 0 };

  // Searchlights sweeping the sky.
  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying float vY; void main(){ vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'varying float vY; void main(){ gl_FragColor = vec4(vec3(0.75,0.82,1.0) * pow(1.0 - vY, 1.6) * 0.2, 1.0); }', // brightest at the lamp
  });
  fx.beams = [-16, 12].map((x, i) => {
    const pivot = new THREE.Group(); pivot.position.set(x, 0, -36);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 0.4, 60, 24, 1, true), beamMat);
    cone.geometry.translate(0, 30, 0); // narrow end at the pivot, widening upward
    pivot.add(cone); g.add(pivot);
    return { pivot, seed: i * 2.3 };
  });

  // Foreground: muddy ground, sandbag walls, barbed wire, crates and a burned-out tank.
  const sandMat = new THREE.MeshStandardMaterial({ color: '#4d4130', roughness: 1 });
  const bag = new THREE.BoxGeometry(0.85, 0.3, 0.45);
  const wall = (cx, cz, r, a0, a1, rows) => {
    for (let row = 0; row < rows; row++) for (let a = a0; a <= a1; a += 0.9 / r) {
      const m = new THREE.Mesh(bag, sandMat), aa = a + (row % 2) * 0.45 / r;
      m.position.set(cx + Math.sin(aa) * r, 0.15 + row * 0.28, cz + Math.cos(aa) * r); m.rotation.y = aa; // long side along the wall
      m.rotation.z = (Math.random() - 0.5) * 0.08; m.scale.y = 0.85 + Math.random() * 0.3; m.castShadow = m.receiveShadow = true; g.add(m);
    }
  };
  wall(0, 2.5, 8.5, Math.PI - 0.9, Math.PI + 0.9, 3);
  wall(-6.5, -6, 2.4, Math.PI - 1.4, Math.PI + 1.4, 2);
  wall(7, -7, 2.2, Math.PI - 1.2, Math.PI + 1.2, 2);
  const wireMat = new THREE.MeshStandardMaterial({ color: '#5a5550', metalness: 0.7, roughness: 0.5 });
  const coil = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 160 }, (_, i) => {
    const a = i * 0.45; return new THREE.Vector3(i * 0.05, 0.35 + Math.sin(a) * 0.32, Math.cos(a) * 0.32);
  })), 400, 0.012, 4, false);
  for (const [x, z, ry] of [[-11, -3, 0.2], [3.5, -8.5, -0.1], [-3, -9.5, 0.15], [10.5, -2.5, -0.3]]) {
    const w = new THREE.Mesh(coil, wireMat); w.position.set(x, 0, z); w.rotation.y = ry; g.add(w);
  }
  const crateMat = new THREE.MeshStandardMaterial({ color: '#4a4a2e', roughness: 0.8 });
  for (const [x, z, s] of [[-5.2, -4.3, 0.6], [-4.6, -4.8, 0.5], [5.6, -4.6, 0.55], [6.2, -5.4, 0.7]]) {
    const cr = new THREE.Mesh(new THREE.BoxGeometry(s * 1.4, s, s), crateMat); cr.position.set(x, s / 2, z); cr.rotation.y = Math.random(); cr.castShadow = cr.receiveShadow = true; g.add(cr);
  }
  // Burned-out tank, built after the vehicle code exists and darkened like an in-game wreck.
  const wreck = deps.makeVehicle('htank', 1);
  wreck.position.set(-9.5, 0, -11.5); wreck.rotation.y = 0.9; wreck.scale.multiplyScalar(0.9);
  wreck.userData.turret.rotation.y = -0.7; wreck.userData.gunPivot.rotation.x = 0.12;
  const char = () => wreck.traverse((o) => { if (o.isMesh && !o.userData.charred) { o.material = o.material.clone(); o.material.color.multiplyScalar(0.28); o.userData.charred = true; } });
  char(); setTimeout(char, 1500); setTimeout(char, 5000); // again once its Meshy model has loaded
  g.add(wreck);

  return function update(dt, t) {
    sky.userData.uniforms.time.value = t;
    for (const f of fx.fires) {
      const k = 0.75 + 0.25 * Math.sin(t * 9 + f.seed) * Math.sin(t * 13.7 + f.seed * 2);
      f.sp.scale.setScalar(f.size * k); f.sp.material.opacity = 0.6 + 0.4 * k;
      if (f.pl) f.pl.intensity = f.base * k;
    }
    for (const s of fx.smoke) {
      s.t += dt * 0.07; if (s.t > 1) s.t -= 1;
      const k = s.t;
      s.sp.position.set(s.src.x + k * 3 + Math.sin(k * 6 + s.src.x) * 0.6, s.src.y + k * 14, s.src.z);
      s.sp.scale.setScalar(2 + k * 9);
      s.sp.material.opacity = Math.sin(k * Math.PI) * 0.55;
    }
    const p = fx.embers.pts.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let y = p.getY(i) + fx.embers.vel[i] * dt;
      if (y > 10) y = 0;
      p.setXYZ(i, p.getX(i) + Math.sin(t + i) * dt * 0.3, y, p.getZ(i));
    }
    p.needsUpdate = true;
    const fl = fx.flash;
    fl.next -= dt;
    if (fl.next <= 0) { fl.k = 1; fl.next = 2 + Math.random() * 5; fl.sp.position.set((Math.random() - 0.5) * 50, 2 + Math.random() * 3, -38); fl.light.position.copy(fl.sp.position).setY(8); }
    fl.k = Math.max(0, fl.k - dt * 3.5);
    fl.light.intensity = fl.k * 900; fl.sp.material.opacity = fl.k;
    for (const b of fx.beams) { b.pivot.rotation.z = Math.sin(t * 0.25 + b.seed) * 0.6; b.pivot.rotation.x = -0.35 + Math.sin(t * 0.17 + b.seed) * 0.15; }
  };
}
