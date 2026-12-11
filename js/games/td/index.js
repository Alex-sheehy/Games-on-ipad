// Tower defense view: tap a tile to select it, tap again (or the action button) to build/upgrade.
import { TD, TW, TH, MAX_WAVE, DT, TOWERS, ORDER, ENEMIES, PATH, onPath } from './logic.js';
import { Fx, fillRound, circle, text, bar, lerp, shade } from '../../core/draw.js';
import { el, tapButton } from '../../core/ui.js';
import { keyDir } from '../../core/input.js';
import { fitGrid, cellAt } from '../common.js';

export default {
  create(host) {
    return new TDView(host);
  },
};

class TDView {
  constructor(host) {
    this.host = host;
    this.fx = new Fx(500);
    this.kind = 'arrow';
    this.speed = 1;
    this.kindBtns = {};
    const kinds = el('div', { class: 'group' });
    for (const k of ORDER) {
      const st = TOWERS[k];
      const b = tapButton(el('span', {}, `${st.icon} ${st.label}`, el('small', {}, `$${st.cost}`)), () => this.setKind(k));
      b.style.borderColor = st.color;
      this.kindBtns[k] = b;
      kinds.append(b);
    }
    this.btnAct = tapButton('Build', () => this.act(), 'good');
    this.btnSell = tapButton('Sell', () => this.sell(), 'bad');
    this.btnWave = tapButton('Wave ▶', () => this.sendWave(), 'warn');
    this.btnSpeed = tapButton('1×', () => this.toggleSpeed());
    host.controls.append(kinds, el('div', { class: 'group' }, this.btnAct, this.btnSell), el('div', { class: 'group' }, this.btnWave, this.btnSpeed));
  }

  start() {
    this.g = new TD();
    this.cursor = null;
    this.acc = 0;
    this.time = 0;
    this.shots = [];
    this.note = 'Tap a green tile to select it, tap again to build.';
    this.noteT = 5;
    this.fx.clear();
    this.refresh();
  }

  say(msg, t = 2.5) {
    this.note = msg;
    this.noteT = t;
  }

  setKind(k) {
    this.kind = k;
    this.host.audio.play('click');
    this.refresh();
  }

  toggleSpeed() {
    this.speed = this.speed === 1 ? 2 : 1;
    this.refresh();
  }

  refresh() {
    const g = this.g;
    for (const [k, b] of Object.entries(this.kindBtns)) {
      b.classList.toggle('sel', k === this.kind);
      b.disabled = g.gold < TOWERS[k].cost;
    }
    const c = this.cursor;
    const tw = c && g.towerAt(c.x, c.y);
    if (tw) {
      this.btnAct.textContent = tw.lvl >= 3 ? 'Max level' : `Upgrade $${g.upgradeCost(tw)}`;
      this.btnAct.disabled = tw.lvl >= 3 || g.gold < g.upgradeCost(tw);
      this.btnSell.textContent = `Sell $${g.sellValue(tw)}`;
      this.btnSell.disabled = false;
    } else {
      this.btnAct.textContent = `Build ${TOWERS[this.kind].label}`;
      this.btnAct.disabled = !c || !!g.buildError(this.kind, c.x, c.y);
      this.btnSell.textContent = 'Sell';
      this.btnSell.disabled = true;
    }
    this.btnWave.disabled = !(g.countdown > 1);
    this.btnSpeed.textContent = this.speed === 1 ? '▶ 1×' : '⏩ 2×';
  }

  act() {
    const g = this.g, c = this.cursor;
    if (!c || g.over) return;
    if (g.towerAt(c.x, c.y)) {
      const err = g.upgrade(c.x, c.y);
      if (err) {
        this.say(err);
        this.host.audio.play('error');
      }
    } else {
      const err = g.buildError(this.kind, c.x, c.y);
      if (err) {
        this.say(err);
        this.host.audio.play('error');
      } else g.build(this.kind, c.x, c.y);
    }
    this.handleEvents();
  }

  sell() {
    const c = this.cursor;
    if (c) this.g.sell(c.x, c.y);
    this.handleEvents();
  }

  sendWave() {
    if (this.g.sendNow()) {
      this.say('Wave sent early (+$5).');
      this.refresh();
    }
  }

  tile(x, y) {
    const L = this.layout;
    return [L.ox + (x + 0.5) * L.s, L.oy + (y + 0.5) * L.s];
  }

