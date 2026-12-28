'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { WebSocket } = require('ws');
const { createServer } = require('./server');
const { allMoves, advance, start } = require('./rules');

// Each test starts the real server on an ephemeral loopback port.
async function clients(t, options) {
  const server = createServer(options);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const sockets = [];
  t.after(() => {
    for (const socket of sockets) socket.terminate();
    server.close();
  });
  return async function client() {
    const ws = new WebSocket('ws://127.0.0.1:' + server.address().port);
    sockets.push(ws);
    const messages = [],
      waiting = [];
    ws.on('message', (raw) => {
      const data = JSON.parse(raw);
      if (waiting.length) waiting.shift()(data);
      else messages.push(data);
    });
    await once(ws, 'open');
    return {
      close: () => ws.close(),
      next(data) {
        if (data) ws.send(JSON.stringify(data));
        if (messages.length) return Promise.resolve(messages.shift());
        return new Promise((resolve) => waiting.push(resolve));
      },
    };
  };
}
async function pair(t, options) {
  const client = await clients(t, options);
  const red = await client(),
    black = await client();
  const waiting = await red.next({ type: 'create', name: 'Ana' });
  assert.equal(waiting.ready, false);
  const joined = await black.next({ type: 'join', code: waiting.code.toLowerCase(), name: 'Sam' });
  const state = await red.next();
  assert.equal(joined.yourSide, 'b');
  assert.equal(state.yourSide, 'r');
  assert.equal(state.ready, true);
  assert.deepEqual(state.names, { r: 'Ana', b: 'Sam' });
  assert.notEqual(state.token, joined.token);
  return { client, red, black, state, joined };
}
const opening = { from: [5, 0], to: [4, 1] };
test('room seats, legal turns, version checks and reconnection', { timeout: 4000 }, async (t) => {
  const { client, red, black, state, joined } = await pair(t);
  const third = await client();
  const code = state.code;
  assert.equal((await third.next({ type: 'join', code })).type, 'error');
  assert.equal((await third.next({ type: 'resume', code, token: 'wrong' })).type, 'error');
  const request = { type: 'move', version: state.version, move: opening };
  assert.equal((await black.next(request)).type, 'error');
  assert.equal((await red.next({ ...request, version: 0 })).type, 'error');
  assert.equal((await red.next({ ...request, move: { from: [5, 0], to: [1, 0] } })).type, 'error');
  const moved = await red.next(request);
  assert.deepEqual(moved.board, (await black.next()).board);
  assert.equal(moved.turn, 'b');
  assert.equal(moved.board[4][1].side, 'r');
  assert.equal(moved.board[5][0], null);
  black.close();
  assert.equal((await red.next()).ready, false);
  assert.equal((await third.next({ type: 'join', code })).type, 'error');
  const back = await client();
  const continued = await back.next({ type: 'resume', code, token: joined.token });
  assert.equal(continued.yourSide, 'b');
  assert.deepEqual(continued.board, moved.board);
  assert.equal(continued.turn, 'b');
  assert.equal((await red.next()).ready, true);
  await back.next({ type: 'leave' });
  assert.equal((await red.next()).type, 'ended');
  assert.equal((await third.next({ type: 'join', code })).type, 'error');
});
test('quick match pairs waiting players and leaves private rooms alone', { timeout: 4000 }, async (t) => {
  const client = await clients(t);
  const host = await client(),
    a = await client(),
    b = await client();
  const privateRoom = await host.next({ type: 'create' });
  const waiting = await a.next({ type: 'quick' });
  assert.notEqual(privateRoom.code, waiting.code);
  assert.equal(waiting.ready, false);
  const match = await b.next({ type: 'quick' });
  assert.equal(waiting.code, match.code);
  assert.equal(match.ready, true);
  assert.equal((await a.next()).ready, true);
});
test('an expired seat closes its match', { timeout: 4000 }, async (t) => {
  const { red, black } = await pair(t, { graceMs: 60 });
  red.close();
  assert.equal((await black.next()).ready, false);
  assert.equal((await black.next()).type, 'ended');
});
test('mandatory double jump, crowning ends the turn, king moves backwards', () => {
  const board = Array.from({ length: 8 }, () => Array(8).fill(null));
  for (const [r, c] of [
    [5, 0],
    [5, 4],
  ])
    board[r][c] = { side: 'r', king: false };
  for (const [r, c] of [
    [4, 1],
    [2, 3],
    [1, 6],
  ])
    board[r][c] = { side: 'b', king: false };
  const s = { ...start(), board };
  assert.equal(advance(s, { from: [5, 4], to: [4, 5] }), null);
  const jump = advance(s, { from: [5, 0], to: [3, 2] });
  assert.deepEqual(jump.forced, [3, 2]);
  assert.equal(jump.turn, 'r');
  assert.equal(advance(jump, { from: [5, 4], to: [4, 5] }), null);
  const finish = advance(jump, { from: [3, 2], to: [1, 4] });
  assert.equal(finish.turn, 'b');
  assert.equal(finish.forced, null);
  assert.equal(finish.board[2][3], null);
  const crowning = { ...start(), board: Array.from({ length: 8 }, () => Array(8).fill(null)) };
  crowning.board[2][1] = { side: 'r', king: false };
  crowning.board[1][2] = crowning.board[1][4] = { side: 'b', king: false };
  const crowned = advance(crowning, { from: [2, 1], to: [0, 3] });
  assert.equal(crowned.board[0][3].king, true);
  assert.equal(crowned.turn, 'b');
  assert.equal(crowned.forced, null);
  assert.deepEqual(allMoves(crowned.board, 'r')[0].to, [2, 5]);
});
test(
  'a full online game stays in sync and both players must agree to a rematch',
  { timeout: 6000 },
  async (t) => {
    const { red, black, state } = await pair(t);
    let current = state,
      turns = 0;
    assert.equal((await red.next({ type: 'rematch' })).type, 'error');
    while (!current.gameOver && turns++ < 250) {
      const [active, other] = current.turn === 'r' ? [red, black] : [black, red];
      const moves = allMoves(current.board, current.turn, current.forced);
      const move = moves[0];
      current = await active.next({ type: 'move', move, version: current.version });
      assert.equal(current.type, 'state');
      const partner = await other.next();
      for (const key of ['board', 'turn', 'forced', 'gameOver', 'version'])
        assert.deepEqual(current[key], partner[key]);
    }
    assert.equal(current.gameOver, true);
    assert.equal(allMoves(current.board, current.turn).length, 0);
    const offered = await red.next({ type: 'rematch' });
    assert.equal(offered.gameOver, true);
    assert.deepEqual((await black.next()).rematch, { r: true, b: false });
    const restart = await black.next({ type: 'rematch' });
    assert.equal(restart.gameOver, false);
    assert.equal(restart.turn, 'r');
    assert.deepEqual(restart.board, start().board);
    assert.equal((await red.next()).code, state.code);
  },
);
