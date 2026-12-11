// 2048 view: swipe anywhere, arrows/WASD or the D-pad. Tiles slide and pop.
import { N, moveBoard, canMove, addTile } from './logic.js';
import { Rng } from '../../core/rng.js';
import { keyDir, Gesture } from '../../core/input.js';
import { fillRound, text, lerp, easeOut, Fx } from '../../core/draw.js';
import { el, tapButton } from '../../core/ui.js';
import { makeDpad } from '../common.js';

const COLORS = {
  2: ['#eee4da', '#776e65'], 4: ['#ede0c8', '#776e65'], 8: ['#f2b179', '#fff'], 16: ['#f59563', '#fff'],
  32: ['#f67c5f', '#fff'], 64: ['#f65e3b', '#fff'], 128: ['#edcf72', '#fff'], 256: ['#edcc61', '#fff'],
  512: ['#edc850', '#fff'], 1024: ['#edc53f', '#fff'], 2048: ['#edc22e', '#fff'],
};
const SLIDE = 0.11, POP = 0.14;

export default {
  create(host) {
    return new View2048(host);
  },
};

class View2048 {
  constructor(host) {
    this.host = host;
    this.gesture = new Gesture({ minSwipe: 24 });
    this.fx = new Fx(200);
    this.btnUndo = tapButton('↶ Undo', () => this.undo());
    host.controls.append(makeDpad((d) => this.move(d), { repeat: false }), this.btnUndo);
  }

  start() {
    this.rng = new Rng();
    this.board = Array.from({ length: N }, () => Array(N).fill(0));
    this.score = 0;
    this.won = false;
    this.over = false;
    this.anim = null;
    this.history = null;
    this.spawned = [addTile(this.board, this.rng), addTile(this.board, this.rng)];
    this.popT = 0;
    this.btnUndo.disabled = true;
  }

  move(dir) {
    if (this.over || this.host.paused) return;
    if (this.anim) this.anim.t = SLIDE; // finish the previous slide instantly
    const r = moveBoard(this.board, dir);
    if (!r.moved) return;
    this.history = { board: this.board.map((x) => x.slice()), score: this.score };
    this.btnUndo.disabled = false;
    this.anim = { t: 0, moves: r.moves, merged: r.merged };
    this.board = r.board;
    this.score += r.gained;
    this.spawned = [addTile(this.board, this.rng)];
    this.popT = -SLIDE;
    this.host.audio.play(r.merged.length ? 'coin' : 'move');
    if (!this.won && this.board.some((row) => row.includes(2048))) {
      this.won = true;
      this.host.toast('🎉 2048! Keep going for a higher score.', 2500);
      this.host.audio.play('win');
    }
    if (!canMove(this.board)) {
      this.over = true;
      this.btnUndo.disabled = true;
      this.host.finish(this.won ? 'You made 2048 and ran out of moves!' : 'No moves left.', this.score, { won: this.won });
    }
  }

  undo() {
    if (!this.history || this.over) return;
    this.board = this.history.board;
    this.score = this.history.score;
    this.history = null;
    this.anim = null;
    this.spawned = [];
    this.btnUndo.disabled = true;
  }

  update(dt) {
    this.fx.update(dt);
    if (this.anim) {
      this.anim.t += dt;
      if (this.anim.t >= SLIDE + POP) this.anim = null;
    }
    this.popT += dt;
  }

  render(ctx) {
    const { w, h } = this.host;
    const size = Math.min(w - 32, h - 90, 560);
    const gap = size * 0.03, cell = (size - gap * (N + 1)) / N;
    const ox = (w - size) / 2, oy = 70 + (h - 70 - size) / 2;
    const pos = (r, c) => [ox + gap + c * (cell + gap), oy + gap + r * (cell + gap)];
    text(ctx, '2048', ox, 34, { size: 34, color: '#edc22e', align: 'left', weight: '900' });
    fillRound(ctx, ox + size - 210, 12, 100, 46, 8, '#3c3a32');
    fillRound(ctx, ox + size - 100, 12, 100, 46, 8, '#3c3a32');
    text(ctx, 'SCORE', ox + size - 160, 24, { size: 11, color: '#cdc1b4' });
    text(ctx, String(this.score), ox + size - 160, 44, { size: 18 });
    text(ctx, 'BEST', ox + size - 50, 24, { size: 11, color: '#cdc1b4' });
    text(ctx, String(Math.max(this.host.best(), this.score)), ox + size - 50, 44, { size: 18 });
    fillRound(ctx, ox, oy, size, size, 12, '#bbada0');
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) fillRound(ctx, ...pos(r, c), cell, cell, 8, '#cdc1b4');

    const tile = (x, y, v, scale = 1) => {
      const [bg, fg] = COLORS[v] || ['#3c3a32', '#fff'];
      const s = cell * scale, d = (cell - s) / 2;
      fillRound(ctx, x + d, y + d, s, s, 8, bg);
      const digits = String(v).length;
      text(ctx, String(v), x + cell / 2, y + cell / 2 + 1, { size: s * (digits < 3 ? 0.45 : digits < 4 ? 0.36 : 0.28), color: fg, weight: '900' });
    };
    const a = this.anim;
    if (a && a.t < SLIDE) {
      const k = easeOut(a.t / SLIDE);
      for (const m of a.moves) {
        const [fx, fy] = pos(...m.from), [tx, ty] = pos(...m.to);
        tile(lerp(fx, tx, k), lerp(fy, ty, k), m.v);
      }
      return;
    }
    const bump = a ? Math.sin(Math.min(1, (a.t - SLIDE) / POP) * Math.PI) * 0.12 : 0;
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        const v = this.board[r][c];
        if (!v) continue;
        let scale = 1;
        if (this.spawned.some((p) => p && p[0] === r && p[1] === c)) scale = Math.max(0, Math.min(1, this.popT / POP));
        else if (a && a.merged.some(([mr, mc]) => mr === r && mc === c)) scale = 1 + bump;
        if (scale > 0) tile(...pos(r, c), v, scale);
      }
    }
    this.fx.draw(ctx);
  }

  pointerDown(p) {
    this.gesture.down(p);
  }

  pointerMove(p) {
    this.gesture.move(p);
  }

  pointerUp(p) {
    const r = this.gesture.up(p);
    if (r && r.type === 'swipe') this.move(r.dir);
  }

  keyDown(e) {
    const d = keyDir(e.key);
    if (d) {
      this.move(d);
      return true;
    }
    if (e.key === 'u' || e.key === 'z') {
      this.undo();
      return true;
    }
    return false;
  }
}
