// Canvas sizing and a simple 2D camera.
import { clamp, smooth } from './draw.js';

/** Size the canvas to its box at device pixel ratio. Returns {w, h, dpr}. */
export function fitCanvas(canvas, box) {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const w = Math.max(1, box.clientWidth);
  const h = Math.max(1, box.clientHeight);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  return { w, h, dpr };
}

/** Camera centred on (x, y) in world pixels, optionally clamped to world bounds. */
export class Camera {
  constructor() {
    this.x = 0;
    this.y = 0;
    this.zoom = 1;
  }

  snap(x, y) {
    this.x = x;
    this.y = y;
  }

  follow(x, y, dt, rate = 10) {
    const k = smooth(rate, dt);
    this.x += (x - this.x) * k;
    this.y += (y - this.y) * k;
  }

  /** Keep the view inside [0, worldW] × [0, worldH] (centres if the world is smaller). */
  clampTo(worldW, worldH, viewW, viewH) {
    const hw = viewW / 2 / this.zoom, hh = viewH / 2 / this.zoom;
    this.x = worldW <= hw * 2 ? worldW / 2 : clamp(this.x, hw, worldW - hw);
    this.y = worldH <= hh * 2 ? worldH / 2 : clamp(this.y, hh, worldH - hh);
  }

  apply(ctx, viewW, viewH, sx = 0, sy = 0) {
    ctx.translate(Math.round(viewW / 2 + sx), Math.round(viewH / 2 + sy));
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.x, -this.y);
  }

  toWorld(px, py, viewW, viewH) {
    return { x: (px - viewW / 2) / this.zoom + this.x, y: (py - viewH / 2) / this.zoom + this.y };
  }

  toScreen(wx, wy, viewW, viewH) {
    return { x: (wx - this.x) * this.zoom + viewW / 2, y: (wy - this.y) * this.zoom + viewH / 2 };
  }
}
