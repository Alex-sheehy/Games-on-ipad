// Tetris view: tap = rotate, drag = move, drag down = soft drop, flick down = hard drop.
import { Tetris, W, H, SHAPES } from './logic.js';
import { Fx, fillRound, text, shade } from '../../core/draw.js';
import { el, tapButton } from '../../core/ui.js';
import { holdRepeat } from '../../core/input.js';

export default {
  create(host) {
    return new TetrisView(host);
  },
};

function block(ctx, x, y, s, color, alpha = 1) {
  ctx.globalAlpha = alpha;
  fillRound(ctx, x + 1, y + 1, s - 2, s - 2, Math.max(2, s * 0.14), shade(color, -0.25));
  fillRound(ctx, x + 2, y + 2, s - 4, s - 6, Math.max(2, s * 0.12), color);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(x + 4, y + 4, s - 8, Math.max(2, s * 0.12));
  ctx.globalAlpha = 1;
}

class TetrisView {
  constructor(host) {
    this.host = host;
    this.fx = new Fx(400);
    this.drag = null;
    const c = host.controls;
    const hold = (label, fn, cls = '') => {
      const b = el('button', { class: `btn ${cls}` }, label);
      holdRepeat(b, fn, { delay: 170, interval: 55 });
      return b;
    };
    c.append(
      el('div', { class: 'group' }, hold('◀', () => this.act('shift', -1)), hold('▶', () => this.act('shift', 1))),
      el('div', { class: 'group' }, tapButton('↻ Rotate', () => this.act('rotate'), 'warn'), hold('▼', () => this.act('soft'))),
      tapButton('⤓ DROP', () => this.act('hard'), 'good'),
    );
  }

  start() {
    this.g = new Tetris();
    this.acc = 0;
    this.flash = [];
    this.fx.clear();
  }

  act(name, arg) {
    const g = this.g;
    if (!g || g.over || this.host.paused) return;
    if (name === 'shift') g.shift(arg) && this.host.audio.play('move');
    else if (name === 'rotate') g.rotate() && this.host.audio.play('click');
    else if (name === 'soft') {
      if (g.soft()) this.acc = 0;
      else {
        g.lock();
        this.acc = 0;
      }
    } else if (name === 'hard') {
      const L = this.layout;
      const ghost = g.ghostY();
      if (L) {
        // streak trail for the drop
        g.m.forEach((row, cy) => row.forEach((v, cx) => {
          if (v) this.fx.burst(L.ox + (g.px + cx + 0.5) * L.s, L.oy + (ghost + cy + 1) * L.s, { n: 3, color: SHAPES[g.kind].color, speed: 60, life: 0.3 });
        }));
        this.fx.shake(3, 0.12);
      }
      g.hard();
      this.acc = 0;
    }
    this.handleEvents();
  }

  handleEvents() {
    const g = this.g, L = this.layout;
    for (const e of g.events.splice(0)) {
      if (e.t === 'lines') {
        this.host.audio.play(e.n >= 4 ? 'win' : e.levelUp ? 'level' : 'coin');
        this.flash.push({ rows: e.rows, t: 0.3 });
        if (L) {
          for (const r of e.rows) {
            for (let x = 0; x < W; x += 2) this.fx.burst(L.ox + (x + 1) * L.s, L.oy + (r + 0.5) * L.s, { n: 4, color: '#ffffff', speed: 160, life: 0.45 });
          }
          if (e.n >= 4) this.fx.text(L.ox + L.bw / 2, L.oy + e.rows[0] * L.s, 'TETRIS!', '#ffd54f', { size: 28 });
          else if (e.levelUp) this.fx.text(L.ox + L.bw / 2, L.oy + e.rows[0] * L.s, `Level ${g.level}`, '#81c784', { size: 24 });
        }
      } else if (e.t === 'lock') {
        this.host.audio.play('hit');
      } else if (e.t === 'over') {
        this.host.finish('Stack overflow!', g.score);
      }
    }
  }

  update(dt) {
    this.fx.update(dt);
    for (const f of this.flash) f.t -= dt;
    this.flash = this.flash.filter((f) => f.t > 0);
    const g = this.g;
    if (g.over) return;
    this.acc += dt;
    if (this.acc >= g.interval) {
      this.acc = 0;
      g.tick();
      this.handleEvents();
    }
  }

