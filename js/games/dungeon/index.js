// Dungeon: rendering, touch/keyboard controls and panels on top of logic.js.
import { Dungeon, itemName, itemDesc, BAG_SIZE, idx } from './logic.js';
import { W, H, T, THEMES, themeFor, CLASSES, PERKS, MAX_FLOOR, CONSUMABLES } from './data.js';
import { Fx, fillRound, circle, text, bar, shade, clamp, smooth } from '../../core/draw.js';
import { Camera } from '../../core/canvas.js';
import { keyDir, DIRS, Gesture, holdRepeat } from '../../core/input.js';
import { el, tapButton, panel } from '../../core/ui.js';

const SAVE_KEY = 'dungeon.save';
const STEP_DELAY = 0.085;

export default {
  create(host) {
    return new DungeonView(host);
  },
};

class DungeonView {
  constructor(host) {
    this.host = host;
    this.fx = new Fx();
    this.cam = new Camera();
    this.gesture = new Gesture();
    this.g = null;
    this.vis = new Map();
    this.pv = { x: 0, y: 0, bx: 0, by: 0, flash: 0 };
    this.shots = [];
    this.ghosts = [];
    this.auto = null;
    this.autoT = 0;
    this.time = 0;
    this.ts = 40;
    this.panel = null;
    this.marker = null;
    this.buildControls();
  }

  // ---------------------------------------------------------------- lifecycle
  start() {
    this.closePanel();
    this.g = null;
    this.auto = null;
    this.fx.clear();
    this.showStartPanel();
  }

  destroy() {
    this.save();
    this.closePanel();
  }

  onHide() {
    this.save();
  }

  save() {
    if (this.g && !this.g.over) this.host.store.set(SAVE_KEY, this.g.serialize());
  }

  resize(w, h) {
    this.ts = Math.round(clamp(Math.min(w / 22, h / 13), 26, 52));
    if (this.g) this.snapVisuals();
  }

  showStartPanel() {
    const saved = this.host.store.get(SAVE_KEY, null);
    const body = el('div', { class: 'choices' });
    if (saved && !saved.over) {
      const c = CLASSES[saved.cls];
      body.append(el('button', {
        class: 'choice legendary',
        onclick: () => {
          this.closePanel();
          this.begin(Dungeon.load(saved));
        },
      }, el('b', {}, '▶ Continue run'), `${c.name}, level ${saved.p.lvl}, floor ${saved.floor} of ${MAX_FLOOR}`));
    }
    for (const [id, c] of Object.entries(CLASSES)) {
      body.append(el('button', {
        class: 'choice',
        style: { borderLeft: `6px solid ${c.color}` },
        onclick: () => {
          this.host.store.remove(SAVE_KEY);
          this.closePanel();
          this.begin(Dungeon.newRun(id));
        },
      }, el('b', { style: { color: c.color } }, `New ${c.name}`), c.desc,
      el('div', { style: { color: '#8b949e', fontSize: '13px', marginTop: '4px' } }, `HP ${c.hp} · crit ${Math.round(c.crit * 100)}% · dodge ${Math.round(c.dodge * 100)}%`)));
    }
    this.openPanel({ title: 'Choose your hero', body, closable: false });
  }

  begin(g) {
    this.g = g;
    this.fx.clear();
    this.shots = [];
    this.ghosts = [];
    this.auto = null;
    this.snapVisuals();
    this.drainEvents();
    this.save();
    this.refreshControls();
    if (g.perkChoices) this.showPerks();
  }

  snapVisuals() {
    const g = this.g;
    this.vis.clear();
    for (const m of g.monsters) this.vis.set(m.uid, { x: m.x, y: m.y, bx: 0, by: 0, flash: 0 });
    Object.assign(this.pv, { x: g.p.x, y: g.p.y, bx: 0, by: 0 });
    const c = this.world(g.p.x, g.p.y);
    this.cam.snap(c.x, c.y);
  }

  // ---------------------------------------------------------------- helpers
  world(tx, ty) {
    return { x: tx * this.ts + this.ts / 2, y: ty * this.ts + this.ts / 2 };
  }

  get busy() {
    return !this.g || this.g.over || (this.panel && !this.panel.closed);
  }

  openPanel(opts) {
    this.closePanel();
    const mine = panel(this.host.overlay, {
      ...opts,
      onClose: () => {
        if (this.panel === mine) this.panel = null;
        // a level-up that happened while a panel was open
        setTimeout(() => {
          if (this.g && !this.g.over && this.g.perkChoices && !this.panel) this.showPerks();
        }, 0);
      },
    });
    this.panel = mine;
    return mine;
  }

  closePanel() {
    if (this.panel) this.panel.close();
    this.panel = null;
  }

  // ---------------------------------------------------------------- actions
  act(fn, { keepAuto = false, force = false } = {}) {
    if (force ? !this.g || this.g.over : this.busy) return false;
    if (!keepAuto) this.auto = null;
    const done = fn();
    this.afterAction();
    return done;
  }

  afterAction() {
    const g = this.g;
    this.drainEvents();
    if (g.over) {
      this.auto = null;
      this.host.store.remove(SAVE_KEY);
      const msg = g.won ? 'You slew the dragon and escaped!' : `Slain by ${g.deathBy} on floor ${g.floor}.`;
      this.host.finish(msg, g.score(), { won: g.won });
    } else {
      if (g.turn % 10 === 0) this.save();
      if (g.perkChoices && !(this.panel && !this.panel.closed)) {
        this.auto = null;
        this.showPerks();
      }
    }
    this.refreshControls();
  }

  step(dir) {
    const [dx, dy] = DIRS[dir];
    this.act(() => this.g.move(dx, dy));
  }

  quickPotion() {
    if (this.busy) return;
    const i = this.g.p.bag.findIndex((it) => it.kind === 'potion');
    if (i < 0) {
      this.g.say('You have no healing potions.');
      this.refreshControls();
      return;
    }
    this.act(() => this.g.useItem(i));
  }

