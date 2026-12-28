// FRONTLINE server: serves the game and runs 1v1 rooms over socket.io.
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const G = require('./public/game.js');

const app = express();
app.use(express.static(path.join(__dirname, 'public')));
const server = http.createServer(app);
const io = new Server(server);

const rooms = new Map(); // code -> { code, players: [{ id, name }], hostId, runner }

function makeCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c;
  do { c = Array.from({ length: 5 }, () => abc[(Math.random() * abc.length) | 0]).join(''); } while (rooms.has(c));
  return c;
}

function cleanName(n) {
  return String(n || 'Commander').replace(/[^\w \-]/g, '').trim().slice(0, 16) || 'Commander';
}

function lobby(room) {
  io.to(room.code).emit('lobby', {
    code: room.code,
    hostId: room.hostId,
    players: room.players.map((p) => ({ id: p.id, name: p.name })),
    playing: !!room.runner,
  });
}

function startMatch(room) {
  if (room.runner) room.runner.stop();
  const ids = room.players.map((p) => p.id);
  room.runner = new G.MatchRunner(room.players.map((p) => p.name), (side, ev, data) => {
    io.to(ids[side]).emit(ev, data);
  });
  room.sides = ids;
  io.to(room.code).emit('matchStart');
  room.runner.start();
}

function leave(socket) {
  const code = socket.data.room;
  if (!code) return;
  socket.data.room = null;
  socket.leave(code);
  const room = rooms.get(code);
  if (!room) return;
  room.players = room.players.filter((p) => p.id !== socket.id);
  if (room.runner) {
    room.runner.stop();
    room.runner = null;
    io.to(code).emit('opponentLeft');
  }
  if (!room.players.length) { rooms.delete(code); return; }
  if (room.hostId === socket.id) room.hostId = room.players[0].id;
  lobby(room);
}

io.on('connection', (socket) => {
  socket.on('create', ({ name } = {}) => {
    leave(socket);
    const code = makeCode();
    const room = { code, players: [{ id: socket.id, name: cleanName(name) }], hostId: socket.id, runner: null };
    rooms.set(code, room);
    socket.data.room = code;
    socket.join(code);
    lobby(room);
  });

  socket.on('join', ({ code, name } = {}) => {
    code = String(code || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) return socket.emit('fail', 'Room ' + code + ' not found');
    if (room.players.some((p) => p.id === socket.id)) return lobby(room);
    if (room.players.length >= 2) return socket.emit('fail', 'Room is full');
    leave(socket);
    room.players.push({ id: socket.id, name: cleanName(name) });
    socket.data.room = code;
    socket.join(code);
    lobby(room);
  });

  socket.on('start', () => {
    const room = rooms.get(socket.data.room);
    if (!room || room.hostId !== socket.id) return;
    if (room.players.length < 2) return socket.emit('fail', 'Waiting for a second player');
    startMatch(room);
  });

  socket.on('act', (a) => {
    const room = rooms.get(socket.data.room);
    if (!room || !room.runner) return;
    const side = room.sides.indexOf(socket.id);
    if (side >= 0) room.runner.action(side, a);
  });

  socket.on('toLobby', () => {
    const room = rooms.get(socket.data.room);
    if (!room) return;
    if (room.runner && room.runner.match.phase === 'over') { room.runner.stop(); room.runner = null; }
    lobby(room);
  });

  socket.on('leave', () => leave(socket));
  socket.on('disconnect', () => leave(socket));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log('FRONTLINE running on http://localhost:' + PORT));
