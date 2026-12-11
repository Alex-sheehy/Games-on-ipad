// Shared drawing helpers: shapes, particles, floating text, screen shake.

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const easeOut = (t) => 1 - (1 - t) ** 3;
/** Frame-rate independent smoothing factor. */
export const smooth = (rate, dt) => 1 - Math.exp(-rate * dt);

export function roundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function fillRound(ctx, x, y, w, h, r, color) {
  ctx.fillStyle = color;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
}

export function circle(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

export function text(ctx, str, x, y, { size = 14, color = '#fff', align = 'center', base = 'middle', weight = 'bold', font = 'system-ui, -apple-system, sans-serif' } = {}) {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = base;
  ctx.fillText(str, x, y);
}

/** Horizontal bar such as an HP bar. */
export function bar(ctx, x, y, w, h, frac, color, back = 'rgba(0,0,0,0.55)') {
  fillRound(ctx, x, y, w, h, h / 2, back);
  if (frac > 0) fillRound(ctx, x, y, Math.max(h, w * clamp(frac, 0, 1)), h, h / 2, color);
}

/** Shade a #rrggbb colour: amt > 0 lightens, < 0 darkens. */
export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => clamp(Math.round(amt > 0 ? c + (255 - c) * amt : c * (1 + amt)), 0, 255);
  const r = f(n >> 16), g = f((n >> 8) & 255), b = f(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/** Particles, floating text and screen shake. */
export class Fx {
  constructor(max = 700) {
    this.max = max;
    this.parts = [];
    this.texts = [];
    this.shakeT = 0;
    this.shakeMag = 0;
    this.sx = 0;
    this.sy = 0;
  }

  clear() {
    this.parts.length = 0;
    this.texts.length = 0;
    this.shakeT = 0;
  }

  burst(x, y, { n = 10, color = '#fff', speed = 120, life = 0.5, size = 3, gravity = 0, drag = 2 } = {}) {
    for (let i = 0; i < n && this.parts.length < this.max; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.7);
      this.parts.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: life * (0.6 + Math.random() * 0.4), max: life, size, color, gravity, drag,
      });
    }
  }

  text(x, y, str, color = '#fff', { size = 16, life = 0.9, vy = -40 } = {}) {
    this.texts.push({ x, y, str, color, size, life, max: life, vy });
  }

  shake(mag = 6, t = 0.25) {
    this.shakeMag = Math.max(this.shakeMag * (this.shakeT > 0 ? 1 : 0), mag);
    this.shakeT = Math.max(this.shakeT, t);
  }

  update(dt) {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.parts[i] = this.parts[this.parts.length - 1];
        this.parts.pop();
        continue;
      }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vy = p.vy * d + p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt;
      t.y += t.vy * dt;
      if (t.life <= 0) this.texts.splice(i, 1);
    }
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const m = this.shakeMag * Math.max(0, this.shakeT) * 4;
      const k = Math.min(1, m);
      this.sx = (Math.random() * 2 - 1) * this.shakeMag * k;
      this.sy = (Math.random() * 2 - 1) * this.shakeMag * k;
    } else {
      this.sx = this.sy = 0;
    }
  }

  draw(ctx) {
    for (const p of this.parts) {
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
    for (const t of this.texts) {
      ctx.globalAlpha = clamp(t.life / t.max * 1.5, 0, 1);
      ctx.font = `900 ${t.size}px system-ui, -apple-system, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      ctx.strokeText(t.str, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.str, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }
}
