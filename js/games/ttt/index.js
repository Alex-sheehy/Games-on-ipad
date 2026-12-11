// Tic-Tac-Toe against a slightly fallible computer. Score = win streak.
import { Fx, fillRound, text } from '../../core/draw.js';
import { el } from '../../core/ui.js';

export const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

export function winner(cells) {
  for (const line of LINES) {
    const v = cells[line[0]];
    if (v && line.every((i) => cells[i] === v)) return { mark: v, line };
  }
  return null;
}

export function finishing(cells, mark) {
  for (const line of LINES) {
    const vals = line.map((i) => cells[i]);
    if (vals.filter((v) => v === mark).length === 2 && vals.includes(null)) return line[vals.indexOf(null)];
  }
  return null;
}

export function aiMove(cells, rnd = Math.random) {
  const empty = cells.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  let move = finishing(cells, 'O');
  if (move === null) {
    const block = finishing(cells, 'X');
    if (block !== null && rnd() < 0.85) move = block;
  }
  if (move === null) {
    const corners = [0, 2, 6, 8].filter((i) => empty.includes(i));
    if (empty.includes(4) && rnd() < 0.8) move = 4;
    else if (corners.length && rnd() < 0.7) move = corners[Math.floor(rnd() * corners.length)];
    else move = empty[Math.floor(rnd() * empty.length)];
  }
  return move;
}

export default {
  create(host) {
    return new TTTView(host);
  },
};

class TTTView {
  constructor(host) {
    this.host = host;
    this.fx = new Fx(200);
    this.streak = 0;
    this.lost = false;
    this.info = el('div', { style: { color: '#8b949e', fontSize: '15px' } }, 'You are X. Tap a square or press 1–9.');
    host.controls.append(this.info);
  }

  start() {
    if (this.lost) this.streak = 0;
    this.lost = false;
    this.over = false;
    this.cells = Array(9).fill(null);
    this.placed = Array(9).fill(0);
    this.aiT = 0;
    this.time = 0;
    this.win = null;
  }

  update(dt) {
    this.time += dt;
    this.fx.update(dt);
    if (this.aiT > 0) {
      this.aiT -= dt;
      if (this.aiT <= 0) {
        this.place(aiMove(this.cells), 'O');
      }
    }
  }

  place(i, mark) {
    this.cells[i] = mark;
    this.placed[i] = this.time;
    this.host.audio.play(mark === 'X' ? 'click' : 'move');
    this.checkEnd();
  }

  tapCell(i) {
    if (this.over || this.aiT > 0 || this.cells[i] || this.host.paused) return;
    this.place(i, 'X');
    if (!this.over) this.aiT = 0.4;
  }

  checkEnd() {
    const w = winner(this.cells);
    if (w) {
      this.over = true;
      this.win = { ...w, t: this.time };
      if (w.mark === 'X') {
        this.streak++;
        this.host.finish('You win!', this.streak, { won: true });
      } else {
        this.lost = true;
        this.host.finish('The computer wins.', this.streak);
      }
      return;
    }
    if (this.cells.every(Boolean)) {
      this.over = true;
      this.host.finish("It's a draw.", this.streak);
    }
  }

  render(ctx) {
    const { w, h } = this.host;
    const size = Math.min(w - 40, h - 90, 520);
    const ox = (w - size) / 2, oy = 60 + (h - 60 - size) / 2, cs = size / 3;
    this.layout = { ox, oy, cs };
    text(ctx, `Win streak ${this.streak}`, w / 2, 24, { size: 22, color: '#5ea1ff' });
    text(ctx, `Best ${this.host.best()}`, w / 2, 48, { size: 14, color: '#8b949e' });
    for (let i = 0; i < 9; i++) {
      const x = ox + (i % 3) * cs, y = oy + Math.floor(i / 3) * cs;
      const inLine = this.win && this.win.line.includes(i);
      fillRound(ctx, x + 6, y + 6, cs - 12, cs - 12, 16, inLine ? '#1f3d2a' : '#161b22');
      const m = this.cells[i];
      if (!m) {
        text(ctx, String(i + 1), x + 18, y + 22, { size: 13, color: '#30363d' });
        continue;
      }
      const k = Math.min(1, (this.time - this.placed[i]) / 0.18);
      const cx = x + cs / 2, cy = y + cs / 2, r = cs * 0.28;
      ctx.lineCap = 'round';
      ctx.lineWidth = cs * 0.09;
      if (m === 'X') {
        ctx.strokeStyle = '#5ea1ff';
        ctx.beginPath();
        const a = Math.min(1, k * 2), b = Math.max(0, k * 2 - 1);
        ctx.moveTo(cx - r, cy - r);
        ctx.lineTo(cx - r + 2 * r * a, cy - r + 2 * r * a);
        if (b > 0) {
          ctx.moveTo(cx + r, cy - r);
          ctx.lineTo(cx + r - 2 * r * b, cy - r + 2 * r * b);
        }
        ctx.stroke();
      } else {
        ctx.strokeStyle = '#ff6b6b';
        ctx.beginPath();
        ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2);
        ctx.stroke();
      }
    }
    if (this.win) {
      const k = Math.min(1, (this.time - this.win.t) / 0.25);
      const [a, , c] = this.win.line;
      const p = (i) => [ox + ((i % 3) + 0.5) * cs, oy + (Math.floor(i / 3) + 0.5) * cs];
      const [x1, y1] = p(a), [x2, y2] = p(c);
      ctx.strokeStyle = this.win.mark === 'X' ? '#81c784' : '#ff6b6b';
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k);
      ctx.stroke();
    }
    this.fx.draw(ctx);
  }

  pointerUp(p) {
    const L = this.layout;
    if (!L || p.cancel) return;
    const c = Math.floor((p.x - L.ox) / L.cs), r = Math.floor((p.y - L.oy) / L.cs);
    if (c >= 0 && c < 3 && r >= 0 && r < 3) this.tapCell(r * 3 + c);
  }

  keyDown(e) {
    const n = '123456789'.indexOf(e.key);
    if (n >= 0) {
      this.tapCell(n);
      return true;
    }
    return false;
  }
}
