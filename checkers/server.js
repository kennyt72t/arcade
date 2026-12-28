'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, randomInt } = require('node:crypto');
const { WebSocketServer, WebSocket } = require('ws');
const { start, other, advance } = require('./rules');

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const send = (ws, data) => {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
};
const error = (ws, message) => send(ws, { type: 'error', message });
const cleanName = (name) =>
  Array.from(
    (typeof name === 'string' ? name : '')
      .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
      .trim(),
  )
    .slice(0, 24)
    .join('');
const online = (player) => player?.socket?.readyState === WebSocket.OPEN;
const ready = (room) => online(room.r) && online(room.b);
const assets = new Map(
  ['index.html', 'game.js', 'rules.js', 'styles.css'].map((file) => [
    '/' + file,
    fs.readFileSync(path.join(__dirname, file)),
  ]),
);

function createServer({ graceMs = 5 * 60 * 1000 } = {}) {
  const rooms = new Map();
  const server = http.createServer((req, res) => {
    const url = req.url.split('?')[0];
    if (url === '/healthz') return res.end('OK');
    const file = url === '/' ? '/index.html' : url;
    if (!assets.has(file)) {
      res.writeHead(404);
      return res.end('Not found');
    }
    const type = file.endsWith('.js')
      ? 'text/javascript'
      : file.endsWith('.css')
        ? 'text/css'
        : 'text/html';
    res.writeHead(200, {
      'Content-Type': type + '; charset=utf-8',
      'Cache-Control': 'no-cache',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(assets.get(file));
  });
  const sockets = new WebSocketServer({ server, maxPayload: 4096 });
  function publish(room) {
    room.version++;
    for (const side of ['r', 'b']) {
      const player = room[side];
      if (!online(player)) continue;
      send(player.socket, {
        type: 'state',
        ...room.game,
        code: room.code,
        version: room.version,
        yourSide: side,
        token: player.token,
        quick: room.quick,
        ready: ready(room),
        names: { r: room.r.name, b: room.b?.name ?? null },
        rematch: { r: room.r.again, b: !!room.b?.again },
      });
    }
  }
  function remove(room, reason) {
    if (!rooms.delete(room.code)) return;
    for (const player of [room.r, room.b]) {
      if (!player) continue;
      clearTimeout(player.timeout);
      if (player.socket) {
        player.socket.room = null;
        send(player.socket, { type: 'ended', message: reason });
        player.socket.close();
      }
    }
  }
  function attach(room, side, socket, name) {
    const player = (room[side] ??= {
      name: cleanName(name) || (side === 'r' ? 'Red' : 'Black'),
      token: randomBytes(24).toString('hex'),
      again: false,
    });
    clearTimeout(player.timeout);
    if (player.socket) {
      // A refresh may reconnect before the previous WebSocket has closed.
      player.socket.room = null;
      send(player.socket, { type: 'ended', message: 'You resumed the match in another tab.' });
      player.socket.close();
    }
    socket.room = room;
    socket.side = side;
    player.socket = socket;
    publish(room);
  }
  function handle(ws, data) {
    const { type, name } = data;
    const current = ws.room;
    if (!current) {
      const code = typeof data.code === 'string' ? data.code.trim().toUpperCase() : '';
      if (type === 'join' || type === 'resume') {
        const room = rooms.get(code);
        if (!room) return error(ws, 'Room not found. Check the code or start a new room.');
        if (type === 'resume') {
          const side = ['r', 'b'].find((s) => room[s] && room[s].token === data.token);
          if (!side) return error(ws, 'This seat is no longer available.');
          return attach(room, side, ws);
        }
        if (room.b || room.quick) return error(ws, 'Room is full or reserved. Try another code.');
        return attach(room, 'b', ws, name);
      }
      if (type !== 'create' && type !== 'quick') return error(ws, 'Create or join a room first.');
      if (type === 'quick') {
        for (const room of rooms.values()) {
          if (room.quick && !room.b && online(room.r)) return attach(room, 'b', ws, name);
        }
      }
      if (rooms.size >= 1000) return error(ws, 'All rooms are busy. Try again soon.');
      let newCode;
      do {
        newCode = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('');
      } while (rooms.has(newCode));
      const room = { code: newCode, game: start(), quick: type === 'quick', version: 0, r: null, b: null };
      rooms.set(newCode, room);
      return attach(room, 'r', ws, name);
    }
    const side = ws.side;
    if (current[side].socket !== ws) return;
    if (type === 'leave') return remove(current, 'Your opponent left the room.');
    if (!ready(current)) return error(ws, 'Wait for both players to connect.');
    if (type === 'rematch') {
      if (!current.game.gameOver) return error(ws, 'Finish this match before playing again.');
      current[side].again = true;
      if (current.r.again && current.b.again) {
        current.game = start();
        current.r.again = current.b.again = false;
      }
      return publish(current);
    }
    if (type !== 'move' || current.game.gameOver || side !== current.game.turn)
      return error(ws, 'Wait for your turn.');
    if (data.version !== current.version) return error(ws, 'The board changed. Try your move again.');
    const game = advance(current.game, data.move);
    if (!game) return error(ws, 'Choose a highlighted move.');
    current.game = game;
    publish(current);
  }
  sockets.on('connection', (ws) => {
    ws.alive = true;
    ws.on('pong', () => {
      ws.alive = true;
    });
    ws.on('error', () => ws.terminate());
    ws.on('message', (raw) => {
      let data;
      try {
        data = JSON.parse(raw);
      } catch {
        return;
      }
      if (data && typeof data === 'object') handle(ws, data);
    });
    ws.on('close', () => {
      const room = ws.room,
        player = room?.[ws.side];
      if (!player || player.socket !== ws) return;
      player.socket = null;
      player.timeout = setTimeout(() => remove(room, 'Your opponent did not reconnect in time.'), graceMs);
      player.timeout.unref();
      publish(room);
    });
  });
  const heartbeat = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!ws.alive) ws.terminate();
      else if (ws.readyState === WebSocket.OPEN) {
        ws.alive = false;
        ws.ping();
      }
    }
  }, 20000);
  heartbeat.unref();
  server.on('close', () => clearInterval(heartbeat));
  return server;
}
if (require.main === module)
  createServer().listen(process.env.PORT || 3000, '0.0.0.0', () => console.log('Checkers server running'));
module.exports = { createServer };
