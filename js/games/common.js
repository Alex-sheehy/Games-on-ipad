// Shared bits for the smaller board games: D-pad buttons and fitting a grid on screen.
import { el } from '../core/ui.js';
import { holdRepeat } from '../core/input.js';

/** On-screen D-pad. fn(dir) is called on press (and repeated while held if repeat). */
export function makeDpad(fn, { repeat = true, delay = 220, interval = 110 } = {}) {
  const pad = el('div', { class: 'dpad' });
  for (const [dir, label] of [['up', '▲'], ['left', '◀'], ['down', '▼'], ['right', '▶']]) {
    const b = el('button', { class: `btn ${dir}`, 'aria-label': dir }, label);
    if (repeat) holdRepeat(b, () => fn(dir), { delay, interval });
    else {
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        fn(dir);
      });
    }
    pad.append(b);
  }
  return pad;
}

/**
 * Largest square cell size so a cols×rows grid fits in w×h with padding.
 * Returns {s, ox, oy, bw, bh}: cell size, top-left offset and board size.
 */
export function fitGrid(w, h, cols, rows, { pad = 16, top = 0, max = 96, min = 8 } = {}) {
  const s = Math.max(min, Math.min(max, Math.floor(Math.min((w - pad * 2) / cols, (h - top - pad * 2) / rows))));
  const bw = s * cols, bh = s * rows;
  return { s, bw, bh, ox: Math.floor((w - bw) / 2), oy: Math.floor(top + (h - top - bh) / 2) };
}

/** Cell under point p for a grid laid out by fitGrid, or null. */
export function cellAt(g, p, cols, rows) {
  const c = Math.floor((p.x - g.ox) / g.s), r = Math.floor((p.y - g.oy) / g.s);
  return c >= 0 && r >= 0 && c < cols && r < rows ? { c, r } : null;
}
