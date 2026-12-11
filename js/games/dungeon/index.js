// Dungeon: rendering, touch/keyboard controls and panels on top of logic.js.
import { Dungeon, itemName, itemDesc, itemStats, idx, isGear, rarityOf, fmtStat } from './logic.js';
import {
  W, H, T, THEMES, themeFor, CLASSES, PERKS, MAX_FLOOR, FOV_RADIUS, SPELLS, SLOTS, SLOT_OF,
  UNIQUES, UNLOCKS, UPGRADES, KITS, SAVE_VERSION, MONSTERS, BOSSES,
} from './data.js';
import { baked, blit, drawSprite, heroCanvas, itemSprite, itemPalette, itemPalKey, spriteColors } from './sprites.js';
import { Fx, fillRound, circle, text, bar, clamp, smooth } from '../../core/draw.js';
import { Camera } from '../../core/canvas.js';
import { keyDir, DIRS, Gesture, holdRepeat } from '../../core/input.js';
import { el, tapButton, panel } from '../../core/ui.js';

const SAVE_KEY = 'dungeon.save';
const META_KEY = 'dungeon.meta';
const STEP_DELAY = 0.085;
const TRAP_SPRITES = { spike: 'spike', alarm: 'alarm', teleport: 'tele' };
const SLOT_LABEL = { weapon: 'Weapon', armor: 'Armor', ranged: 'Bow', ring: 'Ring', amulet: 'Amulet' };
const KIND_LABEL = {
  weapon: 'Weapon', armor: 'Armor', bow: 'Bow', ring: 'Ring', amulet: 'Amulet', wand: 'Wand', spellbook: 'Spellbook',
  potion: 'Potion', mana: 'Potion', elixir: 'Potion', fireball: 'Scroll', teleport: 'Scroll', mapping: 'Scroll',
};
const BOOK_TINTS = { firebolt: 'firebolt', frost: 'frost', lightning: 'lightning', heal: 'heal', blink: 'blink', nova: 'nova' };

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

function itemCanvas(it) {
  const pal = itemPalette(it);
  return baked(itemSprite(it), { pal, cacheKey: pal ? itemPalKey(it) : '' });
}

function itemIcon(it, size = 40) {
  return spriteIcon(itemCanvas(it), size);
}

function spellIcon(id, size = 40) {
  return itemIcon({ kind: 'spellbook', spell: BOOK_TINTS[id] }, size);
}

