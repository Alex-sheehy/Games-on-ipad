// Minesweeper view: tap = dig (or flag in flag mode), long-press = flag,
// tap a number whose flags are placed = open its neighbours.
import { Mines, LEVELS } from './logic.js';
import { keyDir } from '../../core/input.js';
import { Fx, fillRound, circle, text } from '../../core/draw.js';
import { el, tapButton } from '../../core/ui.js';
import { fitGrid, cellAt } from '../common.js';

const NUM = ['', '#5ea1ff', '#5fd38d', '#ff6b6b', '#b48ead', '#d08770', '#4dd0e1', '#e5e9f0', '#8f9aae'];
const LONG = 380;

export default {
  create(host) {
    return new MinesView(host);
  },
};

class MinesView {
  constructor(host) {
    this.host = host;
    this.fx = new Fx(300);
    this.level = host.store.get('mines.level', 'easy');
    if (!LEVELS[this.level]) this.level = 'easy';
    this.flagMode = false;
    this.press = null;
    this.time = 0;
    this.lvlBtns = {};
    const lv = el('div', { class: 'group' });
    for (const [id, L] of Object.entries(LEVELS)) {
      this.lvlBtns[id] = tapButton(el('span', {}, L.name, el('small', {}, `${L.cols}×${L.rows} · ${L.mines}💣`)), () => this.setLevel(id));
      lv.append(this.lvlBtns[id]);
    }
    this.btnMode = tapButton('⛏️ Dig', () => this.toggleMode(), 'warn');
    host.controls.append(lv, this.btnMode,
      el('div', { style: { color: '#8b949e', fontSize: '13px', maxWidth: '180px' } }, 'Long-press a cell to flag it.'));
  }

  setLevel(id) {
    this.level = id;
    this.host.store.set('mines.level', id);
    this.start();
  }

  toggleMode() {
    this.flagMode = !this.flagMode;
    this.btnMode.textContent = this.flagMode ? '🚩 Flag' : '⛏️ Dig';
    this.btnMode.classList.toggle('bad', this.flagMode);
    this.btnMode.classList.toggle('warn', !this.flagMode);
  }

  start() {
    this.g = new Mines(this.level);
    this.cursor = { r: Math.floor(this.g.rows / 2), c: Math.floor(this.g.cols / 2) };
    this.openAt = new Map();
    this.fx.clear();
    for (const [id, b] of Object.entries(this.lvlBtns)) b.classList.toggle('sel', id === this.level);
  }

  update(dt) {
    this.time += dt;
    this.fx.update(dt);
    const g = this.g;
    if (g.started && !g.over) g.secs += dt;
    if (this.press && !this.press.done && performance.now() - this.press.t > LONG) {
      this.press.done = true;
      this.flag(this.press.cell.r, this.press.cell.c);
    }
  }

  dig(r, c) {
    const g = this.g;
    if (g.over) return;
    const res = g.dig(r, c);
    for (const [rr, cc] of res.opened) {
      this.openAt.set(g.key(rr, cc), this.time + Math.hypot(rr - r, cc - c) * 0.025);
    }
    if (res.result === 'boom') {
      const [er, ec] = g.exploded;
      const L = this.layout;
      this.fx.burst(L.ox + (ec + 0.5) * L.s, L.oy + (er + 0.5) * L.s, { n: 40, color: '#ff7043', speed: 260, life: 0.7 });
      this.fx.shake(10, 0.35);
      this.host.audio.play('explode');
      this.host.finish('BOOM! You hit a mine.', g.score());
    } else if (res.result === 'win') {
      this.host.finish(`Minefield cleared in ${Math.floor(g.secs)}s!`, g.score(), { won: true });
    } else if (res.result === 'ok') {
      this.host.audio.play(res.opened.length > 3 ? 'pickup' : 'click');
    }
  }

  flag(r, c) {
    if (this.g.toggleFlag(r, c)) this.host.audio.play('move');
  }

  act(r, c) {
    if (this.flagMode && !this.g.isOpen(r, c)) this.flag(r, c);
    else this.dig(r, c);
  }

