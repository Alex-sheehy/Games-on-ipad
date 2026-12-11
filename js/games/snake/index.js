// Snake: swipe, D-pad or arrow keys. Smoothly interpolated between ticks.
import { Rng } from '../../core/rng.js';
import { keyDir, Gesture, DIRS } from '../../core/input.js';
import { Fx, fillRound, circle, text, lerp } from '../../core/draw.js';
import { el } from '../../core/ui.js';
import { makeDpad, fitGrid } from '../common.js';

export const W = 22, H = 14;

/** Pure snake state, separated so it can be tested. */
export class SnakeGame {
  constructor(seed) {
    this.rng = new Rng(seed);
    this.snake = [];
    for (let i = 0; i < 3; i++) this.snake.push([Math.floor(W / 2) - i, Math.floor(H / 2)]);
    this.dir = [1, 0];
    this.queue = [];
    this.score = 0;
    this.over = false;
    this.food = this.spawn();
  }

  spawn() {
    if (this.snake.length >= W * H) return null;
    for (;;) {
      const p = [this.rng.int(0, W - 1), this.rng.int(0, H - 1)];
      if (!this.snake.some(([x, y]) => x === p[0] && y === p[1])) return p;
    }
  }

  turn(name) {
    const nd = DIRS[name];
    const last = this.queue.length ? this.queue[this.queue.length - 1] : this.dir;
    if ((nd[0] !== last[0] || nd[1] !== last[1]) && (nd[0] !== -last[0] || nd[1] !== -last[1]) && this.queue.length < 2) {
      this.queue.push(nd);
    }
  }

  /** Advance one step. Returns 'eat', 'dead' or null. */
  tick() {
    if (this.over) return null;
    if (this.queue.length) this.dir = this.queue.shift();
    const [hx, hy] = this.snake[0];
    const head = [hx + this.dir[0], hy + this.dir[1]];
    const tail = this.snake[this.snake.length - 1];
    const eating = this.food && head[0] === this.food[0] && head[1] === this.food[1];
    const hitsBody = this.snake.some(([x, y], i) => x === head[0] && y === head[1] && (eating || i !== this.snake.length - 1 || x !== tail[0] || y !== tail[1]));
    if (head[0] < 0 || head[0] >= W || head[1] < 0 || head[1] >= H || hitsBody) {
      this.over = true;
      return 'dead';
    }
    this.snake.unshift(head);
    if (eating) {
      this.score++;
      this.food = this.spawn();
      return 'eat';
    }
    this.snake.pop();
    return null;
  }
}

export default {
  create(host) {
    return new SnakeView(host);
  },
};

class SnakeView {
  constructor(host) {
    this.host = host;
    this.fx = new Fx(200);
    this.gesture = new Gesture({ minSwipe: 22 });
    host.controls.append(makeDpad((d) => this.turn(d), { repeat: false }),
      el('div', { style: { color: '#8b949e', fontSize: '14px', maxWidth: '200px' } }, 'Swipe anywhere on the board, or use the arrows.'));
  }

  start() {
    this.g = new SnakeGame();
    this.prev = this.g.snake.map((p) => p.slice());
    this.acc = 0;
    this.ready = 0.7;
    this.time = 0;
    this.fx.clear();
  }

  get speed() {
    return Math.max(0.075, 0.14 - this.g.score * 0.0018);
  }

  turn(d) {
    if (!this.g.over) this.g.turn(d);
  }

  update(dt) {
    this.time += dt;
    this.fx.update(dt);
    const g = this.g;
    if (g.over) return;
    if (this.ready > 0) {
      this.ready -= dt;
      return;
    }
    this.acc += dt;
    while (this.acc >= this.speed && !g.over) {
      this.acc -= this.speed;
      this.prev = g.snake.map((p) => p.slice());
      const r = g.tick();
      if (r === 'eat') {
        this.host.audio.play('pickup');
        const [x, y] = g.snake[0];
        this.fx.burst((x + 0.5) * this.grid.s + this.grid.ox, (y + 0.5) * this.grid.s + this.grid.oy, { n: 14, color: '#ff5555', speed: 140, life: 0.4 });
        // the new tail segment has no previous position: start it on the old tail
        this.prev.push(this.prev[this.prev.length - 1]);
        if (!g.food) this.host.finish('You filled the board!', g.score, { won: true });
      } else if (r === 'dead') {
        this.fx.shake(8, 0.3);
        this.host.finish('Game over!', g.score);
      }
    }
  }