  startExplore() {
    if (this.busy) return;
    const g = this.g;
    const near = g.visibleMonsters().filter((m) => m.awake && Math.abs(m.x - g.p.x) + Math.abs(m.y - g.p.y) <= 6);
    if (near.length) {
      this.host.toast('Enemies nearby!');
      return;
    }
    if (g.explorePath()) {
      this.auto = { kind: 'explore', seen: this.visibleIds() };
      this.autoT = 0;
      return;
    }
    if (g.stairs && g.explored[idx(g.stairs.x, g.stairs.y)]) {
      this.host.toast('Floor explored: walking to the stairs');
      this.auto = { kind: 'stairs', seen: this.visibleIds() };
      this.autoT = 0;
      return;
    }
    this.host.toast(g.floor === MAX_FLOOR ? 'Nothing left to explore. Find the dragon!' : 'Nothing more to explore here.');
  }

  visibleIds() {
    return new Set(this.g.visibleMonsters().map((m) => m.uid));
  }

  /** One automatic step; returns false when auto-movement should stop. */
  autoStep() {
    const g = this.g, a = this.auto;
    let path;
    if (a.kind === 'explore') path = g.explorePath();
    else if (a.kind === 'stairs') {
      path = g.explorePath(true);
      if (path && path.length <= 1) {
        this.host.toast('Step onto ▼ to descend');
        return false;
      }
    } else path = g.pathTo(a.tx, a.ty);
    if (!path || !path.length) return false;
    const [dx, dy] = path[0];
    const hp = g.p.hp, floor = g.floor;
    const nx = g.p.x + dx, ny = g.p.y + dy;
    const attacking = !!g.monsterAt(nx, ny) || g.isMerchant(nx, ny);
    this.act(() => g.move(dx, dy), { keepAuto: true });
    if (!this.auto || g.over || g.floor !== floor || g.p.hp < hp || attacking) return false;
    for (const id of this.visibleIds()) {
      if (!a.seen.has(id)) {
        const m = g.monsters.find((mm) => mm.uid === id);
        if (m) this.host.toast(`You see ${m.boss ? 'the ' : 'a '}${m.name}`);
        return false;
      }
    }
    if (a.kind === 'path' && g.p.x === a.tx && g.p.y === a.ty) return false;
    return true;
  }

  tapTile(tx, ty, held) {
    const g = this.g;
    if (tx < 0 || ty < 0 || tx >= W || ty >= H) return;
    if (held > 450) {
      this.describe(tx, ty);
      return;
    }
    const dx = tx - g.p.x, dy = ty - g.p.y;
    if (dx === 0 && dy === 0) {
      this.act(() => g.wait());
      return;
    }
    if (Math.abs(dx) + Math.abs(dy) === 1) {
      this.act(() => g.move(dx, dy));
      return;
    }
    if (!g.explored[idx(tx, ty)]) return;
    if (!g.pathTo(tx, ty)) {
      this.marker = { x: tx, y: ty, t: 0.5, bad: true };
      return;
    }
    this.marker = { x: tx, y: ty, t: 0.6 };
    this.auto = { kind: 'path', tx, ty, seen: this.visibleIds() };
    this.autoT = STEP_DELAY;
  }

  describe(tx, ty) {
    const g = this.g;
    if (!g.explored[idx(tx, ty)]) return;
    const vis = g.isVisible(tx, ty);
    const m = vis && g.monsterAt(tx, ty);
    const o = g.itemAt(tx, ty);
    let msg;
    if (m) msg = `${m.boss ? '' : 'A '}${m.name}: HP ${Math.max(0, m.hp)}/${m.maxhp}, hits ${m.lo}-${m.hi}${m.awake ? '' : ' (asleep)'}`;
    else if (g.isMerchant(tx, ty)) msg = 'A travelling merchant. Bump into them to trade.';
    else if (o) msg = `${itemName(o.item)}: ${itemDesc(o.item)}`;
    else if (g.stairs && tx === g.stairs.x && ty === g.stairs.y) msg = 'Stairs down.';
    else {
      const tr = g.trapAt(tx, ty);
      const t = g.tile(tx, ty);
      msg = tr && tr.known ? `A ${tr.type} trap.` : t === T.LAVA ? 'Lava. It burns.' : t === T.LOCKED ? 'A locked vault door.' : t === T.DOOR ? 'A door.' : t === T.WALL ? 'Rock.' : 'Floor.';
    }
    this.host.toast(msg, 2200);
  }

