// Meshy AI models: GLBs made by tools/meshy.py replace the procedural vehicle, gun and soldier meshes.
// public/models/index.json lists what's been generated; anything missing keeps its procedural look.
// The procedural group stays the source of truth (turret/gunPivot/muzzle still drive aiming), we just
// hide its meshes and fit the GLB into the space they took up. Add ?meshy=0 to the URL to turn this off.
import * as THREE from '/vendor/three/three.module.js';
import { GLTFLoader } from '/vendor/three-addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from '/vendor/three-addons/utils/SkeletonUtils.js';

let entries = null;
const off = new URLSearchParams(location.search).get('meshy') === '0';
const indexReady = off ? Promise.resolve() : fetch('/models/index.json')
  .then((r) => (r.ok ? r.json() : {})).catch(() => ({}))
  .then((j) => { entries = (j && j.models) || {}; });
const loader = new GLTFLoader();
const loading = new Map(); // key -> Promise<scene | null>
const ready = new Map();   // key -> scene, so already-loaded models apply on the same frame
const clips = new Map();   // key -> animation clips (rigged models only)

function load(key) {
  if (!loading.has(key)) loading.set(key, new Promise((res) => loader.load('/models/' + entries[key].file,
    (gltf) => { clips.set(key, gltf.animations); ready.set(key, gltf.scene); res(gltf.scene); },
    undefined,
    (err) => { console.warn(`Meshy model ${key} failed to load`, err); res(null); })));
  return loading.get(key);
}
// Calls fn with every key's scene (null if it failed), right away if they're all loaded already.
function whenLoaded(keys, fn) {
  if (keys.every((k) => ready.has(k))) return fn(keys.map((k) => ready.get(k)));
  Promise.all(keys.map(load)).then(fn);
}

// Meshes under root, not descending into `skip` (one object or a list).
function meshesUnder(root, skip, out = []) {
  for (const c of root.children) {
    if (c === skip || (Array.isArray(skip) && skip.includes(c)) || c.userData.meshy) continue;
    if (c.isMesh) out.push(c);
    meshesUnder(c, skip, out);
  }
  return out;
}
// Bounding box of the visible meshes in root's local space.
function localBox(root, meshes) {
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert(), m = new THREE.Matrix4(), b = new THREE.Box3(), box = new THREE.Box3();
  for (const o of meshes) {
    if (!o.visible) continue;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    box.union(b.copy(o.geometry.boundingBox).applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld)));
  }
  return box;
}

function centroid(obj) {
  const c = new THREE.Vector3(), v = new THREE.Vector3(); let n = 0;
  obj.traverse((o) => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += 4, n++) c.add(v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld));
  });
  return n ? c.divideScalar(n) : c;
}

function place(scene, e, root, meshes, tint) {
  const box = localBox(root, meshes);
  if (box.isEmpty()) return;
  for (const o of meshes) o.visible = false;
  const obj = e.skinned ? cloneSkinned(scene) : scene.clone(true), pivot = new THREE.Group();
  obj.rotation.y = e.rotY ?? -Math.PI / 2; // Meshy models come out facing -X; the game's vehicles face -Z
  obj.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    // Every copy gets its own material: wrecks darken theirs, and the team tint is per copy.
    o.material = o.material.clone();
    if (tint && o.material.color) o.material.color.lerp(tint, e.tint ?? 0.3);
  });
  pivot.add(obj); pivot.updateMatrixWorld(true);
  const src = new THREE.Box3().setFromObject(obj), ss = src.getSize(new THREE.Vector3()), ts = box.getSize(new THREE.Vector3());
  if (e.maxWidth) ts.x = Math.min(ts.x, e.maxWidth);
  const s = (e.fit === 'length' ? ts.z / ss.z : e.fit === 'width' ? ts.x / ss.x : e.fit === 'height' ? ts.y / ss.y : Math.min(ts.x / ss.x, ts.y / ss.y, ts.z / ss.z)) * (e.scale || 1);
  // 'origin' puts the model's bulk (vertex average, which a thin barrel barely moves) on root's pivot.
  const sc = e.anchor === 'origin' ? centroid(obj) : src.getCenter(new THREE.Vector3());
  const tc = e.anchor === 'origin' ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());
  pivot.scale.setScalar(s);
  pivot.position.set(tc.x - sc.x * s, box.min.y - src.min.y * s + (e.y || 0) * s, tc.z - sc.z * s);
  pivot.userData.meshy = true;
  root.add(pivot);
  return pivot;
}

