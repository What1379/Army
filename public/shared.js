// FRONTLINE — shared rules: map, guns, physics helpers, and the authoritative match simulation (incl. bots).
// Used by server.js (require) and by the browser (window.FL) for offline training.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FL = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const TEAM_SIZE = 15;
  const TICK = 1 / 20;
  const PHYS = { walk: 6, sprint: 9.2, ads: 3.4, gravity: 24, jump: 8, eye: 1.62, radius: 0.4, height: 1.85, step: 0.5 };
  const HEADSHOT = 1.8;

  const MODES = {
    ctf: { name: 'Capture the Flag', short: 'CTF', time: 600, capsToWin: 3, respawn: 5, desc: 'Steal the enemy flag and bring it home. First to 3 captures.' },
    warzone: { name: 'Warzone', short: 'WARZONE', time: 480, killsToWin: 150, respawn: 3, desc: 'Charge the enemy lines. First team to 150 eliminations.' },
  };

  // ---------- Guns ----------
  // spread: radians of random cone (hip). range: full damage distance; beyond it damage is 60%.
  const WEAPONS = {
    pistol:  { name: 'M9 Sidearm',      cls: 'Pistol',  price: 0,    dmg: 26,  rate: 0.2,  auto: false, mag: 12,  reload: 1.3, spread: 0.014, range: 60,  zoom: 1.25, recoil: 0.02,  sound: 'pistol' },
    carbine: { name: 'Recruit Carbine', cls: 'Rifle',   price: 0,    dmg: 20,  rate: 0.12, auto: true,  mag: 25,  reload: 1.8, spread: 0.022, range: 80,  zoom: 1.45, recoil: 0.012, sound: 'rifle' },
    smg:     { name: 'Viper SMG',       cls: 'SMG',     price: 800,  dmg: 15,  rate: 0.065, auto: true, mag: 32,  reload: 1.6, spread: 0.032, range: 45,  zoom: 1.3,  recoil: 0.009, sound: 'smg', fast: 1.08 },
    shotgun: { name: 'Breacher 12G',    cls: 'Shotgun', price: 1000, dmg: 13,  pellets: 9, rate: 0.8, auto: false, mag: 6, reload: 2.4, spread: 0.075, range: 22, zoom: 1.2, recoil: 0.06, sound: 'shotgun' },
    rifle:   { name: 'Ranger AR',       cls: 'Rifle',   price: 1500, dmg: 24,  rate: 0.1,  auto: true,  mag: 30,  reload: 2.0, spread: 0.015, range: 100, zoom: 1.6,  recoil: 0.013, sound: 'rifle' },
    dmr:     { name: 'Marksman DMR',    cls: 'Marksman', price: 2200, dmg: 50, rate: 0.32, auto: false, mag: 12,  reload: 2.2, spread: 0.007, range: 150, zoom: 2.4,  recoil: 0.035, sound: 'dmr' },
    sniper:  { name: 'Longbow .50',     cls: 'Sniper',  price: 3000, dmg: 115, rate: 1.25, auto: false, mag: 5,   reload: 3.0, spread: 0.003, range: 250, zoom: 5,    recoil: 0.09,  sound: 'sniper', scope: true, hipPenalty: 3 },
    lmg:     { name: 'Hammer LMG',      cls: 'LMG',     price: 3500, dmg: 22,  rate: 0.08, auto: true,  mag: 100, reload: 4.2, spread: 0.028, range: 100, zoom: 1.45, recoil: 0.011, sound: 'lmg', fast: 0.86 },
    rocket:  { name: 'Thumper RPG',     cls: 'Launcher', price: 5000, dmg: 135, splash: 5.5, rate: 1.4, auto: false, mag: 1, reload: 2.6, spread: 0.004, range: 200, zoom: 1.3, recoil: 0.08, sound: 'rocket', projectile: 55, fast: 0.88 },
  };
  const WEAPON_IDS = Object.keys(WEAPONS);
  const PRIMARIES = WEAPON_IDS.filter((w) => w !== 'pistol');

  // ---------- Map ----------
  // Ground is y = 0. Team 0 (blue) base on -x, team 1 (red) on +x. Boxes: centre x/z, size w (x) d (z) h.
  const MAP_HX = 100, MAP_HZ = 55;
  const BASE = [{ x: -72, z: 0 }, { x: 72, z: 0 }];
  const LANES_Z = [-32, 0, 32];

  function buildMap() {
    const boxes = [];
    const add = (x, z, w, d, h, kind) => boxes.push({ x, z, w, d, h, kind });
    add(0, -MAP_HZ - 1, MAP_HX * 2 + 4, 2, 7, 'wall');
    add(0, MAP_HZ + 1, MAP_HX * 2 + 4, 2, 7, 'wall');
    add(-MAP_HX - 1, 0, 2, MAP_HZ * 2, 7, 'wall');
    add(MAP_HX + 1, 0, 2, MAP_HZ * 2, 7, 'wall');
    // One quarter (x < 0, z < 0), mirrored over both axes.
    const quarter = [
      [-78, -10, 2, 8, 3, 'concrete'],
      [-55, -16, 12, 3, 2.6, 'container'],
      [-40, -20, 10, 8, 5, 'building'],
      [-65, -5, 2, 2, 1.4, 'crate'],
      [-70, -28, 2, 2, 2.2, 'crate'],
      [-48, -38, 2.5, 2.5, 1.4, 'crate'],
      [-62, -37, 6, 1, 1.1, 'sandbag'],
      [-20, -6, 2, 2, 1.4, 'crate'],
      [-28, -12, 1, 6, 1.1, 'sandbag'],
      [-30, -46, 12, 3, 2.6, 'container'],
      [-88, -40, 8, 8, 4.5, 'building'],
      [-12, -24, 4, 4, 2.2, 'crate'],
      [-85, -26, 1, 6, 1.1, 'sandbag'],
      [-60, -48, 3, 3, 2.2, 'crate'],
    ];
    for (const [x, z, w, d, h, k] of quarter) {
      add(x, z, w, d, h, k); add(x, -z, w, d, h, k);
      add(-x, z, w, d, h, k); add(-x, -z, w, d, h, k);
    }
    for (const [x, z, w, d, h, k] of [[0, -14, 6, 4, 4, 'concrete'], [0, -4, 2, 2, 1.4, 'crate'], [0, -44, 4, 4, 2.2, 'crate']]) {
      add(x, z, w, d, h, k); add(x, -z, w, d, h, k);
    }
    for (const b of boxes) {
      b.minx = b.x - b.w / 2; b.maxx = b.x + b.w / 2;
      b.minz = b.z - b.d / 2; b.maxz = b.z + b.d / 2;
      b.miny = 0; b.maxy = b.h;
    }
    return boxes;
  }
  const BOXES = buildMap();

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  function blocked(x, z, r) {
    for (const b of BOXES) if (x > b.minx - r && x < b.maxx + r && z > b.minz - r && z < b.maxz + r) return true;
    return false;
  }

  // Highest surface under a body's footprint that it can stand on (within a step of its feet).
  function groundHeight(x, z, y, r) {
    let g = 0;
    for (const b of BOXES) {
      if (x + r <= b.minx || x - r >= b.maxx || z + r <= b.minz || z - r >= b.maxz) continue;
      if (b.maxy <= y + PHYS.step && b.maxy > g) g = b.maxy;
    }
    return g;
  }

  // Push a body (feet at p.y) out of any box it intersects horizontally.
  function collide(p, r) {
    for (const b of BOXES) {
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
    p.x = clamp(p.x, -MAP_HX + r, MAP_HX - r);
    p.z = clamp(p.z, -MAP_HZ + r, MAP_HZ - r);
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
  function raycastWorld(o, d, max) {
    let t = max;
    if (d[1] < -1e-6) { const tg = -o[1] / d[1]; if (tg < t) t = tg; }
    for (const b of BOXES) {
      const tb = rayBox(o[0], o[1], o[2], d[0], d[1], d[2], b.minx, b.miny, b.minz, b.maxx, b.maxy, b.maxz);
      if (tb < t) t = tb;
    }
    return t;
  }

  // Hitbox of a soldier standing with feet at (x, y, z): body + head.
  function rayPlayer(o, d, x, y, z, max) {
    const tb = rayBox(o[0], o[1], o[2], d[0], d[1], d[2], x - 0.36, y, z - 0.36, x + 0.36, y + 1.42, z + 0.36);
    const th = rayBox(o[0], o[1], o[2], d[0], d[1], d[2], x - 0.24, y + 1.42, z - 0.24, x + 0.24, y + 1.9, z + 0.24);
    if (th <= max && th <= tb) return { t: th, head: true };
    if (tb <= max) return { t: tb, head: false };
    return null;
  }

  function dirFrom(yaw, pitch) {
    const c = Math.cos(pitch);
    return [-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c];
  }

  function randomSpawn(team, rnd) {
    const sx = team === 0 ? -1 : 1;
    for (let i = 0; i < 60; i++) {
      const x = sx * (82 + rnd() * 14), z = (rnd() - 0.5) * 48;
      if (!blocked(x, z, 0.8)) return { x, y: 0, z, yaw: team === 0 ? -Math.PI / 2 : Math.PI / 2 };
    }
    return { x: sx * 92, y: 0, z: 0, yaw: team === 0 ? -Math.PI / 2 : Math.PI / 2 };
  }

  const BOT_NAMES = ['Hawk', 'Viper', 'Ghost', 'Bulldog', 'Rook', 'Maverick', 'Dutch', 'Sarge', 'Tank', 'Echo', 'Kilo', 'Bravo', 'Nomad', 'Spike', 'Rex',
    'Fox', 'Brick', 'Diesel', 'Ace', 'Hammer', 'Jinx', 'Rocco', 'Patch', 'Scout', 'Moose', 'Cobra', 'Blaze', 'Grit', 'Ranger', 'Duke', 'Mako', 'Wolf', 'Ozzy', 'Flint'];
  const BOT_GUNS = ['carbine', 'carbine', 'smg', 'rifle', 'rifle', 'shotgun', 'dmr', 'sniper', 'lmg', 'smg', 'rifle'];

  // ---------- Match ----------
  class Match {
    // opts: { mode, broadcast(type, data), send(cid, type, data), rnd? }
    constructor(opts) {
      this.mode = opts.mode in MODES ? opts.mode : 'ctf';
      this.cfg = MODES[this.mode];
      this.broadcast = opts.broadcast;
      this.sendTo = opts.send;
      this.rnd = opts.rnd || Math.random;
      this.ents = [];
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
      this.flags = [0, 1].map((t) => ({ team: t, state: 0, x: BASE[t].x, z: BASE[t].z, carrier: 0, dropT: 0 }));
      for (let t = 0; t < 2; t++) for (let i = 0; i < TEAM_SIZE; i++) this.addBot(t);
    }

    botName() {
      for (let i = 0; i < 50; i++) {
        const n = BOT_NAMES[(this.rnd() * BOT_NAMES.length) | 0];
        if (!this.usedNames.has(n)) { this.usedNames.add(n); return n; }
      }
      return 'Bot' + this.nextId;
    }

    makeEnt(team, extra) {
      const sp = randomSpawn(team, this.rnd);
      const e = Object.assign({
        id: this.nextId++, team, x: sp.x, y: 0, z: sp.z, yaw: sp.yaw, pitch: 0, vy: 0,
        hp: 100, alive: true, respawnT: 0, prot: this.time + 1.5, lastHit: -99, moving: false,
        kills: 0, deaths: 0, caps: 0, score: 0, primary: 'carbine', weapon: 'carbine', lastShot: {}, firedT: -99,
      }, extra);
      this.ents.push(e);
      this.rosterDirty = true;
      return e;
    }

    addBot(team) {
      const skill = 0.35 + this.rnd() * 0.45;
      const gun = BOT_GUNS[(this.rnd() * BOT_GUNS.length) | 0];
      return this.makeEnt(team, {
        bot: true, name: this.botName(), primary: gun, weapon: gun, skill,
        role: this.rnd() < 0.68 ? 'attack' : 'defend', lane: (this.rnd() * 3) | 0,
        scanT: 0, target: null, reactT: 0, nextFire: 0, mag: WEAPONS[gun].mag, reloadT: 0,
        strafeDir: 1, strafeT: 0, goal: null, goalT: 0, stuckT: 0, lastPos: null, unstuckT: 0, unstuckDir: 0,
      });
    }

    bots(team) { return this.ents.filter((e) => e.bot && e.team === team); }
    humans() { return this.ents.filter((e) => !e.bot); }
    timeLeft() { return Math.max(0, this.cfg.time - this.time); }

    // Team with room for `n` humans (replacing bots), preferring the side with fewer humans.
    teamFor(n) {
      const opts = [0, 1].filter((t) => this.bots(t).length >= n);
      if (!opts.length) return -1;
      opts.sort((a, b) => this.ents.filter((e) => !e.bot && e.team === a).length - this.ents.filter((e) => !e.bot && e.team === b).length || this.rnd() - 0.5);
      return opts[0];
    }

    addHuman(cid, name, team, primary) {
      const bot = this.bots(team)[0];
      if (!bot) return null;
      this.removeEnt(bot);
      const gun = PRIMARIES.includes(primary) ? primary : 'carbine';
      const e = this.makeEnt(team, { cid, name: String(name || 'Soldier').slice(0, 16), primary: gun, weapon: gun });
      this.sendTo(cid, 'spawn', { x: e.x, y: e.y, z: e.z, yaw: e.yaw });
      this.events.push({ k: 'j', id: e.id });
      return e;
    }

    removeHuman(cid) {
      const e = this.ents.find((x) => x.cid === cid);
      if (!e) return;
      this.removeEnt(e);
      if (!this.over) this.addBot(e.team);
    }

    removeEnt(e) {
      this.dropFlag(e);
      this.ents = this.ents.filter((x) => x !== e);
      if (e.bot) this.usedNames.delete(e.name);
      for (const o of this.ents) if (o.target === e) o.target = null;
      this.rosterDirty = true;
    }

    byCid(cid) { return this.ents.find((e) => e.cid === cid); }
    byId(id) { return this.ents.find((e) => e.id === id); }

    // ----- Human input -----
    input(cid, m) {
      const e = this.byCid(cid);
      if (!e || !e.alive || !m) return;
      const num = (v) => typeof v === 'number' && isFinite(v);
      if (!num(m.x) || !num(m.y) || !num(m.z)) return;
      e.x = clamp(m.x, -MAP_HX, MAP_HX); e.y = clamp(m.y, 0, 20); e.z = clamp(m.z, -MAP_HZ, MAP_HZ);
      if (num(m.yaw)) e.yaw = m.yaw;
      if (num(m.pitch)) e.pitch = clamp(m.pitch, -1.55, 1.55);
      e.moving = !!m.mv;
      if (m.w === 'pistol' || m.w === e.primary) e.weapon = m.w;
    }

    shot(cid, m) {
      const e = this.byCid(cid);
      if (!e || !e.alive || !m || this.over) return;
      const wid = m.w;
      if (wid !== 'pistol' && wid !== e.primary) return;
      const w = WEAPONS[wid];
      if (this.time - (e.lastShot[wid] || -99) < w.rate * 0.6) return;
      e.lastShot[wid] = this.time;
      e.firedT = this.time;
      const ok = (a) => Array.isArray(a) && a.length === 3 && a.every((v) => typeof v === 'number' && isFinite(v));
      if (w.projectile) {
        if (!ok(m.o) || !ok(m.d)) return;
        this.spawnRocket(e, m.o, m.d);
        return;
      }
      if (ok(m.e)) this.events.push({ k: 's', id: e.id, e: m.e.map(r2) });
      if (!Array.isArray(m.hits)) return;
      for (const h of m.hits.slice(0, w.pellets || 1)) {
        const t = h && this.byId(h.id);
        if (!t || !t.alive || t.team === e.team) continue;
        const dist = Math.hypot(t.x - e.x, t.z - e.z);
        if (dist > w.range * 2.2 + 8) continue;
        const dmg = w.dmg * (h.head ? HEADSHOT : 1) * (dist > w.range ? 0.6 : 1);
        this.damage(t, dmg, e, wid, !!h.head);
      }
    }

    spawnRocket(e, o, d) {
      const len = Math.hypot(d[0], d[1], d[2]) || 1;
      const sp = WEAPONS.rocket.projectile;
      this.projectiles.push({ id: this.nextId++, owner: e.id, team: e.team, x: o[0], y: o[1], z: o[2], vx: d[0] / len * sp, vy: d[1] / len * sp, vz: d[2] / len * sp, life: 4 });
      this.events.push({ k: 'r', id: e.id });
    }

    damage(t, amt, src, wid, head) {
      if (!t.alive || t.prot > this.time || this.over) return;
      t.hp -= amt;
      t.lastHit = this.time;
      this.events.push({ k: 'd', v: t.id, a: src.id, n: Math.round(amt) });
      if (t.bot && src && (!t.target || this.rnd() < 0.5)) { t.target = src; t.reactT = Math.min(t.reactT, this.time + 0.25); }
      if (t.hp <= 0) this.kill(t, src, wid, head);
    }

    kill(t, src, wid, head) {
      t.hp = 0; t.alive = false; t.deaths++;
      t.respawnT = this.time + this.cfg.respawn;
      this.dropFlag(t);
      if (src && src !== t) {
        src.kills++; src.score += 100 + (head ? 25 : 0);
        if (this.mode === 'warzone') this.score[src.team]++;
      }
      this.events.push({ k: 'k', a: src ? src.id : 0, v: t.id, w: wid, h: head ? 1 : 0 });
    }

    respawn(e) {
      const sp = randomSpawn(e.team, this.rnd);
      Object.assign(e, { x: sp.x, y: 0, z: sp.z, yaw: sp.yaw, pitch: 0, hp: 100, alive: true, prot: this.time + 1.5, target: null, goal: null });
      if (e.bot) { e.mag = WEAPONS[e.primary].mag; e.reloadT = 0; e.lane = (this.rnd() * 3) | 0; }
      else this.sendTo(e.cid, 'spawn', { x: e.x, y: 0, z: e.z, yaw: e.yaw });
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
      for (const f of this.flags) {
        if (f.state === 1) {
          const c = this.byId(f.carrier);
          if (!c || !c.alive) { f.state = 0; f.x = BASE[f.team].x; f.z = BASE[f.team].z; f.carrier = 0; continue; }
          f.x = c.x; f.z = c.z;
          const home = this.flags[c.team];
          if (home.state === 0 && Math.hypot(c.x - BASE[c.team].x, c.z - BASE[c.team].z) < 3.2) {
            this.score[c.team]++;
            c.caps++; c.score += 500;
            f.state = 0; f.x = BASE[f.team].x; f.z = BASE[f.team].z; f.carrier = 0;
            this.events.push({ k: 'f', t: f.team, a: 'cap', id: c.id });
          }
          continue;
        }
        if (f.state === 2 && this.time - f.dropT > 20) {
          f.state = 0; f.x = BASE[f.team].x; f.z = BASE[f.team].z;
          this.events.push({ k: 'f', t: f.team, a: 'ret', id: 0 });
          continue;
        }
        for (const e of this.ents) {
          if (!e.alive || Math.hypot(e.x - f.x, e.z - f.z) > 2 || e.y > 3) continue;
          if (e.team !== f.team) {
            f.state = 1; f.carrier = e.id; e.score += 50;
            this.events.push({ k: 'f', t: f.team, a: 'take', id: e.id });
            break;
          } else if (f.state === 2) {
            f.state = 0; f.x = BASE[f.team].x; f.z = BASE[f.team].z; e.score += 50;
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
        const sp = Math.hypot(p.vx, p.vy, p.vz), step = sp * dt;
        const d = [p.vx / sp, p.vy / sp, p.vz / sp], o = [p.x, p.y, p.z];
        let t = raycastWorld(o, d, step);
        for (const e of this.ents) {
          if (!e.alive || e.team === p.team) continue;
          const h = rayPlayer(o, d, e.x, e.y, e.z, t);
          if (h && h.t < t) t = h.t;
        }
        if (t < step || p.life <= 0) {
          this.explode(p, o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t);
          p.dead = true;
        } else { p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; }
      }
      this.projectiles = this.projectiles.filter((p) => !p.dead);
    }

    explode(p, x, y, z) {
      const w = WEAPONS.rocket, src = this.byId(p.owner) || { id: 0, team: p.team };
      this.events.push({ k: 'x', p: [r2(x), r2(y), r2(z)] });
      for (const e of this.ents) {
        if (!e.alive || e.team === p.team) continue;
        const d = Math.hypot(e.x - x, e.y + 1 - y, e.z - z);
        if (d < w.splash) this.damage(e, w.dmg * (1 - (d / w.splash) * 0.7), src, 'rocket', false);
      }
    }

    // ----- Bots -----
    los(a, b) {
      const o = [a.x, a.y + PHYS.eye, a.z];
      const dx = b.x - a.x, dy = b.y + 1.2 - o[1], dz = b.z - a.z, d = Math.hypot(dx, dy, dz) || 1;
      return raycastWorld(o, [dx / d, dy / d, dz / d], d) >= d - 0.1;
    }

    findTarget(b) {
      const w = WEAPONS[b.weapon];
      const maxD = Math.min(w.range * 1.3, 95);
      const cands = [];
      for (const e of this.ents) {
        if (!e.alive || e.team === b.team) continue;
        const d = Math.hypot(e.x - b.x, e.z - b.z);
        if (d < maxD) cands.push([d, e]);
      }
      cands.sort((a, c) => a[0] - c[0]);
      for (let i = 0; i < Math.min(4, cands.length); i++) if (this.los(b, cands[i][1])) return cands[i][1];
      return null;
    }

    // Point the bot wants to reach, routed along its lane for long trips.
    route(b, tx, tz) {
      if (Math.abs(tx - b.x) < 14) return { x: tx, z: tz };
      const s = Math.sign(tx - b.x), lz = LANES_Z[b.lane];
      for (const wx of s > 0 ? [-75, -50, -25, 0, 25, 50, 75] : [75, 50, 25, 0, -25, -50, -75]) {
        if ((wx - b.x) * s > 3 && (tx - wx) * s > 0) return { x: wx, z: lz };
      }
      return { x: tx, z: tz };
    }

    botGoal(b) {
      const enemy = 1 - b.team;
      if (this.mode === 'ctf') {
        const myFlag = this.flags[b.team], theirFlag = this.flags[enemy];
        if (theirFlag.state === 1 && theirFlag.carrier === b.id) return this.route(b, BASE[b.team].x, BASE[b.team].z);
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
        if (!b.goal || this.time > b.goalT || Math.hypot(b.goal.x - b.x, b.goal.z - b.z) < 2) {
          const sx = b.team === 0 ? 1 : -1;
          b.goal = { x: BASE[b.team].x + sx * (6 + this.rnd() * 22), z: (this.rnd() - 0.5) * 50 };
          b.goalT = this.time + 6 + this.rnd() * 6;
        }
        return this.route(b, b.goal.x, b.goal.z);
      }
      // Warzone: charge into the enemy half, then roam it.
      if (!b.goal || this.time > b.goalT || Math.hypot(b.goal.x - b.x, b.goal.z - b.z) < 3) {
        const sx = b.team === 0 ? 1 : -1;
        b.goal = { x: sx * (this.rnd() * 75 - 15), z: (this.rnd() - 0.5) * 90 };
        b.goalT = this.time + 10 + this.rnd() * 8;
      }
      return this.route(b, b.goal.x, b.goal.z);
    }

    updateBot(b, dt) {
      const w = WEAPONS[b.weapon];
      b.scanT -= dt;
      if (b.target && (!b.target.alive || !this.ents.includes(b.target))) b.target = null;
      if (b.scanT <= 0) {
        b.scanT = 0.25 + this.rnd() * 0.2;
        const t = this.findTarget(b);
        if (t !== b.target) {
          if (t && !b.target) b.reactT = this.time + 0.3 + this.rnd() * 0.5 * (1.2 - b.skill);
          b.target = t;
        }
      }
      const carrying = this.mode === 'ctf' && this.flags[1 - b.team].state === 1 && this.flags[1 - b.team].carrier === b.id;
      const goal = this.botGoal(b);
      let mx = goal.x - b.x, mz = goal.z - b.z;
      let gl = Math.hypot(mx, mz);
      if (gl > 0.01) { mx /= gl; mz /= gl; } else { mx = 0; mz = 0; }
      let speed = PHYS.walk * 0.88 * (w.fast || 1);
      const t = b.target;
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
        if (this.time >= b.reactT && this.time >= b.nextFire && this.time >= b.reloadT && d <= w.range * 1.3) this.botFire(b, t, d);
      } else if (gl > 0.01) {
        b.yaw = Math.atan2(-mx, -mz);
        b.pitch *= 0.9;
      }
      // Keep a little space from teammates.
      for (const o of this.ents) {
        if (o === b || !o.alive || o.team !== b.team) continue;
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
        collide(b, PHYS.radius);
        b.y = groundHeight(b.x, b.z, b.y, PHYS.radius * 0.9);
      }
      // Stuck detection.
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
        const tx = t.x + (this.rnd() - 0.5) * d * err, ty = t.y + 0.4, tz = t.z + (this.rnd() - 0.5) * d * err;
        this.spawnRocket(b, o, [tx - o[0], ty - o[1], tz - o[2]]);
        return;
      }
      const distF = clamp(1.25 - d / (w.range * 1.1), 0.15, 1.15);
      const moveF = t.moving ? 0.75 : 1;
      const spreadF = clamp(1.15 - w.spread * 8, 0.5, 1.1);
      const chance = clamp((0.045 + 0.1 * b.skill) * distF * moveF * spreadF * (w.pellets ? 0.55 : 1), 0.02, 0.85);
      let anyHit = false;
      for (let i = 0; i < (w.pellets || 1); i++) {
        if (this.rnd() < chance) {
          const head = this.rnd() < 0.12 + b.skill * 0.1;
          this.damage(t, w.dmg * (head ? HEADSHOT : 1) * (d > w.range ? 0.6 : 1), b, b.weapon, head);
          anyHit = true;
          if (!t.alive) break;
        }
      }
      const miss = anyHit ? 0.15 : 1.2;
      this.events.push({ k: 's', id: b.id, e: [r2(t.x + (this.rnd() - 0.5) * miss), r2(t.y + 1.1 + (this.rnd() - 0.3) * miss), r2(t.z + (this.rnd() - 0.5) * miss)] });
    }

    // ----- Tick -----
    tick(dt) {
      if (this.over) return;
      this.time += dt;
      this.tickN++;
      for (const e of this.ents) {
        if (!e.alive) { if (this.time >= e.respawnT) this.respawn(e); continue; }
        if (e.hp < 100 && this.time - e.lastHit > 5) e.hp = Math.min(100, e.hp + 20 * dt);
        if (e.bot) this.updateBot(e, dt);
      }
      this.updateProjectiles(dt);
      this.updateFlags();

      const c = this.cfg;
      if (this.mode === 'ctf' && Math.max(...this.score) >= c.capsToWin) this.finish(this.score[0] > this.score[1] ? 0 : 1);
      else if (this.mode === 'warzone' && Math.max(...this.score) >= c.killsToWin) this.finish(this.score[0] > this.score[1] ? 0 : 1);
      else if (this.time >= c.time) this.finish(this.score[0] === this.score[1] ? -1 : this.score[0] > this.score[1] ? 0 : 1);

      if (this.rosterDirty) {
        this.rosterDirty = false;
        this.broadcast('roster', this.ents.map((e) => ({ id: e.id, name: e.name, team: e.team, bot: !!e.bot })));
      }
      const snap = {
        t: r2(this.time), tl: Math.ceil(this.timeLeft()), sc: this.score,
        e: this.ents.map((e) => [e.id, r2(e.x), r2(e.y), r2(e.z), r2(e.yaw), r2(e.pitch),
          (e.alive ? 1 : 0) | (e.moving ? 2 : 0) | (this.time - e.firedT < 0.15 ? 4 : 0) | (e.prot > this.time ? 8 : 0),
          WEAPON_IDS.indexOf(e.weapon), Math.ceil(e.hp)]),
        ev: this.events,
      };
      if (this.mode === 'ctf') snap.f = this.flags.map((f) => [f.state, r2(f.x), r2(f.z), f.carrier]);
      if (this.projectiles.length) snap.p = this.projectiles.map((p) => [p.id, r2(p.x), r2(p.y), r2(p.z), r2(p.vx), r2(p.vy), r2(p.vz)]);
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
    TEAM_SIZE, TICK, PHYS, HEADSHOT, MODES, WEAPONS, WEAPON_IDS, PRIMARIES,
    MAP_HX, MAP_HZ, BASE, BOXES, LANES_Z,
    clamp, blocked, groundHeight, collide, raycastWorld, rayPlayer, dirFrom, randomSpawn, levelFor,
    Match,
  };
});
