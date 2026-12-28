// FRONTLINE — shared game rules, battle simulation, match flow and CPU commander.
// Loaded by the browser (window.ArmyGame) and by server.js (require).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ArmyGame = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- Field ----------
  // Tiles. Side 0 deploys at the bottom (y > 16), side 1 at the top.
  const W = 18, H = 32;
  const RIVER_TOP = 15, RIVER_BOT = 17;
  const BRIDGES = [3.5, 14.5];
  const BRIDGE_HALF = 1.1;
  const DT = 0.1;
  const MAX_BATTLE = 60;

  const START_COINS = 250;
  const MAX_UNITS = 16;
  const MAX_ROUNDS = 7;
  const PREP_FIRST = 60, PREP_TIME = 45;
  const TECH_COST = { 2: 150, 3: 320 };
  const HQ_HP = 3200, BUNKER_HP = 1800;

  // ---------- Troops ----------
  // vsArmor: damage multiplier against armored targets (vehicles and structures).
  const UNITS = {
    rifleman:  { name: 'Rifleman',        tier: 1, cost: 30,  hp: 130,  dmg: 14,  rate: 0.9,  range: 4.5, speed: 1.1, hitAir: true, kind: 'inf', vsArmor: 0.6, desc: 'Cheap and reliable. Can shoot down aircraft.' },
    assault:   { name: 'Shotgunner',      tier: 1, cost: 45,  hp: 240,  dmg: 40,  rate: 1.1,  range: 1.6, speed: 1.45, kind: 'inf', vsArmor: 0.6, desc: 'Fast close-range brawler. Shreds infantry.' },
    medic:     { name: 'Field Medic',     tier: 1, cost: 55,  hp: 150,  heal: 20, rate: 1.0,  range: 3,   speed: 1.1, kind: 'inf', support: true, desc: 'Heals every friendly unit nearby. No weapon.' },
    mg:        { name: 'Machine Gunner',  tier: 1, cost: 75,  hp: 250,  dmg: 8,   rate: 0.22, range: 5,   speed: 0.8, hitAir: true, kind: 'inf', vsArmor: 0.5, desc: 'Sprays bullets. Holds the line against infantry.' },
    sniper:    { name: 'Sniper',          tier: 2, cost: 90,  hp: 100,  dmg: 90,  rate: 2.4,  range: 8.5, speed: 0.9, hitAir: true, kind: 'inf', vsArmor: 0.6, desc: 'Huge range, one shot per 2.4s. Fragile.' },
    grenadier: { name: 'Grenadier',       tier: 2, cost: 95,  hp: 170,  dmg: 48,  rate: 1.9,  range: 5,   speed: 0.9, splash: 1.3, kind: 'inf', vsArmor: 1, desc: 'Lobs grenades that hit groups.' },
    bazooka:   { name: 'Bazooka Trooper', tier: 2, cost: 100, hp: 170,  dmg: 70,  rate: 2.1,  range: 5,   speed: 0.9, kind: 'inf', vsArmor: 2.3, desc: 'Rockets wreck tanks, vehicles and bunkers.' },
    flamer:    { name: 'Flamethrower',    tier: 2, cost: 110, hp: 320,  dmg: 17,  rate: 0.25, range: 2.2, speed: 1.0, splash: 0.9, kind: 'inf', vsArmor: 0.7, desc: 'Burns everything in a short cone.' },
    demo:      { name: 'Demolition Expert', tier: 2, cost: 120, hp: 330, dmg: 170, rate: 1.6, range: 0.9, speed: 1.7, targets: 'buildings', kind: 'inf', vsArmor: 1, desc: 'Ignores troops and sprints at bunkers with TNT.' },
    jeep:      { name: 'Recon Jeep',      tier: 2, cost: 130, hp: 560,  dmg: 11,  rate: 0.25, range: 4.5, speed: 2.0, hitAir: true, armored: true, kind: 'veh', size: 0.55, vsArmor: 0.6, desc: 'Fast armored car with a mounted gun.' },
    aa:        { name: 'Flak Cannon',     tier: 3, cost: 150, hp: 600,  dmg: 32,  rate: 0.5,  range: 6.5, speed: 0.6, hitAir: true, vsAir: 3, armored: true, kind: 'veh', size: 0.6, vsArmor: 0.8, desc: 'Triple damage against aircraft.' },
    artillery: { name: 'Howitzer',        tier: 3, cost: 230, hp: 400,  dmg: 125, rate: 3.6,  range: 11,  minRange: 3, speed: 0.5, splash: 1.8, armored: true, kind: 'veh', size: 0.6, vsArmor: 1.3, desc: 'Long-range shells. Cannot fire up close.' },
    tank:      { name: 'Battle Tank',     tier: 3, cost: 260, hp: 1700, dmg: 135, rate: 2.6,  range: 5,   speed: 0.6, splash: 1, armored: true, kind: 'veh', size: 0.75, vsArmor: 1.2, desc: 'Heavy armor, big cannon. Leads the push.' },
    heli:      { name: 'Gunship',         tier: 3, cost: 300, hp: 850,  dmg: 26,  rate: 0.3,  range: 4.5, speed: 1.5, hitAir: true, air: true, kind: 'air', size: 0.65, vsArmor: 0.8, desc: 'Flies over the river. Only anti-air can hit it.' },
  };
  const UNIT_ORDER = Object.keys(UNITS);
  const LEVEL_MULT = [1, 1, 1.25, 1.55];

  function upgradeCost(type, lvl) { return Math.round(UNITS[type].cost * (lvl === 1 ? 2 : 4)); }
  function sellValue(type) { return Math.floor(UNITS[type].cost / 2); }

  function structLayout(side) {
    const f = side === 0 ? (y) => y : (y) => H - y;
    return [
      { key: 'b0', kind: 'bunker', x: 3.5, y: f(25.5), size: 1.1, maxHp: BUNKER_HP, dmg: 42, rate: 0.8, range: 7 },
      { key: 'b1', kind: 'bunker', x: 14.5, y: f(25.5), size: 1.1, maxHp: BUNKER_HP, dmg: 42, rate: 0.8, range: 7 },
      { key: 'hq', kind: 'hq', x: 9, y: f(29.3), size: 1.5, maxHp: HQ_HP, dmg: 60, rate: 1.0, range: 7.5 },
    ];
  }

  function inDeployZone(side, x, y) {
    if (x < 0.5 || x > W - 0.5) return false;
    if (side === 0 ? (y < 18 || y > H - 0.5) : (y > 14 || y < 0.5)) return false;
    for (const s of structLayout(side)) {
      const dx = x - s.x, dy = y - s.y;
      if (dx * dx + dy * dy < (s.size + 0.45) * (s.size + 0.45)) return false;
    }
    return true;
  }

  // ---------- Battle simulation ----------
  // Deterministic: fixed step, fixed iteration order, no randomness, only + - * / sqrt.
  function dist(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }
  function inRiver(y) { return y > RIVER_TOP && y < RIVER_BOT; }
  function onBridge(x) { for (const b of BRIDGES) if (Math.abs(x - b) <= BRIDGE_HALF) return true; return false; }

  class Battle {
    // init: { units: [{id, side, type, lvl, x, y}], structs: [[{key,hp}...], [...]] }
    constructor(init) {
      this.t = 0;
      this.over = false;
      this.ents = [];
      this.kills = [0, 0];       // coin value of enemy units killed, by side
      this.killCount = [0, 0];
      let sid = 100000;
      for (let side = 0; side < 2; side++) {
        for (const s of structLayout(side)) {
          const hp = Math.max(0, init.structs[side][s.key]);
          this.ents.push({
            id: sid++, side, struct: true, key: s.key, kind: s.kind, x: s.x, y: s.y, size: s.size,
            hp, maxHp: s.maxHp, dmg: s.dmg, rate: s.rate, range: s.range, cd: 0, hitAir: true, armored: true, target: null,
          });
        }
      }
      for (const u of init.units) {
        const d = UNITS[u.type], m = LEVEL_MULT[u.lvl || 1];
        this.ents.push({
          id: u.id, side: u.side, type: u.type, lvl: u.lvl || 1, x: u.x, y: u.y, px: u.x, py: u.y,
          size: d.size || 0.38, hp: Math.round(d.hp * m), maxHp: Math.round(d.hp * m),
          dmg: (d.dmg || 0) * m, heal: (d.heal || 0) * m, rate: d.rate, range: d.range, speed: d.speed,
          cd: d.rate * 0.5, target: null, air: !!d.air, armored: !!d.armored, hitAir: !!d.hitAir,
          fx: 0, fy: u.side === 0 ? -1 : 1, moving: false,
        });
      }
      this.byId = new Map(this.ents.map((e) => [e.id, e]));
    }

    alive(side) { return this.ents.filter((e) => e.hp > 0 && e.side === side); }

    canTarget(a, b) {
      if (b.hp <= 0 || b.side === a.side) return false;
      if (b.air && !a.hitAir) return false;
      if (!a.struct && UNITS[a.type].targets === 'buildings' && !b.struct) return false;
      return true;
    }

    acquire(e) {
      const d = UNITS[e.type];
      const sight = Math.max(6, e.range + 3);
      let best = null, bd = Infinity;
      if (d.targets !== 'buildings') {
        for (const o of this.ents) {
          if (o.struct || !this.canTarget(e, o)) continue;
          const dd = dist(e.x, e.y, o.x, o.y) - o.size;
          if (d.minRange && dd < d.minRange) continue;
          if (dd < sight && dd < bd) { bd = dd; best = o; }
        }
      }
      if (best) return best;
      for (const o of this.ents) {
        if (!o.struct || !this.canTarget(e, o)) continue;
        const dd = dist(e.x, e.y, o.x, o.y);
        if (dd < bd) { bd = dd; best = o; }
      }
      return best;
    }

    waypoint(e, tx, ty) {
      if (e.air) return [tx, ty];
      const mySideGeo = e.y >= 16 ? 0 : 1, tSide = ty >= 16 ? 0 : 1;
      if (!inRiver(e.y) && mySideGeo === tSide) return [tx, ty];
      let bx = BRIDGES[0], bc = Infinity;
      for (const b of BRIDGES) {
        const c = Math.abs(e.x - b) + Math.abs(tx - b);
        if (c < bc) { bc = c; bx = b; }
      }
      if (inRiver(e.y)) return [bx, tSide === 0 ? RIVER_BOT + 0.6 : RIVER_TOP - 0.6];
      if (Math.abs(e.x - bx) > 0.35) return [bx, mySideGeo === 0 ? RIVER_BOT + 0.4 : RIVER_TOP - 0.4];
      return [bx, tSide === 0 ? RIVER_BOT + 0.6 : RIVER_TOP - 0.6];
    }

    step() {
      if (this.over) return [];
      const ev = [];
      const dmgQ = [];  // [target, amount, attackerSide]
      const ents = this.ents;
      for (const e of ents) { e.px = e.x; e.py = e.y; }

      for (const e of ents) {
        if (e.hp <= 0) continue;
        e.cd -= DT;

        if (e.struct) {
          if (!e.target || e.target.hp <= 0 || dist(e.x, e.y, e.target.x, e.target.y) - e.target.size > e.range) {
            e.target = null; let bd = Infinity;
            for (const o of ents) {
              if (o.struct || !this.canTarget(e, o)) continue;
              const dd = dist(e.x, e.y, o.x, o.y) - o.size;
              if (dd <= e.range && dd < bd) { bd = dd; e.target = o; }
            }
          }
          if (e.target && e.cd <= 0) {
            e.cd = e.rate;
            dmgQ.push([e.target, e.dmg * (e.target.armored ? 0.8 : 1), e.side]);
            ev.push({ t: 'shot', a: e.id, b: e.target.id, k: e.kind === 'hq' ? 'cannon' : 'bullet' });
          }
          continue;
        }

        const d = UNITS[e.type];

        if (d.support) { this.stepMedic(e, ev); continue; }

        const tgt = e.target;
        const lost = !tgt || tgt.hp <= 0 ||
          (!tgt.struct && dist(e.x, e.y, tgt.x, tgt.y) > Math.max(6, e.range + 3) + 2);
        if (lost || (tgt.struct && d.targets !== 'buildings' && ((this.t * 10) | 0) % 5 === 0)) e.target = this.acquire(e);
        const t = e.target;
        e.moving = false;
        if (!t) continue;

        const dd = dist(e.x, e.y, t.x, t.y) - t.size;
        if (dd <= e.range && !(d.minRange && dd < d.minRange && !t.struct)) {
          const len = dd + t.size || 1;
          e.fx = (t.x - e.x) / len; e.fy = (t.y - e.y) / len;
          if (e.cd <= 0) {
            e.cd = e.rate;
            this.attack(e, t, dmgQ, ev);
          }
        } else {
          const [wx, wy] = this.waypoint(e, t.x, t.y);
          const wd = dist(e.x, e.y, wx, wy) || 1;
          const sp = e.speed * DT;
          e.fx = (wx - e.x) / wd; e.fy = (wy - e.y) / wd;
          if (wd <= sp) { e.x = wx; e.y = wy; } else { e.x += e.fx * sp; e.y += e.fy * sp; }
          e.moving = true;
        }
      }

      this.separate();

      for (const [tg, amt, side] of dmgQ) {
        if (tg.hp <= 0) continue;
        tg.hp -= amt;
        if (tg.hp <= 0) {
          tg.hp = 0;
          ev.push({ t: 'die', id: tg.id });
          if (!tg.struct) { this.kills[side] += UNITS[tg.type].cost; this.killCount[side]++; }
        }
      }

      this.t += DT;
      const a0 = ents.some((e) => e.side === 0 && !e.struct && e.hp > 0);
      const a1 = ents.some((e) => e.side === 1 && !e.struct && e.hp > 0);
      const hqDown = ents.some((e) => e.kind === 'hq' && e.hp <= 0);
      if ((!a0 && !a1) || hqDown || this.t >= MAX_BATTLE - 1e-6) this.over = true;
      return ev;
    }

    stepMedic(e, ev) {
      let best = null, bd = Infinity, near = null, nd = Infinity;
      for (const o of this.ents) {
        if (o === e || o.struct || o.side !== e.side || o.hp <= 0 || UNITS[o.type].support) continue;
        const dd = dist(e.x, e.y, o.x, o.y);
        if (o.hp < o.maxHp && dd < 7 && dd < bd) { bd = dd; best = o; }
        if (dd < nd) { nd = dd; near = o; }
      }
      const goal = best || near;
      e.moving = false;
      if (e.cd <= 0 && best && bd <= e.range) {
        e.cd = e.rate;
        for (const o of this.ents) {
          if (o.struct || o.side !== e.side || o.hp <= 0 || o.hp >= o.maxHp) continue;
          if (dist(e.x, e.y, o.x, o.y) <= e.range) {
            o.hp = Math.min(o.maxHp, o.hp + e.heal);
            ev.push({ t: 'heal', a: e.id, b: o.id });
          }
        }
      }
      if (!goal) return;
      const keep = best ? e.range * 0.6 : 1.4;
      const gd = dist(e.x, e.y, goal.x, goal.y);
      if (gd > keep) {
        const [wx, wy] = this.waypoint(e, goal.x, goal.y);
        const wd = dist(e.x, e.y, wx, wy) || 1;
        const sp = e.speed * DT;
        e.fx = (wx - e.x) / wd; e.fy = (wy - e.y) / wd;
        if (wd <= sp) { e.x = wx; e.y = wy; } else { e.x += e.fx * sp; e.y += e.fy * sp; }
        e.moving = true;
      }
    }

    attack(e, t, dmgQ, ev) {
      const d = UNITS[e.type];
      const mult = (o) => (o.armored ? d.vsArmor : 1) * (o.air ? (d.vsAir || 1) : 1);
      const kind = { sniper: 'snipe', bazooka: 'rocket', grenadier: 'grenade', flamer: 'flame', tank: 'shell', artillery: 'art', demo: 'tnt', assault: 'buck', aa: 'flak' }[e.type] || 'bullet';
      ev.push({ t: 'shot', a: e.id, b: t.id, k: kind });
      if (d.splash) {
        const cx = t.x, cy = t.y;
        for (const o of this.ents) {
          if (o.hp <= 0 || o.side === e.side) continue;
          if (o !== t && (o.air !== t.air)) continue;
          if (o.air && !e.hitAir) continue;
          if (o === t || dist(cx, cy, o.x, o.y) - o.size <= d.splash) dmgQ.push([o, e.dmg * mult(o), e.side]);
        }
        if (kind !== 'flame') ev.push({ t: 'boom', x: cx, y: cy, r: d.splash });
      } else {
        dmgQ.push([t, e.dmg * mult(t), e.side]);
        if (kind === 'tnt' || kind === 'rocket') ev.push({ t: 'boom', x: t.x, y: t.y, r: 0.7 });
      }
    }

    separate() {
      const ents = this.ents;
      for (let i = 0; i < ents.length; i++) {
        const a = ents[i];
        if (a.hp <= 0 || a.struct) continue;
        for (let j = i + 1; j < ents.length; j++) {
          const b = ents[j];
          if (b.hp <= 0 || b.struct || a.air !== b.air) continue;
          const min = (a.size + b.size) * 0.85;
          const dx = b.x - a.x, dy = b.y - a.y;
          const dd = dx * dx + dy * dy;
          if (dd >= min * min) continue;
          const dl = Math.sqrt(dd);
          let nx, ny;
          if (dl < 1e-6) { nx = (a.id < b.id ? 1 : -1); ny = 0; } else { nx = dx / dl; ny = dy / dl; }
          const push = (min - dl) * 0.5;
          // Heavier units get shoved less.
          const wa = a.size * a.size, wb = b.size * b.size, tot = wa + wb;
          a.x -= nx * push * (wb / tot) * 2; a.y -= ny * push * (wb / tot) * 2;
          b.x += nx * push * (wa / tot) * 2; b.y += ny * push * (wa / tot) * 2;
        }
      }
      for (const e of ents) {
        if (e.hp <= 0 || e.struct) continue;
        if (!e.air) {
          for (const s of ents) {
            if (!s.struct || s.hp <= 0) continue;
            const min = s.size + e.size * 0.8;
            const dx = e.x - s.x, dy = e.y - s.y, dl = Math.sqrt(dx * dx + dy * dy);
            if (dl < min && dl > 1e-6) { e.x = s.x + (dx / dl) * min; e.y = s.y + (dy / dl) * min; }
          }
          if (inRiver(e.y) && !onBridge(e.x)) {
            if (onBridge(e.px) && inRiver(e.py)) {
              // Shoved sideways off a bridge: clamp to the bridge edge.
              let bx = BRIDGES[0]; for (const b of BRIDGES) if (Math.abs(e.px - b) < Math.abs(e.px - bx)) bx = b;
              e.x = e.x < bx ? bx - BRIDGE_HALF : bx + BRIDGE_HALF;
            } else {
              e.y = e.y < 16 ? RIVER_TOP : RIVER_BOT;
            }
          }
        }
        if (e.x < 0.3) e.x = 0.3; if (e.x > W - 0.3) e.x = W - 0.3;
        if (e.y < 0.3) e.y = 0.3; if (e.y > H - 0.3) e.y = H - 0.3;
      }
    }

    result() {
      const structs = [{}, {}];
      for (let side = 0; side < 2; side++) for (const s of structLayout(side)) structs[side][s.key] = 0;
      for (const e of this.ents) if (e.struct) structs[e.side][e.key] = Math.max(0, Math.round(e.hp));
      const survivors = this.ents.filter((e) => !e.struct && e.hp > 0).map((e) => e.id);
      return { time: this.t, structs, survivors, kills: this.kills.slice(), killCount: this.killCount.slice() };
    }
  }

  function simulate(init) {
    const b = new Battle(init);
    let guard = 0;
    while (!b.over && guard++ < 10000) b.step();
    return b.result();
  }

  // ---------- Match rules ----------
  class Match {
    constructor(names, opts = {}) {
      this.round = 1;
      this.phase = 'prep';
      this.nextId = 1;
      this.income = opts.income || [1, 1];
      this.players = names.map((name) => ({
        name, coins: START_COINS, tech: 1, levels: {}, army: [], ready: false,
        structs: { b0: BUNKER_HP, b1: BUNKER_HP, hq: HQ_HP },
      }));
      UNIT_ORDER.forEach((t) => this.players.forEach((p) => (p.levels[t] = 1)));
      this.lastRound = null;
      this.winner = null;
    }

    act(side, a) {
      const p = this.players[side];
      if (!p || this.phase !== 'prep') return 'Not in deployment phase';
      if (a.type !== 'ready' && p.ready) p.ready = false;
      switch (a.type) {
        case 'buy': {
          const d = UNITS[a.unit];
          if (!d) return 'Unknown unit';
          if (d.tier > p.tech) return 'Need Tech ' + 'I'.repeat(d.tier);
          if (p.army.length >= MAX_UNITS) return 'Army is full (' + MAX_UNITS + ')';
          if (p.coins < d.cost) return 'Not enough coins';
          p.coins -= d.cost;
          const u = { id: this.nextId++, type: a.unit, x: null, y: null };
          p.army.push(u);
          if (typeof a.x === 'number' && inDeployZone(side, a.x, a.y)) { u.x = a.x; u.y = a.y; }
          return null;
        }
        case 'sell': {
          const i = p.army.findIndex((u) => u.id === a.id);
          if (i < 0) return 'No such unit';
          p.coins += sellValue(p.army[i].type);
          p.army.splice(i, 1);
          return null;
        }
        case 'place': {
          const u = p.army.find((u) => u.id === a.id);
          if (!u) return 'No such unit';
          if (typeof a.x !== 'number' || typeof a.y !== 'number' || !inDeployZone(side, a.x, a.y)) return 'Place troops in your own zone';
          u.x = Math.round(a.x * 100) / 100; u.y = Math.round(a.y * 100) / 100;
          return null;
        }
        case 'unplace': {
          const u = p.army.find((u) => u.id === a.id);
          if (u) { u.x = null; u.y = null; }
          return null;
        }
        case 'upgrade': {
          const d = UNITS[a.unit];
          if (!d) return 'Unknown unit';
          const lvl = p.levels[a.unit];
          if (lvl >= 3) return 'Already max level';
          if (d.tier > p.tech) return 'Need Tech ' + 'I'.repeat(d.tier);
          const c = upgradeCost(a.unit, lvl);
          if (p.coins < c) return 'Not enough coins';
          p.coins -= c; p.levels[a.unit] = lvl + 1;
          return null;
        }
        case 'tech': {
          if (p.tech >= 3) return 'Max tech';
          const c = TECH_COST[p.tech + 1];
          if (p.coins < c) return 'Not enough coins';
          p.coins -= c; p.tech++;
          return null;
        }
        case 'ready': p.ready = !!a.value; return null;
      }
      return 'Unknown action';
    }

    battleInit() {
      const units = [];
      this.players.forEach((p, side) => {
        for (const u of p.army) if (u.x !== null) units.push({ id: u.id, side, type: u.type, lvl: p.levels[u.type], x: u.x, y: u.y });
      });
      return { round: this.round, units, structs: this.players.map((p) => Object.assign({}, p.structs)) };
    }

    applyResult(init, res) {
      const before = this.players.map((p) => Object.assign({}, p.structs));
      const alive = new Set(res.survivors);
      const deployed = new Set(init.units.map((u) => u.id));
      const summary = { round: this.round, sides: [] };
      this.players.forEach((p, side) => {
        p.structs = Object.assign({}, res.structs[side]);
        p.army = p.army.filter((u) => !deployed.has(u.id) || alive.has(u.id));
      });
      this.players.forEach((p, side) => {
        const o = 1 - side, ob = before[o], oa = this.players[o].structs;
        const destroyed = ['b0', 'b1', 'hq'].filter((k) => ob[k] > 0 && oa[k] <= 0).length;
        const structDmg = ['b0', 'b1', 'hq'].reduce((s, k) => s + (ob[k] - oa[k]), 0);
        const base = 140 + 30 * this.round;
        const killBonus = Math.floor(res.kills[side] * 0.4);
        const demoBonus = destroyed * 80 + Math.floor(structDmg / 40);
        const total = Math.round((base + killBonus + demoBonus) * this.income[side]);
        p.coins += total;
        summary.sides.push({ base, killBonus, demoBonus, total, kills: res.killCount[side], destroyed, structDmg: Math.round(structDmg), survivors: p.army.filter((u) => deployed.has(u.id)).length });
      });
      this.lastRound = summary;

      const hq = this.players.map((p) => p.structs.hq);
      if (hq[0] <= 0 || hq[1] <= 0 || this.round >= MAX_ROUNDS) {
        this.phase = 'over';
        if (hq[0] <= 0 && hq[1] > 0) this.winner = 1;
        else if (hq[1] <= 0 && hq[0] > 0) this.winner = 0;
        else {
          const crowns = this.players.map((p, side) => {
            const os = this.players[1 - side].structs;
            return ['b0', 'b1', 'hq'].filter((k) => os[k] <= 0).length;
          });
          if (crowns[0] !== crowns[1]) this.winner = crowns[0] > crowns[1] ? 0 : 1;
          else {
            const left = this.players.map((p) => (p.structs.b0 + p.structs.b1 + p.structs.hq));
            this.winner = left[0] === left[1] ? -1 : left[0] > left[1] ? 0 : 1;
          }
        }
      } else {
        this.round++;
        this.phase = 'prep';
      }
      this.players.forEach((p) => (p.ready = false));
      return summary;
    }

    viewFor(side) {
      const me = this.players[side], opp = this.players[1 - side];
      return {
        you: side, phase: this.phase, round: this.round, maxRounds: MAX_ROUNDS, winner: this.winner,
        me: { name: me.name, coins: me.coins, tech: me.tech, levels: me.levels, army: me.army, ready: me.ready, structs: me.structs },
        opp: { name: opp.name, tech: opp.tech, ready: opp.ready, structs: opp.structs, armySize: opp.army.length, levels: opp.levels },
        lastRound: this.lastRound,
      };
    }
  }

  // ---------- CPU commander ----------
  const ROLE_Y = { front: 1.5, mid: 4, back: 7 }; // distance from the river edge of the deploy zone
  const ROLE = {
    rifleman: 'mid', assault: 'front', medic: 'mid', mg: 'mid', sniper: 'back', grenadier: 'mid', bazooka: 'mid',
    flamer: 'front', demo: 'front', jeep: 'front', aa: 'back', artillery: 'back', tank: 'front', heli: 'mid',
  };

  function autoPlace(side, army, lane) {
    // lane: 'left' | 'right' | 'split'
    const counts = {};
    const placed = [];
    army.forEach((u, i) => {
      const role = ROLE[u.type];
      counts[role] = (counts[role] || 0) + 1;
      const n = counts[role];
      let laneX = lane === 'left' ? 4 : lane === 'right' ? 14 : (i % 2 ? 5 : 13);
      const spread = ((n % 4) - 1.5) * 1.1;
      const depth = ROLE_Y[role] + Math.floor((n - 1) / 4) * 1.1;
      let x = laneX + spread, y = side === 0 ? 18.3 + depth : 13.7 - depth;
      for (let k = 0; k < 12 && !inDeployZone(side, x, y); k++) { x += k % 2 ? 1.3 : -0.9; y += side === 0 ? 0.4 : -0.4; }
      if (inDeployZone(side, x, y)) placed.push({ id: u.id, x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 });
    });
    return placed;
  }

  function botTurn(match, side, level) {
    const p = match.players[side];
    const r = match.round;
    const act = (a) => match.act(side, a);
    if (p.tech === 1 && r >= 2 && p.coins >= TECH_COST[2] + 150) act({ type: 'tech' });
    if (p.tech === 2 && r >= 4 && p.coins >= TECH_COST[3] + 120 && level >= 1) act({ type: 'tech' });
    // Upgrade the unit type it owns most of.
    if (level >= 1 && r >= 3) {
      const cnt = {};
      p.army.forEach((u) => (cnt[u.type] = (cnt[u.type] || 0) + 1));
      const best = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
      if (best && cnt[best] >= 2 && p.levels[best] < 3 && p.coins > upgradeCost(best, p.levels[best]) + 100) act({ type: 'upgrade', unit: best });
    }
    // Buy troops, preferring higher tiers, keeping a mix.
    let safety = 40;
    while (safety-- > 0 && p.army.length < MAX_UNITS) {
      const opts = UNIT_ORDER.filter((t) => UNITS[t].tier <= p.tech && UNITS[t].cost <= p.coins);
      if (!opts.length) break;
      const has = (t) => p.army.some((u) => u.type === t);
      let pick;
      const medics = p.army.filter((u) => u.type === 'medic').length;
      if (medics < 1 + (p.army.length >> 3) && opts.includes('medic') && p.army.length >= 4) pick = 'medic';
      else if (level >= 1 && match.players[1 - side].levels && !has('aa') && opts.includes('aa') && r >= 5) pick = 'aa';
      else {
        const weighted = opts.filter((t) => UNITS[t].tier === p.tech && t !== 'medic');
        const pool = weighted.length && Math.random() < 0.65 ? weighted : opts;
        pick = pool[(Math.random() * pool.length) | 0];
      }
      if (act({ type: 'buy', unit: pick })) break;
    }
    const lanes = ['left', 'right', 'split'];
    const lane = lanes[(Math.random() * 3) | 0];
    for (const pl of autoPlace(side, p.army, lane)) act({ type: 'place', id: pl.id, x: pl.x, y: pl.y });
    act({ type: 'ready', value: true });
  }

  // ---------- Match runner (timers + phases) ----------
  // emit(side, event, data) is called for side 0 and 1 (bots ignore it).
  class MatchRunner {
    constructor(names, emit, opts = {}) {
      this.bots = opts.bots || [];       // sides played by the CPU
      this.botLevel = opts.botLevel || 0;
      this.timeScale = opts.timeScale || 1;
      const income = [1, 1];
      this.bots.forEach((s) => (income[s] = [0.8, 1, 1.2][this.botLevel]));
      this.match = new Match(names, { income });
      this.emit = emit;
      this.timers = [];
      this.viewed = [false, false];
      this.deadline = 0;
    }

    later(fn, ms) { const t = setTimeout(fn, ms); this.timers.push(t); return t; }
    clear() { this.timers.forEach(clearTimeout); this.timers = []; }
    stop() { this.clear(); this.stopped = true; }

    start() { this.beginPrep(); }

    sendState() {
      const now = Date.now();
      for (let s = 0; s < 2; s++) {
        if (this.bots.includes(s)) continue;
        const v = this.match.viewFor(s);
        v.timeLeft = Math.max(0, this.deadline - now);
        this.emit(s, 'state', v);
      }
    }

    beginPrep() {
      if (this.stopped) return;
      const m = this.match;
      const secs = m.round === 1 ? PREP_FIRST : PREP_TIME;
      this.deadline = Date.now() + secs * 1000;
      this.clear();
      this.later(() => this.beginBattle(), secs * 1000);
      this.bots.forEach((s) => this.later(() => { botTurn(m, s, this.botLevel); this.afterAction(); }, 1200));
      this.sendState();
    }

    action(side, a) {
      if (this.stopped || !a || typeof a !== 'object') return;
      if (a.type === 'viewed') { this.markViewed(side); return; }
      const err = this.match.act(side, a);
      if (err) { this.emit(side, 'notice', err); this.sendState(); return; }
      this.afterAction();
    }

    afterAction() {
      const m = this.match;
      if (m.phase === 'prep' && m.players.every((p) => p.ready)) this.beginBattle();
      else this.sendState();
    }

    beginBattle() {
      const m = this.match;
      if (m.phase !== 'prep' || this.stopped) return;
      this.clear();
      m.phase = 'battle';
      const init = m.battleInit();
      const res = simulate(init);
      this.pending = { init, res };
      this.viewed = [false, false];
      this.bots.forEach((s) => (this.viewed[s] = true));
      this.deadline = 0;
      this.sendState();
      for (let s = 0; s < 2; s++) if (!this.bots.includes(s)) this.emit(s, 'battle', { init, res });
      // Move on when both players finished watching, or after the real-time length plus slack.
      this.later(() => this.finishBattle(), (res.time + 6) * 1000);
    }

    markViewed(side) {
      if (!this.pending) return;
      this.viewed[side] = true;
      if (this.viewed.every(Boolean)) this.finishBattle();
    }

    finishBattle() {
      if (!this.pending || this.stopped) return;
      const { init, res } = this.pending;
      this.pending = null;
      this.clear();
      this.match.applyResult(init, res);
      if (this.match.phase === 'over') { this.deadline = 0; this.sendState(); }
      else this.beginPrep();
    }
  }

  return {
    W, H, RIVER_TOP, RIVER_BOT, BRIDGES, BRIDGE_HALF, DT, MAX_BATTLE, MAX_UNITS, MAX_ROUNDS, TECH_COST,
    HQ_HP, BUNKER_HP, UNITS, UNIT_ORDER, LEVEL_MULT,
    upgradeCost, sellValue, structLayout, inDeployZone, autoPlace,
    Battle, simulate, Match, MatchRunner, botTurn,
  };
});
