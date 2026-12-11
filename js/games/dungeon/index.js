// Dungeon: rendering, touch/keyboard controls and panels on top of logic.js.
import { Dungeon, itemName, itemDesc, BAG_SIZE, idx } from './logic.js';
import { W, H, T, THEMES, themeFor, CLASSES, PERKS, MAX_FLOOR, FOV_RADIUS } from './data.js';
import { baked, blit, drawSprite, heroCanvas, itemSprite, itemPalette, spriteColors } from './sprites.js';

const TRAP_SPRITES = { spike: 'spike', alarm: 'alarm', teleport: 'tele' };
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

/** A crisp, scaled-up copy of a baked 16×16 sprite for use in panels. */
function spriteIcon(canvas, size = 40) {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  c.getContext('2d').drawImage(canvas, 0, 0);
  c.className = 'sprite-icon';
  c.style.width = c.style.height = `${size}px`;
  return c;
}

function itemIcon(it, size = 40) {
  const pal = itemPalette(it);
  return spriteIcon(baked(itemSprite(it), { pal, cacheKey: pal ? `${it.kind}|${it.base || ''}` : '' }), size);
}

class DungeonView {
  constructor(host) {
    this.host = host;
    this.fx = new Fx();
    this.cam = new Camera();
    this.gesture = new Gesture();
    this.g = null;
    this.vis = new Map();
    this.pv = { x: 0, y: 0, bx: 0, by: 0, flash: 0, face: 1 };
    this.info = null;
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
    // sprites are 16px: keep tiles at whole multiples so pixels stay crisp
    this.ts = 16 * clamp(Math.round(Math.min(w / 22, h / 13) / 16), 2, 4);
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
        class: 'choice row',
        style: { borderLeft: `6px solid ${c.color}` },
        onclick: () => {
          this.host.store.remove(SAVE_KEY);
          this.closePanel();
          this.begin(Dungeon.newRun(id));
        },
      }, spriteIcon(heroCanvas(id, { weapon: c.weapon, armor: id === 'warrior' ? 'Leather Armor' : null }), 56),
      el('div', {}, el('b', { style: { color: c.color } }, `New ${c.name}`), c.desc,
        el('div', { style: { color: '#8b949e', fontSize: '13px', marginTop: '4px' } }, `HP ${c.hp} · crit ${Math.round(c.crit * 100)}% · dodge ${Math.round(c.dodge * 100)}%`))));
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
    for (const m of g.monsters) this.vis.set(m.uid, { x: m.x, y: m.y, bx: 0, by: 0, flash: 0, face: m.x > g.p.x ? -1 : 1 });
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
    let info;
    if (m) {
      info = {
        title: m.boss ? m.name : m.name[0].toUpperCase() + m.name.slice(1),
        text: `HP ${Math.max(0, m.hp)}/${m.maxhp} · hits ${m.lo}-${m.hi}${m.awake ? '' : ' · asleep'}`,
        canvas: baked(`m_${m.type}`),
        color: m.boss ? '#ff5555' : '#e6edf3',
      };
    } else if (g.isMerchant(tx, ty)) {
      info = { title: 'Merchant', text: 'Bump into them to trade.', canvas: baked('merchant') };
    } else if (o) {
      const pal = itemPalette(o.item);
      info = { title: itemName(o.item), text: itemDesc(o.item), canvas: baked(itemSprite(o.item), { pal, cacheKey: pal ? `${o.item.kind}|${o.item.base || ''}` : '' }), color: o.item.affix ? '#4dd0e1' : '#e6edf3' };
    } else if (g.stairs && tx === g.stairs.x && ty === g.stairs.y) {
      info = { title: 'Stairs down', text: `Leads to floor ${g.floor + 1}.` };
    } else {
      const tr = g.trapAt(tx, ty);
      const t = g.tile(tx, ty);
      const msg = tr && tr.known ? `A ${tr.type} trap.` : t === T.LAVA ? 'Lava. It burns.' : t === T.LOCKED ? 'A locked vault door. Find the key.' : t === T.DOOR ? 'A door.' : t === T.WALL ? 'Solid rock.' : 'Floor.';
      info = { title: msg, text: '' };
      if (tr && tr.known) info.canvas = baked(TRAP_SPRITES[tr.type]);
    }
    this.info = { ...info, t: 0, life: 2.6 };
  }

  // ---------------------------------------------------------------- events → animation
  drainEvents() {
    const g = this.g, ts = this.ts, A = this.host.audio;
    for (const e of g.drainEvents()) {
      const at = (x, y) => this.world(x, y);
      switch (e.t) {
        case 'attack': {
          const dx = e.x - g.p.x, dy = e.y - g.p.y;
          if (dx) this.pv.face = Math.sign(dx);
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
          const key = `m_${e.type}`;
          for (const col of spriteColors(key)) this.fx.burst(c.x, c.y, { n: e.boss ? 24 : 7, color: col, speed: ts * 4, life: 0.7, size: Math.max(3, ts / 12) });
          const v = this.vis.get(e.uid);
          this.ghosts.push({ x: e.x, y: e.y, key, size: ts * (e.type === 'dragon' ? 1.6 : e.boss ? 1.3 : 1), flip: v ? v.face < 0 : false, t: 0.4 });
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
            if (g.p.x !== m.x) v.face = Math.sign(g.p.x - m.x);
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
          this.shots.push({ ...e, t: 0, dur: e.kind === 'arrow' ? 0.14 : 0.2 });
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
        v = { x: m.x, y: m.y, bx: 0, by: 0, flash: 0, face: 1 };
        this.vis.set(m.uid, v);
      }
      if (Math.abs(m.x - v.x) > 0.05) v.face = m.x > v.x ? 1 : -1;
      v.x += (m.x - v.x) * k;
      v.y += (m.y - v.y) * k;
      v.bx -= v.bx * kb;
      v.by -= v.by * kb;
      v.flash = Math.max(0, v.flash - dt);
    }
    const pv = this.pv;
    if (Math.abs(g.p.x - pv.x) > 0.05) pv.face = g.p.x > pv.x ? 1 : -1;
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
    if (this.info) {
      this.info.life -= dt;
      this.info.t = Math.min(this.info.life, this.info.t + dt);
      if (this.info.life <= 0) this.info = null;
    }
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
    this.theme = th;

    ctx.save();
    // whole-pixel camera so tiles line up without seams
    ctx.translate(Math.round(w / 2 - this.cam.x + this.fx.sx), Math.round(h / 2 - this.cam.y + this.fx.sy));
    ctx.imageSmoothingEnabled = false;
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

    // stairs, traps, items, merchant (on explored tiles)
    const frame = Math.floor(this.time * 2) % 2;
    if (g.stairs && g.explored[idx(g.stairs.x, g.stairs.y)]) this.tileSprite(ctx, 'stairs', g.stairs.x, g.stairs.y, th.floorPal);
    for (const t of g.traps) {
      if (t.known && g.explored[idx(t.x, t.y)]) drawSprite(ctx, TRAP_SPRITES[t.type] || 'tele', t.x * ts + ts / 2, t.y * ts + ts / 2, ts);
    }
    for (const o of g.items) if (g.explored[idx(o.x, o.y)]) this.drawItem(ctx, o.item, o.x * ts + ts / 2, o.y * ts + ts / 2, ts);
    if (g.merchant && g.explored[idx(g.merchant.x, g.merchant.y)]) {
      this.shadow(ctx, g.merchant.x * ts + ts / 2, g.merchant.y * ts + ts * 0.9, ts * 0.3);
      drawSprite(ctx, 'merchant', g.merchant.x * ts + ts / 2, g.merchant.y * ts + ts / 2, ts, { frame });
    }

    // fog over remembered tiles; visible tiles fade with distance from the hero
    const px = this.pv.x, py = this.pv.y;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = idx(x, y);
        if (!g.explored[i]) continue;
        let a;
        if (!g.seen.has(i)) a = 0.62;
        else {
          const d = Math.hypot(x - px, y - py);
          a = clamp((d - 2.5) / (FOV_RADIUS + 1), 0, 1) * 0.42;
        }
        if (a > 0.01) {
          ctx.fillStyle = `rgba(4,5,9,${a})`;
          ctx.fillRect(x * ts, y * ts, ts, ts);
        }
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

    // dying monsters: white silhouette that swells and fades
    for (const gh of this.ghosts) {
      const k = gh.t / 0.4;
      blit(ctx, baked(gh.key, { silhouette: '#ffffff' }), gh.x * ts + ts / 2, gh.y * ts + ts / 2 - (1 - k) * ts * 0.2, gh.size * (1 + (1 - k) * 0.3), { flip: gh.flip, alpha: k * 0.8 });
    }

    for (const m of g.monsters) {
      if (!g.seen.has(idx(m.x, m.y))) continue;
      const v = this.vis.get(m.uid) || { x: m.x, y: m.y, bx: 0, by: 0, flash: 0, face: 1 };
      this.drawMonster(ctx, m, (v.x + v.bx) * ts + ts / 2, (v.y + v.by) * ts + ts / 2, v);
    }
    this.drawPlayer(ctx, g, (this.pv.x + this.pv.bx) * ts + ts / 2, (this.pv.y + this.pv.by) * ts + ts / 2);

    for (const s of this.shots) {
      const t = Math.min(1, s.t / s.dur);
      const a = this.world(s.x0, s.y0), b = this.world(s.x1, s.y1);
      const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      if (s.big) {
        for (let k = 0; k < 3; k++) this.fx.burst(x, y, { n: 2, color: k ? '#ffd54f' : '#ff5555', speed: ts * 1.5, life: 0.35, size: 6 });
        circle(ctx, x, y, ts * 0.35, '#ffb74d');
      } else if (s.kind === 'arrow') {
        drawSprite(ctx, 'arrow', x, y, ts * 0.9, { rot: Math.atan2(b.y - a.y, b.x - a.x) });
      } else {
        // magic orb with a short glowing trail
        this.fx.burst(x, y, { n: 1, color: s.color, speed: ts * 0.6, life: 0.25, size: 4 });
        circle(ctx, x, y, ts * 0.16, s.color);
        circle(ctx, x, y, ts * 0.08, '#fff6d0');
      }
    }

    this.fx.draw(ctx);
    ctx.restore();

    this.drawHud(ctx, g, w, h);
    if (this.info) this.drawInfo(ctx, w);
  }

  tileSprite(ctx, key, x, y, base, opts = {}) {
    const ts = this.ts;
    blit(ctx, baked(key, { base, cacheKey: `${this.theme.name}|${base === this.theme.wallPal ? 'w' : 'f'}`, frame: opts.frame || 0 }), x * ts + ts / 2, y * ts + ts / 2, ts, opts);
  }

  drawTile(ctx, g, th, x, y, t) {
    if (t === T.WALL) {
      const below = g.tile(x, y + 1);
      this.tileSprite(ctx, below === T.WALL || below === undefined ? 'wall' : 'wallface', x, y, th.wallPal);
      return;
    }
    const hsh = ((x * 73856093) ^ (y * 19349663)) >>> 0;
    const v = hsh % 20;
    this.tileSprite(ctx, v < 13 ? 'floor' : v < 19 ? 'floor2' : 'floor3', x, y, th.floorPal);
    if (t === T.LAVA) {
      this.tileSprite(ctx, 'lava', x, y, th.floorPal, { frame: Math.floor(this.time * 1.6 + (x + y) * 0.37) % 2 });
    } else if (t === T.DOOR || t === T.LOCKED) {
      this.tileSprite(ctx, t === T.LOCKED ? 'locked' : 'door', x, y, th.floorPal);
    } else if (t === T.OPEN) {
      const horiz = g.tile(x - 1, y) === T.WALL && g.tile(x + 1, y) === T.WALL;
      this.tileSprite(ctx, 'open', x, y, th.floorPal, { rot: horiz ? 0 : Math.PI / 2 });
    }
  }

  shadow(ctx, cx, cy, r) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, r, r * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  drawItem(ctx, it, cx, cy, ts) {
    const bob = Math.sin(this.time * 3 + cx * 0.1) * ts * 0.04;
    this.shadow(ctx, cx, cy + ts * 0.3, ts * 0.22);
    if (it.affix) {
      // magic items shimmer
      ctx.globalAlpha = 0.25 + 0.15 * Math.sin(this.time * 4 + cx);
      circle(ctx, cx, cy + bob, ts * 0.4, '#4dd0e1');
      ctx.globalAlpha = 1;
    }
    const pal = itemPalette(it);
    drawSprite(ctx, itemSprite(it), cx, cy + bob - ts * 0.04, ts * 0.8, { pal, cacheKey: pal ? `${it.kind}|${it.base || ''}` : '' });
  }

  drawMonster(ctx, m, cx, cy, v) {
    const ts = this.ts;
    const scale = m.type === 'dragon' ? 1.6 : m.boss ? 1.3 : 1;
    const size = ts * scale;
    const key = `m_${m.type}`;
    const frame = m.awake ? Math.floor(this.time * 2.5 + m.uid * 0.37) % 2 : 0;
    const y = cy - (size - ts) / 2;
    this.shadow(ctx, cx, cy + ts * 0.38, ts * 0.3 * scale);
    blit(ctx, baked(key, { frame }), cx, y, size, { flip: v.face < 0 });
    if (v.flash > 0) blit(ctx, baked(key, { frame, silhouette: '#ffffff' }), cx, y, size, { flip: v.face < 0, alpha: Math.min(1, v.flash * 6) });
    if (!m.awake) {
      const z = (this.time * 0.8 + m.uid * 0.3) % 1;
      ctx.globalAlpha = 1 - z;
      text(ctx, 'z', cx + ts * 0.3, cy - ts * 0.45 - z * ts * 0.4, { size: ts * 0.3, color: '#c9d1d9' });
      ctx.globalAlpha = 1;
    }
    if (m.charge || m.breath) {
      text(ctx, '!', cx, y - size * 0.5 - ts * 0.08, { size: ts * 0.5, color: '#ff5555', weight: '900' });
    }
    if (m.hp < m.maxhp) bar(ctx, cx - ts * 0.4, y - size * 0.5 - ts * 0.02, ts * 0.8, Math.max(3, ts * 0.08), m.hp / m.maxhp, m.boss ? '#ff5555' : '#e06c75');
  }

  heroArt(g, silhouette = null, frame = 0) {
    const p = g.p;
    return heroCanvas(g.cls, {
      armor: p.armor ? p.armor.base : null,
      weapon: p.weapon ? p.weapon.base : null,
      bow: !!p.ranged,
      frame,
      silhouette,
    });
  }

  drawPlayer(ctx, g, cx, cy) {
    const ts = this.ts;
    this.shadow(ctx, cx, cy + ts * 0.38, ts * 0.3);
    if (g.p.empowered) {
      ctx.globalAlpha = 0.35 + 0.2 * Math.sin(this.time * 8);
      circle(ctx, cx, cy, ts * 0.55, '#81c784');
      ctx.globalAlpha = 1;
    }
    const frame = Math.floor(this.time * 2) % 2;
    const flip = this.pv.face < 0;
    blit(ctx, this.heroArt(g, null, frame), cx, cy, ts, { flip });
    if (this.pv.flash > 0) blit(ctx, this.heroArt(g, '#ff3333', frame), cx, cy, ts, { flip, alpha: Math.min(1, this.pv.flash * 4) });
  }

  /** Long-press info card at the top of the screen. */
  drawInfo(ctx, w) {
    const inf = this.info;
    const a = Math.min(1, inf.t * 4);
    const bw = Math.min(460, w - 24), bh = 74, x = (w - bw) / 2, y = 84;
    ctx.globalAlpha = a;
    fillRound(ctx, x, y, bw, bh, 12, 'rgba(13,17,23,0.92)');
    ctx.strokeStyle = inf.color || '#30363d';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, bw - 2, bh - 2);
    if (inf.canvas) blit(ctx, inf.canvas, x + 40, y + bh / 2, 56, { flip: false });
    const tx = inf.canvas ? x + 78 : x + 14;
    text(ctx, inf.title, tx, y + 22, { size: 16, color: inf.color || '#e6edf3', align: 'left' });
    text(ctx, inf.text, tx, y + 48, { size: 13, color: '#c9d1d9', align: 'left', weight: '500' });
    ctx.globalAlpha = 1;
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
          class: `choice row ${s.item.affix ? 'rare' : ''}`,
          disabled: s.sold || g.p.gold < s.price || g.p.bag.length >= BAG_SIZE,
          onclick: () => {
            g.buy(i);
            this.drainEvents();
            this.refreshControls();
            render();
          },
        }, itemIcon(s.item), el('div', {}, el('b', {}, `${itemName(s.item)}  ${s.sold ? '(sold)' : `$${s.price}`}`), itemDesc(s.item)))));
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
      const gear = (label, it) => el('div', { class: 'choice row', style: { cursor: 'default' } },
        it ? itemIcon(it, 36) : el('div', { style: { width: '36px' } }),
        el('div', {}, el('b', {}, `${label}: ${it ? itemName(it) : 'none'}`), it ? itemDesc(it) : ''));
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
        rows.push(el('div', { class: `choice row ${it.affix ? 'rare' : ''}` },
          itemIcon(it, 36),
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
