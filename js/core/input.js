// Input helpers: key → direction, swipe classification, virtual joystick,
// press-and-hold repeating buttons.
import { circle } from './draw.js';

export const DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

const KEY_DIRS = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right',
};

export function keyDir(key) {
  return KEY_DIRS[key] || null;
}

/** Track one pointer and decide on release whether it was a tap or a swipe. */
export class Gesture {
  constructor({ minSwipe = 28, maxTap = 14 } = {}) {
    this.minSwipe = minSwipe;
    this.maxTap = maxTap;
    this.start = null;
  }

  down(p) {
    this.start = { x: p.x, y: p.y, id: p.id, t: performance.now(), moved: 0 };
  }

  move(p) {
    if (!this.start || p.id !== this.start.id) return null;
    const dx = p.x - this.start.x, dy = p.y - this.start.y;
    this.start.moved = Math.max(this.start.moved, Math.hypot(dx, dy));
    return { dx, dy };
  }

  /** Returns {type:'tap', x, y} | {type:'swipe', dir} | null */
  up(p) {
    const s = this.start;
    this.start = null;
    if (!s || p.id !== s.id) return null;
    const dx = p.x - s.x, dy = p.y - s.y;
    const d = Math.hypot(dx, dy);
    if (d >= this.minSwipe) {
      const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
      return { type: 'swipe', dir, dx, dy };
    }
    if (s.moved <= this.maxTap) return { type: 'tap', x: s.x, y: s.y, held: performance.now() - s.t };
    return null;
  }
}

/** Floating virtual joystick. Starts wherever the finger lands inside `zone(p)`. */
export class Joystick {
  constructor({ radius = 60, zone = () => true } = {}) {
    this.radius = radius;
    this.zone = zone;
    this.id = null;
    this.cx = this.cy = this.kx = this.ky = 0;
    this.x = this.y = 0;
  }

  get active() {
    return this.id !== null;
  }

  down(p) {
    if (this.id !== null || !this.zone(p)) return false;
    this.id = p.id;
    this.cx = this.kx = p.x;
    this.cy = this.ky = p.y;
    this.x = this.y = 0;
    return true;
  }

  move(p) {
    if (p.id !== this.id) return false;
    let dx = p.x - this.cx, dy = p.y - this.cy;
    const d = Math.hypot(dx, dy);
    if (d > this.radius) {
      // drag the base along so the stick never feels stuck
      const over = d - this.radius;
      this.cx += (dx / d) * over;
      this.cy += (dy / d) * over;
      dx = p.x - this.cx;
      dy = p.y - this.cy;
    }
    this.kx = p.x;
    this.ky = p.y;
    const m = Math.hypot(dx, dy) / this.radius;
    const dead = 0.15;
    if (m < dead) {
      this.x = this.y = 0;
    } else {
      const k = Math.min(1, (m - dead) / (1 - dead)) / m;
      this.x = (dx / this.radius) * k;
      this.y = (dy / this.radius) * k;
    }
    return true;
  }

  up(p) {
    if (p.id !== this.id) return false;
    this.id = null;
    this.x = this.y = 0;
    return true;
  }

  draw(ctx) {
    if (this.id === null) return;
    ctx.globalAlpha = 0.25;
    circle(ctx, this.cx, this.cy, this.radius, '#ffffff');
    ctx.globalAlpha = 0.55;
    circle(ctx, this.kx, this.ky, this.radius * 0.42, '#ffffff');
    ctx.globalAlpha = 1;
  }
}

/** Calls fn on press and repeats while held. Returns a cleanup function. */
export function holdRepeat(el, fn, { delay = 260, interval = 120 } = {}) {
  let t1 = null, t2 = null;
  const stop = () => {
    clearTimeout(t1);
    clearInterval(t2);
    t1 = t2 = null;
    el.classList.remove('held');
  };
  const start = (e) => {
    e.preventDefault();
    stop();
    el.classList.add('held');
    fn();
    t1 = setTimeout(() => {
      t2 = setInterval(fn, interval);
    }, delay);
  };
  el.addEventListener('pointerdown', start);
  el.addEventListener('pointerup', stop);
  el.addEventListener('pointercancel', stop);
  el.addEventListener('pointerleave', stop);
  return stop;
}