  handleEvents() {
    const g = this.g, A = this.host.audio;
    for (const e of g.events.splice(0)) {
      switch (e.t) {
        case 'build':
          A.play('build');
          this.fx.burst(...this.tile(e.x, e.y), { n: 12, color: '#c9d1d9', speed: 90, life: 0.35 });
          break;
        case 'upgrade':
          A.play('level');
          this.fx.text(...this.tile(e.x, e.y), `Lv ${e.lvl}`, '#ffd54f');
          break;
        case 'sell':
          A.play('coin');
          this.fx.text(...this.tile(e.x, e.y), `+$${e.v}`, '#ffd54f');
          break;
        case 'wave':
          A.play(e.boss ? 'explode' : 'level');
          this.say(e.boss ? `Wave ${e.n}: a BOSS is coming!` : `Wave ${e.n} incoming!`);
          break;
        case 'cleared':
          A.play('coin');
          this.say(`Wave ${e.n} cleared! (+$${e.bonus})`);
          break;
        case 'leak':
          A.play('hurt');
          this.fx.shake(6, 0.2);
          this.say(`An enemy reached the keep! (-${e.dmg} lives)`);
          break;
        case 'shot':
          this.shots.push({ ...e, t: 0.15 });
          if (e.kind === 'cannon') A.play('explode');
          else if (e.kind === 'arrow' && Math.random() < 0.3) A.play('shoot');
          break;
        case 'kill': {
          const [x, y] = this.tile(e.x, e.y);
          this.fx.burst(x, y, { n: e.kind === 'boss' ? 40 : 10, color: ENEMIES[e.kind].color, speed: 120, life: 0.4 });
          this.fx.text(x, y - 10, `+$${e.reward}`, '#ffd54f', { size: 13, life: 0.7 });
          break;
        }
        case 'win':
          this.host.finish('The keep is safe! You survived every wave.', g.score, { won: true });
          break;
        case 'lose':
          this.host.finish('The keep has fallen!', g.score);
          break;
        default:
          break;
      }
    }
    this.refresh();
  }

  update(dt) {
    this.time += dt;
    this.fx.update(dt);
    if (this.noteT > 0) this.noteT -= dt;
    for (const s of this.shots) s.t -= dt;
    this.shots = this.shots.filter((s) => s.t > 0);
    const g = this.g;
    if (g.over) return;
    this.acc += dt * this.speed;
    let ticked = false;
    while (this.acc >= DT) {
      this.acc -= DT;
      g.tick();
      ticked = true;
      if (g.over) break;
    }
    if (ticked) this.handleEvents();
  }

  render(ctx) {
    const { w, h } = this.host;
    const g = this.g;
    const L = (this.layout = fitGrid(w, h, TW, TH, { top: 66, pad: 10, max: 72 }));
    const { s, ox, oy } = L;
    ctx.save();
    ctx.translate(this.fx.sx, this.fx.sy);
    // HUD
    const hud = [`Wave ${g.wave}/${MAX_WAVE}`, `💰 $${g.gold}`, `❤️ ${g.lives}`, `☠ ${g.kills}`, `Score ${g.score}`];
    hud.forEach((t, i) => text(ctx, t, ox + (L.bw / hud.length) * (i + 0.5), 18, { size: 17, color: ['#ffd54f', '#ffd54f', '#ff6b6b', '#c9d1d9', '#81c784'][i] }));
    const status = this.noteT > 0 ? this.note
      : g.countdown > 0 && g.wave < MAX_WAVE ? `Next wave in ${Math.ceil(g.countdown * DT)}s  ·  tap “Wave ▶” to send it now`
        : `Wave ${g.wave}: ${g.enemies.length + g.queue.length} enemies left`;
    text(ctx, status, w / 2, 44, { size: 14, color: '#c9d1d9', weight: '600' });

    // ground and path
    for (let y = 0; y < TH; y++) {
      for (let x = 0; x < TW; x++) {
        const p = onPath(x, y);
        ctx.fillStyle = p ? ((x + y) % 2 ? '#3a3226' : '#40372a') : (x + y) % 2 ? '#12201a' : '#142418';
        ctx.fillRect(ox + x * s, oy + y * s, s, s);
      }
    }
    // path direction dots
    ctx.fillStyle = '#6b5d4a';
    for (let i = 1; i < PATH.length - 1; i += 2) {
      const [x, y] = PATH[i];
      ctx.fillRect(ox + (x + 0.5) * s - 2, oy + (y + 0.5) * s - 2, 4, 4);
    }
    const [sx0, sy0] = PATH[0], [ex0, ey0] = PATH[PATH.length - 1];
    text(ctx, '▶', ox + (sx0 + 0.5) * s, oy + (sy0 + 0.5) * s, { size: s * 0.6, color: '#81c784' });
    fillRound(ctx, ox + ex0 * s + 2, oy + ey0 * s + 2, s - 4, s - 4, 6, '#5c4813');
    text(ctx, '🏰', ox + (ex0 + 0.5) * s, oy + (ey0 + 0.5) * s, { size: s * 0.7 });

    // selection & range preview
    const c = this.cursor;
    if (c) {
      const tw = g.towerAt(c.x, c.y);
      const rng = tw ? g.range(tw) : TOWERS[this.kind].rng;
      const ok = tw || !g.buildError(this.kind, c.x, c.y);
      ctx.fillStyle = ok ? 'rgba(129,199,132,0.12)' : 'rgba(255,82,82,0.1)';
      ctx.strokeStyle = ok ? 'rgba(129,199,132,0.6)' : 'rgba(255,82,82,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ox + (c.x + 0.5) * s, oy + (c.y + 0.5) * s, rng * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#ebcb8b';
      ctx.lineWidth = 3;
      ctx.strokeRect(ox + c.x * s + 1.5, oy + c.y * s + 1.5, s - 3, s - 3);
      if (!tw && ok) {
        ctx.globalAlpha = 0.5;
        this.drawTower(ctx, { kind: this.kind, x: c.x, y: c.y, lvl: 1, aim: 0 });
        ctx.globalAlpha = 1;
      }
    }
    for (const tw of g.towers.values()) this.drawTower(ctx, tw);

    // enemies, interpolated between ticks
    const frac = g.over ? 1 : Math.min(1, this.acc / DT);
    for (const e of g.enemies) {
      const [x, y] = g.epos({ pos: lerp(e.prev, e.pos, frac) });
      const st = ENEMIES[e.kind];
      const px = ox + (x + 0.5) * s, py = oy + (y + 0.5) * s, r = st.r * s;
      circle(ctx, px, py + r * 0.25, r, 'rgba(0,0,0,0.35)');
      circle(ctx, px, py, r, e.slow > 0 ? '#80deea' : st.color);
      circle(ctx, px - r * 0.3, py - r * 0.3, r * 0.3, 'rgba(255,255,255,0.35)');
      if (e.hp < e.maxhp) bar(ctx, px - s * 0.35, py - r - 8, s * 0.7, 5, e.hp / e.maxhp, '#81c784');
    }
    // shots
    for (const sh of this.shots) {
      const [x1, y1] = [ox + (sh.x + 0.5) * s, oy + (sh.y + 0.5) * s];
      const [x2, y2] = [ox + (sh.tx + 0.5) * s, oy + (sh.ty + 0.5) * s];
      const a = sh.t / 0.15;
      ctx.globalAlpha = a;
      if (sh.kind === 'cannon') {
        ctx.strokeStyle = '#ff9e64';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x2, y2, TOWERS.cannon.splash * s * (1.2 - a * 0.4), 0, Math.PI * 2);
        ctx.stroke();
      } else if (sh.kind === 'frost') {
        circle(ctx, x2, y2, 1.5 * s * (1.1 - a * 0.3), 'rgba(77,208,225,0.25)');
      }
      ctx.strokeStyle = TOWERS[sh.kind].color;
      ctx.lineWidth = sh.kind === 'arrow' ? 2 : 3;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    this.fx.draw(ctx);
    ctx.restore();
  }

