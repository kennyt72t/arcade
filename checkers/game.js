'use strict';
const { start, advance, apply, allMoves, other, same, clone } = Checkers;
const $ = (id) => document.getElementById(id);
const boardEl = $('board'),
  statusEl = $('status'),
  difficultyEl = $('difficulty');
const modes = [...document.querySelectorAll('[data-mode]')];
let mode = 'online',
  game = start(),
  selected = null,
  aiTimer,
  activeMotion = null,
  renderedBoard = null,
  onlineQueue = [];
let socket = null,
  room = null,
  session = null,
  connecting = false,
  pending = false,
  retryTimer,
  offlineAt = 0,
  retries = 0;
const storageKey = 'checkers-seat';
const isReady = () =>
  mode !== 'online' || (room?.ready && socket?.readyState === WebSocket.OPEN && !connecting);
const myTurn = () =>
  isReady() &&
  !game.gameOver &&
  (mode === 'local' || game.turn === (mode === 'online' ? room.yourSide : 'r'));
function notify(message = '') {
  $('notice').textContent = message;
  $('notice').hidden = !message;
}
function names() {
  if (mode === 'online') return room?.names ?? { r: 'Red', b: 'Black' };
  return mode === 'ai' ? { r: 'You', b: 'Computer' } : { r: 'Red', b: 'Black' };
}
function outcome() {
  if (mode === 'ai' && game.turn === 'b') return 'You win!';
  return names()[other(game.turn)] + ' wins!';
}
function updateMatch(moves) {
  const playing = mode !== 'online' || Boolean(room?.names.b);
  document.body.classList.toggle('playing', playing);
  $('match').hidden = !playing;
  if (!playing) return;
  for (const side of ['r', 'b']) {
    const color = side === 'r' ? 'red' : 'black';
    const label = names()[side] + (mode === 'online' && room.yourSide === side ? ' (you)' : '');
    $(color + 'Name').textContent = label;
    $(color + 'Name').title = label;
    $(color + 'Count').textContent = game.board.flat().filter((piece) => piece?.side === side).length;
    $(color + 'Player').classList.toggle('active', !game.gameOver && game.turn === side);
  }
  let status;
  if (game.gameOver) status = '🏆 ' + outcome();
  else if (!isReady()) status = connecting ? 'Reconnecting…' : 'Waiting for your opponent to reconnect…';
  else if (mode === 'ai' && game.turn === 'b') status = 'Computer is thinking…';
  else if (mode === 'online' && !myTurn()) status = names()[game.turn] + '’s turn';
  else {
    status = mode === 'local' ? names()[game.turn] + '’s turn' : 'Your turn';
    status += game.forced
      ? ' · Jump again'
      : moves.some((m) => m.jump)
        ? ' · Capture required'
        : ' · Select a checker';
    if (selected && !game.forced)
      status = moves.some((m) => m.jump) ? 'Jump to a gold square' : 'Move to a green square';
  }
  statusEl.textContent = status;
  $('newGame').textContent = game.gameOver ? 'Play Again' : 'New Game';
}
function updatePanel() {
  const joined = !!session || connecting;
  $('mode').hidden = joined;
  $('offline').hidden = mode === 'online';
  $('lobby').hidden = mode !== 'online' || joined;
  $('inRoom').hidden = mode !== 'online' || !joined;
  for (const button of modes) button.setAttribute('aria-pressed', String(mode === button.dataset.mode));
  if (mode !== 'online') {
    const ai = mode === 'ai';
    $('difficultyWrap').hidden = !ai;
    $('modeTitle').textContent = ai ? 'Single player' : 'Pass & play';
    $('modeHint').textContent = ai
      ? 'You play Red. The computer plays Black.'
      : 'Two players share this device. Red moves first.';
    return;
  }
  if (!joined) return;
  const quick = room?.quick || session?.quick;
  const matched = !!room?.names.b;
  $('invite').hidden = !!quick || matched || !room || connecting;
  $('rematch').hidden = !room?.gameOver || !isReady();
  $('leave').textContent = matched
    ? 'Leave Room'
    : quick
      ? 'Cancel Search'
      : session
        ? 'Close Room'
        : 'Cancel';
  $('roomTitle').textContent = connecting
    ? session
      ? 'Reconnecting…'
      : 'Connecting…'
    : matched
      ? quick
        ? 'Online match'
        : 'Room ' + room.code
      : quick
        ? 'Finding opponent…'
        : 'Invite a friend';
  let info;
  if (connecting) info = session ? 'Trying to restore your seat.' : 'Getting the game ready.';
  else if (!matched) {
    info = quick
      ? 'Waiting for another player to choose Find Opponent.'
      : 'Share the code or invite link. You play Red and move first.';
    $('code').textContent = room.code;
  } else if (!room.ready) info = 'Your opponent disconnected. Their seat is reserved for five minutes.';
  else if (room.gameOver) {
    const voted = room.rematch[room.yourSide];
    $('rematch').disabled = voted;
    $('rematch').textContent = voted ? 'Rematch requested' : 'Play Again';
    info = voted
      ? 'Waiting for your opponent to play again.'
      : room.rematch[other(room.yourSide)]
        ? 'Your opponent wants a rematch.'
        : 'Play again with the same opponent?';
  } else
    info =
      'You play ' +
      (room.yourSide === 'r' ? 'Red' : 'Black') +
      ' against ' +
      room.names[other(room.yourSide)] +
      '.';
  $('roomInfo').textContent = info;
}
function speak(message) {
  try {
    if (!('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    let u = new SpeechSynthesisUtterance(message);
    u.rate = 0.95;
    speechSynthesis.speak(u);
  } catch (e) {}
}
function cancelMotion() {
  const motion = activeMotion;
  activeMotion = null;
  if (motion) motion.finish(false);
}
function motionCell(r, c, p, captured = false) {
  const cell = document.createElement('div');
  cell.className = 'motion-square' + (captured ? ' captured-motion' : '');
  cell.style.left = c * 12.5 + '%';
  cell.style.top = r * 12.5 + '%';
  cell.setAttribute('aria-hidden', 'true');
  const piece = document.createElement('div');
  piece.className = 'piece ' + (p.side === 'r' ? 'red' : 'black') + (p.king ? ' king' : '');
  cell.append(piece);
  boardEl.append(cell);
  return cell;
}
function detectMotion(oldBoard, newBoard) {
  if (!oldBoard) return null;
  const removed = [],
    added = [],
    changed = [];
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      const a = oldBoard[r][c],
        b = newBoard[r][c];
      if (a && !b) removed.push({ r, c, p: a });
      else if (!a && b) added.push({ r, c, p: b });
      else if (a && b && (a.side !== b.side || a.king !== b.king)) changed.push({ r, c });
    }
  if (added.length !== 1 || changed.length || removed.length < 1 || removed.length > 2) return null;
  const to = added[0],
    from = removed.find((x) => x.p.side === to.p.side),
    captured = removed.find((x) => x !== from);
  if (!from) return null;
  const dr = to.r - from.r,
    dc = to.c - from.c,
    step = Math.abs(dr);
  if (step !== Math.abs(dc) || step !== (captured ? 2 : 1)) return null;
  if (
    captured &&
    (captured.p.side === from.p.side || captured.r !== from.r + dr / 2 || captured.c !== from.c + dc / 2)
  )
    return null;
  return { from, to, captured };
}
function flushOnline() {
  while (!activeMotion && onlineQueue.length) onlineQueue.shift()();
}
function animateMotion(move) {
  if (
    !move ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
    typeof boardEl.animate !== 'function'
  )
    return;
  const { from, to, captured } = move;
  const target = boardEl.children[to.r * 8 + to.c]?.querySelector('.piece');
  if (!target) return;
  target.style.visibility = 'hidden';
  const moving = motionCell(from.r, from.c, from.p);
  const taken = captured ? motionCell(captured.r, captured.c, captured.p, true) : null;
  const dx = (to.c - from.c) * 100,
    dy = (to.r - from.r) * 100;
  const duration = captured ? 360 : 270;
  const frames = captured
    ? [
        { transform: 'translate(0,0) scale(1)', offset: 0 },
        { transform: `translate(${dx / 2}%,${dy / 2 - 22}%) scale(1.14)`, offset: 0.5 },
        { transform: `translate(${dx}%,${dy}%) scale(1)`, offset: 1 },
      ]
    : [{ transform: 'translate(0,0)' }, { transform: `translate(${dx}%,${dy}%)` }];
  const anim = moving.animate(frames, { duration, easing: 'cubic-bezier(.3,.05,.25,1)', fill: 'forwards' });
  const fade = taken
    ? taken.animate(
        [
          { opacity: 1, offset: 0 },
          { opacity: 1, offset: 0.48 },
          { opacity: 0, offset: 1 },
        ],
        { duration, fill: 'forwards' },
      )
    : null;
  const motion = {
    finish(advance = true) {
      if (activeMotion === motion) activeMotion = null;
      target.style.visibility = '';
      moving.remove();
      taken?.remove();
      anim.cancel();
      fade?.cancel();
      if (advance) flushOnline();
    },
  };
  activeMotion = motion;
  anim.finished.then(
    () => {
      if (activeMotion === motion) motion.finish();
    },
    () => {
      if (activeMotion === motion) motion.finish();
    },
  );
}
function evalBoard(b) {
  let val = 0;
  for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++) {
      let p = b[r][c];
      if (!p) continue;
      let v = p.king ? 175 : 100 + (p.side === 'b' ? r : 7 - r) * 5;
      v += (3.5 - Math.abs(3.5 - c)) * 2;
      val += p.side === 'b' ? v : -v;
    }
  return val;
}
function search(b, side, depth, alpha, beta, chain = null) {
  let moves = allMoves(b, side, chain);
  if (!moves.length)
    return chain ? { score: evalBoard(b) } : { score: side === 'b' ? -100000 - depth : 100000 + depth };
  if (depth <= 0 && !chain) return { score: evalBoard(b) };
  let maximize = side === 'b',
    best = maximize ? -Infinity : Infinity,
    bestMove = null;
  for (const m of moves) {
    let result = apply(b, m),
      nextSide = other(side),
      nextChain = null;
    if (m.jump && !result.promoted && allMoves(result.b, side, m.to).length) {
      nextSide = side;
      nextChain = m.to;
    }
    let v = search(result.b, nextSide, depth - 1, alpha, beta, nextChain).score;
    if (maximize ? v > best : v < best) {
      best = v;
      bestMove = m;
    }
    if (maximize) alpha = Math.max(alpha, best);
    else beta = Math.min(beta, best);
    if (beta <= alpha) break;
  }
  return { score: best, move: bestMove };
}
function showBoard() {
  // Flip the view, leaving the coordinates used by the referee unchanged.
  const flip = mode === 'online' && room?.yourSide === 'b';
  const display = flip
    ? game.board
        .slice()
        .reverse()
        .map((row) => row.slice().reverse())
    : game.board;
  const motion = detectMotion(renderedBoard, display);
  cancelMotion();
  renderedBoard = clone(display);
  const moves = myTurn() ? allMoves(game.board, game.turn, game.forced) : [];
  const chosen = selected ? moves.filter((m) => same(m.from, selected)) : [];
  const focus = boardEl.contains(document.activeElement);
  const cells = document.createDocumentFragment();
  for (let i = 0; i < 64; i++) {
    const index = flip ? 63 - i : i,
      r = Math.floor(index / 8),
      c = index % 8,
      pos = [r, c];
    const cell = document.createElement('div'),
      piece = game.board[r][c];
    cell.className = 'square ' + ((r + c) % 2 ? 'dark' : 'light');
    cell.dataset.cell = r + ',' + c;
    cell.setAttribute('role', 'gridcell');
    let description = 'Row ' + (r + 1) + ', column ' + (c + 1);
    if (game.lastMove && (same(game.lastMove.from, pos) || same(game.lastMove.to, pos)))
      cell.classList.add('last');
    if (selected && same(selected, pos)) cell.classList.add('selected');
    const move = chosen.find((m) => same(m.to, pos));
    if (move) {
      cell.classList.add('legal');
      if (move.jump) cell.classList.add('capture');
      description += move.jump ? ', capture here' : ', move here';
    }
    if (piece) {
      const el = document.createElement('div'),
        color = piece.side === 'r' ? 'red' : 'black';
      el.className = 'piece ' + color + (piece.king ? ' king' : '');
      cell.append(el);
      description += ', ' + color + (piece.king ? ' king' : ' checker');
    }
    const pickable = moves.some((m) => same(m.from, pos));
    if (pickable) cell.classList.add('pickable');
    if (move || pickable) {
      cell.tabIndex = 0;
      cell.addEventListener('click', () => choose(pos));
      cell.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          choose(pos);
        }
      });
    }
    cell.setAttribute('aria-label', description);
    cells.append(cell);
  }
  boardEl.replaceChildren(cells);
  if (focus)
    (boardEl.querySelector('.legal') || boardEl.querySelector('.pickable'))?.focus({ preventScroll: true });
  animateMotion(motion);
  updateMatch(moves);
}
function choose(pos) {
  if (!myTurn() || pending || activeMotion) return;
  const moves = allMoves(game.board, game.turn, game.forced);
  const move = selected && moves.find((m) => same(m.from, selected) && same(m.to, pos));
  if (move) {
    if (mode === 'online') {
      pending = true;
      socket.send(
        JSON.stringify({ type: 'move', version: room.version, move: { from: move.from, to: move.to } }),
      );
    } else localMove(move);
    return;
  }
  if (moves.some((m) => same(m.from, pos))) selected = pos;
  else if (!game.forced) selected = null;
  showBoard();
}
function localMove(move) {
  const next = advance(game, move);
  if (!next) return;
  game = next;
  selected = myTurn() ? game.forced : null;
  showBoard();
  if (game.gameOver) speak(outcome() + ' Congratulations!');
  else if (mode === 'ai' && game.turn === 'b') aiTimer = setTimeout(aiMove, 420);
}
function aiMove() {
  if (game.gameOver || mode !== 'ai' || game.turn !== 'b') return;
  const { board, forced } = game,
    moves = allMoves(board, 'b', forced),
    level = difficultyEl.value;
  const random = level === 'easy' || (level === 'medium' && Math.random() < 0.16);
  localMove(
    random
      ? moves[Math.floor(Math.random() * moves.length)]
      : search(board, 'b', level === 'hard' ? 5 : 3, -Infinity, Infinity, forced).move || moves[0],
  );
}
function reset(modeName) {
  mode = modeName;
  clearTimeout(aiTimer);
  onlineQueue = [];
  cancelMotion();
  renderedBoard = null;
  selected = null;
  game = start();
  pending = false;
  notify();
  updatePanel();
  showBoard();
}
function setURL(code) {
  if (location.protocol === 'file:') return;
  const url = new URL(location.href);
  if (code) url.searchParams.set('room', code);
  else url.searchParams.delete('room');
  if (location.href !== url.href) history.replaceState(null, '', url);
}
function saveSeat(seat) {
  session = seat;
  try {
    if (seat) sessionStorage.setItem(storageKey, JSON.stringify(seat));
    else sessionStorage.removeItem(storageKey);
  } catch {}
}
function exitRoom(message = '', leave = false) {
  const ws = socket;
  socket = null;
  if (leave && ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'leave' }));
  ws?.close();
  clearTimeout(retryTimer);
  offlineAt = 0;
  retries = 0;
  room = null;
  connecting = false;
  saveSeat(null);
  $('shareLink').hidden = true;
  setURL(null);
  invitation(false);
  reset('online');
  notify(message);
}
function applySnapshot(snapshot) {
  const announce = snapshot.gameOver && !game.gameOver;
  const firstMatch = !!snapshot.names.b && !room?.names.b;
  const newRound = game.gameOver && !snapshot.gameOver;
  if (newRound) renderedBoard = null;
  room = snapshot;
  game = snapshot;
  connecting = false;
  pending = false;
  offlineAt = retries = 0;
  saveSeat({ token: room.token, code: room.code, quick: room.quick });
  setURL(room.quick ? null : room.code);
  selected = myTurn() ? game.forced : null;
  notify();
  updatePanel();
  showBoard();
  if (firstMatch || newRound) window.scrollTo(0, 0);
  if (announce) speak(outcome() + ' Congratulations!');
}
function connect(type, code) {
  if (mode !== 'online' || socket || (type === 'resume' && !session)) return;
  if (location.protocol === 'file:') {
    notify('Open Checkers from the arcade to play online.');
    return;
  }
  notify();
  connecting = true;
  updatePanel();
  const url = new URL('/', location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  let ws;
  try {
    ws = new WebSocket(url);
  } catch {
    return exitRoom('Could not connect. Check your network and try again.');
  }
  socket = ws;
  const timeout = setTimeout(() => {
    if (socket === ws && connecting) ws.close();
  }, 30000);
  ws.onopen = () => {
    if (socket !== ws) return;
    ws.send(
      JSON.stringify(
        type === 'resume'
          ? { type, code: session.code, token: session.token }
          : { type, code, name: $('playerName').value.trim() },
      ),
    );
  };
  ws.onmessage = (event) => {
    if (socket !== ws) return;
    const data = JSON.parse(event.data);
    clearTimeout(timeout);
    if (data.type === 'ended' || (data.type === 'error' && connecting)) return exitRoom(data.message);
    if (data.type === 'error') {
      pending = false;
      notify(data.message);
      return;
    }
    if (data.type === 'state') {
      const apply = () => {
        if (socket === ws) applySnapshot(data);
      };
      if (activeMotion) onlineQueue.push(apply);
      else apply();
    }
  };
  ws.onclose = () => {
    clearTimeout(timeout);
    if (socket !== ws) return;
    socket = null;
    if (!session) return exitRoom('Could not connect. Please try again.');
    offlineAt ||= Date.now();
    if (Date.now() - offlineAt > 300000) return exitRoom('Connection lost. Please start a new room.');
    connecting = true;
    pending = false;
    onlineQueue = [];
    selected = null;
    updatePanel();
    showBoard();
    retryTimer = setTimeout(() => connect('resume'), Math.min(8000, 500 * 2 ** retries++));
  };
}
function invitation(invited) {
  $('lobbyTitle').textContent = invited ? 'Join a friend' : 'Online multiplayer';
  $('lobbyHint').textContent = invited
    ? 'Enter your name and choose Join Room.'
    : 'Play a friend on another device.';
  $('codeLabel').textContent = invited ? 'Room code' : 'Have a room code?';
  $('createRoom').hidden = $('findMatch').hidden = invited;
  $('cancelInvite').hidden = !invited;
}
$('cancelInvite').onclick = () => {
  invitation(false);
  setURL(null);
  $('roomCode').value = '';
  notify();
};
function join() {
  const code = $('roomCode').value.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    notify('Enter the six-character room code.');
    $('roomCode').focus();
    return;
  }
  connect('join', code);
}
$('copyInvite').onclick = async () => {
  const link = location.origin + location.pathname + '?room=' + room.code;
  try {
    await navigator.clipboard.writeText(link);
    notify('Invite link copied.');
  } catch {
    const input = $('shareLink');
    input.value = link;
    input.hidden = false;
    input.select();
    notify('Copy the link above to invite a friend.');
  }
};
$('createRoom').onclick = () => connect('create');
$('quick').onclick = () => connect('quick');
$('joinRoom').onclick = join;
$('roomCode').onkeydown = (e) => {
  if (e.key === 'Enter') join();
};
$('playerName').onkeydown = (e) => {
  if (e.key === 'Enter') $('createRoom').hidden || $('roomCode').value.trim() ? join() : connect('create');
};
$('rematch').onclick = () => {
  if (isReady() && room?.gameOver) socket.send(JSON.stringify({ type: 'rematch' }));
};
$('leave').onclick = () => {
  if (room?.names.b && !game.gameOver && !confirm('Leave this match? The game will end for both players.'))
    return;
  exitRoom('', true);
  $('roomCode').value = '';
  window.scrollTo(0, 0);
};
$('rulesBtn').onclick = () => $('rules').showModal();
$('newGame').onclick = () => {
  reset(mode);
  window.scrollTo(0, 0);
};
difficultyEl.onchange = () => {
  if (mode === 'ai') reset(mode);
};
for (const button of modes)
  button.onclick = () => {
    if (session || socket || mode === button.dataset.mode) return;
    reset(button.dataset.mode);
    window.scrollTo(0, 0);
  };
window.addEventListener('online', () => {
  if (session && !socket) {
    clearTimeout(retryTimer);
    connect('resume');
  }
});
reset('online');
const invite = new URLSearchParams(location.search).get('room')?.toUpperCase();
let saved;
try {
  saved = JSON.parse(sessionStorage.getItem(storageKey));
} catch {}
if (saved?.token && (!invite || invite === saved.code)) {
  session = saved;
  connect('resume');
} else if (invite) {
  $('roomCode').value = invite;
  invitation(true);
  $('playerName').focus({ preventScroll: true });
}
