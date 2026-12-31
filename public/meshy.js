// Meshy AI models: GLBs made by tools/meshy.py replace the procedural vehicle meshes.
// public/models/index.json lists what's been generated; anything missing keeps its procedural look.
// The procedural group stays the source of truth (turret/gunPivot/muzzle still drive aiming), we just
// hide its meshes and fit the GLB into the space they took up. Add ?meshy=0 to the URL to turn this off.
import * as THREE from '/vendor/three/three.module.js';
import { GLTFLoader } from '/vendor/three-addons/loaders/GLTFLoader.js';

let entries = null;
const off = new URLSearchParams(location.search).get('meshy') === '0';
const indexReady = off ? Promise.resolve() : fetch('/models/index.json')
  .then((r) => (r.ok ? r.json() : {})).catch(() => ({}))
  .then((j) => { entries = (j && j.models) || {}; });
const loader = new GLTFLoader();
const loading = new Map(); // key -> Promise<scene | null>
const ready = new Map();   // key -> scene, so already-loaded models apply on the same frame

function load(key) {
  if (!loading.has(key)) loading.set(key, new Promise((res) => loader.load('/models/' + entries[key].file,
    (gltf) => { ready.set(key, gltf.scene); res(gltf.scene); },
    undefined,
    (err) => { console.warn(`Meshy model ${key} failed to load`, err); res(null); })));
  return loading.get(key);
}
function whenLoaded(key, fn) {
  if (ready.has(key)) return fn(ready.get(key));
  load(key).then((s) => s && fn(s));
}

// Meshes under root, not descending into `skip`.
function meshesUnder(root, skip, out = []) {
  for (const c of root.children) {
    if (c === skip || c.userData.meshy) continue;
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
  const obj = scene.clone(true), pivot = new THREE.Group();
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
  const s = (e.fit === 'length' ? ts.z / ss.z : e.fit === 'width' ? ts.x / ss.x : Math.min(ts.x / ss.x, ts.y / ss.y, ts.z / ss.z)) * (e.scale || 1);
  // 'origin' puts the model's bulk (vertex average, which a thin barrel barely moves) on root's pivot.
  const sc = e.anchor === 'origin' ? centroid(obj) : src.getCenter(new THREE.Vector3());
  const tc = e.anchor === 'origin' ? new THREE.Vector3() : box.getCenter(new THREE.Vector3());
  pivot.scale.setScalar(s);
  pivot.position.set(tc.x - sc.x * s, box.min.y - src.min.y * s + (e.y || 0) * s, tc.z - sc.z * s);
  pivot.userData.meshy = true;
  root.add(pivot);
}

// Swap a vehicle group built by makeVehicle for its Meshy model(s). Safe to call before anything loads.
export function meshify(g, type, teamHex) {
  const go = () => {
    const tint = teamHex ? new THREE.Color(teamHex) : null, turret = g.userData.turret;
    const tk = type + '.turret', main = entries[type];
    // Turrets match the procedural turret's width and sit on its pivot, so a long barrel doesn't shrink or shift them.
    const tur = turret && entries[tk] && { fit: 'width', anchor: 'origin', ...entries[tk] };
    if (tur) whenLoaded(tk, (s) => place(s, tur, turret, meshesUnder(turret), tint));
    if (main) whenLoaded(type, (s) => place(s, main, g, meshesUnder(g, main.replace === 'body' ? turret : null), tint));
  };
  if (entries) go(); else indexReady.then(go);
  return g;
}

