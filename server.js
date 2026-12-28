// FRONTLINE server: parties, matchmaking (bots fill empty slots), and authoritative 15v15 matches.
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const FL = require('./public/shared.js');

const app = express();
app.use(express.static(path.join(__dirname, 'public')));
app.use('/vendor/three', express.static(path.join(__dirname, 'node_modules/three/build')));
const server = http.createServer(app);
// Generous timeout so a tab that stalls briefly (loading, alt-tab) isn't dropped from its party.
const io = new Server(server, { pingTimeout: 60000 });

const parties = new Map();  // code -> { code, leader, members: [socketId] }
const matches = new Map();  // id -> { id, mode, match, room }
const queue = [];           // { members: [socketId], mode, since, partyCode }
let matchSeq = 1;

const sock = (id) => io.sockets.sockets.get(id);
function code5() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c;
  do { c = Array.from({ length: 5 }, () => abc[(Math.random() * abc.length) | 0]).join(''); } while (parties.has(c));
  return c;
}
function cleanName(n) { return String(n || 'Soldier').replace(/[^\w \-.]/g, '').trim().slice(0, 16) || 'Soldier'; }

// ---------- Parties ----------
function partyOf(s) { return s && s.data.party ? parties.get(s.data.party) : null; }
function sendParty(p) {
  if (!p) return;
  const members = p.members.map((id) => {
    const s = sock(id);
    return { id, name: s ? s.data.name : '?', level: s ? s.data.level : 1, primary: s ? s.data.primary : 'carbine', cos: s ? s.data.cos : null, leader: id === p.leader };
  });
  const q = queue.find((q) => q.partyCode === p.code);
  for (const id of p.members) {
    const s = sock(id);
    if (s) s.emit('party', { code: p.code, members, you: id, queue: q ? { mode: q.mode, since: q.since } : null });
  }
}
function leaveParty(s) {
  const p = partyOf(s);
  s.data.party = null;
  if (!p) return;
  cancelQueue(p.code, null);
  p.members = p.members.filter((id) => id !== s.id);
  if (!p.members.length) parties.delete(p.code);
  else { if (p.leader === s.id) p.leader = p.members[0]; sendParty(p); }
  s.emit('party', null);
}

// ---------- Matchmaking ----------
function cancelQueue(partyCode, sid) {
  for (let i = queue.length - 1; i >= 0; i--) {
    const q = queue[i];
    if ((partyCode && q.partyCode === partyCode) || (sid && q.members.includes(sid))) {
      queue.splice(i, 1);
      for (const id of q.members) { const s = sock(id); if (s) s.emit('queue', null); }
    }
  }
}

function createMatch(mode, map) {
  const id = 'm' + matchSeq++;
  const room = 'match:' + id;
  const entry = { id, mode, room };
  entry.match = new FL.Match({
    mode,
    map: FL.MAPS[map] ? map : null,
    broadcast: (type, data) => io.to(room).emit(type, data),
    send: (cid, type, data) => { const s = sock(cid); if (s) s.emit(type, data); },
  });
  matches.set(id, entry);
  return entry;
}

// teams: optional fixed team per member (friendly 1v1 puts the two friends on opposite sides).
function joinMatch(entry, members, teams) {
  const m = entry.match;
  const team0 = teams ? 0 : m.teamFor(members.length);
  if (team0 < 0) return false;
  members.forEach((id, i) => {
    const s = sock(id);
    if (!s) return;
    const team = teams ? teams[i] : team0;
    leaveMatch(s);
    s.join(entry.room);
    s.data.match = entry.id;
    s.emit('joined', { mode: entry.mode, team, map: m.map.id });
    const e = m.addHuman(id, s.data.name, team, s.data.primary, s.data.party, s.data.secondary, s.data.cos);
    s.emit('you', { id: e.id, team });
  });
  m.rosterDirty = true;
  return true;
}

const mapOk = (want, entry) => !want || want === 'any' || entry.match.map.id === want;

function finishQueue(q, live) {
  for (const id of live) { const s = sock(id); if (s) s.emit('queue', null); }
  if (q.partyCode) sendParty(parties.get(q.partyCode));
}

function processQueue() {
  const now = Date.now();
  for (let i = 0; i < queue.length; i++) {
    const q = queue[i];
    const live = q.members.filter((id) => sock(id));
    if (!live.length) { queue.splice(i--, 1); continue; }
    if (q.mode === 'duel') {
      // Two friends in a party: a private 1v1 against each other.
      if (live.length === 2) {
        queue.splice(i--, 1);
        joinMatch(createMatch('duel', q.map), live, [0, 1]);
        finishQueue(q, live);
        continue;
      }
      // Two players searching on their own: pair them up.
      const j = queue.findIndex((o, k) => k !== i && o.mode === 'duel' && o.members.length === 1 && sock(o.members[0]) && (q.map === 'any' || o.map === 'any' || o.map === q.map));
      if (j >= 0) {
        const other = queue[j];
        queue.splice(Math.max(i, j), 1); queue.splice(Math.min(i, j), 1); i = -1;
        joinMatch(createMatch('duel', q.map !== 'any' ? q.map : other.map), [live[0], other.members[0]], [0, 1]);
        finishQueue(q, live); finishQueue(other, other.members);
        continue;
      }
      if (now - q.since < 6000) continue; // give a human opponent a few seconds to show up
      queue.splice(i--, 1);
      let target = null;
      for (const entry of matches.values()) {
        if (entry.mode === 'duel' && !entry.match.over && entry.match.time < 45 && mapOk(q.map, entry) && entry.match.teamFor(1) >= 0) { target = entry; break; }
      }
      joinMatch(target || createMatch('duel', q.map), live);
      finishQueue(q, live);
      continue;
    }
    if (now - q.since < 2500) continue; // a short search so friends queuing together land in the same match
    queue.splice(i--, 1);
    let target = null;
    for (const entry of matches.values()) {
      const m = entry.match;
      if (entry.mode === q.mode && !m.over && m.timeLeft() > 90 && mapOk(q.map, entry) && m.teamFor(live.length) >= 0) { target = entry; break; }
    }
    if (!target) target = createMatch(q.mode, q.map);
    joinMatch(target, live);
    finishQueue(q, live);
  }
}