  // ---------------------------------------------------------------- events → animation
  drainEvents() {
    const g = this.g, ts = this.ts, A = this.host.audio;
    for (const e of g.drainEvents()) {
      const at = (x, y) => this.world(x, y);
      switch (e.t) {
        case 'attack': {
          const dx = e.x - g.p.x, dy = e.y - g.p.y;
          this.pv.bx = dx * 0.35;
          this.pv.by = dy * 0.35;
          break;
        }
        case 'hit': {
          const v = this.vis.get(e.uid);
          if (v) v.flash = 0.18;
          const c = at(e.x, e.y);
          this.fx.text(c.x, c.y - ts * 0.3, e.crit ? `${e.dmg}!` : `${e.dmg}`, e.crit ? '#ffd54f' : '#ffffff', { size: e.crit ? 22 : 17 });
          this.fx.burst(c.x, c.y, { n: e.crit ? 14 : 7, color: '#d23c3c', speed: ts * 3, life: 0.4, size: 3 });
          A.play('hit');
          if (e.crit) this.fx.shake(3, 0.12);
          break;
        }
        case 'kill': {
          const c = at(e.x, e.y);
          this.fx.burst(c.x, c.y, { n: e.boss ? 60 : 18, color: e.color, speed: ts * 4, life: 0.7, size: 4 });
          this.ghosts.push({ x: e.x, y: e.y, color: e.color, t: 0.35 });
          this.vis.delete(e.uid);
          if (e.boss) this.fx.shake(10, 0.5);
          break;
        }
        case 'hurt': {
          const c = at(g.p.x, g.p.y);
          this.pv.flash = 0.25;
          this.fx.text(c.x, c.y - ts * 0.3, `-${e.dmg}`, '#ff5555', { size: 19 });
          this.fx.shake(Math.min(9, 3 + e.dmg / 2), 0.2);
          A.play('hurt');
          break;
        }
        case 'miss': {
          const c = at(g.p.x, g.p.y);
          this.fx.text(c.x, c.y - ts * 0.3, 'miss', '#8b949e', { size: 14 });
          break;
        }
        case 'mattack': {
          const m = g.monsters.find((mm) => mm.uid === e.uid);
          const v = this.vis.get(e.uid);
          if (m && v) {
            v.bx = (g.p.x - m.x) * 0.35;
            v.by = (g.p.y - m.y) * 0.35;
          }
          break;
        }
        case 'heal':
          if (!e.quiet) {
            const c = at(g.p.x, g.p.y);
            this.fx.text(c.x, c.y - ts * 0.3, `+${e.n}`, '#81c784', { size: 18 });
            this.fx.burst(c.x, c.y, { n: 12, color: '#81c784', speed: ts * 2, life: 0.6 });
            A.play('pickup');
          }
          break;
        case 'gold': {
          const c = at(e.x, e.y);
          this.fx.text(c.x, c.y - ts * 0.5, `+${e.n}$`, '#ffd54f', { size: 15 });
          A.play('coin');
          break;
        }
        case 'pickup':
        case 'buy':
        case 'equip':
          A.play('pickup');
          break;
        case 'levelup': {
          const c = at(g.p.x, g.p.y);
          this.fx.text(c.x, c.y - ts * 0.8, 'LEVEL UP!', '#ffd54f', { size: 22, life: 1.4, vy: -30 });
          this.fx.burst(c.x, c.y, { n: 40, color: '#ffd54f', speed: ts * 5, life: 0.9 });
          A.play('level');
          break;
        }
        case 'descend':
          this.snapVisuals();
          this.shots = [];
          this.ghosts = [];
          this.fx.clear();
          this.host.toast(`Floor ${g.floor}: ${g.theme().name}`);
          this.save();
          A.play('level');
          break;
        case 'door':
        case 'unlock':
          A.play('click');
          break;
        case 'bolt':
          this.shots.push({ ...e, t: 0, dur: 0.16 });
          A.play('shoot');
          break;
        case 'breath':
          this.shots.push({ ...e, t: 0, dur: 0.35, big: true, color: '#ff7043' });
          this.fx.shake(e.miss ? 4 : 10, 0.4);
          A.play('explode');
          break;
        case 'fireball':
          for (const [x, y] of e.targets) {
            const c = at(x, y);
            this.fx.burst(c.x, c.y, { n: 30, color: '#ff9e64', speed: ts * 4, life: 0.7, size: 5 });
          }
          this.fx.shake(8, 0.35);
          A.play('explode');
          break;
        case 'charge':
        case 'wake': {
          const v = this.vis.get(e.uid);
          if (v) {
            const c = at(v.x, v.y);
            this.fx.text(c.x, c.y - ts * 0.7, '!', e.t === 'charge' ? '#ff5555' : '#ffd54f', { size: e.t === 'charge' ? 26 : 18, life: 0.8 });
          }
          break;
        }
        case 'trap':
        case 'spot': {
          const c = at(e.x, e.y);
          this.fx.burst(c.x, c.y, { n: 14, color: '#ebcb8b', speed: ts * 3, life: 0.5 });
          if (e.t === 'spot') this.auto = null;
          A.play(e.t === 'trap' ? 'hurt' : 'click');
          break;
        }
        case 'teleport': {
          Object.assign(this.pv, { x: g.p.x, y: g.p.y });
          const c = at(g.p.x, g.p.y);
          this.fx.burst(c.x, c.y, { n: 30, color: '#c792ea', speed: ts * 4, life: 0.7 });
          A.play('dash');
          break;
        }
        case 'summon': {
          const c = at(e.x, e.y);
          this.fx.burst(c.x, c.y, { n: 16, color: '#7bd88f', speed: ts * 3, life: 0.5 });
          break;
        }
        case 'cleave': {
          const c = at(g.p.x, g.p.y);
          for (let a = 0; a < 24; a++) {
            const ang = (a / 24) * Math.PI * 2;
            this.fx.parts.push({ x: c.x + Math.cos(ang) * ts * 0.9, y: c.y + Math.sin(ang) * ts * 0.9, vx: Math.cos(ang) * ts, vy: Math.sin(ang) * ts, life: 0.35, max: 0.35, size: 4, color: '#ff9e64', gravity: 0, drag: 2 });
          }
          A.play('dash');
          break;
        }
        case 'shadow': {
          const c = at(g.p.x, g.p.y);
          this.fx.burst(c.x, c.y, { n: 24, color: '#2f3b2f', speed: ts * 2.5, life: 0.6, size: 5 });
          A.play('dash');
          break;
        }
        case 'whiff': {
          const v = this.vis.get(e.uid);
          if (v) {
            const c = at(v.x, v.y);
            this.fx.burst(c.x, c.y + ts * 0.3, { n: 10, color: '#8b949e', speed: ts * 2, life: 0.4 });
          }
          break;
        }
        case 'shop':
          this.auto = null;
          this.showShop();
          break;
        case 'bump':
          A.play('error');
          break;
        default:
          break;
      }
    }
  }

