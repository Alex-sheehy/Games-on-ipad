// 2048 rules. moveBoard also reports where each tile went, for slide animations.
export const N = 4;

/** Slide one row to the left, merging equal neighbours once. Returns [row, gained]. */
export function slideRow(row) {
  const tiles = row.filter(Boolean);
  const out = [];
  let gained = 0;
  for (let i = 0; i < tiles.length; i++) {
    if (i + 1 < tiles.length && tiles[i] === tiles[i + 1]) {
      out.push(tiles[i] * 2);
      gained += tiles[i] * 2;
      i++;
    } else out.push(tiles[i]);
  }
  while (out.length < row.length) out.push(0);
  return [out, gained];
}

// For each direction: the cells of every line, ordered from the edge the tiles slide toward.
function lines(dir, n = N) {
  const L = [];
  for (let i = 0; i < n; i++) {
    const line = [];
    for (let j = 0; j < n; j++) {
      if (dir === 'left') line.push([i, j]);
      else if (dir === 'right') line.push([i, n - 1 - j]);
      else if (dir === 'up') line.push([j, i]);
      else line.push([n - 1 - j, i]);
    }
    L.push(line);
  }
  return L;
}

/**
 * Move the board (array of rows) in dir ('up'|'down'|'left'|'right').
 * Returns {board, gained, moved, moves:[{from:[r,c], to:[r,c], v}], merged:[[r,c]...]}.
 */
export function moveBoard(board, dir) {
  const n = board.length;
  const out = board.map((r) => r.map(() => 0));
  const moves = [], merged = [];
  let gained = 0;
  for (const line of lines(dir, n)) {
    let k = 0, lastV = 0, lastMerged = true;
    for (const [r, c] of line) {
      const v = board[r][c];
      if (!v) continue;
      if (!lastMerged && lastV === v) {
        const [tr, tc] = line[k - 1];
        out[tr][tc] = v * 2;
        gained += v * 2;
        moves.push({ from: [r, c], to: [tr, tc], v });
        merged.push([tr, tc]);
        lastMerged = true;
      } else {
        const [tr, tc] = line[k];
        out[tr][tc] = v;
        moves.push({ from: [r, c], to: [tr, tc], v });
        lastV = v;
        lastMerged = false;
        k++;
      }
    }
  }
  const moved = out.some((row, r) => row.some((v, c) => v !== board[r][c]));
  return { board: out, gained, moved, moves, merged };
}

export function canMove(board) {
  return ['up', 'down', 'left', 'right'].some((d) => moveBoard(board, d).moved);
}

export function addTile(board, rng) {
  const empty = [];
  board.forEach((row, r) => row.forEach((v, c) => !v && empty.push([r, c])));
  if (!empty.length) return null;
  const [r, c] = empty[Math.floor(rng.next() * empty.length)];
  board[r][c] = rng.next() < 0.1 ? 4 : 2;
  return [r, c];
}