function leaveMatch(s) {
  const entry = s.data.match && matches.get(s.data.match);
  s.data.match = null;
  if (!entry) return;
  s.leave(entry.room);
  entry.match.removeHuman(s.id);
}

// ---------- Game loop ----------
setInterval(() => {
  for (const [id, entry] of matches) {
    const m = entry.match;
    if (!m.over) m.tick(FL.TICK);
    if (m.over) {
      entry.endedAt = entry.endedAt || Date.now();
      if (Date.now() - entry.endedAt < 3000) continue;
      for (const e of m.humans()) { const s = sock(e.cid); if (s) { s.leave(entry.room); s.data.match = null; } }
      matches.delete(id);
    } else if (!m.humans().length) matches.delete(id);
  }
  processQueue();
}, FL.TICK * 1000);

setInterval(() => {
  let inMatch = 0;
  for (const e of matches.values()) inMatch += e.match.humans().length;
  io.emit('online', { players: io.engine.clientsCount, inMatch, matches: matches.size });
}, 3000);

// ---------- Sockets ----------
io.on('connection', (s) => {
  s.data.name = 'Soldier'; s.data.level = 1; s.data.primary = 'carbine';

  s.on('profile', (p = {}) => {
    s.data.name = cleanName(p.name);
    s.data.level = Math.max(1, Math.min(999, p.level | 0));
    s.data.primary = FL.PRIMARIES.includes(p.primary) ? p.primary : 'carbine';
    s.data.secondary = FL.SECONDARIES.includes(p.secondary) ? p.secondary : 'pistol';
    s.data.cos = FL.cleanCos(p.cos);
    sendParty(partyOf(s));
  });

  s.on('party:create', () => {
    leaveParty(s);
    const p = { code: code5(), leader: s.id, members: [s.id] };
    parties.set(p.code, p);
    s.data.party = p.code;
    sendParty(p);
  });
  s.on('party:join', (code) => {
    const p = parties.get(String(code || '').toUpperCase().trim());
    if (!p) return s.emit('note', 'Party not found');
    if (p.members.includes(s.id)) return sendParty(p);
    if (p.members.length >= 5) return s.emit('note', 'Party is full (5 max)');
    leaveParty(s);
    cancelQueue(null, s.id);
    cancelQueue(p.code, null);
    p.members.push(s.id);
    s.data.party = p.code;
    sendParty(p);
  });
  s.on('party:leave', () => leaveParty(s));

  s.on('queue', (arg) => {
    const mode = typeof arg === 'string' ? arg : arg && arg.mode;
    const map = arg && FL.MAPS[arg.map] ? arg.map : 'any';
    if (!FL.MODES[mode]) return;
    const p = partyOf(s);
    if (p && p.leader !== s.id) return s.emit('note', 'Only the party leader can start matchmaking');
    const members = p ? p.members.slice() : [s.id];
    if (mode === 'duel' && members.length > 2) return s.emit('note', '1v1 is for one player, or a party of two to duel each other');
    cancelQueue(p ? p.code : null, s.id);
    const q = { members, mode, map, since: Date.now(), partyCode: p ? p.code : null };
    queue.push(q);
    for (const id of members) { const m = sock(id); if (m) { leaveMatch(m); m.emit('queue', { mode, since: q.since }); } }
    sendParty(p);
  });
  s.on('queue:cancel', () => { const p = partyOf(s); cancelQueue(p ? p.code : null, s.id); sendParty(p); });

  s.on('in', (m) => { const e = s.data.match && matches.get(s.data.match); if (e) e.match.input(s.id, m); });
  s.on('shot', (m) => { const e = s.data.match && matches.get(s.data.match); if (e) e.match.shot(s.id, m); });
  const inMatch = () => s.data.match && matches.get(s.data.match);
  s.on('enter', (vid) => { const e = inMatch(); if (e) e.match.enterVehicle(s.id, vid); });
  s.on('exit', () => { const e = inMatch(); if (e) e.match.exitVehicle(s.id); });
  s.on('crash', () => { const e = inMatch(); if (e) e.match.crash(s.id); });
  s.on('deploy', (d) => { const e = inMatch(); if (!e) return; const o = d && typeof d === 'object' ? d : { veh: d }; e.match.deploy(s.id, o.veh, o.spawn, o.role, o.gun); });
  s.on('recruit', (kind) => {
    const e = inMatch(); if (!e) return;
    const me = e.match.byCid(s.id); if (!me) return;
    const err = e.match.recruit(me.team, kind);
    if (err) s.emit('note', err);
  });
  s.on('order', (o) => { const e = inMatch(); const me = e && e.match.byCid(s.id); if (me) e.match.order(me.team, o); });
  s.on('leaveMatch', () => leaveMatch(s));

  s.on('disconnect', () => { cancelQueue(null, s.id); leaveMatch(s); leaveParty(s); });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('FRONTLINE running on http://localhost:' + PORT));