  render(ctx) {
    const { w, h } = this.host;
    const g = this.g;
    const L = (this.layout = fitGrid(w, h, g.cols, g.rows, { top: 40, pad: 12, max: 64 }));
    const { s, ox, oy } = L;
    ctx.save();
    ctx.translate(this.fx.sx, this.fx.sy);
    text(ctx, `💣 ${g.count - g.flags.size}`, ox, 20, { size: 20, color: '#ff6b6b', align: 'left' });
    text(ctx, `⏱ ${Math.floor(g.secs)}s`, ox + L.bw / 2, 20, { size: 20, color: '#ebcb8b' });
    text(ctx, `Best ${this.host.best()}`, ox + L.bw, 20, { size: 15, color: '#8b949e', align: 'right' });
    for (let r = 0; r < g.rows; r++) {
      for (let c = 0; c < g.cols; c++) {
        const x = ox + c * s, y = oy + r * s;
        const k = g.key(r, c);
        const openT = this.openAt.get(k);
        const isOpen = g.revealed.has(k) && (openT === undefined || this.time >= openT);
        if (isOpen) {
          ctx.fillStyle = '#1d2128';
          ctx.fillRect(x, y, s, s);
          ctx.strokeStyle = '#2a3039';
          ctx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
          const n = g.adj(r, c);
          if (n) {
            const pop = Math.min(1, (this.time - (openT || 0)) / 0.12);
            text(ctx, String(n), x + s / 2, y + s / 2 + 1, { size: s * 0.6 * (0.6 + 0.4 * pop), color: NUM[n], weight: '900' });
          }
        } else {
          fillRound(ctx, x + 1, y + 1, s - 2, s - 2, s * 0.14, (r + c) % 2 ? '#3b4252' : '#434c5e');
          ctx.fillStyle = 'rgba(255,255,255,0.07)';
          ctx.fillRect(x + 3, y + 3, s - 6, s * 0.15);
          const mine = g.isMine(r, c);
          if (g.over && mine) {
            const hit = g.exploded && g.exploded[0] === r && g.exploded[1] === c;
            if (hit) fillRound(ctx, x + 1, y + 1, s - 2, s - 2, s * 0.14, '#bf616a');
            if (!g.won || !g.isFlag(r, c)) {
              circle(ctx, x + s / 2, y + s / 2, s * 0.24, '#11151a');
              circle(ctx, x + s * 0.42, y + s * 0.42, s * 0.07, '#9aa4b2');
            }
          }
          if (g.isFlag(r, c)) {
            const wrong = g.over && !mine;
            ctx.fillStyle = '#d8dee9';
            ctx.fillRect(x + s * 0.36, y + s * 0.2, Math.max(2, s * 0.06), s * 0.6);
            ctx.fillStyle = wrong ? '#8f9aae' : '#ff6b6b';
            ctx.beginPath();
            ctx.moveTo(x + s * 0.4, y + s * 0.2);
            ctx.lineTo(x + s * 0.74, y + s * 0.34);
            ctx.lineTo(x + s * 0.4, y + s * 0.48);
            ctx.fill();
            if (wrong) text(ctx, '✕', x + s / 2, y + s / 2, { size: s * 0.7, color: '#ff6b6b' });
          }
        }
      }
    }
    // long-press progress ring
    const p = this.press;
    if (p && !p.done && p.cell) {
      const k = Math.min(1, (performance.now() - p.t) / LONG);
      if (k > 0.2) {
        ctx.strokeStyle = '#ff6b6b';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(ox + (p.cell.c + 0.5) * s, oy + (p.cell.r + 0.5) * s, s * 0.45, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2);
        ctx.stroke();
      }
    }
    if (this.keyboard && !g.over) {
      ctx.strokeStyle = '#ebcb8b';
      ctx.lineWidth = 3;
      ctx.strokeRect(ox + this.cursor.c * s + 1.5, oy + this.cursor.r * s + 1.5, s - 3, s - 3);
    }
    this.fx.draw(ctx);
    ctx.restore();
  }

  pointerDown(p) {
    this.keyboard = false;
    if (!this.layout || this.g.over) return;
    const cell = cellAt(this.layout, p, this.g.cols, this.g.rows);
    if (!cell) return;
    // right click flags straight away
    if (p.type === 'mouse' && p.button === 2) {
      this.flag(cell.r, cell.c);
      return;
    }
    this.press = { id: p.id, x: p.x, y: p.y, cell, t: performance.now(), done: false };
  }

  pointerMove(p) {
    const pr = this.press;
    if (pr && pr.id === p.id && Math.hypot(p.x - pr.x, p.y - pr.y) > 14) this.press = null;
  }

  pointerUp(p) {
    const pr = this.press;
    this.press = null;
    if (!pr || pr.id !== p.id || pr.done || p.cancel) return;
    this.act(pr.cell.r, pr.cell.c);
  }

  keyDown(e) {
    const d = keyDir(e.key);
    const g = this.g;
    if (d) {
      this.keyboard = true;
      const [dc, dr] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[d];
      this.cursor.r = Math.max(0, Math.min(g.rows - 1, this.cursor.r + dr));
      this.cursor.c = Math.max(0, Math.min(g.cols - 1, this.cursor.c + dc));
      return true;
    }
    if (e.key === ' ' || e.key === 'Enter') {
      this.keyboard = true;
      this.act(this.cursor.r, this.cursor.c);
      return true;
    }
    if (e.key === 'f' || e.key === 'F') {
      this.keyboard = true;
      this.flag(this.cursor.r, this.cursor.c);
      return true;
    }
    if (e.key === 'm') {
      this.toggleMode();
      return true;
    }
    return false;
  }
}
