// One rules engine for the board, computer opponent, and online referee.
const Checkers = (() => {
  'use strict';
  const inside = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
  const other = (side) => (side === 'r' ? 'b' : 'r');
  const clone = (board) => board.map((row) => row.map((p) => (p ? { ...p } : null)));
  const same = (a, b) => Array.isArray(b) && b.length === 2 && a[0] === b[0] && a[1] === b[1];
  function initial() {
    return Array.from({ length: 8 }, (_, r) =>
      Array.from({ length: 8 }, (_, c) =>
        (r + c) % 2 && (r < 3 || r > 4) ? { side: r < 3 ? 'b' : 'r', king: false } : null,
      ),
    );
  }
  function pieceMoves(board, r, c, capturesOnly = false) {
    const piece = board[r][c];
    if (!piece) return [];
    const dirs = piece.king ? [-1, 1] : [piece.side === 'r' ? -1 : 1],
      normal = [],
      captures = [];
    for (const dr of dirs)
      for (const dc of [-1, 1]) {
        const nr = r + dr,
          nc = c + dc;
        if (!inside(nr, nc)) continue;
        const neighbor = board[nr][nc];
        if (!neighbor) {
          if (!capturesOnly) normal.push({ from: [r, c], to: [nr, nc] });
        } else if (neighbor.side !== piece.side && inside(nr + dr, nc + dc) && !board[nr + dr][nc + dc]) {
          captures.push({ from: [r, c], to: [nr + dr, nc + dc], jump: [nr, nc] });
        }
      }
    return captures.length ? captures : normal;
  }
  function allMoves(board, side, forced = null) {
    const moves = [];
    for (let r = 0; r < 8; r++)
      for (let c = 0; c < 8; c++) {
        if (board[r][c]?.side === side && (!forced || same(forced, [r, c])))
          moves.push(...pieceMoves(board, r, c, !!forced));
      }
    const captures = moves.filter((m) => m.jump);
    return captures.length ? captures : moves;
  }
  function apply(board, move) {
    const b = clone(board),
      [r, c] = move.from,
      [nr, nc] = move.to,
      piece = b[r][c];
    b[r][c] = null;
    b[nr][nc] = piece;
    if (move.jump) b[move.jump[0]][move.jump[1]] = null;
    const promoted = !piece.king && nr === (piece.side === 'r' ? 0 : 7);
    if (promoted) piece.king = true;
    return { b, promoted };
  }
  function start() {
    return { board: initial(), turn: 'r', forced: null, gameOver: false, lastMove: null };
  }
  function advance(game, input) {
    const { board, turn, forced } = game;
    if (game.gameOver) return null;
    const move = allMoves(board, turn, forced).find(
      (m) => same(m.from, input?.from) && same(m.to, input?.to),
    );
    if (!move) return null;
    const { b, promoted } = apply(board, move);
    const again = move.jump && !promoted && allMoves(b, turn, move.to).length;
    const next = again ? turn : other(turn);
    return {
      board: b,
      turn: next,
      forced: again ? move.to : null,
      gameOver: !again && !allMoves(b, next).length,
      lastMove: move,
    };
  }
  return { other, clone, same, initial, allMoves, apply, start, advance };
})();
if (typeof module !== 'undefined') module.exports = Checkers;