function defaultMeta() {
  return { souls: 0, unlocked: {}, upgrades: {}, kit: null, stats: { runs: 0, wins: 0, bestFloor: 0, souls: 0 } };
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
    this.beams = [];
    this.ghosts = [];
    this.auto = null;
    this.autoT = 0;
    this.aim = null;
    this.time = 0;
    this.ts = 40;
    this.panel = null;
    this.marker = null;
    this.ended = false;
    this.buildControls();
  }

  // ---------------------------------------------------------------- lifecycle
  start() {
    this.closePanel();
    this.g = null;
    this.auto = null;
    this.aim = null;
    this.fx.clear();
    this.refreshControls();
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

  // ---------------------------------------------------------------- meta progress
  meta() {
    const m = this.host.store.get(META_KEY, null) || {};
    const d = defaultMeta();
    return { ...d, ...m, unlocked: { ...m.unlocked }, upgrades: { ...m.upgrades }, stats: { ...d.stats, ...m.stats } };
  }

  setMeta(m) {
    this.host.store.set(META_KEY, m);
  }

  /** Add a finished run's souls to the meta save. Returns the souls earned. */
  recordRun(g) {
    const m = this.meta();
    const earned = g.souls();
    m.souls += earned;
    m.stats.runs++;
    m.stats.souls += earned;
    if (g.won) m.stats.wins++;
    m.stats.bestFloor = Math.max(m.stats.bestFloor, g.floor);
    this.setMeta(m);
    return earned;
  }

  // ---------------------------------------------------------------- start panel
  showStartPanel() {
    const m = this.meta();
    const saved = this.host.store.get(SAVE_KEY, null);
    const body = el('div', { class: 'choices' });
    body.append(el('div', { class: 'souls-bar' },
      el('div', {}, el('b', {}, `💀 ${m.souls} souls`), el('span', {}, m.stats.runs ? `${m.stats.runs} runs · ${m.stats.wins} wins · best floor ${m.stats.bestFloor}` : 'Every run earns souls, even when you die.')),
      el('button', { class: 'btn warn', onclick: () => this.showUpgrades() }, '⬆ Upgrades')));

    if (saved && !saved.over) {
      if (saved.version === SAVE_VERSION && CLASSES[saved.cls]) {
        const c = CLASSES[saved.cls];
        body.append(el('button', {
          class: 'choice legendary',
          onclick: () => {
            this.closePanel();
            this.begin(Dungeon.load(saved));
          },
        }, el('b', {}, '▶ Continue run'), `${c.name}, level ${saved.p.lvl}, floor ${saved.floor} of ${MAX_FLOOR}`));
      } else {
        this.host.store.remove(SAVE_KEY);
        body.append(el('div', { class: 'note' }, 'Your saved run was made with an older version of the Dungeon and can’t be continued. Start a new one!'));
      }
    }

    const kits = KITS.filter((k) => m.unlocked[k]);
    if (kits.length) {
      const row = el('div', { class: 'kits' }, el('span', {}, 'Starting kit:'));
      for (const k of [null, ...kits]) {
        row.append(el('button', {
          class: `btn ${m.kit === k ? 'sel' : ''}`,
          onclick: () => {
            const mm = this.meta();
            mm.kit = k;
            this.setMeta(mm);
            this.showStartPanel();
          },
        }, k ? UNLOCKS[k].name.replace(' kit', '') : 'None'));
      }
      body.append(row);
    }

    for (const [id, c] of Object.entries(CLASSES)) {
      const locked = c.locked && !m.unlocked[id];
      const hero = heroCanvas(id, { weapon: c.weapon, armor: c.armor || null, bow: !!c.bow });
      body.append(el('button', {
        class: `choice row ${locked ? 'locked' : ''}`,
        style: { borderLeft: `6px solid ${c.color}` },
        onclick: () => {
          if (locked) {
            this.showUpgrades();
            return;
          }
          this.host.store.remove(SAVE_KEY);
          this.closePanel();
          const mm = this.meta();
          const kit = mm.kit && mm.unlocked[mm.kit] ? mm.kit : null;
          this.begin(Dungeon.newRun(id, undefined, { kit, upgrades: mm.upgrades }));
        },
      }, spriteIcon(hero, 56),
      el('div', {}, el('b', { style: { color: c.color } }, locked ? `🔒 ${c.name}` : `New ${c.name}`),
        locked ? `Unlock for ${UNLOCKS[id].cost} souls. ${c.desc}` : c.desc,
        el('div', { class: 'sub' }, `HP ${c.hp} · mana ${c.mp} · crit ${Math.round(c.crit * 100)}% · dodge ${Math.round(c.dodge * 100)}%`))));
    }
    this.openPanel({ title: 'Choose your hero', body, closable: false });
  }

  showUpgrades() {
    const render = () => {
      const m = this.meta();
      const rows = [el('div', { class: 'souls-bar' }, el('div', {}, el('b', {}, `💀 ${m.souls} souls`), el('span', {}, 'Unlocks and upgrades are permanent.')))];
      rows.push(el('h3', {}, 'Unlocks'));
      for (const [id, u] of Object.entries(UNLOCKS)) {
        const have = !!m.unlocked[id];
        const icon = id === 'ranger' ? spriteIcon(heroCanvas('ranger', { weapon: 'Dagger', bow: true }), 40)
          : itemIcon(id === 'archer' ? { kind: 'bow', base: 'Shortbow' } : id === 'scholar' ? { kind: 'spellbook', spell: 'lightning' } : { kind: 'mapping' }, 40);
        rows.push(el('div', { class: 'choice row' }, icon,
          el('div', {}, el('b', {}, u.name), u.desc),
          have ? el('span', { class: 'owned' }, '✓') : el('button', {
            class: 'btn good',
            disabled: m.souls < u.cost,
            onclick: () => {
              const mm = this.meta();
              if (mm.souls < u.cost) return;
              mm.souls -= u.cost;
              mm.unlocked[id] = true;
              if (u.kit && !mm.kit) mm.kit = id;
              this.setMeta(mm);
              this.host.audio.play('level');
              render();
            },
          }, `💀 ${u.cost}`)));
      }
      rows.push(el('h3', {}, 'Upgrades'));
      for (const [id, u] of Object.entries(UPGRADES)) {
        const lvl = m.upgrades[id] || 0;
        const max = u.cost.length;
        const pips = el('span', { class: 'pips' }, '●'.repeat(lvl) + '○'.repeat(max - lvl));
        rows.push(el('div', { class: 'choice row' },
          el('div', {}, el('b', {}, u.name, ' ', pips), u.desc + (max > 1 ? ' per level' : '')),
          lvl >= max ? el('span', { class: 'owned' }, 'MAX') : el('button', {
            class: 'btn good',
            disabled: m.souls < u.cost[lvl],
            onclick: () => {
              const mm = this.meta();
              const l = mm.upgrades[id] || 0;
              if (l >= max || mm.souls < u.cost[l]) return;
              mm.souls -= u.cost[l];
              mm.upgrades[id] = l + 1;
              this.setMeta(mm);
              this.host.audio.play('pickup');
              render();
            },
          }, `💀 ${u.cost[lvl]}`)));
      }
      body.replaceChildren(...rows);
    };
    const body = el('div', { class: 'choices' });
    render();
    this.openPanel({ title: 'Upgrades', body, closable: false, buttons: [{ label: '◀ Back', onClick: () => setTimeout(() => this.showStartPanel(), 0) }] });
  }

  begin(g) {
    this.g = g;
    this.ended = false;
    this.fx.clear();
    this.shots = [];
    this.beams = [];
    this.ghosts = [];
    this.auto = null;
    this.aim = null;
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
    this.panelClosable = opts.closable !== false;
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
      this.aim = null;
      this.host.store.remove(SAVE_KEY);
      if (!this.ended) {
        this.ended = true;
        const earned = this.recordRun(g);
        setTimeout(() => this.showSummary(g, earned), g.won ? 1100 : 800);
      }
    } else {
      if (g.turn % 10 === 0) this.save();
      if (g.perkChoices && !(this.panel && !this.panel.closed)) {
        this.auto = null;
        this.aim = null;
        this.showPerks();
      }
      if (this.aim) this.refreshAim();
    }
    this.refreshControls();
  }

  step(dir) {
    this.aim = null;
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
    this.aim = null;
    this.act(() => this.g.useItem(i));
  }

  startExplore() {
    if (this.busy) return;
    this.aim = null;
    const g = this.g;
    const near = g.visibleMonsters().filter((m) => m.awake && Math.abs(m.x - g.p.x) + Math.abs(m.y - g.p.y) <= 6);
    if (near.length) {
      this.host.toast('Enemies nearby!');
      this.refreshControls();
      return;
    }
    if (g.explorePath()) {
      this.auto = { kind: 'explore', seen: this.visibleIds() };
      this.autoT = 0;
    } else if (g.stairs && g.explored[idx(g.stairs.x, g.stairs.y)]) {
      this.host.toast('Floor explored: walking to the stairs');
      this.auto = { kind: 'stairs', seen: this.visibleIds() };
      this.autoT = 0;
    } else {
      this.host.toast(g.floor === MAX_FLOOR ? 'Nothing left to explore. Find the dragon!' : 'Nothing more to explore here.');
    }
    this.refreshControls();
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
    if (this.aim) {
      this.aimTap(tx, ty);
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
    // with a bow, tapping an enemy in range aims at it
    const m = g.isVisible(tx, ty) && g.monsterAt(tx, ty);
    if (m && g.canShoot(m)) {
      this.startShoot(m.uid);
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
      const status = [m.awake ? '' : 'asleep', m.frozen ? 'frozen' : '', m.burn ? 'burning' : ''].filter(Boolean).join(', ');
      info = {
        title: m.boss ? m.name : m.name[0].toUpperCase() + m.name.slice(1),
        text: `HP ${Math.max(0, m.hp)}/${m.maxhp} · hits ${m.lo}-${m.hi}${status ? ' · ' + status : ''}`,
        canvas: baked(`m_${m.type}`),
        color: m.boss ? '#ff5555' : '#e6edf3',
      };
    } else if (g.isMerchant(tx, ty)) {
      info = { title: 'Merchant', text: 'Bump into them to trade.', canvas: baked('merchant') };
    } else if (o) {
      const r = rarityOf(o.item);
      info = { title: itemName(o.item), text: itemDesc(o.item), canvas: itemCanvas(o.item), color: isGear(o.item) ? r.color : '#e6edf3' };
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

  // ---------------------------------------------------------------- aiming (bows, spells, wands)
  startShoot(uid = null) {
    if (this.busy) return;
    const g = this.g, p = g.p;
    if (!p.ranged) {
      this.host.toast('You have no bow. Find one or buy one!');
      return;
    }
    if (!p.arrows) {
      this.host.toast('Out of arrows!');
      return;
    }
    const targets = g.shootTargets();
    if (!targets.length) {
      this.host.toast('No enemy in range');
      return;
    }
    this.auto = null;
    this.aim = { mode: 'shoot', targets: targets.map((m) => m.uid), sel: uid && targets.some((m) => m.uid === uid) ? uid : targets[0].uid };
    this.refreshControls();
  }

  /** Pick a spell (or a wand from the bag) to cast. */
  selectSpell(id, wand = null) {
    if (this.busy) return;
    const g = this.g, sp = SPELLS[id];
    if (wand === null && g.p.mp < g.spellCost(id)) {
      this.host.toast(`Not enough mana for ${sp.name}`);
      return;
    }
    this.auto = null;
    if (sp.aim === 'self') {
      this.aim = null;
      this.act(() => g.cast(id, null, { wand }));
      return;
    }
    if (sp.aim === 'tile') {
      this.aim = { mode: 'tile', spell: id, wand, tile: null };
      this.refreshAim();
      this.refreshControls();
      return;
    }
    const targets = g.spellTargets(id);
    if (!targets.length) {
      this.host.toast('No enemy in range');
      return;
    }
    this.aim = { mode: 'spell', spell: id, wand, targets: targets.map((m) => m.uid), sel: targets[0].uid };
    this.refreshControls();
  }

  /** Re-check targets after something changed (a shot, monsters moving). */
  refreshAim() {
    const g = this.g, a = this.aim;
    if (!a) return;
    if (a.mode === 'tile') {
      a.tiles = [];
      const R = SPELLS.blink.range;
      for (let y = g.p.y - R; y <= g.p.y + R; y++) for (let x = g.p.x - R; x <= g.p.x + R; x++) if (g.canBlinkTo(x, y)) a.tiles.push([x, y]);
      if (a.tile && !g.canBlinkTo(a.tile.x, a.tile.y)) a.tile = null;
      return;
    }
    const list = a.mode === 'shoot' ? g.shootTargets() : g.spellTargets(a.spell);
    a.targets = list.map((m) => m.uid);
    if (!a.targets.length) {
      this.aim = null;
      return;
    }
    if (!a.targets.includes(a.sel)) a.sel = a.targets[0];
  }

  aimTap(tx, ty) {
    const g = this.g, a = this.aim;
    if (a.mode === 'tile') {
      if (g.canBlinkTo(tx, ty)) {
        if (a.tile && a.tile.x === tx && a.tile.y === ty) this.fireAim();
        else {
          a.tile = { x: tx, y: ty };
          this.refreshControls();
        }
      } else this.cancelAim();
      return;
    }
    const m = g.isVisible(tx, ty) && g.monsterAt(tx, ty);
    if (m && a.targets.includes(m.uid)) {
      if (a.sel === m.uid) this.fireAim();
      else {
        a.sel = m.uid;
        this.refreshControls();
      }
      return;
    }
    this.cancelAim();
  }

  nextTarget() {
    const a = this.aim;
    if (!a || !a.targets || a.targets.length < 2) return;
    a.sel = a.targets[(a.targets.indexOf(a.sel) + 1) % a.targets.length];
    this.refreshControls();
  }

  fireAim() {
    const g = this.g, a = this.aim;
    if (!a || this.busy) return;
    if (a.mode === 'shoot') {
      this.act(() => g.shoot(a.sel));
      // keep aiming for follow-up shots
      if (this.aim && (!g.p.arrows || !g.shootTargets().length)) this.aim = null;
    } else if (a.mode === 'tile') {
      if (!a.tile) return;
      this.aim = null;
      this.act(() => g.cast(a.spell, a.tile, { wand: a.wand }));
    } else {
      this.aim = null;
      this.act(() => g.cast(a.spell, a.sel, { wand: a.wand }));
    }
    this.refreshControls();
  }

  cancelAim() {
    this.aim = null;
    this.refreshControls();
  }

  aimLabel() {
    const g = this.g, a = this.aim;
    if (a.mode === 'tile') return a.tile ? 'Blink here? Tap again or Fire' : 'Tap a glowing spot to blink';
    const m = g.monsters.find((mm) => mm.uid === a.sel);
    if (!m) return '';
    if (a.mode === 'shoot') {
      const [lo, hi] = g.shotDamage();
      return `🏹 ${m.name} · ${Math.round(g.hitChance(m) * 100)}% · ${lo}–${hi}`;
    }
    const sp = SPELLS[a.spell];
    const cost = a.wand !== null ? 'wand' : `${g.spellCost(a.spell)} mana`;
    return `${sp.name} → ${m.name} · ${cost}`;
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
        case 'mmiss': {
          const c = at(e.x, e.y);
          this.fx.text(c.x, c.y - ts * 0.3, 'miss', '#8b949e', { size: 14 });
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
        case 'block': {
          const c = at(g.p.x, g.p.y);
          this.fx.text(c.x, c.y - ts * 0.4, 'BLOCKED', '#ffd54f', { size: 16 });
          this.fx.burst(c.x, c.y, { n: 20, color: '#ffd54f', speed: ts * 3, life: 0.5 });
          A.play('click');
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
        case 'mana': {
          const c = at(g.p.x, g.p.y);
          this.fx.text(c.x, c.y - ts * 0.3, `+${e.n}`, '#64b5f6', { size: 18 });
          this.fx.burst(c.x, c.y, { n: 12, color: '#64b5f6', speed: ts * 2, life: 0.6 });
          A.play('pickup');
          break;
        }
        case 'surge':
        case 'learn': {
          const c = at(g.p.x, g.p.y);
          this.fx.burst(c.x, c.y, { n: 36, color: '#64b5f6', speed: ts * 4, life: 0.8 });
          this.fx.burst(c.x, c.y, { n: 16, color: '#c792ea', speed: ts * 3, life: 0.6 });
          A.play('level');
          break;
        }
        case 'gold': {
          const c = at(e.x, e.y);
          this.fx.text(c.x, c.y - ts * 0.5, `+${e.n}$`, '#ffd54f', { size: 15 });
          A.play('coin');
          break;
        }
        case 'pickup':
        case 'buy':
        case 'equip':
          A.play(e.quiet ? 'click' : 'pickup');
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
          this.beams = [];
          this.ghosts = [];
          this.aim = null;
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
        case 'ray':
          this.beams.push({ kind: 'ray', pts: [[e.x0, e.y0], [e.x1, e.y1]], color: e.color, t: 0.35, life: 0.35 });
          A.play('dash');
          break;
        case 'zap':
          this.beams.push({ kind: 'zap', pts: e.pts, color: '#fff27a', t: 0.4, life: 0.4 });
          for (const [x, y] of e.pts.slice(1)) {
            const c = at(x, y);
            this.fx.burst(c.x, c.y, { n: 10, color: '#fff27a', speed: ts * 3, life: 0.35 });
          }
          this.fx.shake(4, 0.15);
          A.play('explode');
          break;
        case 'nova': {
          const c = at(e.x, e.y);
          for (let k = 0; k < 40; k++) {
            const ang = (k / 40) * Math.PI * 2;
            this.fx.parts.push({ x: c.x, y: c.y, vx: Math.cos(ang) * ts * 3.2, vy: Math.sin(ang) * ts * 3.2, life: 0.45, max: 0.45, size: 6, color: k % 2 ? '#ff7043' : '#ffd54f', gravity: 0, drag: 3 });
          }
          this.fx.shake(6, 0.25);
          A.play('explode');
          break;
        }
        case 'blink': {
          const a = at(e.x0, e.y0), b = at(e.x1, e.y1);
          this.fx.burst(a.x, a.y, { n: 24, color: '#c792ea', speed: ts * 3, life: 0.5 });
          this.fx.burst(b.x, b.y, { n: 24, color: '#c792ea', speed: ts * 3, life: 0.6 });
          Object.assign(this.pv, { x: g.p.x, y: g.p.y });
          A.play('dash');
          break;
        }
        case 'freeze': {
          const c = at(e.x, e.y);
          this.fx.burst(c.x, c.y, { n: 14, color: '#bdf0ff', speed: ts * 2, life: 0.5, size: 4 });
          break;
        }
        case 'volley':
          A.play('dash');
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
          this.aim = null;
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
    const ts = this.ts;
    for (const m of g.monsters) {
      let v = this.vis.get(m.uid);
      if (!v) {
        v = { x: m.x, y: m.y, bx: 0, by: 0, flash: 0, face: 1, ember: 0 };
        this.vis.set(m.uid, v);
      }
      if (Math.abs(m.x - v.x) > 0.05) v.face = m.x > v.x ? 1 : -1;
      v.x += (m.x - v.x) * k;
      v.y += (m.y - v.y) * k;
      v.bx -= v.bx * kb;
      v.by -= v.by * kb;
      v.flash = Math.max(0, v.flash - dt);
      // burning monsters shed embers
      if (m.burn > 0 && g.seen.has(idx(m.x, m.y))) {
        v.ember = (v.ember || 0) - dt;
        if (v.ember <= 0) {
          v.ember = 0.08;
          const c = this.world(v.x, v.y);
          this.fx.parts.push({ x: c.x + (Math.random() - 0.5) * ts * 0.6, y: c.y + ts * 0.2, vx: (Math.random() - 0.5) * ts * 0.4, vy: -ts * (1 + Math.random()), life: 0.45, max: 0.45, size: 3 + Math.random() * 3, color: Math.random() < 0.5 ? '#ff7043' : '#ffd54f', gravity: 0, drag: 1 });
        }
      }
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
    for (const b of this.beams) b.t -= dt;
    this.beams = this.beams.filter((b) => b.t > 0);
    for (const gh of this.ghosts) gh.t -= dt;
    this.ghosts = this.ghosts.filter((gh) => gh.t > 0);
    if (this.info) {
      this.info.life -= dt;
      this.info.t = Math.min(this.info.life, this.info.t + dt);
      if (this.info.life <= 0) this.info = null;
    }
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
    const R = g.fovRadius();
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = idx(x, y);
        if (!g.explored[i]) continue;
        let a;
        if (!g.seen.has(i)) a = 0.62;
        else {
          const d = Math.hypot(x - px, y - py);
          a = clamp((d - 2.5) / (R + 1), 0, 1) * 0.42;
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

    if (this.aim) this.drawAimUnder(ctx, g);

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
    for (const b of this.beams) this.drawBeam(ctx, b);
    if (this.aim) this.drawAimOver(ctx, g);

    this.fx.draw(ctx);
    ctx.restore();

    this.drawHud(ctx, g, w, h);
    if (this.info) this.drawInfo(ctx, w);
  }

  drawBeam(ctx, b) {
    const ts = this.ts;
    const a = b.t / b.life;
    const pts = b.pts.map(([x, y]) => this.world(x, y));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [width, col] of [[ts * 0.32, b.color], [ts * 0.12, '#ffffff']]) {
      ctx.strokeStyle = col;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        if (b.kind === 'zap') {
          // jagged lightning between hops
          const p0 = pts[i - 1], p1 = pts[i];
          for (let k = 1; k <= 4; k++) {
            const f = k / 5;
            const j = (Math.sin(this.time * 60 + i * 7 + k * 3) * ts) / 4;
            ctx.lineTo(p0.x + (p1.x - p0.x) * f + j, p0.y + (p1.y - p0.y) * f - j);
          }
        }
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Aim helpers drawn under creatures: blink spots, frost-ray line. */
  drawAimUnder(ctx, g) {
    const ts = this.ts, a = this.aim;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 6);
    if (a.mode === 'tile') {
      ctx.fillStyle = `rgba(120,230,255,${0.22 + 0.12 * pulse})`;
      ctx.strokeStyle = `rgba(170,240,255,${0.55 + 0.35 * pulse})`;
      ctx.lineWidth = 2;
      for (const [x, y] of a.tiles || []) {
        ctx.fillRect(x * ts + 3, y * ts + 3, ts - 6, ts - 6);
        ctx.strokeRect(x * ts + 3, y * ts + 3, ts - 6, ts - 6);
      }
      return;
    }
    const m = g.monsters.find((mm) => mm.uid === a.sel);
    if (!m) return;
    const line = a.spell === 'frost' ? g.rayTiles(g.p.x, g.p.y, m.x, m.y, SPELLS.frost.range)
      : a.mode === 'shoot' && g.p.ranged && g.p.ranged.pierce ? g.rayTiles(g.p.x, g.p.y, m.x, m.y, g.bowRange()) : null;
    if (line) {
      ctx.fillStyle = a.spell === 'frost' ? 'rgba(127,216,255,0.18)' : 'rgba(255,255,255,0.1)';
      for (const [x, y] of line) ctx.fillRect(x * ts, y * ts, ts, ts);
    }
  }

  /** Reticle and target markers on top of everything. */
  drawAimOver(ctx, g) {
    const ts = this.ts, a = this.aim;
    const col = a.mode === 'shoot' ? '#ffd54f' : SPELLS[a.spell].color;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 6);
    const reticle = (cx, cy, s) => {
      const r = s / 2, L = s * 0.28;
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(2, ts / 16);
      ctx.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.moveTo(cx + sx * r, cy + sy * (r - L));
        ctx.lineTo(cx + sx * r, cy + sy * r);
        ctx.lineTo(cx + sx * (r - L), cy + sy * r);
      }
      ctx.stroke();
    };
    if (a.mode === 'tile') {
      if (a.tile) reticle(a.tile.x * ts + ts / 2, a.tile.y * ts + ts / 2, ts * (1.05 + pulse * 0.1));
      return;
    }
    for (const uid of a.targets) {
      const v = this.vis.get(uid);
      if (!v) continue;
      const c = this.world(v.x, v.y);
      if (uid === a.sel) {
        reticle(c.x, c.y, ts * (1.1 + pulse * 0.12));
        const m = g.monsters.find((mm) => mm.uid === uid);
        if (m && a.mode === 'shoot') {
          const s = `${Math.round(g.hitChance(m) * 100)}%`;
          fillRound(ctx, c.x - ts * 0.42, c.y + ts * 0.62, ts * 0.84, ts * 0.36, 6, 'rgba(13,17,23,0.85)');
          text(ctx, s, c.x, c.y + ts * 0.8, { size: Math.max(12, ts * 0.24), color: col });
        }
      } else {
        ctx.globalAlpha = 0.55;
        circle(ctx, c.x, c.y - ts * 0.62, ts * 0.07, col);
        ctx.globalAlpha = 1;
      }
    }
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
    const r = rarityOf(it);
    if (isGear(it) ? r.rank > 0 : it.kind === 'wand' || it.kind === 'spellbook') {
      // magic items glow in their rarity colour
      ctx.globalAlpha = (0.2 + 0.06 * r.rank) + 0.15 * Math.sin(this.time * 4 + cx);
      circle(ctx, cx, cy + bob, ts * (0.36 + 0.03 * r.rank), it.kind === 'spellbook' ? '#c792ea' : r.color);
      ctx.globalAlpha = 1;
      if (r.rank >= 4 && Math.random() < 0.08) this.fx.burst(cx, cy, { n: 1, color: r.color, speed: ts * 0.8, life: 0.6, size: 3 });
    }
    drawSprite(ctx, itemSprite(it), cx, cy + bob - ts * 0.04, ts * 0.8, { pal: itemPalette(it), cacheKey: itemPalette(it) ? itemPalKey(it) : '' });
  }

  drawMonster(ctx, m, cx, cy, v) {
    const ts = this.ts;
    const scale = m.type === 'dragon' ? 1.6 : m.boss ? 1.3 : 1;
    const size = ts * scale;
    const key = `m_${m.type}`;
    const frame = m.awake && !m.frozen ? Math.floor(this.time * 2.5 + m.uid * 0.37) % 2 : 0;
    const y = cy - (size - ts) / 2;
    this.shadow(ctx, cx, cy + ts * 0.38, ts * 0.3 * scale);
    blit(ctx, baked(key, { frame }), cx, y, size, { flip: v.face < 0 });
    if (m.frozen) blit(ctx, baked(key, { frame, silhouette: '#a8e8ff' }), cx, y, size, { flip: v.face < 0, alpha: 0.55 });
    if (v.flash > 0) blit(ctx, baked(key, { frame, silhouette: '#ffffff' }), cx, y, size, { flip: v.face < 0, alpha: Math.min(1, v.flash * 6) });
    if (!m.awake) {
      const z = (this.time * 0.8 + m.uid * 0.3) % 1;
      ctx.globalAlpha = 1 - z;
      text(ctx, 'z', cx + ts * 0.3, cy - ts * 0.45 - z * ts * 0.4, { size: ts * 0.3, color: '#c9d1d9' });
      ctx.globalAlpha = 1;
    }
    if (m.frozen) text(ctx, '❄', cx + ts * 0.34, cy - ts * 0.36, { size: ts * 0.26, color: '#bdf0ff' });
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
    if (g.p.empowered || g.p.surge) {
      ctx.globalAlpha = 0.35 + 0.2 * Math.sin(this.time * 8);
      circle(ctx, cx, cy, ts * 0.55, g.p.surge ? '#64b5f6' : '#81c784');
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
    text(ctx, inf.text.length > 62 ? inf.text.slice(0, 60) + '…' : inf.text, tx, y + 48, { size: 13, color: '#c9d1d9', align: 'left', weight: '500' });
    ctx.globalAlpha = 1;
  }

  drawHud(ctx, g, w, h) {
    const p = g.p;
    const pad = 10;
    const bw = Math.min(240, w * 0.42);
    fillRound(ctx, pad - 6, pad - 6, bw + 12, 80, 10, 'rgba(13,17,23,0.78)');
    const low = p.hp <= p.maxhp * 0.3;
    bar(ctx, pad, pad, bw, 16, p.hp / p.maxhp, low ? '#ff5555' : '#4caf50');
    text(ctx, `HP ${p.hp}/${p.maxhp}`, pad + bw / 2, pad + 8.5, { size: 12, color: '#fff' });
    bar(ctx, pad, pad + 19, bw, 12, p.maxmp ? p.mp / p.maxmp : 0, '#3f7fd8');
    text(ctx, `Mana ${p.mp}/${p.maxmp}${p.surge ? ' · free spell' : ''}`, pad + bw / 2, pad + 25.5, { size: 10, color: '#fff' });
    bar(ctx, pad, pad + 34, bw, 5, p.xp / g.xpNeeded(), '#ebcb8b');
    const keys = p.keys ? `  🔑${p.keys}` : '';
    const arrows = p.ranged || p.arrows ? ` · 🏹${p.arrows}` : '';
    text(ctx, `F${g.floor}/${MAX_FLOOR} ${g.theme().name} · Lv ${p.lvl} · ⚔${g.atk()} 🛡${g.def()} · $${p.gold}${arrows}${keys}`, pad, pad + 56, { size: 13, color: '#e6edf3', align: 'left', weight: '600' });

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
      if (e.key === 'i' || e.key === 'b' || e.key === 'z' || e.key === 'Escape') {
        if (this.g && !this.g.over && this.panelClosable) this.closePanel();
        return true;
      }
      return false;
    }
    if (!this.g || this.g.over) return false;
    if (this.aim) {
      if (e.key === 'Escape') {
        this.cancelAim();
        return true;
      }
      if (e.key === 'Tab') {
        this.nextTarget();
        return true;
      }
      if (e.key === 'f' || e.key === 'Enter' || e.key === ' ') {
        this.fireAim();
        return true;
      }
    }
    const d = keyDir(e.key);
    if (d) {
      this.step(d);
      return true;
    }
    if (/^[1-6]$/.test(e.key)) {
      const id = this.g.p.spells[+e.key - 1];
      if (id) this.selectSpell(id);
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
        this.startShoot();
        return true;
      case 'Tab':
        this.startShoot();
        return true;
      case 'q':
        this.act(() => this.g.useAbility());
        return true;
      case 'z':
        this.showSpells();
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
    this.btnWait = tapButton('⏳ Wait', () => {
      this.aim = null;
      this.act(() => this.g.wait());
    });
    this.btnPotion = tapButton('🧪', () => this.quickPotion(), 'bad');
    this.btnAbility = tapButton('✦', () => {
      this.aim = null;
      this.act(() => this.g.useAbility());
    }, 'warn');
    this.btnShoot = tapButton('🏹', () => this.startShoot());
    this.btnSpells = tapButton('✨', () => this.showSpells(), 'magic');
    this.btnBag = tapButton('🎒 Bag', () => this.showBag());
    this.mainGroups = [
      dpad,
      el('div', { class: 'group' }, this.btnExplore, this.btnWait),
      el('div', { class: 'group' }, this.btnPotion, this.btnAbility, this.btnShoot, this.btnSpells, this.btnBag),
    ];
    // aim bar: shown instead of the normal controls while aiming
    this.aimText = el('span', { class: 'aim-text' }, '');
    this.btnNext = tapButton('⟳ Next', () => this.nextTarget());
    this.btnFire = tapButton('🎯 Fire', () => this.fireAim(), 'good');
    this.btnCancel = tapButton('✕ Cancel', () => this.cancelAim());
    this.aimGroup = el('div', { class: 'group aim-bar' }, this.aimText, this.btnNext, this.btnFire, this.btnCancel);
    this.aimGroup.style.display = 'none';
    c.append(...this.mainGroups, this.aimGroup);
  }

  refreshControls() {
    const g = this.g;
    const aiming = !!(this.aim && g && !g.over);
    for (const grp of this.mainGroups) grp.style.display = aiming ? 'none' : '';
    this.aimGroup.style.display = aiming ? '' : 'none';
    if (!g) return;
    if (aiming) {
      this.aimText.textContent = this.aimLabel();
      this.btnNext.style.display = this.aim.targets && this.aim.targets.length > 1 ? '' : 'none';
      this.btnFire.disabled = this.aim.mode === 'tile' ? !this.aim.tile : !this.aim.sel;
      return;
    }
    const p = g.p;
    const pots = p.bag.filter((it) => it.kind === 'potion').length;
    this.btnPotion.textContent = `🧪 ${pots}`;
    this.btnPotion.disabled = pots === 0;
    const a = g.ability();
    this.btnAbility.replaceChildren(a.name, el('small', {}, p.cd > 0 ? `ready in ${p.cd}` : p.empowered ? 'primed' : 'ready'));
    this.btnAbility.disabled = p.cd > 0;
    this.btnShoot.replaceChildren('🏹 Shoot', el('small', {}, p.ranged ? `${p.arrows} arrows` : 'no bow'));
    this.btnShoot.disabled = !p.ranged || !p.arrows;
    const wands = p.bag.some((it) => it.kind === 'wand');
    this.btnSpells.replaceChildren('✨ Spells', el('small', {}, `${p.mp}/${p.maxmp} mana`));
    this.btnSpells.disabled = !p.spells.length && !wands;
    this.btnBag.textContent = `🎒 ${p.bag.length}/${g.bagSize()}`;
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

  showSpells() {
    if (this.busy) return;
    const g = this.g, p = g.p;
    const rows = [];
    p.spells.forEach((id, k) => {
      const sp = SPELLS[id];
      const cost = g.spellCost(id);
      let why = '';
      if (p.mp < cost) why = 'not enough mana';
      else if (sp.aim === 'enemy' && !g.spellTargets(id).length) why = 'no enemy in range';
      else if (id === 'heal' && p.hp >= p.maxhp) why = 'full health';
      else if (id === 'nova' && !g.enemyAdjacent()) why = 'no enemy next to you';
      rows.push(el('button', {
        class: 'choice row',
        disabled: !!why,
        onclick: () => {
          this.closePanel();
          this.selectSpell(id);
        },
      }, spellIcon(id, 40), el('div', {},
        el('b', { style: { color: sp.color } }, `${sp.name}  ·  ${cost ? `${cost} mana` : 'free'}`),
        sp.desc,
        el('div', { class: 'sub' }, why || `Key ${k + 1}`))));
    });
    p.bag.forEach((it, i) => {
      if (it.kind !== 'wand') return;
      const ok = it.charges > 0 && g.spellTargets(it.spell).length;
      rows.push(el('button', {
        class: 'choice row',
        disabled: !ok,
        onclick: () => {
          this.closePanel();
          this.selectSpell(it.spell, i);
        },
      }, itemIcon(it, 40), el('div', {},
        el('b', { style: { color: rarityOf(it).color } }, itemName(it)),
        `${SPELLS[it.spell].name} · ${it.charges}/${it.max} charges`,
        el('div', { class: 'sub' }, it.charges ? (ok ? 'No mana needed' : 'no enemy in range') : 'empty'))));
    });
    if (!rows.length) rows.push(el('div', { class: 'note' }, 'You know no spells yet. Spellbooks are found in the dungeon and sold by merchants.'));
    this.openPanel({ title: `Spells · ${p.mp}/${p.maxmp} mana`, body: el('div', { class: 'choices' }, ...rows) });
  }

  // ---------------------------------------------------------------- item cards
  /** Stat lines of `it` compared with what is equipped in the same slot. */
  compareLines(it) {
    const g = this.g;
    if (!isGear(it)) return [];
    const worn = g.p[SLOT_OF[it.kind]];
    const mine = itemStats(it);
    const theirs = worn && worn !== it ? itemStats(worn) : [];
    const lines = mine.map((s) => {
      const o = theirs.find((t) => t.key === s.key);
      const diff = s.value - (o ? o.value : 0);
      return { text: s.text, diff: worn === it ? 0 : diff };
    });
    for (const t of theirs) {
      if (!mine.some((s) => s.key === t.key)) lines.push({ text: `Lose ${t.text.replace(/^\+/, '')}`, diff: -1 });
    }
    return lines;
  }

  itemCardBody(it, extra = null) {
    const r = rarityOf(it);
    const kind = KIND_LABEL[it.kind] || '';
    const sub = isGear(it) ? `${r.name} ${kind.toLowerCase()}` : kind;
    const body = el('div', { class: 'itemcard' },
      el('div', { class: 'itemcard-head' }, itemIcon(it, 72),
        el('div', {}, el('div', { class: 'itemcard-name', style: { color: isGear(it) || it.kind === 'wand' ? r.color : '#e6edf3' } }, itemName(it)),
          el('div', { class: 'sub' }, sub))));
    if (isGear(it)) {
      const worn = this.g.p[SLOT_OF[it.kind]];
      const list = el('div', { class: 'statlist' });
      for (const l of this.compareLines(it)) {
        const arrow = l.diff > 0 ? '▲' : l.diff < 0 ? '▼' : '';
        list.append(el('div', { class: l.diff > 0 ? 'up' : l.diff < 0 ? 'down' : '' }, `${arrow ? arrow + ' ' : ''}${l.text}`));
      }
      body.append(list);
      if (it.unique) body.append(el('div', { class: 'power' }, UNIQUES[it.unique].power));
      if (worn && worn !== it) body.append(el('div', { class: 'sub' }, `Compared with your ${itemName(worn)}`));
      else if (!worn) body.append(el('div', { class: 'sub' }, `Your ${SLOT_LABEL[SLOT_OF[it.kind]].toLowerCase()} slot is empty`));
    } else {
      body.append(el('div', { class: 'desc' }, itemDesc(it)));
    }
    if (extra) body.append(extra);
    return body;
  }

  showItemCard(it, buttons) {
    this.openPanel({ title: '', body: this.itemCardBody(it), buttons, cls: 'card-panel' });
  }

  showShop() {
    const g = this.g;
    if (!g.merchant) return;
    const render = () => {
      const list = el('div', { class: 'choices' },
        el('div', { class: 'gold-line' }, `Your gold: $${g.p.gold}   ·   Bag ${g.p.bag.length}/${g.bagSize()}`),
        ...g.merchant.stock.map((s, i) => {
          const r = rarityOf(s.item);
          return el('button', {
            class: `choice row ${isGear(s.item) ? s.item.rarity : ''}`,
            disabled: s.sold,
            onclick: () => this.showItemCard(s.item, [
              {
                label: `Buy $${s.price}`,
                cls: 'good',
                onClick: () => {
                  if (!g.buy(i)) this.host.toast(g.log[g.log.length - 1].text);
                  this.drainEvents();
                  this.refreshControls();
                  setTimeout(() => this.showShop(), 0);
                },
              },
              { label: '◀ Back', onClick: () => setTimeout(() => this.showShop(), 0) },
            ]),
          }, itemIcon(s.item), el('div', {},
            el('b', { style: { color: isGear(s.item) ? r.color : '' } }, `${itemName(s.item)}`),
            el('div', { class: 'sub' }, s.sold ? 'sold' : `$${s.price}${g.p.gold < s.price ? ' · not enough gold' : ''}`)));
        }));
      body.replaceChildren(list);
    };
    const body = el('div');
    render();
    this.openPanel({ title: 'Merchant', body });
  }

  showBag() {
    if (!this.g || this.g.over || this.busy) return;
    this.aim = null;
    this.refreshControls();
    const g = this.g, p = g.p;
    const rows = [];
    const slots = el('div', { class: 'slots' });
    for (const s of SLOTS) {
      const it = p[s];
      slots.append(el('button', {
        class: `slot ${it ? it.rarity || '' : 'empty'}`,
        disabled: !it,
        onclick: () => this.showItemCard(it, [{ label: '◀ Back', onClick: () => setTimeout(() => this.showBag(), 0) }]),
      }, it ? itemIcon(it, 40) : el('div', { class: 'slot-empty' }), el('div', { class: 'slot-label' }, it ? itemName(it) : SLOT_LABEL[s])));
    }
    rows.push(slots);
    rows.push(el('div', { class: 'sub statline' },
      `Attack ${g.atk()} · Defense ${g.def()} · Crit ${Math.round(g.critChance() * 100)}% · Dodge ${Math.round(g.dodgeChance() * 100)}% · Spell power ${g.spellPower()} · Arrows ${p.arrows} · Turn ${g.turn}`));
    if (p.spells.length) rows.push(el('div', { class: 'sub', style: { color: '#64b5f6' } }, `Spells: ${p.spells.map((s) => SPELLS[s].name).join(', ')}`));
    const perks = Object.entries(p.perks).map(([k, n]) => `${PERKS[k].name}${n > 1 ? ' ×' + n : ''}`).join(', ');
    if (perks) rows.push(el('div', { class: 'sub', style: { color: '#ebcb8b' } }, `Perks: ${perks}`));
    rows.push(el('h3', {}, `Bag ${p.bag.length}/${g.bagSize()}`));
    if (!p.bag.length) rows.push(el('div', { class: 'note' }, 'Your bag is empty.'));
    p.bag.forEach((it, i) => {
      const r = rarityOf(it);
      const better = isGear(it) && this.compareLines(it).some((l) => l.diff > 0) && !this.compareLines(it).some((l) => l.diff < 0);
      rows.push(el('button', {
        class: `choice row ${isGear(it) ? it.rarity : ''}`,
        onclick: () => this.showBagItem(i),
      }, itemIcon(it, 36), el('div', {},
        el('b', { style: { color: isGear(it) || it.kind === 'wand' ? r.color : '' } }, itemName(it), better ? el('span', { class: 'up' }, '  ▲') : ''),
        el('div', { class: 'sub' }, itemDesc(it)))));
    });
    rows.push(el('div', { style: { textAlign: 'center', marginTop: '8px' } },
      el('button', { class: 'btn', onclick: () => this.showLog() }, '📜 Message log')));
    this.openPanel({ title: 'Hero', body: el('div', { class: 'choices' }, ...rows) });
  }

  showBagItem(i) {
    const g = this.g, it = g.p.bag[i];
    if (!it) return;
    const back = () => setTimeout(() => this.showBag(), 0);
    const buttons = [];
    if (isGear(it)) buttons.push({ label: 'Equip', cls: 'good', onClick: () => { this.act(() => g.useItem(i), { force: true }); back(); } });
    else if (it.kind === 'wand') buttons.push({ label: '🎯 Aim', cls: 'good', onClick: () => setTimeout(() => this.selectSpell(it.spell, i), 0) });
    else if (it.kind !== 'key') {
      buttons.push({
        label: it.kind === 'spellbook' ? 'Learn' : 'Use',
        cls: 'good',
        onClick: () => {
          const ok = this.act(() => g.useItem(i), { force: true });
          if (!ok) {
            this.host.toast(g.log[g.log.length - 1].text);
            back();
          }
        },
      });
    }
    buttons.push({ label: 'Drop', onClick: () => { if (!g.dropItem(i)) this.host.toast(g.log[g.log.length - 1].text); this.refreshControls(); back(); } });
    buttons.push({ label: '◀ Back', onClick: back });
    this.showItemCard(it, buttons);
  }

  showLog() {
    const g = this.g;
    const list = el('div', { style: { maxHeight: '60vh', overflowY: 'auto', fontSize: '14px', lineHeight: '1.5' } },
      ...g.log.slice().reverse().map((l) => el('div', { style: { color: l.color } }, l.text)));
    this.openPanel({ title: 'Message log', body: list });
  }

  // ---------------------------------------------------------------- run summary
  showSummary(g, earned) {
    if (this.g !== g) return;
    const m = this.meta();
    const rows = [];
    rows.push(el('div', { class: 'summary-top' },
      el('div', { class: g.won ? 'win' : 'lose' }, g.won ? 'You slew the dragon and escaped!' : `Slain by ${g.deathBy} on floor ${g.floor}.`),
      el('div', { class: 'sub' }, `${CLASSES[g.cls].name} · level ${g.p.lvl} · floor ${g.floor}/${MAX_FLOOR} · ${g.turn} turns · $${g.p.gold}`)));
    const kills = Object.entries(g.killsBy).sort((a, b) => b[1] - a[1]);
    if (kills.length) {
      const grid = el('div', { class: 'kills' });
      for (const [type, n] of kills) {
        const def = MONSTERS[type] || BOSSES[type];
        grid.append(el('div', { class: 'kill', title: def ? def.name : type }, spriteIcon(baked(`m_${type}`), 36), el('span', {}, `×${n}`)));
      }
      rows.push(el('h3', {}, `${g.p.kills} kills`), grid);
    }
    if (g.best) {
      const it = g.best.item;
      rows.push(el('h3', {}, 'Best find'), el('div', { class: 'choice row' }, itemIcon(it, 40),
        el('div', {}, el('b', { style: { color: rarityOf(it).color } }, itemName(it)), el('div', { class: 'sub' }, itemDesc(it)))));
    }
    const parts = [`floors ${g.floor * 4}`, `kills ${Math.floor(g.p.kills / 4)}`];
    if (g.bossKills) parts.push(`bosses ${g.bossKills * 20}`);
    if (g.won) parts.push('victory 60');
    rows.push(el('div', { class: 'souls-earned' }, el('b', {}, `+${earned} souls`), el('div', { class: 'sub' }, `${parts.join(' · ')}  →  ${m.souls} souls to spend`)));
    this.openPanel({
      title: g.won ? 'Victory!' : 'Run over',
      body: el('div', { class: 'choices' }, ...rows),
      closable: false,
      buttons: [{
        label: 'Continue',
        cls: 'good',
        onClick: () => {
          const msg = g.won ? 'You slew the dragon and escaped!' : `Slain by ${g.deathBy} on floor ${g.floor}.`;
          this.host.finish(`${msg} +${earned} souls`, g.score(), { won: g.won });
        },
      }],
    });
  }
}