  // ---------------------------------------------------------------- update / render
  update(dt) {
    this.time += dt;
    this.fx.update(dt);
    const g = this.g;
    if (!g) return;
    const k = smooth(22, dt), kb = smooth(14, dt);
    for (const m of g.monsters) {
      let v = this.vis.get(m.uid);
      if (!v) {
        v = { x: m.x, y: m.y, bx: 0, by: 0, flash: 0 };
        this.vis.set(m.uid, v);
      }
      v.x += (m.x - v.x) * k;
      v.y += (m.y - v.y) * k;
      v.bx -= v.bx * kb;
      v.by -= v.by * kb;
      v.flash = Math.max(0, v.flash - dt);
    }
    const pv = this.pv;
    pv.x += (g.p.x - pv.x) * k;
    pv.y += (g.p.y - pv.y) * k;
    pv.bx -= pv.bx * kb;
    pv.by -= pv.by * kb;
    pv.flash = Math.max(0, pv.flash - dt);
    for (const s of this.shots) {
      s.t += dt;
      if (s.t >= s.dur && !s.done) {
        s.done = true;
        const c = this.world(s.x1, s.y1);
        this.fx.burst(c.x, c.y, { n: s.big ? 30 : 8, color: s.color, speed: this.ts * (s.big ? 4 : 2), life: 0.5, size: s.big ? 5 : 3 });
      }
    }
    this.shots = this.shots.filter((s) => !s.done);
    for (const gh of this.ghosts) gh.t -= dt;
    this.ghosts = this.ghosts.filter((gh) => gh.t > 0);
    if (this.marker) {
      this.marker.t -= dt;
      if (this.marker.t <= 0) this.marker = null;
    }
    const c = this.world(pv.x, pv.y);
    this.cam.follow(c.x, c.y, dt, 9);
    this.cam.clampTo(W * this.ts, H * this.ts, this.host.w, this.host.h);

    if (this.auto && !this.busy) {
      this.autoT -= dt;
      if (this.autoT <= 0) {
        this.autoT = STEP_DELAY;
        if (!this.autoStep()) this.auto = null;
      }
    }
  }