  render(ctx) {
    const { w, h } = this.host;
    const g = this.g;
    const grid = (this.grid = fitGrid(w, h, W, H, { top: 34, pad: 12, max: 60 }));
    const { s, ox, oy } = grid;
    ctx.save();
    ctx.translate(this.fx.sx, this.fx.sy);
    text(ctx, `Score ${g.score}`, ox, 18, { size: 18, color: '#b6ff4a', align: 'left' });
    text(ctx, `Best ${this.host.best()}`, ox + grid.bw, 18, { size: 16, color: '#8b949e', align: 'right' });
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        ctx.fillStyle = (x + y) % 2 ? '#12161c' : '#161b22';
        ctx.fillRect(ox + x * s, oy + y * s, s, s);
      }
    }
    ctx.strokeStyle = '#30363d';
    ctx.lineWidth = 2;
    ctx.strokeRect(ox - 1, oy - 1, grid.bw + 2, grid.bh + 2);
    if (g.food) {
      const pulse = 1 + Math.sin(this.time * 6) * 0.08;
      circle(ctx, ox + (g.food[0] + 0.5) * s, oy + (g.food[1] + 0.5) * s, s * 0.36 * pulse, '#ff5555');
      circle(ctx, ox + (g.food[0] + 0.38) * s, oy + (g.food[1] + 0.36) * s, s * 0.1, '#ffb3b3');
    }
    const t = g.over || this.ready > 0 ? 1 : Math.min(1, this.acc / this.speed);
    const n = g.snake.length;
    for (let i = n - 1; i >= 0; i--) {
      const cur = g.snake[i], pr = this.prev[i] || cur;
      const x = lerp(pr[0], cur[0], t), y = lerp(pr[1], cur[1], t);
      const col = i === 0 ? '#b6ff4a' : i % 2 ? '#2fbf71' : '#25a05d';
      const inset = i === 0 ? 1 : 2 + Math.min(3, (i / n) * 4);
      fillRound(ctx, ox + x * s + inset, oy + y * s + inset, s - inset * 2, s - inset * 2, s * 0.3, col);
      if (i === 0) {
        const [dx, dy] = g.dir;
        for (const side of [-1, 1]) {
          const ex = ox + (x + 0.5 + dx * 0.18 - dy * 0.2 * side) * s, ey = oy + (y + 0.5 + dy * 0.18 + dx * 0.2 * side) * s;
          circle(ctx, ex, ey, s * 0.09, '#0d1117');
        }
      }
    }
    if (this.ready > 0 && !g.over) text(ctx, 'Get ready…', w / 2, oy + grid.bh / 2, { size: 26, color: '#e6edf3' });
    this.fx.draw(ctx);
    ctx.restore();
  }

  pointerDown(p) {
    this.gesture.down(p);
  }

  pointerMove(p) {
    // turn as soon as the finger has travelled far enough, without waiting for release
    const m = this.gesture.move(p);
    if (m && Math.hypot(m.dx, m.dy) > 26) {
      const dir = Math.abs(m.dx) > Math.abs(m.dy) ? (m.dx > 0 ? 'right' : 'left') : m.dy > 0 ? 'down' : 'up';
      this.turn(dir);
      this.gesture.down(p);
    }
  }

  pointerUp(p) {
    const r = this.gesture.up(p);
    if (r && r.type === 'swipe') this.turn(r.dir);
  }

  keyDown(e) {
    const d = keyDir(e.key);
    if (d) {
      this.turn(d);
      return true;
    }
    return false;
  }
}
