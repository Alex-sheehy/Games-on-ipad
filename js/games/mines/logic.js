// Minesweeper rules: first dig is always safe (mines avoid it and its neighbours).
import { Rng } from '../../core/rng.js';

export const LEVELS = {
  easy: { name: 'Easy', rows: 9, cols: 9, mines: 10, mult: 1 },
  medium: { name: 'Medium', rows: 12, cols: 16, mines: 30, mult: 2 },
  hard: { name: 'Hard', rows: 14, cols: 24, mines: 60, mult: 3 },
};

export class Mines {
  constructor(level = 'easy', seed) {
    const L = LEVELS[level];
    this.level = level;
    this.rows = L.rows;
    this.cols = L.cols;
    this.count = L.mines;
    this.rng = new Rng(seed);
    this.mines = new Set();
    this.revealed = new Set();
    this.flags = new Set();
    this.started = false;
    this.over = false;
    this.won = false;
    this.exploded = null;
    this.secs = 0;
  }

  key(r, c) {
    return r * this.cols + c;
  }

  neighbors(r, c) {
    const out = [];
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const nr = r + dr, nc = c + dc;
        if ((dr || dc) && nr >= 0 && nr < this.rows && nc >= 0 && nc < this.cols) out.push([nr, nc]);
      }
    }
    return out;
  }

  adj(r, c) {
    return this.neighbors(r, c).filter(([nr, nc]) => this.mines.has(this.key(nr, nc))).length;
  }

  isMine(r, c) {
    return this.mines.has(this.key(r, c));
  }

  isOpen(r, c) {
    return this.revealed.has(this.key(r, c));
  }

  isFlag(r, c) {
    return this.flags.has(this.key(r, c));
  }

  layMines(r, c) {
    const safe = new Set([this.key(r, c), ...this.neighbors(r, c).map(([a, b]) => this.key(a, b))]);
    const options = [];
    for (let i = 0; i < this.rows * this.cols; i++) if (!safe.has(i)) options.push(i);
    this.rng.shuffle(options);
    this.mines = new Set(options.slice(0, this.count));
    this.started = true;
  }

  toggleFlag(r, c) {
    if (this.over || this.isOpen(r, c)) return false;
    const k = this.key(r, c);
    if (this.flags.has(k)) this.flags.delete(k);
    else this.flags.add(k);
    return true;
  }

  /** Dig a cell. Returns {result:'boom'|'win'|'ok'|'none', opened:[[r,c]...]} */
  dig(r, c) {
    if (this.over || this.isFlag(r, c)) return { result: 'none', opened: [] };
    if (this.isOpen(r, c)) return this.chord(r, c);
    if (!this.started) this.layMines(r, c);
    return this.open([[r, c]]);
  }

  /** Tapping an opened number whose flags are all placed opens the rest of its neighbours. */
  chord(r, c) {
    const n = this.adj(r, c);
    const around = this.neighbors(r, c);
    const flagged = around.filter(([a, b]) => this.isFlag(a, b)).length;
    if (!n || flagged !== n) return { result: 'none', opened: [] };
    return this.open(around.filter(([a, b]) => !this.isFlag(a, b) && !this.isOpen(a, b)));
  }

  open(cells) {
    const opened = [];
    for (const [r, c] of cells) {
      if (this.isMine(r, c)) {
        this.over = true;
        this.exploded = [r, c];
        return { result: 'boom', opened };
      }
    }
    const stack = cells.slice();
    while (stack.length) {
      const [r, c] = stack.pop();
      const k = this.key(r, c);
      if (this.revealed.has(k) || this.flags.has(k)) continue;
      this.revealed.add(k);
      opened.push([r, c]);
      if (!this.adj(r, c)) stack.push(...this.neighbors(r, c));
    }
    if (this.revealed.size === this.rows * this.cols - this.count) {
      this.over = true;
      this.won = true;
      return { result: 'win', opened };
    }
    return { result: opened.length ? 'ok' : 'none', opened };
  }

  score() {
    const mult = LEVELS[this.level].mult;
    if (this.won) return (this.revealed.size + 100 + Math.max(0, 200 * mult - Math.floor(this.secs))) * mult;
    return this.revealed.size * mult;
  }
}