// Moves the turret down (or up) onto the Meshy hull's deck and returns how wide the turret may be.
// Deck height is a high percentile of the hull's vertex heights near the turret, so antennas don't count.
function seatTurret(g, hull, turret) {
  g.updateWorldMatrix(true, true);
  const inv = g.matrixWorld.clone().invert(), m = new THREE.Matrix4(), v = new THREE.Vector3(), box = new THREE.Box3().setFromObject(hull);
  box.applyMatrix4(inv);
  const size = box.getSize(new THREE.Vector3()), ys = [];
  hull.traverse((o) => {
    if (!o.isMesh) return;
    m.multiplyMatrices(inv, o.matrixWorld);
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += 2) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      if (Math.abs(v.x - turret.position.x) < size.x * 0.3 && Math.abs(v.z - turret.position.z) < size.z * 0.25) ys.push(v.y);
    }
  });
  if (ys.length > 20) { ys.sort((a, b) => a - b); turret.position.y = ys[Math.floor(ys.length * 0.97)]; }
  return size.x * 0.75;
}

// Swap a vehicle group built by makeVehicle for its Meshy model(s). Safe to call before anything loads.
export function meshify(g, type, teamHex) {
  const go = () => {
    const tint = teamHex ? new THREE.Color(teamHex) : null, turret = g.userData.turret;
    const tk = type + '.turret', main = entries[type];
    // Turrets match the procedural turret's width and sit on its pivot, so a long barrel doesn't shrink or shift them.
    const tur = turret && entries[tk] && { fit: 'width', anchor: 'origin', ...entries[tk] };
    const keys = [main && type, tur && tk].filter(Boolean);
    if (!keys.length) return;
    whenLoaded(keys, (scenes) => {
      const [hullScene, turScene] = main ? scenes : [null, scenes[0]];
      const hull = hullScene && place(hullScene, main, g, meshesUnder(g, main.replace === 'body' ? turret : null), tint);
      // With both parts, the turret is fitted to the Meshy hull it sits on rather than the procedural one.
      const fit = hull && main.replace === 'body' ? { maxWidth: seatTurret(g, hull, turret) } : {};
      if (turScene) place(turScene, { ...tur, ...fit }, turret, meshesUnder(turret), tint);
    });
  };
  if (entries) go(); else indexReady.then(go);
  return g;
}

// Guns: 'gun.<weapon id>' replaces makeGun's meshes. The muzzle object stays where it was.
// onMeshy lets the caller (gun skins) restyle the model if it arrives after the gun was built.
export function meshifyGun(g, id) {
  const go = () => {
    // Match the procedural gun's length: Meshy guns run taller (magazines, sights), so 'contain' would shrink them.
    const e = entries['gun.' + id] && { fit: 'length', ...entries['gun.' + id] };
    if (e) whenLoaded(['gun.' + id], ([sc]) => {
      const pivot = sc && place(sc, e, g, meshesUnder(g), null);
      if (pivot && g.userData.onMeshy) g.userData.onMeshy(pivot);
    });
  };
  if (entries) go(); else indexReady.then(go);
  return g;
}

// ---------- Soldiers ----------
// The rigged Meshy commando replaces nearby soldiers; far ones keep the cheap procedural body.
// The procedural groups still drive everything: the gun holder follows the Meshy right hand,
// the head group (and any hat) follows the Meshy head, and body.rotation still does the death fall.
const SOLDIER_NEAR = 45;
const RUN_SPEED = 7.5;
const CHEST_Y = 1.3; // height of the blocky soldier's chest, which the accessories were placed around
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _ax = new THREE.Vector3();
let soldierClips = null; // role -> clip, built once from the GLB

function roleClips() {
  if (soldierClips) return soldierClips;
  const all = clips.get('soldier') || [], names = entries.soldier.anims || {}, norm = (x) => x.toLowerCase().replace(/[^a-z0-9]/g, '');
  soldierClips = {};
  Object.entries(names).forEach(([role, name], i) => {
    const clip = all.find((c) => norm(c.name).includes(norm(name)) || norm(name).includes(norm(c.name))) || all[i];
    if (!clip) return;
    // Keep the animation in place: freeze the hips' horizontal travel but keep their height (crouch, bob).
    const c = clip.clone();
    for (const t of c.tracks) {
      if (!/hips\.position$/i.test(t.name)) continue;
      for (let k = 3; k < t.values.length; k += 3) { t.values[k] = t.values[0]; t.values[k + 2] = t.values[2]; }
    }
    soldierClips[role] = c;
  });
  return soldierClips;
}

