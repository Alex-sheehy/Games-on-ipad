// Dungeon rules: generation, field of view, combat, monster AI, items.
// Pure logic (no DOM) so it can be unit tested with node --test.
// Rendering code reads state and drains `events` for animations.
import { Rng } from '../../core/rng.js';
import {
  W, H, MAX_FLOOR, FOV_RADIUS, T, THEMES, themeFor, MONSTERS, BOSSES, WEAPONS, ARMORS,
  WEAPON_AFFIXES, ARMOR_AFFIXES, CONSUMABLES, CLASSES, ABILITIES, PERKS, PERK_IDS,
} from './data.js';

export const idx = (x, y) => y * W + x;
const inBounds = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
const D4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const D8 = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
export const BAG_SIZE = 8;
const article = (name) => `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;

// ----------------------------------------------------------------- items
export function itemName(it) {
  if (!it) return '';
  if (it.kind === 'weapon') return `${it.affix ? WEAPON_AFFIXES[it.affix].prefix + ' ' : ''}${it.base}`;
  if (it.kind === 'armor') return `${it.base}${it.affix ? ' ' + ARMOR_AFFIXES[it.affix].suffix : ''}`;
  if (it.kind === 'gold') return `${it.amount} gold`;
  if (it.kind === 'key') return 'Vault Key';
  return CONSUMABLES[it.kind].name;
}

export function itemDesc(it) {
  if (it.kind === 'weapon') return `+${it.atk} attack${it.affix ? ', ' + WEAPON_AFFIXES[it.affix].desc : ''}`;
  if (it.kind === 'armor') return `+${it.def} defense${it.affix ? ', ' + ARMOR_AFFIXES[it.affix].desc : ''}`;
  if (it.kind === 'gold') return 'Shiny.';
  if (it.kind === 'key') return 'Opens a locked vault door.';
  return CONSUMABLES[it.kind].desc;
}

function weaponByName(name, affix = null) {
  const b = WEAPONS.find((w) => w.name === name);
  return { kind: 'weapon', base: b.name, atk: b.atk, affix };
}

// ------------------------------------------------------------------ game
export class Dungeon {
  static newRun(cls, seed) {
    const g = new Dungeon();
    g.init(cls, seed);
    return g;
  }

  static load(obj) {
    const g = new Dungeon();
    Object.assign(g, obj);
    g.rng = new Rng(obj.rngS);
    delete g.rngS;
    g.events = [];
    g.updateFov();
    return g;
  }

  serialize() {
    const { rng, events, seen, ...rest } = this;
    return JSON.parse(JSON.stringify({ ...rest, rngS: rng.s }));
  }

  init(cls, seed = (Math.random() * 4294967296) >>> 0) {
    const c = CLASSES[cls];
    this.rng = new Rng(seed);
    this.seed = seed;
    this.cls = cls;
    this.floor = 1;
    this.turn = 0;
    this.over = false;
    this.won = false;
    this.deathBy = '';
    this.uid = 1;
    this.log = [];
    this.events = [];
    this.p = {
      x: 0, y: 0, hp: c.hp, maxhp: c.hp, lvl: 1, xp: 0,
      baseAtk: c.atk, baseDef: c.def, crit: c.crit, dodge: c.dodge,
      gold: 0, kills: 0, keys: 0,
      weapon: weaponByName(c.weapon),
      armor: cls === 'warrior' ? { kind: 'armor', base: 'Leather Armor', def: 1, affix: null } : null,
      bag: [{ kind: 'potion' }],
      cd: 0, empowered: false, perks: {},
      potMul: 1, regenEvery: 10, goldMul: 1, killHeal: 0, cdBonus: 0,
    };
    if (cls === 'mage') this.p.bag.push({ kind: 'fireball' });
    this.perkChoices = null;
    this.pendingPerks = 0;
    this.buildLevel();
    this.say(`Welcome, ${c.name}. Find the stairs on each floor. A dragon waits on floor ${MAX_FLOOR}.`, '#ebcb8b');
  }

  // ---------------------------------------------------------------- stats
  atk() {
    const w = this.p.weapon;
    return this.p.baseAtk + (w ? w.atk + (w.affix === 'flaming' ? 3 : 0) : 0);
  }

  def() {
    return this.p.baseDef + (this.p.armor ? this.p.armor.def : 0);
  }

  critChance() {
    return this.p.crit + (this.p.weapon && this.p.weapon.affix === 'keen' ? 0.1 : 0);
  }

  dodgeChance() {
    return Math.min(0.6, this.p.dodge + (this.p.armor && this.p.armor.affix === 'shadows' ? 0.08 : 0));
  }

  regenEvery() {
    let r = this.p.regenEvery;
    if (this.p.armor && this.p.armor.affix === 'mending') r -= 5;
    return Math.max(2, r);
  }

  ability() {
    return ABILITIES[CLASSES[this.cls].ability];
  }

  abilityCooldown() {
    return Math.max(1, this.ability().cd - this.p.cdBonus);
  }

  xpNeeded() {
    const l = this.p.lvl;
    return 10 * l + 4 * l * l;
  }

  score() {
    return this.floor * 100 + this.p.gold + this.p.kills * 5 + (this.won ? 1000 : 0);
  }

  theme() {
    return THEMES[themeFor(this.floor)];
  }

  // ---------------------------------------------------------------- helpers
  say(text, color = '#c9d1d9') {
    this.log.push({ text, color, turn: this.turn });
    if (this.log.length > 80) this.log.shift();
  }

  emit(e) {
    this.events.push(e);
  }

  drainEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  tile(x, y) {
    return inBounds(x, y) ? this.tiles[idx(x, y)] : T.WALL;
  }

  blocksSight(x, y) {
    const t = this.tile(x, y);
    return t === T.WALL || t === T.DOOR || t === T.LOCKED;
  }

  monsterAt(x, y) {
    for (const m of this.monsters) if (m.x === x && m.y === y) return m;
    return null;
  }

  itemAt(x, y) {
    for (const o of this.items) if (o.x === x && o.y === y) return o;
    return null;
  }

  trapAt(x, y) {
    for (const t of this.traps) if (t.x === x && t.y === y) return t;
    return null;
  }

  isMerchant(x, y) {
    return !!this.merchant && this.merchant.x === x && this.merchant.y === y;
  }

  isVisible(x, y) {
    return this.seen.has(idx(x, y));
  }

  visibleMonsters() {
    return this.monsters.filter((m) => this.isVisible(m.x, m.y));
  }

  // ---------------------------------------------------------------- level generation
  buildLevel() {
    const r = this.rng;
    let tiles, rooms;
    for (;;) {
      tiles = new Array(W * H).fill(T.WALL);
      rooms = [];
      for (let i = 0; i < 500 && rooms.length < 14; i++) {
        const w = r.int(4, 10), h = r.int(3, 7);
        const x = r.int(1, W - w - 1), y = r.int(1, H - h - 1);
        if (rooms.some((o) => x - 1 < o.x + o.w && o.x - 1 < x + w && y - 1 < o.y + o.h && o.y - 1 < y + h)) continue;
        rooms.push({ x, y, w, h, cx: x + (w >> 1), cy: y + (h >> 1) });
      }
      if (rooms.length >= 8) break;
    }
    const roomOf = new Array(W * H).fill(-1);
    rooms.forEach((rm, i) => {
      for (let y = rm.y; y < rm.y + rm.h; y++) {
        for (let x = rm.x; x < rm.x + rm.w; x++) {
          tiles[idx(x, y)] = T.FLOOR;
          roomOf[idx(x, y)] = i;
        }
      }
    });

    const carve = (a, b) => {
      let x = a.cx, y = a.cy;
      const hFirst = r.chance(0.5);
      const stepX = () => { while (x !== b.cx) { x += b.cx > x ? 1 : -1; tiles[idx(x, y)] = T.FLOOR; } };
      const stepY = () => { while (y !== b.cy) { y += b.cy > y ? 1 : -1; tiles[idx(x, y)] = T.FLOOR; } };
      if (hFirst) { stepX(); stepY(); } else { stepY(); stepX(); }
    };
    const rdist = (a, b) => Math.abs(a.cx - b.cx) + Math.abs(a.cy - b.cy);

    // Prim's spanning tree over room centres, then a few extra links for loops
    const linked = [0];
    const rest = new Set(rooms.map((_, i) => i).slice(1));
    const edges = new Set();
    while (rest.size) {
      let best = null;
      for (const a of linked) {
        for (const b of rest) {
          const d = rdist(rooms[a], rooms[b]);
          if (!best || d < best[2]) best = [a, b, d];
        }
      }
      carve(rooms[best[0]], rooms[best[1]]);
      edges.add(`${Math.min(best[0], best[1])},${Math.max(best[0], best[1])}`);
      linked.push(best[1]);
      rest.delete(best[1]);
    }
    for (let k = 0, tries = 0; k < 3 && tries < 40; tries++) {
      const a = r.int(0, rooms.length - 1), b = r.int(0, rooms.length - 1);
      const key = `${Math.min(a, b)},${Math.max(a, b)}`;
      if (a === b || edges.has(key) || rdist(rooms[a], rooms[b]) > 24) continue;
      edges.add(key);
      carve(rooms[a], rooms[b]);
      k++;
    }

    const startRoom = 0;
    const start = { x: rooms[0].cx, y: rooms[0].cy };
    const reach = (blocked) => bfs(tiles, start.x, start.y, (t) => t !== T.WALL && t !== T.LOCKED && !(blocked && blocked(t)));
    let dist = reach();
    let stairsRoom = 1;
    rooms.forEach((rm, i) => {
      if (i !== startRoom && dist[idx(rm.cx, rm.cy)] > dist[idx(rooms[stairsRoom].cx, rooms[stairsRoom].cy)]) stairsRoom = i;
    });

    // entrance tiles of a room: corridor tiles next to its interior
    const entrances = (ri) => {
      const rm = rooms[ri], out = [];
      for (let y = rm.y - 1; y <= rm.y + rm.h; y++) {
        for (let x = rm.x - 1; x <= rm.x + rm.w; x++) {
          if (!inBounds(x, y) || roomOf[idx(x, y)] === ri || tiles[idx(x, y)] !== T.FLOOR) continue;
          if (D4.some(([dx, dy]) => inBounds(x + dx, y + dy) && roomOf[idx(x + dx, y + dy)] === ri)) out.push([x, y]);
        }
      }
      return out;
    };

    // optional locked vault
    let vault = -1;
    if (this.floor >= 2 && this.floor < MAX_FLOOR && r.chance(0.6)) {
      const cands = r.shuffle(rooms.map((_, i) => i).filter((i) => i !== startRoom && i !== stairsRoom));
      for (const ri of cands) {
        const ent = entrances(ri);
        if (!ent.length || ent.length > 4) continue;
        for (const [x, y] of ent) tiles[idx(x, y)] = T.LOCKED;
        const d = reach();
        const okStairs = d[idx(rooms[stairsRoom].cx, rooms[stairsRoom].cy)] >= 0;
        const okRooms = rooms.filter((rm, i) => i !== ri && d[idx(rm.cx, rm.cy)] >= 0).length >= 3;
        const sealed = d[idx(rooms[ri].cx, rooms[ri].cy)] < 0;
        if (okStairs && okRooms && sealed) {
          vault = ri;
          dist = d;
          break;
        }
        for (const [x, y] of ent) tiles[idx(x, y)] = T.FLOOR;
      }
    }

    // doors on corridor mouths
    for (let ri = 0; ri < rooms.length; ri++) {
      if (ri === vault) continue;
      for (const [x, y] of entrances(ri)) {
        const t = (dx, dy) => tiles[idx(x + dx, y + dy)];
        const corridor = (t(-1, 0) === T.WALL && t(1, 0) === T.WALL) || (t(0, -1) === T.WALL && t(0, 1) === T.WALL);
        if (corridor && tiles[idx(x, y)] === T.FLOOR && r.chance(0.4)) tiles[idx(x, y)] = T.DOOR;
      }
    }

    // lava pools on Inferno floors (walkable but burning)
    if (themeFor(this.floor) === 2) {
      rooms.forEach((rm, i) => {
        if (i === startRoom || i === stairsRoom || i === vault || !r.chance(0.6)) return;
        let x = r.int(rm.x, rm.x + rm.w - 1), y = r.int(rm.y, rm.y + rm.h - 1);
        for (let k = r.int(4, 9); k > 0; k--) {
          if (x !== rm.cx && y !== rm.cy && tiles[idx(x, y)] === T.FLOOR) tiles[idx(x, y)] = T.LAVA;
          const [dx, dy] = r.pick(D4);
          x = Math.min(rm.x + rm.w - 1, Math.max(rm.x, x + dx));
          y = Math.min(rm.y + rm.h - 1, Math.max(rm.y, y + dy));
        }
      });
    }

    this.tiles = tiles;
    this.explored = new Array(W * H).fill(0);
    this.p.x = start.x;
    this.p.y = start.y;
    this.monsters = [];
    this.items = [];
    this.traps = [];
    this.merchant = null;
    const last = this.floor >= MAX_FLOOR;
    this.stairs = last ? null : { x: rooms[stairsRoom].cx, y: rooms[stairsRoom].cy };

    const occupied = new Set([idx(start.x, start.y)]);
    if (this.stairs) occupied.add(idx(this.stairs.x, this.stairs.y));
    const freeIn = (rm) => {
      for (let k = 0; k < 40; k++) {
        const x = r.int(rm.x, rm.x + rm.w - 1), y = r.int(rm.y, rm.y + rm.h - 1);
        const i = idx(x, y);
        if (!occupied.has(i) && tiles[i] === T.FLOOR) {
          occupied.add(i);
          return [x, y];
        }
      }
      return null;
    };

    // merchant
    let shopRoom = -1;
    if (this.floor % 3 === 0 && this.floor < MAX_FLOOR) {
      const cands = rooms.map((_, i) => i).filter((i) => i !== startRoom && i !== stairsRoom && i !== vault && dist[idx(rooms[i].cx, rooms[i].cy)] >= 0);
      if (cands.length) {
        shopRoom = r.pick(cands);
        const rm = rooms[shopRoom];
        this.merchant = { x: rm.cx, y: rm.cy, stock: this.makeStock() };
        occupied.add(idx(rm.cx, rm.cy));
      }
    }

    // monsters and loot
    const pool = Object.keys(MONSTERS).filter((k) => MONSTERS[k].from <= this.floor && this.floor <= MONSTERS[k].to);
    rooms.forEach((rm, i) => {
      if (i === startRoom || i === shopRoom) return;
      if (i === vault) {
        const loot = [this.randomGear('weapon', 2, 1), this.randomGear('armor', 2, 1), { kind: r.pick(['potion', 'elixir', 'fireball']) }];
        for (const it of loot) {
          const p = freeIn(rm);
          if (p) this.items.push({ x: p[0], y: p[1], item: it });
        }
        return;
      }
      let n = r.int(1, 2) + (this.floor >= 4 && r.chance(0.5) ? 1 : 0) + (this.floor >= 8 && r.chance(0.4) ? 1 : 0);
      for (; n > 0; n--) {
        const p = freeIn(rm);
        if (p) this.monsters.push(this.makeMonster(r.pick(pool), p[0], p[1]));
      }
      for (let k = r.int(0, 2); k > 0; k--) {
        const p = freeIn(rm);
        if (p) this.items.push({ x: p[0], y: p[1], item: this.randomItem() });
      }
    });

    // key for the vault, somewhere reachable
    if (vault >= 0) {
      const cands = rooms.map((_, i) => i).filter((i) => i !== vault && dist[idx(rooms[i].cx, rooms[i].cy)] >= 0);
      for (let k = 0; k < 20; k++) {
        const p = freeIn(rooms[r.pick(cands)]);
        if (p && dist[idx(p[0], p[1])] >= 0) {
          this.items.push({ x: p[0], y: p[1], item: { kind: 'key' } });
          break;
        }
      }
    }

    // bosses
    if (this.floor === 5) {
      const rm = rooms[stairsRoom];
      const p = freeIn(rm) || [rm.cx + 1, rm.cy];
      this.monsters = this.monsters.filter((m) => roomOf[idx(m.x, m.y)] !== stairsRoom);
      this.monsters.push(this.makeMonster('king', p[0], p[1]));
    }
    if (last) {
      const rm = rooms[stairsRoom];
      this.monsters = this.monsters.filter((m) => roomOf[idx(m.x, m.y)] !== stairsRoom);
      this.monsters.push(this.makeMonster('dragon', rm.cx, rm.cy));
      occupied.add(idx(rm.cx, rm.cy));
    }

    // traps, never in the start room
    const nTraps = r.int(1, 2 + Math.floor(this.floor / 3));
    for (let k = 0, tries = 0; k < nTraps && tries < 200; tries++) {
      const x = r.int(1, W - 2), y = r.int(1, H - 2), i = idx(x, y);
      if (tiles[i] !== T.FLOOR || occupied.has(i) || roomOf[i] === startRoom || dist[i] < 0) continue;
      occupied.add(i);
      this.traps.push({ x, y, type: r.weighted(['spike', 'alarm', 'teleport'], [60, 25, 15]), known: false });
      k++;
    }

    this.updateFov();
  }

  makeMonster(type, x, y) {
    const b = MONSTERS[type] || BOSSES[type];
    const over = b.boss ? 0 : Math.max(0, this.floor - b.from);
    const hp = Math.round(b.hp * (1 + 0.15 * over));
    const bonus = Math.floor(over / 2.5);
    return {
      uid: this.uid++, type, name: b.name, color: b.color, hp, maxhp: hp,
      lo: b.lo + bonus, hi: b.hi + bonus, xp: b.xp, ai: b.ai, range: b.range || 0,
      boss: !!b.boss, fire: !!b.fire, regen: b.regen || 0,
      x, y, awake: b.boss ? false : this.rng.chance(0.4), charge: false, breath: false, cd: b.ai === 'summoner' ? 3 : 2,
    };
  }

  randomGear(kind, tierBoost = 0, affixBoost = 0) {
    const r = this.rng;
    const list = kind === 'weapon' ? WEAPONS : ARMORS;
    const maxTier = this.floor + 1 + tierBoost;
    const options = list.filter((g) => g.tier <= maxTier && g.tier >= this.floor - 4);
    const base = options.length ? options[Math.min(options.length - 1, Math.floor(Math.sqrt(r.next()) * options.length))] : list[0];
    const affixes = Object.keys(kind === 'weapon' ? WEAPON_AFFIXES : ARMOR_AFFIXES);
    const affix = r.chance(0.2 + this.floor * 0.03 + affixBoost) ? r.pick(affixes) : null;
    return kind === 'weapon'
      ? { kind, base: base.name, atk: base.atk, affix }
      : { kind, base: base.name, def: base.def, affix };
  }

  randomItem() {
    const r = this.rng;
    const k = r.weighted(['gold', 'potion', 'scroll', 'weapon', 'armor', 'elixir'], [40, 24, 16, 8, 8, 4]);
    if (k === 'gold') return { kind: 'gold', amount: r.int(3, 9) + this.floor * 2 };
    if (k === 'scroll') return { kind: r.weighted(['fireball', 'teleport', 'mapping'], [40, 30, 30]) };
    if (k === 'weapon' || k === 'armor') return this.randomGear(k);
    return { kind: k };
  }

  makeStock() {
    const f = this.floor;
    const w = this.randomGear('weapon', 1, 0.4), a = this.randomGear('armor', 1, 0.4);
    return [
      { item: { kind: 'potion' }, price: 20 + f * 3 },
      { item: { kind: 'potion' }, price: 20 + f * 3 },
      { item: { kind: this.rng.pick(['fireball', 'teleport', 'mapping']) }, price: 30 + f * 3 },
      { item: w, price: 30 + w.atk * 16 + (w.affix ? 30 : 0) },
      { item: a, price: 30 + a.def * 18 + (a.affix ? 30 : 0) },
      { item: { kind: 'elixir' }, price: 90 + f * 4 },
    ];
  }

  // ---------------------------------------------------------------- vision
  los(x0, y0, x1, y1) {
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx - dy, x = x0, y = y0;
    while (x !== x1 || y !== y1) {
      if ((x !== x0 || y !== y0) && this.blocksSight(x, y)) return false;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 < dx) { err += dx; y += sy; }
    }
    return true;
  }

  updateFov() {
    const R = FOV_RADIUS, { x: px, y: py } = this.p;
    const seen = new Set();
    for (let y = Math.max(0, py - R); y <= Math.min(H - 1, py + R); y++) {
      for (let x = Math.max(0, px - R); x <= Math.min(W - 1, px + R); x++) {
        if ((x - px) ** 2 + (y - py) ** 2 <= R * R + 1 && this.los(px, py, x, y)) {
          const i = idx(x, y);
          seen.add(i);
          this.explored[i] = 1;
        }
      }
    }
    this.seen = seen;
    for (const t of this.traps) {
      if (t.known || !seen.has(idx(t.x, t.y))) continue;
      const near = Math.abs(t.x - px) + Math.abs(t.y - py) <= 1;
      if (this.cls === 'rogue' || (near && this.rng.chance(0.3))) {
        t.known = true;
        this.say('You spot a hidden trap.', '#ebcb8b');
        this.emit({ t: 'spot', x: t.x, y: t.y });
      }
    }
  }

  // ---------------------------------------------------------------- player actions
  /** Step or bump in a direction. Returns true if a turn passed. */
  move(dx, dy) {
    if (this.over) return false;
    const p = this.p, nx = p.x + dx, ny = p.y + dy;
    const m = this.monsterAt(nx, ny);
    if (m) {
      this.attack(m);
      this.endTurn();
      return true;
    }
    if (this.isMerchant(nx, ny)) {
      this.emit({ t: 'shop' });
      return false;
    }
    const t = this.tile(nx, ny), i = idx(nx, ny);
    if (t === T.WALL) return false;
    if (t === T.DOOR) {
      this.tiles[i] = T.OPEN;
      this.emit({ t: 'door', x: nx, y: ny });
      this.endTurn();
      return true;
    }
    if (t === T.LOCKED) {
      if (p.keys > 0) {
        p.keys--;
        for (let k = 0; k < this.tiles.length; k++) if (this.tiles[k] === T.LOCKED) this.tiles[k] = T.OPEN;
        this.say('You unlock the vault!', '#ffd54f');
        this.emit({ t: 'unlock', x: nx, y: ny });
        this.endTurn();
        return true;
      }
      this.say('The vault door is locked. Find the key.');
      this.emit({ t: 'bump' });
      return false;
    }
    p.x = nx;
    p.y = ny;
    this.emit({ t: 'step' });
    this.pickup();
    if (t === T.LAVA) {
      const dmg = 3 + Math.floor(this.floor / 2);
      this.say(`The lava burns you for ${dmg}!`, '#ff7043');
      this.hurtPlayer(dmg, 'lava');
      if (this.over) return true;
    }
    const trap = this.trapAt(nx, ny);
    if (trap) {
      this.triggerTrap(trap);
      if (this.over) return true;
    }
    if (this.stairs && nx === this.stairs.x && ny === this.stairs.y) {
      this.descend();
      return true;
    }
    this.endTurn();
    return true;
  }

  wait() {
    if (this.over) return false;
    for (const t of this.traps) {
      if (!t.known && Math.abs(t.x - this.p.x) <= 1 && Math.abs(t.y - this.p.y) <= 1) {
        t.known = true;
        this.say('Searching, you find a hidden trap.', '#ebcb8b');
        this.emit({ t: 'spot', x: t.x, y: t.y });
      }
    }
    this.endTurn();
    return true;
  }

  useAbility() {
    if (this.over) return false;
    const p = this.p, a = this.ability();
    if (p.cd > 0) {
      this.say(`${a.name} is ready in ${p.cd} turn${p.cd > 1 ? 's' : ''}.`);
      return false;
    }
    const kind = CLASSES[this.cls].ability;
    if (kind === 'cleave') {
      const adj = this.monsters.filter((m) => Math.abs(m.x - p.x) <= 1 && Math.abs(m.y - p.y) <= 1);
      if (!adj.length) {
        this.say('No enemies next to you.');
        return false;
      }
      this.emit({ t: 'cleave' });
      this.say('You cleave in a wide arc!', '#ff9e64');
      for (const m of adj) if (this.monsters.includes(m)) this.attack(m);
      p.cd = this.abilityCooldown();
      this.endTurn();
      return true;
    }
    if (kind === 'shadow') {
      if (p.empowered) {
        this.say('You are already poised to strike.');
        return false;
      }
      p.empowered = true;
      p.cd = this.abilityCooldown();
      this.say('You melt into the shadows. Your next hit deals triple damage.', '#81c784');
      this.emit({ t: 'shadow' });
      return true;
    }
    // firebolt
    const vis = this.visibleMonsters();
    if (!vis.length) {
      this.say('No enemy in sight.');
      return false;
    }
    vis.sort((a2, b2) => Math.hypot(a2.x - p.x, a2.y - p.y) - Math.hypot(b2.x - p.x, b2.y - p.y));
    const target = vis[0];
    const dmg = 4 + Math.floor(p.lvl * 1.5) + this.rng.int(0, 3) + Math.floor(this.atk() / 2);
    this.emit({ t: 'bolt', kind: 'fire', x0: p.x, y0: p.y, x1: target.x, y1: target.y, color: '#ff9e64' });
    this.damageMonster(target, dmg, { verb: 'Your firebolt hits' });
    p.cd = this.abilityCooldown();
    this.endTurn();
    return true;
  }

  useItem(i) {
    if (this.over) return false;
    const p = this.p, it = p.bag[i];
    if (!it) return false;
    if (it.kind === 'weapon' || it.kind === 'armor') {
      const old = p[it.kind];
      if (old) p.bag.splice(i, 1, old);
      else p.bag.splice(i, 1);
      p[it.kind] = it;
      this.say(`You equip the ${itemName(it)}.`, '#4dd0e1');
      this.emit({ t: 'equip' });
      this.endTurn();
      return true;
    }
    if (it.kind === 'potion') {
      if (p.hp >= p.maxhp) {
        this.say('You are already at full health.');
        return false;
      }
      const heal = Math.max(10, Math.round(p.maxhp * 0.4 * p.potMul));
      const got = Math.min(heal, p.maxhp - p.hp);
      p.hp += got;
      p.bag.splice(i, 1);
      this.say(`You drink a potion (+${got} HP).`, '#81c784');
      this.emit({ t: 'heal', n: got });
      this.endTurn();
      return true;
    }
    if (it.kind === 'fireball') {
      const vis = this.visibleMonsters();
      if (!vis.length) {
        this.say('No enemies in sight to burn.');
        return false;
      }
      p.bag.splice(i, 1);
      const dmg = 10 + this.floor * 2;
      this.say('Flames engulf your foes!', '#ff9e64');
      this.emit({ t: 'fireball', targets: vis.map((m) => [m.x, m.y]) });
      for (const m of vis) this.damageMonster(m, dmg, { verb: 'The fireball burns' });
      this.endTurn();
      return true;
    }
    if (it.kind === 'teleport') {
      p.bag.splice(i, 1);
      this.teleportPlayer();
      this.endTurn();
      return true;
    }
    if (it.kind === 'mapping') {
      p.bag.splice(i, 1);
      this.explored.fill(1);
      this.say('The layout of the floor is revealed.', '#4dd0e1');
      this.emit({ t: 'map' });
      this.endTurn();
      return true;
    }
    if (it.kind === 'elixir') {
      p.bag.splice(i, 1);
      p.maxhp += 6;
      p.hp += 6;
      this.say('You feel more robust (+6 max HP).', '#ffd54f');
      this.emit({ t: 'heal', n: 6 });
      this.endTurn();
      return true;
    }
    return false;
  }

  dropItem(i) {
    const p = this.p, it = p.bag[i];
    if (!it) return false;
    if (this.itemAt(p.x, p.y) || (this.stairs && p.x === this.stairs.x && p.y === this.stairs.y)) {
      this.say('There is no room to drop that here.');
      return false;
    }
    p.bag.splice(i, 1);
    this.items.push({ x: p.x, y: p.y, item: it, ignored: true });
    this.say(`You drop the ${itemName(it)}.`);
    return true;
  }

  buy(i) {
    const s = this.merchant && this.merchant.stock[i];
    if (!s || s.sold) return false;
    if (this.p.gold < s.price) {
      this.say('You cannot afford that.');
      return false;
    }
    if (this.p.bag.length >= BAG_SIZE) {
      this.say('Your bag is full.');
      return false;
    }
    this.p.gold -= s.price;
    this.p.bag.push(s.item);
    s.sold = true;
    this.say(`You buy the ${itemName(s.item)}.`, '#ffd54f');
    this.emit({ t: 'buy' });
    return true;
  }

  choosePerk(id) {
    if (!this.perkChoices || !this.perkChoices.includes(id)) return false;
    const p = this.p;
    p.perks[id] = (p.perks[id] || 0) + 1;
    switch (id) {
      case 'vitality': p.maxhp += 10; p.hp += 10; break;
      case 'might': p.baseAtk += 1; break;
      case 'toughness': p.baseDef += 1; break;
      case 'precision': p.crit += 0.06; break;
      case 'evasion': p.dodge += 0.06; break;
      case 'bloodlust': p.killHeal += 3; break;
      case 'alchemy': p.potMul += 0.5; break;
      case 'regeneration': p.regenEvery = Math.max(2, p.regenEvery - 3); break;
      case 'greed': p.goldMul += 0.3; break;
      case 'focus': p.cdBonus += 1; break;
      default: break;
    }
    this.say(`Perk gained: ${PERKS[id].name}.`, '#ebcb8b');
    this.pendingPerks--;
    this.perkChoices = this.pendingPerks > 0 ? this.rollPerks() : null;
    return true;
  }

  rollPerks() {
    let ids = PERK_IDS.slice();
    if (this.p.regenEvery <= 4) ids = ids.filter((k) => k !== 'regeneration');
    if (this.ability().cd - this.p.cdBonus <= 2) ids = ids.filter((k) => k !== 'focus');
    return this.rng.shuffle(ids).slice(0, 3);
  }

  // ---------------------------------------------------------------- combat
  attack(m) {
    const p = this.p;
    let dmg = this.rng.int(2, 4) + this.atk() + Math.floor((p.lvl - 1) * 0.6);
    let crit = !m.awake || this.rng.chance(this.critChance());
    let mult = crit ? 2 : 1;
    if (p.empowered) {
      p.empowered = false;
      crit = true;
      mult = 3;
    }
    dmg *= mult;
    this.emit({ t: 'attack', x: m.x, y: m.y });
    this.damageMonster(m, dmg, { crit, sneak: !m.awake });
    if (p.weapon && p.weapon.affix === 'vampiric' && p.hp < p.maxhp) {
      const heal = Math.max(1, Math.floor(dmg * 0.25));
      p.hp = Math.min(p.maxhp, p.hp + heal);
      this.emit({ t: 'heal', n: heal, quiet: true });
    }
  }

  damageMonster(m, dmg, { crit = false, sneak = false, verb = 'You hit' } = {}) {
    m.hp -= dmg;
    m.awake = true;
    this.emit({ t: 'hit', uid: m.uid, x: m.x, y: m.y, dmg, crit });
    if (m.hp <= 0) {
      this.killMonster(m);
    } else {
      const pre = sneak ? 'Sneak attack! ' : crit ? 'Critical! ' : '';
      this.say(`${pre}${verb} the ${m.name} for ${dmg}.`, crit ? '#ffd54f' : '#c9d1d9');
    }
  }

  killMonster(m) {
    const p = this.p;
    const i = this.monsters.indexOf(m);
    if (i < 0) return;
    this.monsters.splice(i, 1);
    p.kills++;
    this.emit({ t: 'kill', uid: m.uid, type: m.type, x: m.x, y: m.y, color: m.color, boss: m.boss });
    this.say(`You slay the ${m.name}! (+${m.xp} xp)`, '#81c784');
    if (this.rng.chance(m.boss ? 1 : 0.3)) {
      const g = Math.round((this.rng.int(2, 6) + this.floor) * (m.boss ? 8 : 1) * p.goldMul);
      p.gold += g;
      this.emit({ t: 'gold', n: g, x: m.x, y: m.y });
    }
    if (p.killHeal && p.hp < p.maxhp) {
      p.hp = Math.min(p.maxhp, p.hp + p.killHeal);
    }
    if (m.boss) {
      const drops = [this.randomGear('weapon', 2, 1), this.randomGear('armor', 2, 1)];
      const spots = [[m.x, m.y], ...D8.map(([dx, dy]) => [m.x + dx, m.y + dy])];
      for (const it of drops) {
        const s = spots.find(([x, y]) => this.tile(x, y) === T.FLOOR && !this.itemAt(x, y) && !(x === p.x && y === p.y));
        if (s) this.items.push({ x: s[0], y: s[1], item: it });
      }
    } else if (this.rng.chance(0.1) && !this.itemAt(m.x, m.y)) {
      this.items.push({ x: m.x, y: m.y, item: { kind: this.rng.weighted(['potion', 'fireball', 'teleport'], [60, 20, 20]) } });
    }
    this.gainXp(m.xp);
    if (m.type === 'dragon') {
      this.won = true;
      this.over = true;
      this.say('The dragon falls! You claim its hoard and escape the dungeon!', '#ffd54f');
      this.emit({ t: 'win' });
    } else if (m.type === 'king') {
      this.say('The Goblin King is dead! His court scatters.', '#ffd54f');
    }
  }

  gainXp(n) {
    const p = this.p;
    p.xp += n;
    while (p.xp >= this.xpNeeded()) {
      p.xp -= this.xpNeeded();
      p.lvl++;
      p.maxhp += 5;
      p.hp = Math.min(p.maxhp, p.hp + 8);
      this.pendingPerks++;
      this.say(`Level up! You are now level ${p.lvl}.`, '#ffd54f');
      this.emit({ t: 'levelup' });
    }
    if (this.pendingPerks > 0 && !this.perkChoices) this.perkChoices = this.rollPerks();
  }

  hurtPlayer(dmg, by) {
    const p = this.p;
    p.hp -= dmg;
    this.emit({ t: 'hurt', dmg });
    if (p.hp <= 0) {
      p.hp = 0;
      this.over = true;
      this.deathBy = by;
      this.say(`You were slain by ${by} on floor ${this.floor}.`, '#ff5555');
      this.emit({ t: 'death' });
    }
  }

  triggerTrap(trap) {
    if (trap.known && this.rng.chance(0.75)) {
      this.say('You carefully step around the trap.');
      return;
    }
    trap.known = true;
    this.emit({ t: 'trap', x: trap.x, y: trap.y, type: trap.type });
    if (trap.type === 'spike') {
      const dmg = 3 + this.floor;
      this.say(`Spikes shoot up! (-${dmg} HP)`, '#ff6b6b');
      this.hurtPlayer(dmg, 'a spike trap');
    } else if (trap.type === 'alarm') {
      this.traps.splice(this.traps.indexOf(trap), 1);
      for (const m of this.monsters) m.awake = true;
      this.say('An alarm blares! The whole floor is awake.', '#ff9e64');
    } else {
      this.say('A magic rune flashes and you are whisked away!', '#c792ea');
      this.teleportPlayer();
    }
  }

  teleportPlayer() {
    const p = this.p;
    for (let k = 0; k < 400; k++) {
      const x = this.rng.int(1, W - 2), y = this.rng.int(1, H - 2);
      if (this.tile(x, y) !== T.FLOOR || this.monsterAt(x, y) || this.itemAt(x, y) || this.trapAt(x, y) || this.isMerchant(x, y)) continue;
      if (this.stairs && x === this.stairs.x && y === this.stairs.y) continue;
      if (k < 300 && this.monsters.some((m) => Math.abs(m.x - x) + Math.abs(m.y - y) < 6)) continue;
      p.x = x;
      p.y = y;
      this.emit({ t: 'teleport' });
      this.updateFov();
      return;
    }
  }

  descend() {
    const p = this.p;
    this.floor++;
    p.hp = Math.min(p.maxhp, p.hp + Math.floor(p.maxhp / 4));
    this.buildLevel();
    const th = this.theme();
    this.say(`You descend to floor ${this.floor} (${th.name}).`, '#ebcb8b');
    if (this.floor === 5) this.say('You hear the Goblin King holding court nearby...', '#ffd54f');
    if (this.merchant) this.say('A merchant has set up shop on this floor.', '#ffd54f');
    if (this.tiles.includes(T.LOCKED)) this.say('Somewhere on this floor lies a locked vault.', '#ffd54f');
    if (this.floor === MAX_FLOOR) this.say('The air is scorching. The dragon is near!', '#ff5555');
    this.emit({ t: 'descend' });
  }

  pickup() {
    const p = this.p;
    const o = this.itemAt(p.x, p.y);
    if (!o) return;
    const it = o.item;
    if (it.kind === 'gold') {
      const g = Math.round(it.amount * p.goldMul);
      p.gold += g;
      this.items.splice(this.items.indexOf(o), 1);
      this.say(`You find ${g} gold.`, '#ffd54f');
      this.emit({ t: 'gold', n: g, x: p.x, y: p.y });
    } else if (it.kind === 'key') {
      p.keys++;
      this.items.splice(this.items.indexOf(o), 1);
      this.say('You found the vault key!', '#ffd54f');
      this.emit({ t: 'pickup' });
    } else if (p.bag.length < BAG_SIZE) {
      p.bag.push(it);
      this.items.splice(this.items.indexOf(o), 1);
      this.say(`You pick up the ${itemName(it)}.`, '#4dd0e1');
      this.emit({ t: 'pickup' });
    } else if (!o.ignored) {
      this.say(`Your bag is full. (${itemName(it)} left on the floor)`);
      o.ignored = true;
    }
  }

  // ---------------------------------------------------------------- monsters
  endTurn() {
    if (this.over) return;
    const p = this.p;
    this.turn++;
    if (p.cd > 0) p.cd--;
    if (this.turn % this.regenEvery() === 0 && p.hp < p.maxhp) p.hp++;
    this.updateFov();
    this.monstersAct();
    if (!this.over) this.updateFov();
  }

  /** Distance from the player over tiles monsters can walk (lava excluded). */
  playerDistMap() {
    return bfs(this.tiles, this.p.x, this.p.y, (t) => t === T.FLOOR || t === T.OPEN || t === T.DOOR);
  }

  monstersAct() {
    const dist = this.playerDistMap();
    for (const m of this.monsters.slice()) {
      if (this.over) return;
      if (!this.monsters.includes(m)) continue;
      this.monsterTurn(m, dist);
    }
  }

  canEnter(m, x, y) {
    const t = this.tile(x, y);
    if (!(t === T.FLOOR || t === T.OPEN || t === T.DOOR || (t === T.LAVA && m.fire))) return false;
    if (x === this.p.x && y === this.p.y) return false;
    if (this.isMerchant(x, y)) return false;
    return !this.monsterAt(x, y);
  }

  stepMonster(m, x, y) {
    if (this.tile(x, y) === T.DOOR) {
      this.tiles[idx(x, y)] = T.OPEN;
      this.emit({ t: 'door', x, y });
      return;
    }
    m.x = x;
    m.y = y;
  }

  monsterTurn(m, dist) {
    const p = this.p;
    const md = Math.abs(m.x - p.x) + Math.abs(m.y - p.y);
    const vis = this.isVisible(m.x, m.y);
    if (m.regen && m.hp < m.maxhp) m.hp = Math.min(m.maxhp, m.hp + m.regen);

    if (!m.awake) {
      const rogue = this.cls === 'rogue';
      if (vis && md <= (rogue ? 2 : 5) && this.rng.chance(rogue ? 0.4 : 0.7)) {
        m.awake = true;
        this.emit({ t: 'wake', uid: m.uid });
        if (m.boss) this.say(m.type === 'dragon' ? 'The Dragon awakens!' : 'The Goblin King notices you!', '#ff5555');
      }
      return;
    }

    if (m.charge) {
      m.charge = false;
      if (md === 1) this.monsterHit(m, 2.2);
      else {
        this.say(`The ${m.name}'s blow smashes the empty floor.`);
        this.emit({ t: 'whiff', uid: m.uid });
      }
      return;
    }

    switch (m.ai) {
      case 'slow':
        if (this.turn % 2) return;
        break;
      case 'erratic':
        if (this.rng.chance(0.4)) {
          this.randomStep(m);
          return;
        }
        break;
      case 'coward':
        if (m.hp < m.maxhp * 0.35 && (m.fled || 0) < 5 && this.stepAway(m, dist)) {
          m.fled = (m.fled || 0) + 1;
          if (m.fled === 1) this.say(`The ${m.name} flees in panic!`);
          return;
        }
        break;
      case 'ranged':
        if (vis && md <= m.range && this.los(m.x, m.y, p.x, p.y)) {
          if (md === 1 && this.rng.chance(0.5) && this.stepAway(m, dist)) return;
          this.monsterShoot(m);
          return;
        }
        break;
      case 'heavy':
        if (md === 1 && this.rng.chance(0.55)) {
          m.charge = true;
          this.say(`The ${m.name} raises its club high! (step away)`, '#ff9e64');
          this.emit({ t: 'charge', uid: m.uid });
          return;
        }
        break;
      case 'summoner':
        m.cd--;
        if (m.cd <= 0 && vis) {
          m.cd = 7;
          let n = 0;
          for (const [dx, dy] of this.rng.shuffle(D4.slice())) {
            if (n >= 2) break;
            if (this.canEnter(m, m.x + dx, m.y + dy) && this.tile(m.x + dx, m.y + dy) !== T.DOOR) {
              const g = this.makeMonster('goblin', m.x + dx, m.y + dy);
              g.awake = true;
              g.xp = 2;
              this.monsters.push(g);
              this.emit({ t: 'summon', x: g.x, y: g.y });
              n++;
            }
          }
          if (n) {
            this.say('The Goblin King calls for his guards!', '#ffd54f');
            return;
          }
        }
        break;
      case 'dragon':
        if (this.dragonTurn(m, md, vis)) return;
        break;
      case 'fast':
        if (md > 1) {
          this.chase(m, dist);
          if (Math.abs(m.x - p.x) + Math.abs(m.y - p.y) > 1) this.chase(m, dist);
          return;
        }
        break;
      default:
        break;
    }
    this.chase(m, dist);
  }

  dragonTurn(m, md, vis) {
    const p = this.p;
    if (m.breath) {
      m.breath = false;
      m.cd = 4;
      const inRange = Math.hypot(m.x - p.x, m.y - p.y) <= 7.5;
      if (inRange && this.los(m.x, m.y, p.x, p.y)) {
        const dmg = Math.max(4, this.rng.int(11, 17) - Math.floor(this.def() / 2));
        this.emit({ t: 'breath', x0: m.x, y0: m.y, x1: p.x, y1: p.y });
        this.say(`The dragon breathes fire! (-${dmg} HP)`, '#ff5555');
        this.hurtPlayer(dmg, 'dragon fire');
      } else {
        this.emit({ t: 'breath', x0: m.x, y0: m.y, x1: p.x, y1: p.y, miss: true });
        this.say("The dragon's fire roars past you.", '#ff9e64');
      }
      return true;
    }
    m.cd--;
    if (m.cd <= 0 && vis && md > 1 && md <= 7) {
      m.breath = true;
      this.say('The dragon inhales deeply... break line of sight!', '#ff5555');
      this.emit({ t: 'charge', uid: m.uid });
      return true;
    }
    return false;
  }

  chase(m, dist) {
    const p = this.p;
    if (Math.abs(m.x - p.x) + Math.abs(m.y - p.y) === 1) {
      this.monsterHit(m, 1);
      return;
    }
    const d = dist[idx(m.x, m.y)];
    if (d > 0 && d <= 18) {
      let best = null, bestD = d;
      for (const [dx, dy] of this.rng.shuffle(D4.slice())) {
        const nx = m.x + dx, ny = m.y + dy;
        const nd = dist[idx(nx, ny)];
        if (nd >= 0 && nd < bestD && this.canEnter(m, nx, ny)) {
          best = [nx, ny];
          bestD = nd;
        }
      }
      if (best) {
        this.stepMonster(m, best[0], best[1]);
        return;
      }
    }
    if (this.rng.chance(0.5)) this.randomStep(m);
  }

  stepAway(m, dist) {
    const d = dist[idx(m.x, m.y)];
    let best = null, bestD = d;
    for (const [dx, dy] of D4) {
      const nx = m.x + dx, ny = m.y + dy;
      const nd = dist[idx(nx, ny)];
      if (nd > bestD && this.canEnter(m, nx, ny)) {
        best = [nx, ny];
        bestD = nd;
      }
    }
    if (!best) return false;
    this.stepMonster(m, best[0], best[1]);
    return true;
  }

  randomStep(m) {
    const opts = D4.map(([dx, dy]) => [m.x + dx, m.y + dy]).filter(([x, y]) => this.canEnter(m, x, y));
    if (opts.length) {
      const [x, y] = this.rng.pick(opts);
      this.stepMonster(m, x, y);
    }
  }

  monsterHit(m, mult) {
    const p = this.p;
    this.emit({ t: 'mattack', uid: m.uid });
    if (this.rng.chance(this.dodgeChance() + 0.12)) {
      this.say(`The ${m.name} misses you.`);
      this.emit({ t: 'miss' });
      return;
    }
    const dmg = Math.max(1, Math.round(this.rng.int(m.lo, m.hi) * mult) - this.def());
    this.say(`The ${m.name} ${mult > 1 ? 'smashes' : 'hits'} you for ${dmg}.`, '#ff6b6b');
    this.hurtPlayer(dmg, m.boss ? `the ${m.name}` : article(m.name));
    if (!this.over && p.armor && p.armor.affix === 'thorns') {
      this.damageMonster(m, 2, { verb: 'Thorns prick' });
    }
  }

  monsterShoot(m) {
    const p = this.p;
    this.emit({ t: 'bolt', kind: m.fire ? 'fire' : 'arrow', x0: m.x, y0: m.y, x1: p.x, y1: p.y, color: m.fire ? '#ff7043' : '#e5e9f0' });
    if (this.rng.chance(this.dodgeChance() + 0.2)) {
      this.say(`The ${m.name}'s ${m.fire ? 'fire' : 'arrow'} misses.`);
      this.emit({ t: 'miss' });
      return;
    }
    const dmg = Math.max(1, this.rng.int(m.lo, m.hi) - this.def());
    this.say(`The ${m.name} ${m.fire ? 'scorches' : 'shoots'} you for ${dmg}.`, '#ff6b6b');
    this.hurtPlayer(dmg, article(m.name));
  }

  // ---------------------------------------------------------------- pathing for tap-to-move / explore
  playerPassable(x, y, target, risky = false) {
    const t = this.tile(x, y);
    if (!this.explored[idx(x, y)]) return false;
    if (t === T.WALL) return false;
    if (t === T.LOCKED) return target && this.p.keys > 0;
    if (target) return true;
    if (t === T.LAVA && !risky) return false;
    if (this.isMerchant(x, y)) return false;
    const tr = this.trapAt(x, y);
    if (tr && tr.known && !risky) return false;
    if (this.stairs && x === this.stairs.x && y === this.stairs.y) return false;
    const m = this.monsterAt(x, y);
    if (m && this.isVisible(x, y)) return false;
    return true;
  }

  /** BFS path of [dx, dy] steps to (tx, ty) over explored tiles, or null. */
  pathTo(tx, ty) {
    const { x: sx, y: sy } = this.p;
    if (sx === tx && sy === ty) return [];
    return this.search((x, y) => x === tx && y === ty, (x, y) => x === tx && y === ty);
  }

  /** Path to the nearest unexplored edge or item. Falls back to the stairs if `toStairs`. */
  explorePath(toStairs = false) {
    if (toStairs) {
      if (!this.stairs || !this.explored[idx(this.stairs.x, this.stairs.y)]) return null;
      return this.pathTo(this.stairs.x, this.stairs.y);
    }
    const bagFull = this.p.bag.length >= BAG_SIZE;
    const goal = (x, y) => {
      const o = this.itemAt(x, y);
      if (o && !o.ignored && (!bagFull || o.item.kind === 'gold' || o.item.kind === 'key')) return true;
      return D4.some(([dx, dy]) => inBounds(x + dx, y + dy) && !this.explored[idx(x + dx, y + dy)]);
    };
    return this.search(goal, () => false);
  }

  /** BFS avoiding lava and known traps; if that finds nothing, allow them. */
  search(goal, isTarget) {
    return this.searchOnce(goal, isTarget, false) || this.searchOnce(goal, isTarget, true);
  }

  searchOnce(goal, isTarget, risky) {
    const { x: sx, y: sy } = this.p;
    const prev = new Int32Array(W * H).fill(-1);
    const start = idx(sx, sy);
    prev[start] = start;
    const q = [start];
    for (let h = 0; h < q.length; h++) {
      const c = q[h], cx = c % W, cy = (c / W) | 0;
      if (c !== start && goal(cx, cy)) {
        const path = [];
        for (let k = c; k !== start; k = prev[k]) {
          const pk = prev[k];
          path.push([(k % W) - (pk % W), ((k / W) | 0) - ((pk / W) | 0)]);
        }
        return path.reverse();
      }
      for (const [dx, dy] of D4) {
        const nx = cx + dx, ny = cy + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idx(nx, ny);
        if (prev[ni] !== -1) continue;
        const target = isTarget(nx, ny);
        if (!this.playerPassable(nx, ny, target, risky)) continue;
        prev[ni] = c;
        q.push(ni);
      }
    }
    return null;
  }
}

/** BFS distances from (sx, sy) over tiles where passable(tile) is true. -1 = unreachable. */
export function bfs(tiles, sx, sy, passable) {
  const dist = new Int32Array(W * H).fill(-1);
  const s = idx(sx, sy);
  dist[s] = 0;
  const q = [s];
  for (let h = 0; h < q.length; h++) {
    const c = q[h], cx = c % W, cy = (c / W) | 0;
    for (const [dx, dy] of D4) {
      const nx = cx + dx, ny = cy + dy;
      if (!inBounds(nx, ny)) continue;
      const ni = idx(nx, ny);
      if (dist[ni] !== -1 || !passable(tiles[ni])) continue;
      dist[ni] = dist[c] + 1;
      q.push(ni);
    }
  }
  return dist;
}
