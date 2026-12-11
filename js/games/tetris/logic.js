// Falling-blocks rules (7-bag, simple wall kicks, ghost, levels). No DOM.
import { Rng } from '../../core/rng.js';

export const W = 10, H = 20;

export const SHAPES = {
  I: { m: [[1, 1, 1, 1]], color: '#4dd0e1' },
  O: { m: [[1, 1], [1, 1]], color: '#ffd54f' },
  T: { m: [[0, 1, 0], [1, 1, 1]], color: '#ba68c8' },
  S: { m: [[0, 1, 1], [1, 1, 0]], color: '#81c784' },
  Z: { m: [[1, 1, 0], [0, 1, 1]], color: '#e57373' },
  J: { m: [[1, 0, 0], [1, 1, 1]], color: '#64b5f6' },
  L: { m: [[0, 0, 1], [1, 1, 1]], color: '#ffb74d' },
};

export const LINE_SCORES = [0, 100, 300, 500, 800];

/** Rotate a matrix clockwise. */
export const rotateCW = (m) => m[0].map((_, c) => m.map((row) => row[c]).reverse());

export class Tetris {
  constructor(seed) {
    this.rng = new Rng(seed);
    this.grid = Array.from({ length: H }, () => Array(W).fill(null));
    this.bag = [];
    this.score = 0;
    this.lines = 0;
    this.level = 1;
    this.over = false;
    this.next = this.take();
    this.events = [];
    this.spawn();
  }

  take() {
    if (!this.bag.length) this.bag = this.rng.shuffle(Object.keys(SHAPES));
    return this.bag.pop();
  }

  get interval() {
    return Math.max(0.08, 0.7 - 0.055 * (this.level - 1));
  }

  spawn() {
    this.kind = this.next;
    this.next = this.take();
    this.m = SHAPES[this.kind].m.map((r) => r.slice());
    this.px = Math.floor((W - this.m[0].length) / 2);
    this.py = 0;
    if (!this.fits(this.m, this.px, this.py)) {
      this.over = true;
      this.events.push({ t: 'over' });
    }
  }

  fits(m, x, y) {
    for (let cy = 0; cy < m.length; cy++) {
      for (let cx = 0; cx < m[cy].length; cx++) {
        if (!m[cy][cx]) continue;
        const gx = x + cx, gy = y + cy;
        if (gx < 0 || gx >= W || gy >= H) return false;
        if (gy >= 0 && this.grid[gy][gx]) return false;
      }
    }
    return true;
  }

  ghostY() {
    let y = this.py;
    while (this.fits(this.m, this.px, y + 1)) y++;
    return y;
  }

  /** Gravity step. Returns true if the piece locked. */
  tick() {
    if (this.over) return false;
    if (this.fits(this.m, this.px, this.py + 1)) {
      this.py++;
      return false;
    }
    this.lock();
    return true;
  }

  lock() {
    const color = SHAPES[this.kind].color;
    this.m.forEach((row, cy) => row.forEach((v, cx) => {
      if (v && this.py + cy >= 0) this.grid[this.py + cy][this.px + cx] = color;
    }));
    const full = [];
    this.grid.forEach((r, y) => r.every(Boolean) && full.push(y));
    if (full.length) {
      this.grid = [...full.map(() => Array(W).fill(null)), ...this.grid.filter((r) => !r.every(Boolean))];
      this.score += LINE_SCORES[full.length] * this.level;
      this.lines += full.length;
      const level = 1 + Math.floor(this.lines / 10);
      this.events.push({ t: 'lines', rows: full, n: full.length, levelUp: level > this.level });
      this.level = level;
    } else {
      this.events.push({ t: 'lock' });
    }
    this.spawn();
  }

  shift(dx) {
    if (!this.over && this.fits(this.m, this.px + dx, this.py)) {
      this.px += dx;
      return true;
    }
    return false;
  }

  rotate() {
    if (this.over) return false;
    const nm = rotateCW(this.m);
    for (const [dx, dy] of [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [-3, 0], [3, 0], [0, -1]]) {
      if (this.fits(nm, this.px + dx, this.py + dy)) {
        this.m = nm;
        this.px += dx;
        this.py += dy;
        return true;
      }
    }
    return false;
  }

  soft() {
    if (!this.over && this.fits(this.m, this.px, this.py + 1)) {
      this.py++;
      this.score += 1;
      return true;
    }
    return false;
  }

  hard() {
    if (this.over) return 0;
    let n = 0;
    while (this.fits(this.m, this.px, this.py + 1)) {
      this.py++;
      n++;
    }
    this.score += n * 2;
    this.lock();
    return n;
  }
}