function buildSoldier(root) {
  const u = root.userData, m = u.meshy, e = { fit: 'height', anchor: 'origin', rotY: Math.PI, tint: 0.4, ...entries.soldier, skinned: true };
  const keep = new Set([...(u.hats || []), ...(u.gear || [])]);
  const proc = meshesUnder(u.body, [u.gunHolder, u.flagSlot]).filter((o) => !keep.has(o));
  // Fit to the standing procedural body (measured before any crouch or fall).
  const saved = [u.body.position.y, u.body.rotation.x]; u.body.position.y = 0; u.body.rotation.x = 0;
  const pivot = place(ready.get('soldier'), e, u.body, proc, m.tint);
  u.body.position.y = saved[0]; u.body.rotation.x = saved[1];
  if (!pivot) return;
  const bones = {};
  pivot.traverse((o) => {
    if (!o.isBone) return;
    const n = o.name.toLowerCase().replace(/^mixamorig/, '').replace(/^.*[:_]/, ''); // GLTFLoader drops the ':' in 'mixamorig:Head'
    if (n === 'righthand') bones.hand = o; else if (n === 'head') bones.head = o;
    else if (n === 'spine1' || (n === 'spine' && !bones.spine)) bones.spine = o;
    else if (n === 'spine2') bones.chest = o;
  });
  const mixer = new THREE.AnimationMixer(pivot), actions = {};
  for (const [role, clip] of Object.entries(roleClips())) actions[role] = mixer.clipAction(clip);
  if (bones.spine) bones.spineRest = bones.spine.quaternion.clone();
  Object.assign(m, { pivot, proc, bones, mixer, actions, cur: null, headPos: u.head.position.clone(), gunPos: u.gunHolder.position.clone(),
    gearPos: (u.gearRoots || []).map((o) => o.position.clone()) });
}

function setMeshyBody(root, on) {
  const u = root.userData, m = u.meshy;
  if (m.on === on) return;
  m.on = on; m.pivot.visible = on;
  for (const o of m.proc) o.visible = !on;
  for (const o of u.hats || []) if (o.userData.stdHelmet) o.visible = !on; // the commando has his own helmet
  if (!on) {
    u.head.position.copy(m.headPos); u.gunHolder.position.copy(m.gunPos);
    (u.gearRoots || []).forEach((o, i) => o.position.copy(m.gearPos[i]));
  }
}

// Marks a soldier for the Meshy body; call animateSoldier every frame to show and drive it.
export function meshifySoldier(root, teamHex) {
  root.userData.meshy = { tint: teamHex ? new THREE.Color(teamHex) : null, on: false };
  const go = () => { if (entries.soldier) load('soldier'); };
  if (entries) go(); else indexReady.then(go);
  return root;
}

// s: { dist, moving, speed, crouch (0-1), pitch, alive }. Returns true while the Meshy body is showing.
export function animateSoldier(root, s, dt) {
  const u = root.userData, m = u.meshy;
  if (!m) return false;
  const near = s.dist < SOLDIER_NEAR && ready.has('soldier');
  if (near && !m.pivot) buildSoldier(root);
  if (!m.pivot) return false;
  setMeshyBody(root, near);
  if (!near) return false;
  const role = !s.alive ? m.cur : s.crouch > 0.5 ? 'crouch' : !s.moving ? 'idle' : s.speed > RUN_SPEED ? 'run' : 'walk';
  const next = m.actions[role] || m.actions.idle;
  if (next && next !== m.actions[m.cur]) {
    const prev = m.actions[m.cur];
    next.reset().play();
    if (prev) next.crossFadeFrom(prev, 0.2, false);
    m.cur = m.actions[role] ? role : 'idle';
  }
  // Frozen when dead (body.rotation does the fall), when crouched and still, and for idle, which holds
  // the rifle-aim clip's first frame as the standing pose.
  for (const [r, a] of Object.entries(m.actions)) a.timeScale = !s.alive || r === 'idle' || (r === 'crouch' && !s.moving) ? 0 : 1;
  // The aim bend is added on top of the clip, so start from the rest pose in case no clip drives the spine.
  if (m.bones.spine) m.bones.spine.quaternion.copy(m.bones.spineRest);
  m.mixer.update(dt);
  u.body.position.y = 0; // the clips crouch and bob on their own
  const b = m.bones;
  if (b.spine) {
    // Aim pitch: bend the spine about the soldier's right axis, on top of the clip.
    root.getWorldQuaternion(_q); _ax.set(1, 0, 0).applyQuaternion(_q);
    b.spine.parent.getWorldQuaternion(_q); _ax.applyQuaternion(_q.invert());
    b.spine.quaternion.premultiply(_q.setFromAxisAngle(_ax, s.pitch * 0.8));
  }
  root.updateMatrixWorld(true); // this frame's pose and position, before reading the hand and head
  u.upper.rotation.x = s.pitch * 0.8; // the gun tilts with the spine bend, not the procedural arm angle
  root.updateMatrixWorld(true);
  if (b.hand) { b.hand.getWorldPosition(_v); u.gunHolder.position.copy(u.upper.worldToLocal(_v)); u.gunHolder.position.y += 0.03; }
  if (b.head) { b.head.getWorldPosition(_v); u.head.position.copy(u.body.worldToLocal(_v)); u.head.position.y += 0.04; }
  // Accessories (bandolier, radio, cape...) were placed around the blocky chest; move them with the Meshy chest.
  const chest = b.chest || b.spine;
  if (chest && u.gearRoots && u.gearRoots.length) {
    chest.getWorldPosition(_v); u.body.worldToLocal(_v).sub(_ax.set(0, CHEST_Y, 0));
    u.gearRoots.forEach((o, i) => o.position.copy(m.gearPos[i]).add(_v));
  }
  return true;
}