  drawTower(ctx, tw) {
    const { s, ox, oy } = this.layout;
    const st = TOWERS[tw.kind];
    const cx = ox + (tw.x + 0.5) * s, cy = oy + (tw.y + 0.5) * s;
    fillRound(ctx, ox + tw.x * s + 3, oy + tw.y * s + 3, s - 6, s - 6, s * 0.2, shade(st.color, -0.55));
    circle(ctx, cx, cy, s * 0.3, st.color);
    ctx.strokeStyle = shade(st.color, -0.4);
    ctx.lineWidth = s * 0.14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(tw.aim) * s * 0.4, cy + Math.sin(tw.aim) * s * 0.4);
    ctx.stroke();
    for (let i = 0; i < tw.lvl; i++) circle(ctx, ox + tw.x * s + s * (0.25 + i * 0.25), oy + tw.y * s + s * 0.86, s * 0.07, '#ffd54f');
  }

  pointerUp(p) {
    if (!this.layout || p.cancel || this.g.over) return;
    const cell = cellAt(this.layout, p, TW, TH);
    if (!cell) {
      this.cursor = null;
      this.refresh();
      return;
    }
    const prev = this.cursor;
    this.cursor = { x: cell.c, y: cell.r };
    const again = prev && prev.x === cell.c && prev.y === cell.r;
    const tw = this.g.towerAt(cell.c, cell.r);
    if (again && !tw) this.act();
    else if (again && tw) this.act();
    else if (!tw && !onPath(cell.c, cell.r)) this.say(`Tap again to build ${TOWERS[this.kind].label} ($${TOWERS[this.kind].cost}).`, 1.8);
    else if (tw) this.say(`${TOWERS[tw.kind].label} level ${tw.lvl}: tap again to upgrade.`, 1.8);
    this.refresh();
  }

  keyDown(e) {
    const d = keyDir(e.key);
    if (d) {
      const c = this.cursor || { x: 10, y: 3 };
      const [dx, dy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[d];
      this.cursor = { x: Math.max(0, Math.min(TW - 1, c.x + dx)), y: Math.max(0, Math.min(TH - 1, c.y + dy)) };
      this.refresh();
      return true;
    }
    const n = '123'.indexOf(e.key);
    if (n >= 0) {
      this.setKind(ORDER[n]);
      return true;
    }
    if (e.key === ' ' || e.key === 'Enter') this.act();
    else if (e.key === 'x') this.sell();
    else if (e.key === 'n') this.sendWave();
    else return false;
    return true;
  }
}