  render(ctx) {
    const { w, h } = this.host;
    ctx.fillStyle = '#07090c';
    ctx.fillRect(0, 0, w, h);
    const g = this.g;
    if (!g) return;
    const ts = this.ts;
    const th = THEMES[themeFor(g.floor)];

    ctx.save();
    this.cam.apply(ctx, w, h, this.fx.sx, this.fx.sy);
    const x0 = Math.max(0, Math.floor((this.cam.x - w / 2) / ts) - 1);
    const y0 = Math.max(0, Math.floor((this.cam.y - h / 2) / ts) - 1);
    const x1 = Math.min(W - 1, Math.ceil((this.cam.x + w / 2) / ts) + 1);
    const y1 = Math.min(H - 1, Math.ceil((this.cam.y + h / 2) / ts) + 1);

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = idx(x, y);
        if (!g.explored[i]) continue;
        this.drawTile(ctx, g, th, x, y, g.tiles[i]);
      }
    }

    // items, traps, stairs, merchant (on explored tiles)
    if (g.stairs && g.explored[idx(g.stairs.x, g.stairs.y)]) this.drawStairs(ctx, g.stairs.x * ts, g.stairs.y * ts);
    for (const t of g.traps) if (t.known && g.explored[idx(t.x, t.y)]) this.drawTrap(ctx, t);
    for (const o of g.items) if (g.explored[idx(o.x, o.y)]) this.drawItem(ctx, o.item, o.x * ts + ts / 2, o.y * ts + ts / 2, ts);
    if (g.merchant && g.explored[idx(g.merchant.x, g.merchant.y)]) this.drawMerchant(ctx, g.merchant.x * ts + ts / 2, g.merchant.y * ts + ts / 2);

    // fog over remembered-but-not-visible tiles
    ctx.fillStyle = 'rgba(5,6,10,0.58)';
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = idx(x, y);
        if (g.explored[i] && !g.seen.has(i)) ctx.fillRect(x * ts, y * ts, ts, ts);
      }
    }

    if (this.marker) {
      const m = this.marker;
      ctx.globalAlpha = Math.min(1, m.t * 3);
      ctx.strokeStyle = m.bad ? '#ff5555' : '#ebcb8b';
      ctx.lineWidth = 3;
      ctx.strokeRect(m.x * ts + 3, m.y * ts + 3, ts - 6, ts - 6);
      ctx.globalAlpha = 1;
    }

    for (const gh of this.ghosts) {
      ctx.globalAlpha = gh.t / 0.35;
      circle(ctx, gh.x * ts + ts / 2, gh.y * ts + ts / 2, ts * 0.38 * (1 + (0.35 - gh.t)), gh.color);
    }
    ctx.globalAlpha = 1;

    for (const m of g.monsters) {
      if (!g.seen.has(idx(m.x, m.y))) continue;
      const v = this.vis.get(m.uid) || { x: m.x, y: m.y, bx: 0, by: 0, flash: 0 };
      this.drawMonster(ctx, m, (v.x + v.bx) * ts + ts / 2, (v.y + v.by) * ts + ts / 2, v.flash);
    }
    this.drawPlayer(ctx, g, (this.pv.x + this.pv.bx) * ts + ts / 2, (this.pv.y + this.pv.by) * ts + ts / 2);

    for (const s of this.shots) {
      const t = Math.min(1, s.t / s.dur);
      const a = this.world(s.x0, s.y0), b = this.world(s.x1, s.y1);
      const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      if (s.big) {
        for (let k = 0; k < 3; k++) this.fx.burst(x, y, { n: 2, color: k ? '#ffd54f' : '#ff5555', speed: ts * 1.5, life: 0.35, size: 6 });
        circle(ctx, x, y, ts * 0.35, '#ffb74d');
      } else {
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        const tx = a.x + (b.x - a.x) * Math.max(0, t - 0.25), ty = a.y + (b.y - a.y) * Math.max(0, t - 0.25);
        ctx.moveTo(tx, ty);
        ctx.lineTo(x, y);
        ctx.stroke();
        circle(ctx, x, y, 4, s.color);
      }
    }

    this.fx.draw(ctx);
    ctx.restore();

    this.drawHud(ctx, g, w, h);
  }

  drawTile(ctx, g, th, x, y, t) {
    const ts = this.ts, px = x * ts, py = y * ts;
    if (t === T.WALL) {
      ctx.fillStyle = th.wall;
      ctx.fillRect(px, py, ts, ts);
      const below = g.tile(x, y + 1);
      ctx.fillStyle = th.wallTop;
      ctx.fillRect(px + 1, py + 1, ts - 2, below === T.WALL ? ts - 2 : ts * 0.62);
      return;
    }
    ctx.fillStyle = (x + y) % 2 ? th.floor : th.floor2;
    ctx.fillRect(px, py, ts, ts);
    const hsh = (x * 73856093) ^ (y * 19349663);
    if ((hsh & 7) === 0) {
      ctx.fillStyle = th.dot;
      ctx.fillRect(px + (hsh >>> 4) % (ts - 6) + 2, py + (hsh >>> 9) % (ts - 6) + 2, 3, 3);
    }
    if (t === T.LAVA) {
      const p = 0.5 + 0.5 * Math.sin(this.time * 2.5 + x * 1.7 + y * 1.3);
      ctx.fillStyle = '#b3361a';
      ctx.fillRect(px, py, ts, ts);
      ctx.fillStyle = `rgba(255,170,60,${0.25 + p * 0.4})`;
      ctx.beginPath();
      ctx.arc(px + ts * (0.3 + 0.4 * p), py + ts * 0.5, ts * 0.22, 0, Math.PI * 2);
      ctx.fill();
    } else if (t === T.DOOR || t === T.LOCKED) {
      const col = t === T.LOCKED ? '#a8842c' : '#7a5230';
      fillRound(ctx, px + ts * 0.12, py + ts * 0.08, ts * 0.76, ts * 0.84, 4, col);
      ctx.fillStyle = shade(col, -0.35);
      ctx.fillRect(px + ts * 0.36, py + ts * 0.1, 2, ts * 0.8);
      ctx.fillRect(px + ts * 0.62, py + ts * 0.1, 2, ts * 0.8);
      if (t === T.LOCKED) {
        circle(ctx, px + ts / 2, py + ts * 0.45, ts * 0.1, '#2a1d0c');
        ctx.fillStyle = '#2a1d0c';
        ctx.fillRect(px + ts / 2 - 2, py + ts * 0.45, 4, ts * 0.2);
      } else circle(ctx, px + ts * 0.74, py + ts * 0.5, ts * 0.05, '#e0c080');
    } else if (t === T.OPEN) {
      ctx.fillStyle = '#7a5230';
      const horiz = g.tile(x - 1, y) === T.WALL && g.tile(x + 1, y) === T.WALL;
      if (horiz) {
        ctx.fillRect(px, py, ts * 0.12, ts);
        ctx.fillRect(px + ts * 0.88, py, ts * 0.12, ts);
      } else {
        ctx.fillRect(px, py, ts, ts * 0.12);
        ctx.fillRect(px, py + ts * 0.88, ts, ts * 0.12);
      }
    }
  }

  drawStairs(ctx, px, py) {
    const ts = this.ts;
    ctx.fillStyle = '#0c0a08';
    ctx.fillRect(px + 2, py + 2, ts - 4, ts - 4);
    for (let k = 0; k < 4; k++) {
      ctx.fillStyle = shade('#ffd54f', -0.15 * k);
      ctx.fillRect(px + 4 + k * ts * 0.08, py + 5 + k * ts * 0.22, ts - 8 - k * ts * 0.16, ts * 0.13);
    }
  }

  drawTrap(ctx, t) {
    const ts = this.ts, cx = t.x * ts + ts / 2, cy = t.y * ts + ts / 2;
    if (t.type === 'spike') {
      ctx.fillStyle = '#9aa4b2';
      for (const [ox, oy] of [[-0.2, -0.15], [0.2, -0.15], [0, 0.18]]) {
        ctx.beginPath();
        ctx.moveTo(cx + ox * ts - ts * 0.1, cy + oy * ts + ts * 0.1);
        ctx.lineTo(cx + ox * ts, cy + oy * ts - ts * 0.12);
        ctx.lineTo(cx + ox * ts + ts * 0.1, cy + oy * ts + ts * 0.1);
        ctx.fill();
      }
    } else if (t.type === 'alarm') {
      circle(ctx, cx, cy, ts * 0.2, '#d29922');
      circle(ctx, cx, cy + ts * 0.18, ts * 0.06, '#d29922');
    } else {
      ctx.strokeStyle = '#c792ea';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, ts * 0.28, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  drawItem(ctx, it, cx, cy, ts) {
    const s = ts * 0.32;
    const bob = Math.sin(this.time * 3 + cx * 0.1) * ts * 0.03;
    cy += bob;
    switch (it.kind) {
      case 'gold':
        circle(ctx, cx - s * 0.4, cy + s * 0.25, s * 0.38, '#c99a2e');
        circle(ctx, cx + s * 0.35, cy + s * 0.3, s * 0.38, '#e0b13a');
        circle(ctx, cx, cy - s * 0.2, s * 0.42, '#ffd54f');
        break;
      case 'key':
        ctx.strokeStyle = '#ffd54f';
        ctx.lineWidth = Math.max(2, ts * 0.07);
        ctx.beginPath();
        ctx.arc(cx - s * 0.45, cy, s * 0.35, 0, Math.PI * 2);
        ctx.moveTo(cx - s * 0.1, cy);
        ctx.lineTo(cx + s * 0.9, cy);
        ctx.lineTo(cx + s * 0.9, cy + s * 0.35);
        ctx.moveTo(cx + s * 0.55, cy);
        ctx.lineTo(cx + s * 0.55, cy + s * 0.3);
        ctx.stroke();
        break;
      case 'potion':
      case 'elixir': {
        const col = CONSUMABLES[it.kind].color;
        circle(ctx, cx, cy + s * 0.25, s * 0.62, col);
        ctx.fillStyle = col;
        ctx.fillRect(cx - s * 0.2, cy - s * 0.75, s * 0.4, s * 0.6);
        ctx.fillStyle = '#c9b08a';
        ctx.fillRect(cx - s * 0.25, cy - s * 0.95, s * 0.5, s * 0.25);
        circle(ctx, cx - s * 0.2, cy + s * 0.1, s * 0.15, 'rgba(255,255,255,0.6)');
        break;
      }
      case 'fireball':
      case 'teleport':
      case 'mapping': {
        const col = CONSUMABLES[it.kind].color;
        fillRound(ctx, cx - s * 0.7, cy - s * 0.55, s * 1.4, s * 1.1, 3, '#efe3c2');
        ctx.fillStyle = col;
        ctx.fillRect(cx - s * 0.7, cy - s * 0.12, s * 1.4, s * 0.24);
        circle(ctx, cx - s * 0.7, cy, s * 0.55, '#d8c8a0');
        circle(ctx, cx + s * 0.7, cy, s * 0.55, '#d8c8a0');
        break;
      }
      case 'weapon': {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-Math.PI / 4);
        if (it.affix) {
          ctx.shadowColor = it.affix === 'flaming' ? '#ff7043' : it.affix === 'vampiric' ? '#e06c75' : '#4dd0e1';
          ctx.shadowBlur = 10;
        }
        ctx.fillStyle = '#d8dee9';
        ctx.fillRect(-s * 0.12, -s * 1.1, s * 0.24, s * 1.5);
        ctx.fillStyle = '#a8842c';
        ctx.fillRect(-s * 0.45, s * 0.35, s * 0.9, s * 0.16);
        ctx.fillStyle = '#6b4a2b';
        ctx.fillRect(-s * 0.1, s * 0.5, s * 0.2, s * 0.5);
        ctx.restore();
        break;
      }
      case 'armor': {
        const col = it.affix ? '#81c784' : '#8fa1b3';
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(cx - s * 0.8, cy - s * 0.7);
        ctx.lineTo(cx + s * 0.8, cy - s * 0.7);
        ctx.lineTo(cx + s * 0.7, cy + s * 0.2);
        ctx.lineTo(cx, cy + s * 0.9);
        ctx.lineTo(cx - s * 0.7, cy + s * 0.2);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = shade(col, -0.3);
        ctx.fillRect(cx - s * 0.08, cy - s * 0.6, s * 0.16, s * 1.3);
        break;
      }
      default:
        circle(ctx, cx, cy, s * 0.5, '#fff');
    }
  }

  drawMerchant(ctx, cx, cy) {
    const ts = this.ts;
    circle(ctx, cx, cy + ts * 0.05, ts * 0.4, '#6d3fa0');
    circle(ctx, cx, cy - ts * 0.12, ts * 0.22, '#e9c9a8');
    text(ctx, '$', cx, cy + ts * 0.22, { size: ts * 0.32, color: '#ffd54f' });
  }

  drawMonster(ctx, m, cx, cy, flash) {
    const ts = this.ts;
    const r = ts * (m.boss ? 0.48 : 0.36);
    const breathe = m.awake ? Math.sin(this.time * 6 + m.uid) * ts * 0.02 : 0;
    ctx.globalAlpha = 0.35;
    circle(ctx, cx, cy + r * 0.85, r * 0.8, '#000');
    ctx.globalAlpha = 1;
    circle(ctx, cx, cy + breathe, r, shade(m.color, -0.25));
    circle(ctx, cx, cy + breathe - r * 0.08, r * 0.86, m.color);
    if (flash > 0) {
      ctx.globalAlpha = Math.min(1, flash * 6);
      circle(ctx, cx, cy, r, '#ffffff');
      ctx.globalAlpha = 1;
    }
    text(ctx, m.ch, cx, cy + breathe, { size: r * 1.15, color: '#111418', weight: '900' });
    if (!m.awake) {
      const z = (this.time * 0.8 + m.uid * 0.3) % 1;
      ctx.globalAlpha = 1 - z;
      text(ctx, 'z', cx + r * 0.7, cy - r - z * ts * 0.4, { size: ts * 0.3, color: '#c9d1d9' });
      ctx.globalAlpha = 1;
    }
    if (m.charge || m.breath) {
      text(ctx, '!', cx, cy - r - ts * 0.18, { size: ts * 0.5, color: '#ff5555', weight: '900' });
    }
    if (m.hp < m.maxhp) bar(ctx, cx - ts * 0.4, cy - r - ts * 0.14, ts * 0.8, Math.max(3, ts * 0.08), m.hp / m.maxhp, m.boss ? '#ff5555' : '#e06c75');
  }

  drawPlayer(ctx, g, cx, cy) {
    const ts = this.ts, c = CLASSES[g.cls];
    const r = ts * 0.38;
    ctx.globalAlpha = 0.35;
    circle(ctx, cx, cy + r * 0.85, r * 0.8, '#000');
    ctx.globalAlpha = 1;
    if (g.p.empowered) {
      ctx.globalAlpha = 0.5 + 0.3 * Math.sin(this.time * 8);
      circle(ctx, cx, cy, r * 1.35, '#81c784');
      ctx.globalAlpha = 1;
    }
    circle(ctx, cx, cy, r + 2, '#ffffff');
    circle(ctx, cx, cy, r, c.color);
    if (this.pv.flash > 0) {
      ctx.globalAlpha = Math.min(1, this.pv.flash * 5);
      circle(ctx, cx, cy, r, '#ff3333');
      ctx.globalAlpha = 1;
    }
    text(ctx, '@', cx, cy + 1, { size: r * 1.2, color: '#0d1117', weight: '900' });
  }

  drawHud(ctx, g, w, h) {
    const p = g.p;
    const pad = 10;
    const bw = Math.min(240, w * 0.42);
    fillRound(ctx, pad - 6, pad - 6, bw + 12, 64, 10, 'rgba(13,17,23,0.78)');
    const low = p.hp <= p.maxhp * 0.3;
    bar(ctx, pad, pad, bw, 16, p.hp / p.maxhp, low ? '#ff5555' : '#4caf50');
    text(ctx, `HP ${p.hp}/${p.maxhp}`, pad + bw / 2, pad + 8.5, { size: 12, color: '#fff' });
    bar(ctx, pad, pad + 20, bw, 6, p.xp / g.xpNeeded(), '#ebcb8b');
    const keys = p.keys ? `  🔑${p.keys}` : '';
    text(ctx, `F${g.floor}/${MAX_FLOOR} ${g.theme().name} · Lv ${p.lvl} · ⚔${g.atk()} 🛡${g.def()} · $${p.gold}${keys}`, pad, pad + 41, { size: 13, color: '#e6edf3', align: 'left', weight: '600' });

    // minimap
    const s = clamp(Math.floor(Math.min((w * 0.26) / W, (h * 0.26) / H)), 2, 4);
    const mw = W * s, mh = H * s, mx = w - mw - pad, my = pad;
    fillRound(ctx, mx - 4, my - 4, mw + 8, mh + 8, 6, 'rgba(13,17,23,0.78)');
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = idx(x, y);
        if (!g.explored[i]) continue;
        const t = g.tiles[i];
        ctx.fillStyle = t === T.WALL ? '#3b4252' : t === T.LAVA ? '#b3361a' : t === T.LOCKED ? '#a8842c' : g.seen.has(i) ? '#6b6252' : '#3f3a31';
        ctx.fillRect(mx + x * s, my + y * s, s, s);
      }
    }
    if (g.stairs && g.explored[idx(g.stairs.x, g.stairs.y)]) {
      ctx.fillStyle = '#ffd54f';
      ctx.fillRect(mx + g.stairs.x * s - 1, my + g.stairs.y * s - 1, s + 2, s + 2);
    }
    if (g.merchant && g.explored[idx(g.merchant.x, g.merchant.y)]) {
      ctx.fillStyle = '#c792ea';
      ctx.fillRect(mx + g.merchant.x * s - 1, my + g.merchant.y * s - 1, s + 2, s + 2);
    }
    for (const m of g.monsters) {
      if (!g.seen.has(idx(m.x, m.y))) continue;
      ctx.fillStyle = '#ff5555';
      ctx.fillRect(mx + m.x * s, my + m.y * s, s, s);
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(mx + p.x * s - 1, my + p.y * s - 1, s + 2, s + 2);

    // message log
    const lines = g.log.slice(-4);
    const lh = 18;
    const ly = h - pad - lines.length * lh;
    const grad = ctx.createLinearGradient(0, ly - 16, 0, h);
    grad.addColorStop(0, 'rgba(7,9,12,0)');
    grad.addColorStop(1, 'rgba(7,9,12,0.85)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, ly - 16, Math.min(w, 640), h - ly + 16);
    lines.forEach((l, i) => {
      const age = lines.length - 1 - i;
      ctx.globalAlpha = 1 - age * 0.2;
      text(ctx, l.text, pad, ly + i * lh + lh / 2, { size: 14, color: l.color, align: 'left', weight: '500' });
    });
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- input
  pointerDown(p) {
    if (this.busy) return;
    if (this.auto) {
      this.auto = null;
      this.gesture.start = null;
      return;
    }
    this.gesture.down(p);
  }

  pointerMove(p) {
    this.gesture.move(p);
  }

  pointerUp(p) {
    const r = this.gesture.up(p);
    if (!r || this.busy || p.cancel) return;
    if (r.type === 'swipe') {
      this.step(r.dir);
      return;
    }
    const wpt = this.cam.toWorld(r.x - this.fx.sx, r.y - this.fx.sy, this.host.w, this.host.h);
    this.tapTile(Math.floor(wpt.x / this.ts), Math.floor(wpt.y / this.ts), r.held);
  }

  keyDown(e) {
    if (this.panel && !this.panel.closed) {
      if (e.key === 'i' || e.key === 'b') {
        this.closePanel();
        return true;
      }
      return false;
    }
    if (!this.g || this.g.over) return false;
    const d = keyDir(e.key);
    if (d) {
      this.step(d);
      return true;
    }
    switch (e.key) {
      case ' ':
      case '.':
        this.act(() => this.g.wait());
        return true;
      case 'p':
      case 'e':
        this.quickPotion();
        return true;
      case 'f':
      case 'q':
        this.act(() => this.g.useAbility());
        return true;
      case 'i':
      case 'b':
        this.showBag();
        return true;
      case 'x':
      case 'Enter':
        this.startExplore();
        return true;
      case 'l':
        this.showLog();
        return true;
      default:
        return false;
    }
  }

  // ---------------------------------------------------------------- controls & panels
  buildControls() {
    const c = this.host.controls;
    const dpad = el('div', { class: 'dpad' });
    for (const [dir, label] of [['up', '▲'], ['left', '◀'], ['down', '▼'], ['right', '▶']]) {
      const b = el('button', { class: `btn ${dir}`, 'aria-label': dir }, label);
      holdRepeat(b, () => this.step(dir), { delay: 280, interval: 140 });
      dpad.append(b);
    }
    this.btnExplore = tapButton(el('span', {}, '🧭 Explore'), () => this.startExplore(), 'blue');
    this.btnWait = tapButton('⏳ Wait', () => this.act(() => this.g.wait()));
    this.btnPotion = tapButton('🧪', () => this.quickPotion(), 'bad');
    this.btnAbility = tapButton('✦', () => this.act(() => this.g.useAbility()), 'warn');
    this.btnBag = tapButton('🎒 Bag', () => this.showBag());
    c.append(dpad, el('div', { class: 'group' }, this.btnExplore, this.btnWait), el('div', { class: 'group' }, this.btnPotion, this.btnAbility, this.btnBag));
  }

  refreshControls() {
    const g = this.g;
    if (!g) return;
    const pots = g.p.bag.filter((it) => it.kind === 'potion').length;
    this.btnPotion.textContent = `🧪 ${pots}`;
    this.btnPotion.disabled = pots === 0;
    const a = g.ability();
    this.btnAbility.replaceChildren(a.name, el('small', {}, g.p.cd > 0 ? `ready in ${g.p.cd}` : g.p.empowered ? 'primed' : 'ready'));
    this.btnAbility.disabled = g.p.cd > 0;
    this.btnBag.textContent = `🎒 ${g.p.bag.length}/${BAG_SIZE}`;
  }

  showPerks() {
    const g = this.g;
    const body = el('div', { class: 'choices' },
      ...g.perkChoices.map((id) => el('button', {
        class: 'choice',
        onclick: () => {
          g.choosePerk(id);
          this.host.audio.play('pickup');
          this.closePanel();
          this.refreshControls();
          if (g.perkChoices) this.showPerks();
        },
      }, el('b', {}, PERKS[id].name), PERKS[id].desc)));
    this.openPanel({ title: `Level ${g.p.lvl}! Choose a perk`, body, closable: false });
  }

  showShop() {
    const g = this.g;
    if (!g.merchant) return;
    const render = () => {
      const list = el('div', { class: 'choices' },
        el('div', { style: { textAlign: 'center', color: '#ffd54f', fontWeight: '700' } }, `Your gold: $${g.p.gold}   Bag ${g.p.bag.length}/${BAG_SIZE}`),
        ...g.merchant.stock.map((s, i) => el('button', {
          class: `choice ${s.item.affix ? 'rare' : ''}`,
          disabled: s.sold || g.p.gold < s.price || g.p.bag.length >= BAG_SIZE,
          onclick: () => {
            g.buy(i);
            this.drainEvents();
            this.refreshControls();
            render();
          },
        }, el('b', {}, `${itemName(s.item)}  ${s.sold ? '(sold)' : `$${s.price}`}`), itemDesc(s.item))));
      body.replaceChildren(list);
    };
    const body = el('div');
    render();
    this.openPanel({ title: 'Merchant', body });
  }

  showBag() {
    if (!this.g || this.g.over) return;
    const g = this.g, p = g.p;
    const body = el('div');
    const render = () => {
      const rows = [];
      const gear = (label, it) => el('div', { class: 'choice', style: { cursor: 'default' } },
        el('b', {}, `${label}: ${it ? itemName(it) : 'none'}`), it ? itemDesc(it) : '');
      rows.push(gear('Weapon', p.weapon), gear('Armor', p.armor));
      rows.push(el('div', { style: { color: '#8b949e', fontSize: '13px', margin: '2px 0 6px' } },
        `Attack ${g.atk()} · Defense ${g.def()} · Crit ${Math.round(g.critChance() * 100)}% · Dodge ${Math.round(g.dodgeChance() * 100)}% · Regen 1 HP / ${g.regenEvery()} turns · Turn ${g.turn}`));
      const perks = Object.entries(p.perks).map(([k, n]) => `${PERKS[k].name}${n > 1 ? ' ×' + n : ''}`).join(', ');
      if (perks) rows.push(el('div', { style: { color: '#ebcb8b', fontSize: '13px', marginBottom: '6px' } }, `Perks: ${perks}`));
      if (!p.bag.length) rows.push(el('div', { style: { color: '#8b949e', textAlign: 'center', padding: '8px' } }, 'Your bag is empty.'));
      p.bag.forEach((it, i) => {
        const gearItem = it.kind === 'weapon' || it.kind === 'armor';
        let cmp = '';
        if (it.kind === 'weapon') cmp = ` (${it.atk >= (p.weapon ? p.weapon.atk : 0) ? '▲' : '▼'} vs ${p.weapon ? p.weapon.atk : 0})`;
        if (it.kind === 'armor') cmp = ` (${it.def >= (p.armor ? p.armor.def : 0) ? '▲' : '▼'} vs ${p.armor ? p.armor.def : 0})`;
        rows.push(el('div', { class: `choice ${it.affix ? 'rare' : ''}`, style: { display: 'flex', alignItems: 'center', gap: '8px' } },
          el('div', { style: { flex: '1' } }, el('b', {}, itemName(it)), itemDesc(it) + cmp),
          el('button', {
            class: 'btn good',
            onclick: () => {
              const took = this.act(() => g.useItem(i), { force: true });
              if (took && !gearItem) this.closePanel();
              else if (!g.over) render();
            },
          }, gearItem ? 'Equip' : 'Use'),
          el('button', {
            class: 'btn',
            onclick: () => {
              g.dropItem(i);
              this.refreshControls();
              render();
            },
          }, 'Drop')));
      });
      rows.push(el('div', { style: { textAlign: 'center', marginTop: '8px' } },
        el('button', { class: 'btn', onclick: () => this.showLog() }, '📜 Message log')));
      body.replaceChildren(...rows);
    };
    render();
    this.openPanel({ title: 'Bag', body });
  }

  showLog() {
    const g = this.g;
    const list = el('div', { style: { maxHeight: '60vh', overflowY: 'auto', fontSize: '14px', lineHeight: '1.5' } },
      ...g.log.slice().reverse().map((l) => el('div', { style: { color: l.color } }, l.text)));
    this.openPanel({ title: 'Message log', body: list });
  }
}