  render(ctx) {
    const { w, h } = this.host;
    const g = this.g;
    const side = Math.min(170, w * 0.3);
    const s = Math.max(10, Math.floor(Math.min((h - 24) / H, (w - side - 40) / W)));
    const bw = s * W, bh = s * H;
    const ox = Math.floor((w - bw - side - 16) / 2), oy = Math.floor((h - bh) / 2);
    this.layout = { s, ox, oy, bw, bh };
    ctx.save();
    ctx.translate(this.fx.sx, this.fx.sy);
    fillRound(ctx, ox - 6, oy - 6, bw + 12, bh + 12, 10, '#30363d');
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        ctx.fillStyle = (x + y) % 2 ? '#12161c' : '#161b22';
        ctx.fillRect(ox + x * s, oy + y * s, s, s);
        const c = g.grid[y][x];
        if (c) block(ctx, ox + x * s, oy + y * s, s, c);
      }
    }
    for (const f of this.flash) {
      ctx.fillStyle = `rgba(255,255,255,${(f.t / 0.3) * 0.7})`;
      for (const r of f.rows) ctx.fillRect(ox, oy + r * s, bw, s);
    }
    if (!g.over) {
      const color = SHAPES[g.kind].color;
      const gy = g.ghostY();
      g.m.forEach((row, cy) => row.forEach((v, cx) => {
        if (!v) return;
        const x = ox + (g.px + cx) * s;
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.5;
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 3, oy + (gy + cy) * s + 3, s - 6, s - 6);
        ctx.globalAlpha = 1;
        if (g.py + cy >= 0) block(ctx, x, oy + (g.py + cy) * s, s, color);
      }));
    }
    // side panel
    const sx = ox + bw + 22;
    let y = oy + 6;
    const line = (label, val, col = '#e6edf3') => {
      text(ctx, label, sx, y, { size: 13, color: '#8b949e', align: 'left', base: 'top' });
      text(ctx, String(val), sx, y + 16, { size: 24, color: col, align: 'left', base: 'top' });
      y += 56;
    };
    line('SCORE', g.score, '#ba68c8');
    line('LINES', g.lines);
    line('LEVEL', g.level, '#81c784');
    line('BEST', this.host.best(), '#ffd54f');
    text(ctx, 'NEXT', sx, y, { size: 13, color: '#8b949e', align: 'left', base: 'top' });
    const nm = SHAPES[g.next].m, ns = Math.min(s, 26);
    nm.forEach((row, cy) => row.forEach((v, cx) => v && block(ctx, sx + cx * ns, y + 22 + cy * ns, ns, SHAPES[g.next].color)));
    this.fx.draw(ctx);
    ctx.restore();
  }

  // ---------------------------------------------------------------- touch
  pointerDown(p) {
    this.drag = { x: p.x, y: p.y, sx: p.x, sy: p.y, t: performance.now(), moved: false, id: p.id };
  }

  pointerMove(p) {
    const d = this.drag, L = this.layout;
    if (!d || d.id !== p.id || !L) return;
    const step = Math.max(18, L.s * 0.9);
    while (p.x - d.x > step) {
      this.act('shift', 1);
      d.x += step;
      d.moved = true;
    }
    while (d.x - p.x > step) {
      this.act('shift', -1);
      d.x -= step;
      d.moved = true;
    }
    while (p.y - d.y > step) {
      this.act('soft');
      d.y += step;
      d.moved = true;
    }
    if (Math.hypot(p.x - d.sx, p.y - d.sy) > 12) d.moved = true;
  }

  pointerUp(p) {
    const d = this.drag;
    this.drag = null;
    if (!d || d.id !== p.id || p.cancel) return;
    const dt = performance.now() - d.t;
    const dy = p.y - d.sy, dx = p.x - d.sx;
    if (dy > 60 && dt < 260 && Math.abs(dy) > Math.abs(dx) * 1.5) this.act('hard');
    else if (!d.moved && dt < 400) this.act('rotate');
  }

  keyDown(e) {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') this.act('shift', -1);
    else if (k === 'ArrowRight' || k === 'd' || k === 'D') this.act('shift', 1);
    else if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === 'x') this.act('rotate');
    else if (k === 'ArrowDown' || k === 's' || k === 'S') this.act('soft');
    else if (k === ' ') this.act('hard');
    else return false;
    return true;
  }
}
