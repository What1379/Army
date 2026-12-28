// FRONTLINE — shared rules: maps, guns, vehicles, physics helpers, and the authoritative match simulation (incl. bots).
// Used by server.js (require) and by the browser (window.FL) for offline training.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FL = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TEAM_SIZE = 15;
  const TICK = 1 / 20;
  const PHYS = { walk: 6, sprint: 9.2, ads: 3.4, crouch: 3.2, gravity: 24, jump: 8, eye: 1.62, crouchEye: 1.05, radius: 0.4, height: 1.85, step: 0.5, chute: 4 };
  const HEADSHOT = 1.8;

  const MODES = {
    ctf: { name: 'Capture the Flag', short: 'CTF', time: 600, capsToWin: 3, respawn: 5, desc: 'Steal the enemy flag and bring it home. First to 3 captures.' },
    warzone: { name: 'Warzone', short: 'WARZONE', time: 480, killsToWin: 150, respawn: 3, desc: 'Charge the enemy lines. First team to 150 eliminations.' },
    duel: { name: '1v1 Commander', short: '1V1', time: 600, killsToWin: 5, respawn: 4, desc: 'Recruit bots, tanks and planes. First to eliminate the enemy commander 5 times.' },
  };

  // ---------- Guns ----------
  // spread: radians of random cone (hip). range: full damage distance; beyond it damage is 60%.
  // av: damage multiplier against vehicles (default 0.12: small arms barely scratch armor).
  const WEAPONS = {
    pistol:  { name: 'M9 Sidearm',      cls: 'Pistol',  price: 0,    dmg: 26,  rate: 0.2,  auto: false, mag: 12,  reload: 1.3, spread: 0.014, range: 60,  zoom: 1.25, recoil: 0.02,  sound: 'pistol' },
    carbine: { name: 'Recruit Carbine', cls: 'Rifle',   price: 0,    dmg: 20,  rate: 0.12, auto: true,  mag: 25,  reload: 1.8, spread: 0.022, range: 80,  zoom: 1.45, recoil: 0.012, sound: 'rifle' },
    smg:     { name: 'Viper SMG',       cls: 'SMG',     price: 800,  dmg: 15,  rate: 0.065, auto: true, mag: 32,  reload: 1.6, spread: 0.032, range: 45,  zoom: 1.3,  recoil: 0.009, sound: 'smg', fast: 1.08 },
    shotgun: { name: 'Breacher 12G',    cls: 'Shotgun', price: 1000, dmg: 13,  pellets: 9, rate: 0.8, auto: false, mag: 6, reload: 2.4, spread: 0.075, range: 22, zoom: 1.2, recoil: 0.06, sound: 'shotgun' },
    rifle:   { name: 'Ranger AR',       cls: 'Rifle',   price: 1500, dmg: 24,  rate: 0.1,  auto: true,  mag: 30,  reload: 2.0, spread: 0.015, range: 100, zoom: 1.6,  recoil: 0.013, sound: 'rifle' },
    dmr:     { name: 'Marksman DMR',    cls: 'Marksman', price: 2200, dmg: 50, rate: 0.32, auto: false, mag: 12,  reload: 2.2, spread: 0.007, range: 150, zoom: 2.4,  recoil: 0.035, sound: 'dmr', av: 0.2 },
    sniper:  { name: 'Longbow .50',     cls: 'Sniper',  price: 3000, dmg: 115, rate: 1.25, auto: false, mag: 5,   reload: 3.0, spread: 0.003, range: 250, zoom: 5,    recoil: 0.09,  sound: 'sniper', scope: true, hipPenalty: 3, av: 0.3 },
    lmg:     { name: 'Hammer LMG',      cls: 'LMG',     price: 3500, dmg: 22,  rate: 0.08, auto: true,  mag: 100, reload: 4.2, spread: 0.028, range: 100, zoom: 1.45, recoil: 0.011, sound: 'lmg', fast: 0.86 },
    rocket:  { name: 'Thumper RPG',     cls: 'Launcher', price: 5000, dmg: 135, splash: 5.5, rate: 1.4, auto: false, mag: 1, reload: 2.6, spread: 0.004, range: 200, zoom: 1.3, recoil: 0.08, sound: 'rocket', projectile: 55, fast: 0.88, av: 2 },
    // Vehicle weapons (not sold in the shop).
    vcannon: { name: 'Tank Cannon', hidden: true, dmg: 150, splash: 3, rate: 2.6, mag: 1, projectile: 95, av: 1.2, sound: 'cannon', range: 250 },
    vmg:     { name: 'Coaxial MG',  hidden: true, dmg: 13, rate: 0.09, auto: true, mag: 999, spread: 0.02, range: 90, sound: 'lmg', av: 0.1 },
    pmg:     { name: 'Wing Guns',   hidden: true, dmg: 16, rate: 0.06, auto: true, mag: 999, spread: 0.022, range: 140, sound: 'smg', av: 0.35 },
    bomb:    { name: 'Bomb',        hidden: true, dmg: 230, splash: 7.5, rate: 1.1, mag: 1, projectile: 1, grav: 22, av: 1.2, sound: 'bomb', range: 0 },
  };
  const WEAPON_IDS = Object.keys(WEAPONS);
  const PRIMARIES = WEAPON_IDS.filter((w) => w !== 'pistol' && !WEAPONS[w].hidden);

  // ---------- Vehicles ----------
  const VEHICLES = {
    tank:  { name: 'Battle Tank',    hp: 1400, speed: 8.5, turn: 1.3, radius: 2.1, height: 2.5, respawn: 30, main: 'vcannon', alt: 'vmg' },
    plane: { name: 'Fighter-Bomber', hp: 520, minSpeed: 24, maxSpeed: 55, radius: 3.4, height: 1.6, respawn: 40, main: 'pmg', alt: 'bomb', ceiling: 110 },
  };
  const VEH_IDS = Object.keys(VEHICLES);

  // ---------- 1v1 recruits ----------
  const RECRUITS = {
    rifleman:  { name: 'Rifleman',       cost: 100, gun: 'rifle' },
    sniper:    { name: 'Sniper',         cost: 160, gun: 'sniper' },
    gunner:    { name: 'Heavy Gunner',   cost: 200, gun: 'lmg' },
    rocketeer: { name: 'Rocket Trooper', cost: 260, gun: 'rocket' },
    tank:      { name: 'Tank + crew',    cost: 650, veh: 'tank' },
    plane:     { name: 'Bomber + pilot', cost: 850, veh: 'plane' },
  };
  const RECRUIT_IDS = Object.keys(RECRUITS);
  const MAX_RECRUITS = 12;
  const ORDERS = ['follow', 'attack', 'defend'];

  // ---------- Maps ----------
  // Ground is y = 0. Team 0 (blue) on -x, team 1 (red) on +x. Boxes: [x, z, w (x size), d (z size), h, kind].
  // `quarter` boxes sit at x < 0, z < 0 and are mirrored over both axes; `center` boxes are mirrored over z only.
  const MAP_DEFS = {
    fields: {
      name: 'Green Fields', theme: 'grass', hx: 100, hz: 55, flagX: 72, spawn: [82, 96, 24],
      lanes: [-32, 0, 32], laneXs: [-75, -50, -25, 0, 25, 50, 75],
      quarter: [
        [-78, -10, 2, 8, 3, 'concrete'], [-55, -16, 12, 3, 2.6, 'container'], [-40, -20, 10, 8, 5, 'building'],
        [-65, -5, 2, 2, 1.4, 'crate'], [-70, -28, 2, 2, 2.2, 'crate'], [-48, -38, 2.5, 2.5, 1.4, 'crate'],
        [-62, -37, 6, 1, 1.1, 'sandbag'], [-20, -6, 2, 2, 1.4, 'crate'], [-28, -12, 1, 6, 1.1, 'sandbag'],
        [-30, -46, 12, 3, 2.6, 'container'], [-88, -40, 8, 8, 4.5, 'building'], [-12, -24, 4, 4, 2.2, 'crate'],
        [-85, -26, 1, 6, 1.1, 'sandbag'], [-60, -48, 3, 3, 2.2, 'crate'],
      ],
      center: [[0, -14, 6, 4, 4, 'concrete'], [0, -4, 2, 2, 1.4, 'crate'], [0, -44, 4, 4, 2.2, 'crate']],
      pads: [['tank', -91, -31], ['tank', -91, 31], ['plane', -94, 50]],
    },
    desert: {
      name: 'Desert Outpost', theme: 'sand', hx: 125, hz: 70, flagX: 92, spawn: [104, 120, 28],
      lanes: [-38, 0, 38], laneXs: [-100, -75, -50, -25, 0, 25, 50, 75, 100],
      quarter: [
        [-95, -12, 2, 10, 3, 'concrete'], [-70, -25, 14, 3, 2.6, 'container'], [-50, -46, 12, 10, 6, 'building'],
        [-40, -15, 3, 3, 2.2, 'crate'], [-25, -30, 6, 1, 1.1, 'sandbag'], [-75, -52, 4, 4, 2.2, 'crate'],
        [-105, -48, 10, 10, 5, 'building'], [-15, -56, 14, 3, 2.6, 'container'], [-60, -8, 1, 6, 1.1, 'sandbag'],
        [-30, -64, 8, 6, 3.5, 'rock'], [-85, -30, 5, 4, 2.5, 'rock'], [-12, -14, 3, 2, 1.4, 'crate'],
      ],
      center: [[0, -22, 8, 6, 5, 'rock'], [0, -52, 6, 6, 3, 'rock'], [0, -6, 2, 2, 1.4, 'crate']],
      pads: [['tank', -112, -33], ['tank', -112, 33], ['plane', -114, 58]],
    },
    town: {
      name: 'Ruined Town', theme: 'snow', hx: 90, hz: 60, flagX: 68, spawn: [76, 86, 22],
      lanes: [-30, 0, 30], laneXs: [-60, -40, -20, 0, 20, 40, 60],
      quarter: [
        [-60, -15, 10, 14, 7, 'building'], [-40, -45, 12, 14, 8, 'building'], [-35, -15, 8, 10, 6, 'building'],
        [-15, -18, 10, 8, 9, 'building'], [-15, -45, 8, 10, 5, 'building'], [-25, -5, 2, 2, 1.4, 'crate'],
        [-45, -3, 1, 4, 1.1, 'sandbag'], [-75, -12, 2, 8, 3, 'concrete'], [-80, -46, 10, 10, 6, 'building'],
        [-50, -26, 3, 2, 1.4, 'crate'], [-62, -36, 6, 1, 1.1, 'sandbag'],
      ],
      center: [[0, -10, 4, 4, 2.2, 'crate'], [0, -48, 10, 8, 10, 'building']],
      pads: [['tank', -84, -29], ['tank', -84, 29], ['plane', -86, 54]],
    },
  };

  function compileMap(id) {
    const d = MAP_DEFS[id];
    const boxes = [];
    const add = (x, z, w, dd, h, kind) => boxes.push({ x, z, w, d: dd, h, kind });
    add(0, -d.hz - 1, d.hx * 2 + 4, 2, 7, 'wall');
    add(0, d.hz + 1, d.hx * 2 + 4, 2, 7, 'wall');
    add(-d.hx - 1, 0, 2, d.hz * 2, 7, 'wall');
    add(d.hx + 1, 0, 2, d.hz * 2, 7, 'wall');
    for (const [x, z, w, dd, h, k] of d.quarter) { add(x, z, w, dd, h, k); add(x, -z, w, dd, h, k); add(-x, z, w, dd, h, k); add(-x, -z, w, dd, h, k); }
    for (const [x, z, w, dd, h, k] of d.center) { add(x, z, w, dd, h, k); add(x, -z, w, dd, h, k); }
    for (const b of boxes) {
      b.minx = b.x - b.w / 2; b.maxx = b.x + b.w / 2;
      b.minz = b.z - b.d / 2; b.maxz = b.z + b.d / 2;
      b.miny = 0; b.maxy = b.h;
    }
    const pads = [0, 1].map((t) => d.pads.map(([type, x, z]) => ({ type, x: t ? -x : x, z, yaw: t ? Math.PI / 2 : -Math.PI / 2 })));
    return Object.assign({}, d, { id, boxes, base: [{ x: -d.flagX, z: 0 }, { x: d.flagX, z: 0 }], pads });
  }
  const MAPS = {};
  for (const id of Object.keys(MAP_DEFS)) MAPS[id] = compileMap(id);
  const MAP_IDS = Object.keys(MAPS);

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  function blocked(map, x, z, r) {
    for (const b of map.boxes) if (x > b.minx - r && x < b.maxx + r && z > b.minz - r && z < b.maxz + r) return true;
    return false;
  }

  // Highest surface under a body's footprint that it can stand on (within a step of its feet).
  function groundHeight(map, x, z, y, r) {
    let g = 0;
    for (const b of map.boxes) {
      if (x + r <= b.minx || x - r >= b.maxx || z + r <= b.minz || z - r >= b.maxz) continue;
      if (b.maxy <= y + PHYS.step && b.maxy > g) g = b.maxy;
    }
    return g;
  }

  // Push a body (feet at p.y) out of any box it intersects horizontally.
  function collide(map, p, r) {
    for (const b of map.boxes) {
      if (p.y >= b.maxy - PHYS.step + 0.01 || p.y + PHYS.height <= b.miny) continue;
      const cx = clamp(p.x, b.minx, b.maxx), cz = clamp(p.z, b.minz, b.maxz);
      const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        p.x = cx + (dx / d) * r; p.z = cz + (dz / d) * r;
      } else {
        // Centre is inside the box: leave by the nearest face.
        const opts = [[p.x - b.minx, -1, 0], [b.maxx - p.x, 1, 0], [p.z - b.minz, 0, -1], [b.maxz - p.z, 0, 1]];
        opts.sort((a, c) => a[0] - c[0]);
        const [, ox, oz] = opts[0];
        if (ox) p.x = ox < 0 ? b.minx - r : b.maxx + r;
        else p.z = oz < 0 ? b.minz - r : b.maxz + r;
      }
    }
    p.x = clamp(p.x, -map.hx + r, map.hx - r);
    p.z = clamp(p.z, -map.hz + r, map.hz - r);
  }

  // True if a point is inside solid geometry (used for plane crashes).
  function solidAt(map, x, y, z) {
    if (y <= 0) return true;
    for (const b of map.boxes) if (x > b.minx && x < b.maxx && z > b.minz && z < b.maxz && y < b.maxy) return true;
    return false;
  }

  function rayBox(ox, oy, oz, dx, dy, dz, minx, miny, minz, maxx, maxy, maxz) {
    let tmin = 0, tmax = Infinity;
    const ax = [[ox, dx, minx, maxx], [oy, dy, miny, maxy], [oz, dz, minz, maxz]];
    for (const [o, d, lo, hi] of ax) {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return Infinity; continue; }
      let t1 = (lo - o) / d, t2 = (hi - o) / d;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return Infinity;
    }
    return tmin;
  }

  // Distance along a normalised ray to the first wall/ground, capped at max.
  function raycastWorld(map, o, d, max) {
    let t = max;
    if (d[1] < -1e-6) { const tg = -o[1] / d[1]; if (tg < t) t = tg; }
    for (const b of map.boxes) {
      const tb = rayBox(o[0], o[1], o[2], d[0], d[1], d[2], b.minx, b.miny, b.minz, b.maxx, b.maxy, b.maxz);
      if (tb < t) t = tb;
    }
    return t;
  }

  // Hitbox of a soldier with feet at (x, y, z): body + head. Crouching lowers both.
  function rayPlayer(o, d, x, y, z, max, crouch) {
    const neck = crouch ? 0.95 : 1.42;
    const tb = rayBox(o[0], o[1], o[2], d[0], d[1], d[2], x - 0.36, y, z - 0.36, x + 0.36, y + neck, z + 0.36);
    const th = rayBox(o[0], o[1], o[2], d[0], d[1], d[2], x - 0.24, y + neck, z - 0.24, x + 0.24, y + neck + 0.48, z + 0.24);
    if (th <= max && th <= tb) return { t: th, head: true };
    if (tb <= max) return { t: tb, head: false };
    return null;
  }

  // Rough hitbox for a vehicle (axis-aligned box around it).
  function rayVehicle(o, d, v, max) {
    const r = v.type === 'plane' ? 3.2 : 2.1, lo = v.type === 'plane' ? v.y - 0.6 : v.y, hi = v.type === 'plane' ? v.y + 1.4 : v.y + 2.5;
    const t = rayBox(o[0], o[1], o[2], d[0], d[1], d[2], v.x - r, lo, v.z - r, v.x + r, hi, v.z + r);
    return t <= max ? t : null;
  }

  function dirFrom(yaw, pitch) {
    const c = Math.cos(pitch);
    return [-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c];
  }

  function randomSpawn(map, team, rnd) {
    const sx = team === 0 ? -1 : 1, [x0, x1, zr] = map.spawn;
    for (let i = 0; i < 60; i++) {
      const x = sx * (x0 + rnd() * (x1 - x0)), z = (rnd() - 0.5) * 2 * zr;
      if (!blocked(map, x, z, 0.8)) return { x, y: 0, z, yaw: team === 0 ? -Math.PI / 2 : Math.PI / 2 };
    }
    return { x: sx * x1, y: 0, z: 0, yaw: team === 0 ? -Math.PI / 2 : Math.PI / 2 };
  }

  const BOT_NAMES = ['Hawk', 'Viper', 'Ghost', 'Bulldog', 'Rook', 'Maverick', 'Dutch', 'Sarge', 'Tank', 'Echo', 'Kilo', 'Bravo', 'Nomad', 'Spike', 'Rex',
    'Fox', 'Brick', 'Diesel', 'Ace', 'Hammer', 'Jinx', 'Rocco', 'Patch', 'Scout', 'Moose', 'Cobra', 'Blaze', 'Grit', 'Ranger', 'Duke', 'Mako', 'Wolf', 'Ozzy', 'Flint',
    'Bishop', 'Raven', 'Tex', 'Gunner', 'Dozer', 'Sparks', 'Junior', 'Mac', 'Hollywood', 'Lucky', 'Doc', 'Shadow', 'Chief', 'Ziggy', 'Boomer', 'Rhino'];
  const BOT_GUNS = ['carbine', 'carbine', 'smg', 'rifle', 'rifle', 'shotgun', 'dmr', 'sniper', 'lmg', 'smg', 'rifle'];

  const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };

  // ---------- Match ----------
  class Match {
    // opts: { mode, map, broadcast(type, data), send(cid, type, data), rnd? }
    constructor(opts) {
      this.mode = opts.mode in MODES ? opts.mode : 'ctf';
      this.cfg = MODES[this.mode];
      this.rnd = opts.rnd || Math.random;
      this.map = MAPS[opts.map] || MAPS[MAP_IDS[(this.rnd() * MAP_IDS.length) | 0]];
      this.broadcast = opts.broadcast;
      this.sendTo = opts.send;
      this.ents = [];
      this.vehicles = [];
      this.nextId = 1;
      this.time = 0;
      this.score = [0, 0];
      this.events = [];
      this.projectiles = [];
      this.over = false;
      this.winner = null;
      this.tickN = 0;
      this.rosterDirty = true;
      this.usedNames = new Set();
      this.cp = [300, 300];
      this.orders = ['attack', 'attack'];
      this.aiRecruitT = 0;
      this.assignT = 0;
      const B = this.map.base;
      this.flags = [0, 1].map((t) => ({ team: t, state: 0, x: B[t].x, z: B[t].z, carrier: 0, dropT: 0 }));
      if (this.mode === 'duel') {
        for (let t = 0; t < 2; t++) this.addBot(t, { commander: true, gun: 'rifle', name: 'Cmdr. ' + this.botName() });
      } else {
        for (let t = 0; t < 2; t++) for (let i = 0; i < TEAM_SIZE; i++) this.addBot(t);
        for (let t = 0; t < 2; t++) for (const p of this.map.pads[t]) this.spawnVehicle(p.type, t, p.x, p.z, p.yaw, { pad: p });
      }
    }

    botName() {
      for (let i = 0; i < 80; i++) {
        const n = BOT_NAMES[(this.rnd() * BOT_NAMES.length) | 0];
        if (!this.usedNames.has(n)) { this.usedNames.add(n); return n; }
      }
      return 'Bot' + this.nextId;
    }

    makeEnt(team, extra) {
      const sp = randomSpawn(this.map, team, this.rnd);
      const e = Object.assign({
        id: this.nextId++, team, x: sp.x, y: 0, z: sp.z, yaw: sp.yaw, pitch: 0, vy: 0,
        hp: 100, alive: true, respawnT: 0, prot: this.time + 1.5, lastHit: -99, moving: false, crouch: false, veh: 0,
        kills: 0, deaths: 0, caps: 0, score: 0, primary: 'carbine', weapon: 'carbine', lastShot: {}, firedT: -99,
      }, extra);
      this.ents.push(e);
      this.rosterDirty = true;
      return e;
    }

    addBot(team, opts = {}) {
      const skill = 0.35 + this.rnd() * 0.45;
      const gun = opts.gun || BOT_GUNS[(this.rnd() * BOT_GUNS.length) | 0];
      const name = opts.name || (opts.recruited ? 'Pvt. ' : '') + this.botName();
      return this.makeEnt(team, {
        bot: true, name, primary: gun, weapon: gun, skill, commander: !!opts.commander, recruited: !!opts.recruited,
        role: this.rnd() < 0.68 ? 'attack' : 'defend', lane: (this.rnd() * 3) | 0,
        scanT: 0, target: null, reactT: 0, nextFire: 0, mag: WEAPONS[gun].mag, reloadT: 0,
        strafeDir: 1, strafeT: 0, goal: null, goalT: 0, stuckT: 0, lastPos: null, unstuckT: 0, unstuckDir: 0,
        fOff: [(this.rnd() - 0.5) * 8, (this.rnd() - 0.5) * 8],
      });
    }

    spawnVehicle(type, team, x, z, yaw, extra = {}) {
      const V = VEHICLES[type];
      const v = Object.assign({
        id: this.nextId++, isVeh: true, type, team, x, y: 0, z, yaw, tyaw: yaw, tp: 0, roll: 0, speed: 0,
        hp: V.hp, maxHp: V.hp, driver: 0, alive: true, respawnT: 0, lastHit: -99, pad: null, recruited: false, moving: true,
        nextMain: 0, nextAlt: 0, mode: 'cruise', modeT: 0, lastBomb: 0, ptarget: null,
      }, extra);
      this.vehicles.push(v);
      return v;
    }

    bots(team) { return this.ents.filter((e) => e.bot && e.team === team); }
    humans() { return this.ents.filter((e) => !e.bot); }
    timeLeft() { return Math.max(0, this.cfg.time - this.time); }
    replaceable(team) {
      if (this.mode === 'duel') return this.bots(team).filter((b) => b.commander);
      return this.bots(team).filter((b) => !b.recruited).sort((a, b) => (a.veh ? 1 : 0) - (b.veh ? 1 : 0));
    }

    // Team with room for `n` humans (replacing bots), preferring the side with fewer humans.
    teamFor(n) {
      const opts = [0, 1].filter((t) => this.replaceable(t).length >= n);
      if (!opts.length) return -1;
      const humansOn = (t) => this.ents.filter((e) => !e.bot && e.team === t).length;
      opts.sort((a, b) => humansOn(a) - humansOn(b) || this.rnd() - 0.5);
      return opts[0];
    }

    addHuman(cid, name, team, primary, party) {
      const bot = this.replaceable(team)[0];
      if (!bot) return null;
      this.removeEnt(bot);
      const gun = PRIMARIES.includes(primary) ? primary : 'carbine';
      const e = this.makeEnt(team, { cid, name: String(name || 'Soldier').slice(0, 16), primary: gun, weapon: gun, party: party || null, commander: this.mode === 'duel' });
      this.sendTo(cid, 'spawn', { x: e.x, y: e.y, z: e.z, yaw: e.yaw });
      return e;
    }

    removeHuman(cid) {
      const e = this.ents.find((x) => x.cid === cid);
      if (!e) return;
      this.removeEnt(e);
      if (this.over) return;
      if (this.mode === 'duel') this.addBot(e.team, { commander: true, gun: 'rifle', name: 'Cmdr. ' + this.botName() });
      else this.addBot(e.team);
    }

    removeEnt(e) {
      this.dropFlag(e);
      this.leaveVehicle(e);
      this.ents = this.ents.filter((x) => x !== e);
      if (e.bot) this.usedNames.delete(e.name.replace(/^(Pvt\.|Cmdr\.) /, ''));
      for (const o of this.ents) if (o.target === e) o.target = null;
      this.rosterDirty = true;
    }

    byCid(cid) { return this.ents.find((e) => e.cid === cid); }
    byId(id) { return this.ents.find((e) => e.id === id); }
    vehById(id) { return this.vehicles.find((v) => v.id === id); }
    commanderOf(team) { return this.ents.find((e) => e.team === team && e.commander); }

    // ----- Human input -----
    input(cid, m) {
      const e = this.byCid(cid);
      if (!e || !e.alive || !m) return;
      const num = (v) => typeof v === 'number' && isFinite(v);
      if (!num(m.x) || !num(m.y) || !num(m.z)) return;
      const M = this.map;
      e.x = clamp(m.x, -M.hx, M.hx); e.y = clamp(m.y, 0, 130); e.z = clamp(m.z, -M.hz, M.hz);
      if (num(m.yaw)) e.yaw = m.yaw;
      if (num(m.pitch)) e.pitch = clamp(m.pitch, -1.55, 1.55);
      e.moving = !!m.mv;
      e.crouch = !!m.cr;
      if (m.w === 'pistol' || m.w === e.primary) e.weapon = m.w;
      const v = e.veh && this.vehById(e.veh);
      if (v && v.driver === e.id && m.v && num(m.v.x) && num(m.v.y) && num(m.v.z)) {
        v.x = clamp(m.v.x, -M.hx - 60, M.hx + 60); v.y = clamp(m.v.y, 0, 130); v.z = clamp(m.v.z, -M.hz - 60, M.hz + 60);
        for (const k of ['yaw', 'tyaw', 'tp', 'roll', 'speed']) if (num(m.v[k])) v[k] = m.v[k];
        e.x = v.x; e.y = v.y; e.z = v.z;
      }
    }

    enterVehicle(cid, vid) {
      const e = this.byCid(cid), v = this.vehById(vid);
      if (!e || !e.alive || e.veh || !v || !v.alive || v.team !== e.team) return;
      if (Math.hypot(v.x - e.x, v.z - e.z) > (v.type === 'plane' ? 7 : 5.5) || Math.abs(v.y - e.y) > 4) return;
      if (v.driver) {
        const d = this.byId(v.driver);
        if (d && !d.bot) return;
        if (d) this.leaveVehicle(d); // a bot hops out and you take over
      }
      this.dropFlag(e);
      v.driver = e.id; e.veh = v.id; e.crouch = false;
      if (v.type === 'plane' && v.y < 1) { v.speed = 0; v.tp = 0; }
      this.events.push({ k: 've', id: e.id, v: v.id });
      this.sendTo(cid, 'veh', { id: v.id, type: v.type, x: v.x, y: v.y, z: v.z, yaw: v.yaw, tyaw: v.tyaw, tp: v.tp, speed: v.speed });
    }

    leaveVehicle(e) {
      const v = e.veh && this.vehById(e.veh);
      e.veh = 0;
      if (!v) return;
      if (v.driver === e.id) v.driver = 0;
      const side = v.type === 'plane' ? 0 : 3.2;
      e.x = clamp(v.x + Math.cos(v.yaw) * side, -this.map.hx + 1, this.map.hx - 1);
      e.z = clamp(v.z - Math.sin(v.yaw) * side, -this.map.hz + 1, this.map.hz - 1);
      e.y = v.type === 'plane' ? v.y : 0;
      if (!e.bot) this.sendTo(e.cid, 'veh', { out: true, x: e.x, y: e.y, z: e.z });
    }

    exitVehicle(cid) { const e = this.byCid(cid); if (e && e.veh) this.leaveVehicle(e); }

    crash(cid) {
      const e = this.byCid(cid), v = e && e.veh && this.vehById(e.veh);
      if (v && v.driver === e.id) this.destroyVehicle(v, null, 'bomb');
    }

    shot(cid, m) {
      const e = this.byCid(cid);
      if (!e || !e.alive || !m || this.over) return;
      const wid = m.w, w = WEAPONS[wid];
      if (!w) return;
      const v = e.veh && this.vehById(e.veh);
      if (v) {
        const V = VEHICLES[v.type];
        if (wid !== V.main && wid !== V.alt) return;
      } else if (wid !== 'pistol' && wid !== e.primary) return;
      if (this.time - (e.lastShot[wid] || -99) < w.rate * 0.6) return;
      e.lastShot[wid] = this.time;
      e.firedT = this.time;
      const ok = (a) => Array.isArray(a) && a.length === 3 && a.every((x) => typeof x === 'number' && isFinite(x));
      if (w.projectile) {
        if (!ok(m.o) || !ok(m.d)) return;
        this.spawnProjectile(e, wid, m.o, m.d);
        return;
      }
      if (ok(m.e)) this.events.push({ k: 's', id: e.id, e: m.e.map(r2) });
      if (!Array.isArray(m.hits)) return;
      for (const h of m.hits.slice(0, w.pellets || 1)) {
        if (!h) continue;
        if (h.vid) {
          const tv = this.vehById(h.vid);
          if (tv && tv.alive && tv.team !== e.team && Math.hypot(tv.x - e.x, tv.z - e.z) < (w.range || 100) * 2.5 + 20) this.damageVehicle(tv, w.dmg, e, wid);
          continue;
        }
        const t = this.byId(h.id);
        if (!t || !t.alive || t.team === e.team || t.veh) continue;
        const dist = Math.hypot(t.x - e.x, t.z - e.z);
        if (dist > w.range * 2.2 + 8) continue;
        const dmg = w.dmg * (h.head ? HEADSHOT : 1) * (dist > w.range ? 0.6 : 1);
        this.damage(t, dmg, e, wid, !!h.head);
      }
    }

    spawnProjectile(e, wid, o, d) {
      const w = WEAPONS[wid];
      let vx, vy, vz;
      if (w.grav) { vx = d[0]; vy = d[1]; vz = d[2]; } // bombs carry the plane's velocity
      else { const len = Math.hypot(d[0], d[1], d[2]) || 1; vx = d[0] / len * w.projectile; vy = d[1] / len * w.projectile; vz = d[2] / len * w.projectile; }
      this.projectiles.push({ id: this.nextId++, wid, owner: e.id, team: e.team, x: o[0], y: o[1], z: o[2], vx, vy, vz, grav: w.grav || 0, life: 6 });
      this.events.push({ k: 'r', id: e.id, w: wid });
    }

    damage(t, amt, src, wid, head) {
      if (!t.alive || t.prot > this.time || this.over) return;
      if (t.veh) return; // inside a vehicle: the vehicle takes the hits
      if (t.commander) amt *= 0.5; // commanders wear heavy armor
      t.hp -= amt;
      t.lastHit = this.time;
      this.events.push({ k: 'd', v: t.id, a: src.id, n: Math.round(amt) });
      if (t.bot && src && src.isVeh !== true && (!t.target || this.rnd() < 0.5)) { const st = src.veh ? this.vehById(src.veh) : src; if (st) { t.target = st; t.reactT = Math.min(t.reactT, this.time + 0.25); } }
      if (t.hp <= 0) this.kill(t, src, wid, head);
    }

    damageVehicle(v, amt, src, wid) {
      if (!v.alive || this.over) return;
      const w = WEAPONS[wid] || {};
      let k = w.av === undefined ? 0.12 : w.av;
      if (w.av === undefined && v.type === 'plane') k *= 3;
      v.hp -= amt * k;
      v.lastHit = this.time;
      this.events.push({ k: 'vd', v: v.id, a: src ? src.id : 0, n: Math.round(amt * k) });
      if (v.hp <= 0) this.destroyVehicle(v, src, wid);
    }

    destroyVehicle(v, src, wid) {
      if (!v.alive) return;
      v.alive = false; v.hp = 0;
      this.events.push({ k: 'vx', v: v.id, p: [r2(v.x), r2(v.y), r2(v.z)] });
      const d = v.driver && this.byId(v.driver);
      v.driver = 0;
      if (d) { d.veh = 0; d.x = v.x; d.y = v.y; d.z = v.z; this.kill(d, src && src.team !== d.team ? src : d, wid, false); }
      if (src && src.team !== v.team) { src.score += 200; if (this.mode === 'duel') this.cp[src.team] += 120; }
      v.respawnT = this.time + VEHICLES[v.type].respawn;
    }

    kill(t, src, wid, head) {
      t.hp = 0; t.alive = false; t.deaths++;
      t.respawnT = this.time + this.cfg.respawn;
      this.dropFlag(t);
      if (t.veh) { const v = this.vehById(t.veh); if (v && v.driver === t.id) v.driver = 0; t.veh = 0; }
      if (src && src !== t && src.team !== t.team) {
        src.kills++; src.score += 100 + (head ? 25 : 0);
        if (this.mode === 'warzone') this.score[src.team]++;
        if (this.mode === 'duel') {
          this.cp[src.team] += 40;
          if (t.commander) { this.score[src.team]++; this.cp[src.team] += 150; src.score += 400; }
        }
      }
      this.events.push({ k: 'k', a: src ? src.id : 0, v: t.id, w: wid, h: head ? 1 : 0 });
    }

    respawn(e) {
      const sp = randomSpawn(this.map, e.team, this.rnd);
      Object.assign(e, { x: sp.x, y: 0, z: sp.z, yaw: sp.yaw, pitch: 0, hp: 100, alive: true, crouch: false, veh: 0, prot: this.time + 1.5, target: null, goal: null });
      if (e.bot) { e.mag = WEAPONS[e.primary].mag; e.reloadT = 0; e.lane = (this.rnd() * 3) | 0; }
      else this.sendTo(e.cid, 'spawn', { x: e.x, y: 0, z: e.z, yaw: e.yaw });
    }

    // ----- 1v1 recruiting -----
    recruit(team, kind) {
      const R = RECRUITS[kind];
      if (this.mode !== 'duel' || !R || this.over) return 'Recruiting is only in 1v1 Commander';
      const n = this.ents.filter((e) => e.team === team && e.recruited).length;
      if (n >= MAX_RECRUITS) return 'Your army is full (' + MAX_RECRUITS + ')';
      if (this.cp[team] < R.cost) return 'Not enough command points';
      this.cp[team] -= R.cost;
      const sp = randomSpawn(this.map, team, this.rnd);
      let bot;
      if (R.veh) {
        const sx = team ? 1 : -1;
        const v = this.spawnVehicle(R.veh, team, sx * (this.map.spawn[0] - 4), (this.rnd() - 0.5) * 20, sp.yaw, { recruited: true });
        if (R.veh === 'plane') { v.y = 35; v.speed = 38; v.tp = 0; }
        bot = this.addBot(team, { recruited: true, gun: 'rifle' });
        bot.veh = v.id; v.driver = bot.id; bot.x = v.x; bot.y = v.y; bot.z = v.z;
      } else bot = this.addBot(team, { recruited: true, gun: R.gun });
      this.events.push({ k: 'rc', t: team, r: kind, id: bot.id });
      return null;
    }

    order(team, o) { if (ORDERS.includes(o)) { this.orders[team] = o; this.events.push({ k: 'or', t: team, o }); } }

    aiCommander(dt) {
      this.aiRecruitT -= dt;
      if (this.aiRecruitT > 0) return;
      this.aiRecruitT = 1.5;
      for (let t = 0; t < 2; t++) {
        const c = this.commanderOf(t);
        if (!c || !c.bot) continue;
        if (!c.wish || this.rnd() < 0.05) {
          const r = this.rnd();
          c.wish = r < 0.32 ? 'rifleman' : r < 0.52 ? 'gunner' : r < 0.67 ? 'sniper' : r < 0.82 ? 'rocketeer' : r < 0.94 ? 'tank' : 'plane';
        }
        if (this.cp[t] >= RECRUITS[c.wish].cost && !this.recruit(t, c.wish)) c.wish = null;
        const army = this.ents.filter((e) => e.team === t && e.recruited && e.alive).length;
        const want = army >= 6 ? 'attack' : army >= 3 ? 'follow' : 'defend';
        if (this.orders[t] !== want) this.order(t, want);
      }
    }

    // ----- Flags -----
    dropFlag(e) {
      for (const f of this.flags) {
        if (f.state === 1 && f.carrier === e.id) {
          f.state = 2; f.x = e.x; f.z = e.z; f.carrier = 0; f.dropT = this.time;
          this.events.push({ k: 'f', t: f.team, a: 'drop', id: e.id });
        }
      }
    }

    updateFlags() {
      if (this.mode !== 'ctf') return;
      const B = this.map.base;
      for (const f of this.flags) {
        if (f.state === 1) {
          const c = this.byId(f.carrier);
          if (!c || !c.alive) { f.state = 0; f.x = B[f.team].x; f.z = B[f.team].z; f.carrier = 0; continue; }
          f.x = c.x; f.z = c.z;
          const home = this.flags[c.team];
          if (home.state === 0 && Math.hypot(c.x - B[c.team].x, c.z - B[c.team].z) < 3.2) {
            this.score[c.team]++;
            c.caps++; c.score += 500;
            f.state = 0; f.x = B[f.team].x; f.z = B[f.team].z; f.carrier = 0;
            this.events.push({ k: 'f', t: f.team, a: 'cap', id: c.id });
          }
          continue;
        }
        if (f.state === 2 && this.time - f.dropT > 20) {
          f.state = 0; f.x = B[f.team].x; f.z = B[f.team].z;
          this.events.push({ k: 'f', t: f.team, a: 'ret', id: 0 });
          continue;
        }
        for (const e of this.ents) {
          if (!e.alive || e.veh || Math.hypot(e.x - f.x, e.z - f.z) > 2 || e.y > 3) continue;
          if (e.team !== f.team) {
            f.state = 1; f.carrier = e.id; e.score += 50;
            this.events.push({ k: 'f', t: f.team, a: 'take', id: e.id });
            break;
          } else if (f.state === 2) {
            f.state = 0; f.x = B[f.team].x; f.z = B[f.team].z; e.score += 50;
            this.events.push({ k: 'f', t: f.team, a: 'ret', id: e.id });
            break;
          }
        }
      }
    }

    // ----- Projectiles -----
    updateProjectiles(dt) {
      for (const p of this.projectiles) {
        p.life -= dt;
        p.vy -= p.grav * dt;
        const sp = Math.hypot(p.vx, p.vy, p.vz) || 1, step = sp * dt;
        const d = [p.vx / sp, p.vy / sp, p.vz / sp], o = [p.x, p.y, p.z];
        let t = raycastWorld(this.map, o, d, step);
        for (const e of this.ents) {
          if (!e.alive || e.team === p.team || e.veh) continue;
          const h = rayPlayer(o, d, e.x, e.y, e.z, t, e.crouch);
          if (h && h.t < t) t = h.t;
        }
        for (const v of this.vehicles) {
          if (!v.alive || v.team === p.team) continue;
          const h = rayVehicle(o, d, v, t);
          if (h !== null && h < t) t = h;
        }
        if (t < step || p.life <= 0) {
          this.explode(p, o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t);
          p.dead = true;
        } else { p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; }
      }
      this.projectiles = this.projectiles.filter((p) => !p.dead);
    }

    explode(p, x, y, z) {
      const w = WEAPONS[p.wid], src = this.byId(p.owner) || { id: 0, team: p.team };
      this.events.push({ k: 'x', p: [r2(x), r2(y), r2(z)], r: w.splash });
      for (const e of this.ents) {
        if (!e.alive || e.team === p.team || e.veh) continue;
        const d = Math.hypot(e.x - x, e.y + 1 - y, e.z - z);
        if (d < w.splash) this.damage(e, w.dmg * (1 - (d / w.splash) * 0.7), src, p.wid, false);
      }
      for (const v of this.vehicles) {
        if (!v.alive || v.team === p.team) continue;
        const d = Math.max(0, Math.hypot(v.x - x, v.y + 1 - y, v.z - z) - VEHICLES[v.type].radius);
        if (d < w.splash) this.damageVehicle(v, w.dmg * (1 - (d / w.splash) * 0.6), src, p.wid);
      }
    }

    // ----- Bots -----
    los(a, b) {
      const o = [a.x, a.y + (a.veh ? 2 : PHYS.eye), a.z];
      const ty = b.isVeh ? b.y + 1.2 : b.y + (b.crouch ? 0.75 : 1.2);
      const dx = b.x - a.x, dy = ty - o[1], dz = b.z - a.z, d = Math.hypot(dx, dy, dz) || 1;
      return raycastWorld(this.map, o, [dx / d, dy / d, dz / d], d) >= d - (b.isVeh ? 2.5 : 0.1);
    }

    findTarget(b, maxD) {
      const cands = [];
      for (const e of this.ents) {
        if (!e.alive || e.team === b.team || e.veh) continue;
        const d = Math.hypot(e.x - b.x, e.z - b.z);
        if (d < maxD) cands.push([d, e]);
      }
      const antiArmor = (WEAPONS[b.weapon].av || 0) >= 1 || b.veh;
      for (const v of this.vehicles) {
        // Rifles can't hurt a tank, so riflemen leave armor alone and keep moving.
        if (!v.alive || v.team === b.team || !v.driver || (v.type === 'tank' && !antiArmor)) continue;
        // Planes are only worth shooting at when they are low and close.
        const d = Math.hypot(v.x - b.x, v.z - b.z) + (v.type === 'plane' ? v.y : 0);
        if (d < maxD) cands.push([d * (WEAPONS[b.weapon].av > 1 ? 0.5 : 1.2), v]);
      }
      cands.sort((a, c) => a[0] - c[0]);
      for (let i = 0; i < Math.min(4, cands.length); i++) if (this.los(b, cands[i][1])) return cands[i][1];
      return null;
    }

    // Point the bot wants to reach, routed along its lane for long trips.
    route(b, tx, tz) {
      if (Math.abs(tx - b.x) < 14) return { x: tx, z: tz };
      const s = Math.sign(tx - b.x), lz = this.map.lanes[b.lane % this.map.lanes.length];
      const xs = s > 0 ? this.map.laneXs : this.map.laneXs.slice().reverse();
      for (const wx of xs) if ((wx - b.x) * s > 3 && (tx - wx) * s > 0) return { x: wx, z: lz };
      return { x: tx, z: tz };
    }

    roam(b, xMin, xMax) {
      if (!b.goal || this.time > b.goalT || Math.hypot(b.goal.x - b.x, b.goal.z - b.z) < 3) {
        b.goal = { x: xMin + this.rnd() * (xMax - xMin), z: (this.rnd() - 0.5) * this.map.hz * 1.6 };
        b.goalT = this.time + 8 + this.rnd() * 8;
      }
      return this.route(b, b.goal.x, b.goal.z);
    }

    botGoal(b) {
      const enemy = 1 - b.team, sx = b.team === 0 ? 1 : -1, M = this.map, B = M.base;
      if (this.mode === 'duel') {
        const my = this.commanderOf(b.team), foe = this.commanderOf(enemy);
        if (b.commander) {
          const army = this.ents.filter((e) => e.team === b.team && e.recruited && e.alive);
          if (army.length >= 6 && this.orders[b.team] === 'attack') {
            // Stay well behind the army.
            const cx = army.reduce((s, e) => s + e.x, 0) / army.length - sx * 25, cz = army.reduce((s, e) => s + e.z, 0) / army.length;
            return this.route(b, cx, cz);
          }
          return this.roam(b, sx * -M.flagX * 1.15, sx * -M.flagX * 0.7);
        }
        const o = this.orders[b.team];
        if (o === 'follow' && my && my.alive) return this.route(b, my.x + b.fOff[0] - sx * 3, my.z + b.fOff[1]);
        if (o === 'defend') return this.roam(b, sx * -M.flagX * 1.05, sx * -M.flagX * 0.45);
        if (foe && foe.alive && Math.hypot(foe.x - b.x, foe.z - b.z) < 70) return this.route(b, foe.x, foe.z);
        return this.roam(b, sx * -10, sx * M.flagX);
      }
      if (this.mode === 'ctf') {
        const myFlag = this.flags[b.team], theirFlag = this.flags[enemy];
        if (theirFlag.state === 1 && theirFlag.carrier === b.id) return this.route(b, B[b.team].x, B[b.team].z);
        if (myFlag.state !== 0) {
          const d = Math.hypot(myFlag.x - b.x, myFlag.z - b.z);
          if (b.role === 'defend' || d < 30) return this.route(b, myFlag.x, myFlag.z);
        }
        if (b.role === 'attack') {
          if (theirFlag.state === 1) {
            const c = this.byId(theirFlag.carrier);
            if (c) return this.route(b, c.x + (b.id % 5) - 2, c.z + (b.id % 3) - 1);
          }
          return this.route(b, theirFlag.x, theirFlag.z);
        }
        return this.roam(b, B[b.team].x + sx * 6, B[b.team].x + sx * 28);
      }
      // Warzone: charge into the enemy half, then roam it.
      return this.roam(b, sx * -15, sx * M.flagX);
    }

    updateBot(b, dt) {
      if (b.veh) { const v = this.vehById(b.veh); if (v && v.alive) { if (v.type === 'tank') this.botTank(b, v, dt); else this.botPlane(b, v, dt); return; } b.veh = 0; }
      const w = WEAPONS[b.weapon], M = this.map;
      b.scanT -= dt;
      if (b.target && (!b.target.alive || (!b.target.isVeh && !this.ents.includes(b.target)) || (b.target.isVeh && !b.target.driver))) b.target = null;
      if (b.scanT <= 0) {
        b.scanT = 0.25 + this.rnd() * 0.2;
        const t = this.findTarget(b, Math.min(w.range * 1.3, 95));
        if (t !== b.target) {
          if (t && !b.target) b.reactT = this.time + 0.3 + this.rnd() * 0.5 * (1.2 - b.skill);
          b.target = t;
        }
      }
      const carrying = this.mode === 'ctf' && this.flags[1 - b.team].state === 1 && this.flags[1 - b.team].carrier === b.id;
      const goal = this.botGoal(b);
      let mx = goal.x - b.x, mz = goal.z - b.z;
      const gl = Math.hypot(mx, mz);
      if (gl > 0.01) { mx /= gl; mz /= gl; } else { mx = 0; mz = 0; }
      let speed = PHYS.walk * 0.88 * (w.fast || 1);
      const t = b.target;
      // Marksmen and snipers duck while they shoot.
      b.crouch = !!t && !carrying && (b.weapon === 'sniper' || b.weapon === 'dmr');
      if (b.crouch) speed *= 0.5;
      if (t) {
        const dx = t.x - b.x, dz = t.z - b.z, d = Math.hypot(dx, dz) || 1;
        const fx = dx / d, fz = dz / d;
        b.yaw = Math.atan2(-dx, -dz);
        b.pitch = Math.atan2(t.y + 1.2 - (b.y + PHYS.eye), d);
        b.strafeT -= dt;
        if (b.strafeT <= 0) { b.strafeDir = this.rnd() < 0.5 ? -1 : 1; b.strafeT = 0.5 + this.rnd() * 1.3; }
        if (!carrying) {
          const pref = Math.min(w.range * 0.55, 45);
          const adv = d > pref ? 0.7 : d < pref * 0.4 ? -0.5 : 0.1;
          // Attackers keep pushing toward the objective while they shoot.
          let push = this.mode === 'ctf' ? (b.role === 'attack' ? 0.9 : 0.3) : 0.55;
          let strafe = 0.7;
          // Close to the enemy flag, attackers stop trading shots and rush it.
          if (this.mode === 'ctf' && b.role === 'attack' && Math.hypot(this.flags[1 - b.team].x - b.x, this.flags[1 - b.team].z - b.z) < 40) { push = 1.6; strafe = 0.3; }
          const gx = mx, gz = mz;
          mx = fx * adv * Math.max(0, 1 - push * 0.5) - fz * b.strafeDir * strafe + gx * push;
          mz = fz * adv * Math.max(0, 1 - push * 0.5) + fx * b.strafeDir * strafe + gz * push;
          speed *= 0.8;
        }
        if (this.time >= b.reactT && this.time >= b.nextFire && this.time >= b.reloadT && Math.hypot(d, t.y - b.y) <= w.range * 1.3) this.botFire(b, t, d);
      } else if (gl > 0.01) {
        b.yaw = Math.atan2(-mx, -mz);
        b.pitch *= 0.9;
      }
      // Keep a little space from teammates.
      for (const o of this.ents) {
        if (o === b || !o.alive || o.team !== b.team || o.veh) continue;
        const ox = b.x - o.x, oz = b.z - o.z, od = ox * ox + oz * oz;
        if (od < 2.2 && od > 1e-6) { const k = (2.2 - od) / 2.2 / Math.sqrt(od); mx += ox * k; mz += oz * k; }
      }
      if (b.unstuckT > 0) {
        b.unstuckT -= dt;
        const px = -mz * b.unstuckDir, pz = mx * b.unstuckDir;
        mx = px * 0.9 + mx * 0.3; mz = pz * 0.9 + mz * 0.3;
      }
      const ml = Math.hypot(mx, mz);
      b.moving = ml > 0.05;
      if (b.moving) {
        const sp = (speed * dt) / Math.max(1, ml);
        b.x += mx * sp; b.z += mz * sp;
        collide(M, b, PHYS.radius);
      }
      // Fall (e.g. after bailing out of a plane), otherwise stick to the ground.
      const gh = groundHeight(M, b.x, b.z, b.y, PHYS.radius * 0.9);
      b.y = b.y > gh + 0.1 ? Math.max(gh, b.y - PHYS.chute * dt) : gh;
      this.checkStuck(b, dt);
    }

    checkStuck(b, dt) {
      b.stuckT += dt;
      if (b.stuckT > 1) {
        if (b.lastPos && b.moving && Math.hypot(b.x - b.lastPos.x, b.z - b.lastPos.z) < 0.8) {
          b.unstuckT = 0.9 + this.rnd(); b.unstuckDir = this.rnd() < 0.5 ? -1 : 1;
          if (this.rnd() < 0.3) b.lane = (this.rnd() * 3) | 0;
        }
        b.lastPos = { x: b.x, z: b.z }; b.stuckT = 0;
      }
    }

    botFire(b, t, d) {
      const w = WEAPONS[b.weapon];
      b.nextFire = this.time + w.rate * (w.auto ? 1 + this.rnd() * 0.3 : 1.4 + this.rnd() * 0.8);
      if (w.auto && this.rnd() < 0.2) b.nextFire += 0.5 + this.rnd() * 0.7; // burst pauses
      b.firedT = this.time;
      if (--b.mag <= 0) { b.mag = w.mag; b.reloadT = this.time + w.reload + 0.3; }
      if (w.projectile) {
        const o = [b.x, b.y + PHYS.eye, b.z];
        const err = (1 - b.skill) * 0.08;
        const tx = t.x + (this.rnd() - 0.5) * d * err, ty = t.y + (t.isVeh ? 1 : 0.4), tz = t.z + (this.rnd() - 0.5) * d * err;
        this.spawnProjectile(b, b.weapon, o, [tx - o[0], ty - o[1], tz - o[2]]);
        return;
      }
      const distF = clamp(1.25 - d / (w.range * 1.1), 0.15, 1.15);
      const moveF = (t.moving ? 0.75 : 1) * (t.crouch ? 0.8 : 1) * (t.isVeh && t.type === 'plane' ? 0.5 : 1);
      const spreadF = clamp(1.15 - w.spread * 8, 0.5, 1.1);
      const chance = clamp((0.045 + 0.1 * b.skill) * distF * moveF * spreadF * (w.pellets ? 0.55 : 1) * (t.isVeh ? 3 : 1), 0.02, 0.85);
      let anyHit = false;
      for (let i = 0; i < (w.pellets || 1); i++) {
        if (this.rnd() < chance) {
          anyHit = true;
          if (t.isVeh) { this.damageVehicle(t, w.dmg, b, b.weapon); if (!t.alive) break; continue; }
          const head = this.rnd() < 0.12 + b.skill * 0.1;
          this.damage(t, w.dmg * (head ? HEADSHOT : 1) * (d > w.range ? 0.6 : 1), b, b.weapon, head);
          if (!t.alive) break;
        }
      }
      const miss = anyHit ? 0.15 : 1.2;
      this.events.push({ k: 's', id: b.id, e: [r2(t.x + (this.rnd() - 0.5) * miss), r2(t.y + 1.1 + (this.rnd() - 0.3) * miss), r2(t.z + (this.rnd() - 0.5) * miss)] });
    }

    // Tank driver AI: follow the bot's normal goal, turn the hull toward it, aim the turret at targets.
    botTank(b, v, dt) {
      const V = VEHICLES.tank, M = this.map;
      b.scanT -= dt;
      if (b.target && (!b.target.alive || (b.target.isVeh && !b.target.driver))) b.target = null;
      if (b.scanT <= 0) { b.scanT = 0.5; const t = this.findTarget(b, 110); if (t && !b.target) b.reactT = this.time + 0.6; b.target = t; }
      const goal = this.botGoal(b), t = b.target;
      let want = Math.atan2(-(goal.x - v.x), -(goal.z - v.z));
      if (b.unstuckT > 0) { b.unstuckT -= dt; want += b.unstuckDir * 1.2; }
      const diff = angDiff(v.yaw, want);
      v.yaw += clamp(diff, -V.turn * dt, V.turn * dt);
      const far = Math.hypot(goal.x - v.x, goal.z - v.z) > 3;
      const hold = t && Math.hypot(t.x - v.x, t.z - v.z) < 45;
      v.speed = far && !hold ? V.speed * (Math.abs(diff) < 0.6 ? 1 : 0.25) : 0;
      v.x += -Math.sin(v.yaw) * v.speed * dt; v.z += -Math.cos(v.yaw) * v.speed * dt;
      const p = { x: v.x, y: 0, z: v.z }; collide(M, p, V.radius); v.x = p.x; v.z = p.z;
      b.x = v.x; b.y = v.y; b.z = v.z; b.moving = v.speed > 0.5;
      this.checkStuck(b, dt);
      if (t) {
        const dx = t.x - v.x, dz = t.z - v.z, d = Math.hypot(dx, dz) || 1;
        v.tyaw += clamp(angDiff(v.tyaw, Math.atan2(-dx, -dz)), -1.5 * dt, 1.5 * dt);
        v.tp = clamp(Math.atan2(t.y + 1 - (v.y + 2.2), d), -0.15, 0.4);
        const aimed = Math.abs(angDiff(v.tyaw, Math.atan2(-dx, -dz))) < 0.08;
        if (aimed && this.time >= b.reactT && this.time >= v.nextMain && d < 120 && !(t.type === 'plane')) {
          v.nextMain = this.time + WEAPONS.vcannon.rate + 1.5 + this.rnd() * 2.5;
          const err = 0.03 + (1 - b.skill) * 0.1 + (t.isVeh ? 0 : 0.12);
          const o = [v.x - Math.sin(v.tyaw) * 3.4, v.y + 2.1, v.z - Math.cos(v.tyaw) * 3.4];
          this.spawnProjectile(b, 'vcannon', o, [t.x + (this.rnd() - 0.5) * d * err - o[0], t.y + 0.8 - o[1], t.z + (this.rnd() - 0.5) * d * err - o[2]]);
          b.firedT = this.time;
        }
        if (!t.isVeh && d < 60 && this.time >= v.nextAlt && this.time >= b.reactT) {
          v.nextAlt = this.time + WEAPONS.vmg.rate * (1 + this.rnd());
          if (this.rnd() < 0.08) this.damage(t, WEAPONS.vmg.dmg, b, 'vmg', false);
          this.events.push({ k: 's', id: b.id, e: [r2(t.x + (this.rnd() - 0.5)), r2(t.y + 1), r2(t.z + (this.rnd() - 0.5))] });
        }
      } else v.tyaw += clamp(angDiff(v.tyaw, v.yaw), -dt, dt);
    }

    // Pilot AI: cruise at altitude, pick a ground target, dive on it with guns and bombs, then climb away.
    botPlane(b, v, dt) {
      const V = VEHICLES.plane, M = this.map;
      if (v.y < 1 && v.speed < V.minSpeed) { v.speed += 14 * dt; v.tp = 0; } // take-off roll
      b.scanT -= dt;
      if (b.scanT <= 0) {
        b.scanT = 1.2;
        if (!v.ptarget || !v.ptarget.alive || this.rnd() < 0.2) {
          let best = null, bd = 260;
          for (const e of this.ents) {
            if (!e.alive || e.team === b.team || e.veh) continue;
            const d = Math.hypot(e.x - v.x, e.z - v.z) + this.rnd() * 40;
            if (d < bd) { bd = d; best = e; }
          }
          for (const o of this.vehicles) {
            if (!o.alive || o.team === b.team || o.type === 'plane') continue;
            const d = Math.hypot(o.x - v.x, o.z - v.z) * 0.7;
            if (d < bd) { bd = d; best = o; }
          }
          v.ptarget = best;
        }
      }
      const t = v.ptarget && v.ptarget.alive ? v.ptarget : null;
      let tx = 0, tz = 0, alt = 42;
      if (t) { tx = t.x; tz = t.z; }
      else { const a = this.time * 0.15 + b.id; tx = Math.cos(a) * M.hx * 0.5; tz = Math.sin(a) * M.hz * 0.5; }
      const hd = Math.hypot(tx - v.x, tz - v.z);
      if (v.mode === 'cruise' && t && hd < 150 && v.y > 25) v.mode = 'attack';
      if (v.mode === 'attack' && (!t || hd < 12 || v.y < 9)) { v.mode = 'climb'; v.modeT = this.time + 5; }
      if (v.mode === 'climb' && this.time > v.modeT) v.mode = 'cruise';
      let want = Math.atan2(-(tx - v.x), -(tz - v.z));
      if (v.mode === 'climb') { alt = 48; want = v.yaw; }
      if (Math.abs(v.x) > M.hx - 15 || Math.abs(v.z) > M.hz - 15) want = Math.atan2(v.x, v.z); // turn back toward the middle
      const diff = angDiff(v.yaw, want), turn = clamp(diff, -0.9 * dt, 0.9 * dt);
      v.yaw += turn;
      v.roll = clamp(-diff * 0.9, -0.8, 0.8);
      let pitchWant;
      if (v.mode === 'attack') pitchWant = clamp(Math.atan2((t ? t.y + 1 : 0) - v.y, hd), -0.6, 0.1);
      else pitchWant = clamp((alt - v.y) * 0.03, -0.3, 0.35);
      if (v.y < 1 && v.speed < V.minSpeed) pitchWant = 0;
      v.tp += clamp(pitchWant - v.tp, -0.8 * dt, 0.8 * dt);
      v.speed = Math.max(v.speed, v.y > 1 ? 36 : v.speed);
      const c = Math.cos(v.tp);
      v.x += -Math.sin(v.yaw) * c * v.speed * dt; v.z += -Math.cos(v.yaw) * c * v.speed * dt; v.y += Math.sin(v.tp) * v.speed * dt;
      v.y = Math.max(v.y, 0);
      if (v.y > 0.5) v.y = Math.max(v.y, groundHeight(M, v.x, v.z, 99, 3) + 4);
      v.x = clamp(v.x, -M.hx - 30, M.hx + 30); v.z = clamp(v.z, -M.hz - 30, M.hz + 30);
      b.x = v.x; b.y = v.y; b.z = v.z; b.moving = true;
      if (t && v.mode === 'attack') {
        const aligned = Math.abs(diff) < 0.15 && hd < 110;
        if (aligned && this.time >= v.nextMain) {
          v.nextMain = this.time + WEAPONS.pmg.rate * 2;
          if (this.rnd() < 0.05) { if (t.isVeh) this.damageVehicle(t, WEAPONS.pmg.dmg, b, 'pmg'); else this.damage(t, WEAPONS.pmg.dmg, b, 'pmg', false); }
          this.events.push({ k: 's', id: b.id, e: [r2(t.x + (this.rnd() - 0.5) * 3), r2(t.y + 0.5), r2(t.z + (this.rnd() - 0.5) * 3)] });
          b.firedT = this.time;
        }
        // Release so the bomb's arc lands near the target.
        const fall = Math.sqrt((2 * Math.max(1, v.y)) / WEAPONS.bomb.grav), lead = v.speed * c * fall;
        if (Math.abs(hd - lead) < 10 && Math.abs(diff) < 0.3 && this.time - v.lastBomb > 7) {
          v.lastBomb = this.time;
          const vel = [-Math.sin(v.yaw) * c * v.speed, Math.sin(v.tp) * v.speed, -Math.cos(v.yaw) * c * v.speed];
          this.spawnProjectile(b, 'bomb', [v.x, v.y - 1, v.z], vel);
        }
      }
    }

    // Bots climb into empty tanks and planes at their base now and then.
    assignDrivers(dt) {
      this.assignT -= dt;
      if (this.assignT > 0) return;
      this.assignT = 2;
      for (const v of this.vehicles) {
        if (!v.alive || v.driver || !v.pad || this.rnd() < 0.5) continue;
        let best = null, bd = 48;
        for (const e of this.ents) {
          if (!e.bot || !e.alive || e.team !== v.team || e.veh || e.commander) continue;
          if (this.mode === 'ctf' && this.flags[1 - e.team].carrier === e.id) continue;
          const d = Math.hypot(e.x - v.x, e.z - v.z);
          if (d < bd) { bd = d; best = e; }
        }
        if (best) { best.veh = v.id; v.driver = best.id; best.x = v.x; best.y = v.y; best.z = v.z; v.mode = 'cruise'; }
      }
    }

    updateVehicles(dt) {
      for (const v of this.vehicles) {
        if (!v.alive) {
          if (v.pad && this.time >= v.respawnT) {
            Object.assign(v, { alive: true, hp: v.maxHp, x: v.pad.x, y: 0, z: v.pad.z, yaw: v.pad.yaw, tyaw: v.pad.yaw, tp: 0, roll: 0, speed: 0, driver: 0, ptarget: null, mode: 'cruise' });
          }
          continue;
        }
        // Abandoned plane in the air: glides down and crashes.
        if (v.type === 'plane' && !v.driver && v.y > 0.5) {
          v.tp = Math.max(-0.5, v.tp - 0.3 * dt);
          const c = Math.cos(v.tp);
          v.x += -Math.sin(v.yaw) * c * v.speed * dt; v.z += -Math.cos(v.yaw) * c * v.speed * dt; v.y += Math.sin(v.tp) * v.speed * dt;
          if (solidAt(this.map, v.x, v.y, v.z)) this.destroyVehicle(v, null, 'bomb');
        }
      }
      // Recruited vehicles don't come back.
      this.vehicles = this.vehicles.filter((v) => v.alive || v.pad || this.time < v.respawnT - VEHICLES[v.type].respawn + 3);
    }

    // ----- Tick -----
    tick(dt) {
      if (this.over) return;
      this.time += dt;
      this.tickN++;
      if (this.mode === 'duel') { this.cp[0] += 6 * dt; this.cp[1] += 6 * dt; this.aiCommander(dt); }
      for (const e of this.ents.slice()) {
        if (!e.alive) {
          if (this.time >= e.respawnT) { if (e.recruited) this.removeEnt(e); else this.respawn(e); }
          continue;
        }
        if (e.hp < 100 && this.time - e.lastHit > 5) e.hp = Math.min(100, e.hp + 20 * dt);
        if (e.bot) this.updateBot(e, dt);
      }
      this.assignDrivers(dt);
      this.updateVehicles(dt);
      this.updateProjectiles(dt);
      this.updateFlags();

      const c = this.cfg;
      if (this.mode === 'ctf' && Math.max(...this.score) >= c.capsToWin) this.finish(this.score[0] > this.score[1] ? 0 : 1);
      else if (this.mode !== 'ctf' && Math.max(...this.score) >= c.killsToWin) this.finish(this.score[0] > this.score[1] ? 0 : 1);
      else if (this.time >= c.time) this.finish(this.score[0] === this.score[1] ? -1 : this.score[0] > this.score[1] ? 0 : 1);

      if (this.rosterDirty) {
        this.rosterDirty = false;
        this.broadcast('roster', this.ents.map((e) => ({ id: e.id, name: e.name, team: e.team, bot: !!e.bot, p: e.party || null, c: e.commander ? 1 : 0, r: e.recruited ? 1 : 0 })));
      }
      const snap = {
        t: r2(this.time), tl: Math.ceil(this.timeLeft()), sc: this.score,
        e: this.ents.map((e) => [e.id, r2(e.x), r2(e.y), r2(e.z), r2(e.yaw), r2(e.pitch),
          (e.alive ? 1 : 0) | (e.moving ? 2 : 0) | (this.time - e.firedT < 0.15 ? 4 : 0) | (e.prot > this.time ? 8 : 0) | (e.crouch ? 16 : 0),
          WEAPON_IDS.indexOf(e.weapon), Math.ceil(e.hp), e.veh]),
        v: this.vehicles.map((v) => [v.id, VEH_IDS.indexOf(v.type), v.team, r2(v.x), r2(v.y), r2(v.z), r2(v.yaw), r2(v.tyaw), r2(v.tp), r2(v.roll), Math.ceil(v.hp), v.driver, v.alive ? 1 : 0]),
        ev: this.events,
      };
      if (this.mode === 'ctf') snap.f = this.flags.map((f) => [f.state, r2(f.x), r2(f.z), f.carrier]);
      if (this.mode === 'duel') {
        snap.cp = this.cp.map((x) => Math.floor(x));
        snap.ord = this.orders;
        snap.rc = [0, 1].map((t) => this.ents.filter((e) => e.team === t && e.recruited && e.alive).length);
      }
      if (this.projectiles.length) snap.p = this.projectiles.map((p) => [p.id, r2(p.x), r2(p.y), r2(p.z), r2(p.vx), r2(p.vy), r2(p.vz), WEAPON_IDS.indexOf(p.wid)]);
      if (this.tickN % 10 === 0 || this.events.some((ev) => ev.k === 'k' || ev.k === 'f')) snap.st = this.stats();
      this.broadcast('snap', snap);
      this.events = [];
    }

    stats() { return this.ents.map((e) => [e.id, e.kills, e.deaths, e.caps, e.score]); }

    finish(winner) {
      this.over = true;
      this.winner = winner;
      this.broadcast('end', { winner, score: this.score, stats: this.stats(), mode: this.mode });
    }
  }

  function r2(v) { return Math.round(v * 100) / 100; }

  function levelFor(xp) { return Math.floor(Math.sqrt(xp / 120)) + 1; }

  return {
    TEAM_SIZE, TICK, PHYS, HEADSHOT, MODES, WEAPONS, WEAPON_IDS, PRIMARIES, VEHICLES, VEH_IDS, RECRUITS, RECRUIT_IDS, MAX_RECRUITS, ORDERS,
    MAPS, MAP_IDS,
    clamp, blocked, groundHeight, collide, solidAt, raycastWorld, rayPlayer, rayVehicle, dirFrom, randomSpawn, levelFor, angDiff,
    Match,
  };
});
