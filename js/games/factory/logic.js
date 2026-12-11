// Tiny Factory simulation: grid, buildings, belts, machines, hub, milestones.
// Fixed 10 ticks per second; deterministic and DOM-free (tested under node).
import { Rng } from '../../core/rng.js';

export const GW = 26;
export const GH = 17;
export const TICK = 0.1;
export const BELT_SPEED = 0.25; // tiles per tick
export const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // right, down, left, up
export const BUF = 10;

export const ITEMS = {
  iron_ore: { name: 'Iron ore', color: '#8fa3b8', value: 1, shape: 'rock' },
  copper_ore: { name: 'Copper ore', color: '#d9864a', value: 1, shape: 'rock' },
  coal: { name: 'Coal', color: '#3a3a3a', value: 1, shape: 'rock' },
  stone: { name: 'Stone', color: '#b8a888', value: 1, shape: 'rock' },
  iron_plate: { name: 'Iron plate', color: '#cfd8dc', value: 3, shape: 'plate' },
  copper_plate: { name: 'Copper plate', color: '#ff9e64', value: 3, shape: 'plate' },
  brick: { name: 'Brick', color: '#c0573f', value: 3, shape: 'plate' },
  wire: { name: 'Copper wire', color: '#ffb74d', value: 2, shape: 'wire' },
  gear: { name: 'Gear', color: '#90a4ae', value: 8, shape: 'gear' },
  circuit: { name: 'Circuit', color: '#66bb6a', value: 20, shape: 'chip' },
  engine: { name: 'Engine', color: '#4dd0e1', value: 120, shape: 'engine' },
};

export const ORES = { iron: 'iron_ore', copper: 'copper_ore', coal: 'coal', stone: 'stone' };

export const BUILDINGS = {
  belt: { name: 'Belt', cost: 2, icon: '➡️' },
  miner: { name: 'Miner', cost: 20, icon: '⛏️' },
  smelter: { name: 'Smelter', cost: 30, icon: '🔥' },
  assembler: { name: 'Assembler', cost: 60, icon: '⚙️' },
  splitter: { name: 'Splitter', cost: 10, icon: '🔀' },
};

export const SMELT = {
  iron_ore: { out: 'iron_plate', t: 1.6 },
  copper_ore: { out: 'copper_plate', t: 1.6 },
  stone: { out: 'brick', t: 2.0, unlock: 'brick' },
};

export const RECIPES = {
  gear: { name: 'Gear', in: { iron_plate: 2 }, out: 'gear', n: 1, t: 2 },
  wire: { name: 'Copper wire', in: { copper_plate: 1 }, out: 'wire', n: 2, t: 1 },
  circuit: { name: 'Circuit', in: { iron_plate: 1, wire: 3 }, out: 'circuit', n: 1, t: 3 },
  engine: { name: 'Engine', in: { gear: 2, circuit: 2, brick: 2 }, out: 'engine', n: 1, t: 6 },
};

export const MILESTONES = [
  { item: 'iron_ore', n: 15, unlock: ['smelter'], hint: 'Place a Miner on iron ore and belt it into the Hub.' },
  { item: 'iron_plate', n: 30, unlock: ['assembler'], hint: 'Smelters turn ore into plates but burn coal: feed them both.' },
  { item: 'gear', n: 20, unlock: ['splitter', 'wire'], hint: 'An Assembler makes gears from 2 iron plates.' },
  { item: 'copper_plate', n: 30, unlock: [], hint: 'Mine and smelt copper (the orange ore).' },
  { item: 'wire', n: 60, unlock: ['circuit'], hint: 'Switch an Assembler to the wire recipe.' },
  { item: 'circuit', n: 25, unlock: ['brick', 'engine'], hint: 'Circuits need 1 iron plate and 3 wire.' },
  { item: 'brick', n: 30, unlock: [], hint: 'Smelt stone into bricks.' },
  { item: 'engine', n: 8, unlock: [], hint: 'Engines need 2 gears, 2 circuits and 2 bricks.' },
];

const MACHINE = new Set(['miner', 'smelter', 'assembler']);

export class Factory {
  static create(seed = (Math.random() * 4294967296) >>> 0) {
    const f = new Factory();
    f.init(seed);
    return f;
  }

  static load(obj) {
    const f = new Factory();
    f.seed = obj.seed;
    f.ore = obj.ore;
    f.money = obj.money;
    f.delivered = obj.delivered;
    f.totalValue = obj.totalValue;
    f.milestone = obj.milestone;
    f.unlocked = new Set(obj.unlocked);
    f.tick = obj.tick;
    f.recent = obj.recent || [];
    f.events = [];
    f.grid = new Array(GW * GH).fill(null);
    f.placeHub(obj.hub.x, obj.hub.y);
    for (const b of obj.buildings) {
      f.grid[b.y * GW + b.x] = b;
    }
    return f;
  }

  serialize() {
    return JSON.parse(JSON.stringify({
      seed: this.seed, ore: this.ore, money: this.money, delivered: this.delivered, totalValue: this.totalValue,
      milestone: this.milestone, unlocked: [...this.unlocked], tick: this.tick, recent: this.recent.slice(-300),
      hub: { x: this.hub.x, y: this.hub.y }, buildings: this.buildings(),
    }));
  }

  init(seed) {
    this.seed = seed;
    const r = new Rng(seed);
    this.ore = new Array(GW * GH).fill(null);
    this.grid = new Array(GW * GH).fill(null);
    this.events = [];
    const hx = Math.floor(GW / 2) - 1, hy = Math.floor(GH / 2) - 1;
    this.placeHub(hx, hy);
    const blob = (kind, cx, cy, size) => {
      cx += r.int(-1, 1);
      cy += r.int(-1, 1);
      for (let y = cy - 3; y <= cy + 3; y++) {
        for (let x = cx - 3; x <= cx + 3; x++) {
          if (!this.inside(x, y) || this.grid[y * GW + x]) continue;
          const d = Math.hypot(x - cx, (y - cy) * 1.2) + r.range(-0.6, 0.6);
          if (d <= size) this.ore[y * GW + x] = kind;
        }
      }
    };
    blob('iron', 5, 4, 2.4);
    blob('coal', 5, 12, 2.1);
    blob('copper', 20, 4, 2.3);
    blob('stone', 21, 12, 2.1);
    blob('iron', 13, 1, 1.3);
    this.money = 150;
    this.delivered = {};
    this.totalValue = 0;
    this.milestone = 0;
    this.unlocked = new Set(['belt', 'miner', 'gear']);
    this.tick = 0;
    this.recent = [];
  }

  placeHub(x, y) {
    this.hub = { type: 'hub', x, y, w: 3, h: 3 };
    for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) this.grid[(y + dy) * GW + x + dx] = this.hub;
  }

  inside(x, y) {
    return x >= 0 && y >= 0 && x < GW && y < GH;
  }

  at(x, y) {
    return this.inside(x, y) ? this.grid[y * GW + x] : null;
  }

  oreAt(x, y) {
    return this.inside(x, y) ? this.ore[y * GW + x] : null;
  }

  buildings() {
    const out = [];
    for (const b of this.grid) if (b && b.type !== 'hub') out.push(b);
    return out;
  }

  emit(e) {
    this.events.push(e);
  }

  drainEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  score() {
    return this.totalValue + this.milestone * 500;
  }

  goal() {
    return MILESTONES[this.milestone] || null;
  }

  // ---------------------------------------------------------------- building
  /** Returns an error string, or '' if the building can go here. */
  placeError(type, x, y) {
    if (!this.inside(x, y)) return 'Out of bounds';
    if (!this.unlocked.has(type)) return 'Locked: complete more goals';
    if (this.at(x, y)) return 'Something is already there';
    if (type === 'miner' && !this.oreAt(x, y)) return 'Miners must go on ore';
    if (this.money < BUILDINGS[type].cost) return 'Not enough money';
    return '';
  }

  place(type, x, y, dir = 0) {
    if (this.placeError(type, x, y)) return false;
    this.money -= BUILDINGS[type].cost;
    const b = { type, x, y, dir };
    if (type === 'belt' || type === 'splitter') Object.assign(b, { item: null, p: 0, toggle: 0 });
    if (type === 'miner') Object.assign(b, { t: 0, out: null });
    if (type === 'smelter') Object.assign(b, { inv: {}, coal: 0, fuel: 0, t: 0, cur: null, out: [] });
    if (type === 'assembler') Object.assign(b, { recipe: 'gear', inv: {}, t: 0, cur: null, out: [] });
    this.grid[y * GW + x] = b;
    this.emit({ t: 'build', x, y });
    return true;
  }

  rotate(x, y, dir = null) {
    const b = this.at(x, y);
    if (!b || b.type === 'hub') return false;
    b.dir = dir === null ? (b.dir + 1) % 4 : dir;
    return true;
  }

  remove(x, y) {
    const b = this.at(x, y);
    if (!b || b.type === 'hub') return false;
    this.grid[y * GW + x] = null;
    this.money += BUILDINGS[b.type].cost;
    this.emit({ t: 'remove', x, y });
    return true;
  }

  setRecipe(x, y, id) {
    const b = this.at(x, y);
    if (!b || b.type !== 'assembler' || !this.unlocked.has(id)) return false;
    if (b.recipe !== id) {
      b.recipe = id;
      b.inv = {};
      b.cur = null;
      b.t = 0;
    }
    return true;
  }

  // ---------------------------------------------------------------- moving items
  /** Can building `b` take `item` arriving from the neighbour on side `side` (0..3 as DIRS)? */
  accept(b, item, side) {
    switch (b.type) {
      case 'hub':
        this.deliver(item);
        return true;
      case 'belt':
      case 'splitter':
        if (b.item || side === b.dir) return false;
        if (b.type === 'splitter' && side !== (b.dir + 2) % 4) return false;
        b.item = item;
        b.p = side === (b.dir + 2) % 4 ? 0 : 0.4;
        this.done.add(b);
        return true;
      case 'smelter': {
        if (side === b.dir) return false;
        if (item === 'coal') {
          if (b.coal >= BUF) return false;
          b.coal++;
          return true;
        }
        const s = SMELT[item];
        if (!s || (s.unlock && !this.unlocked.has(s.unlock)) || (b.inv[item] || 0) >= BUF) return false;
        b.inv[item] = (b.inv[item] || 0) + 1;
        return true;
      }
      case 'assembler': {
        if (side === b.dir) return false;
        const r = RECIPES[b.recipe];
        const need = r.in[item];
        if (!need || (b.inv[item] || 0) >= need * 2 + 2) return false;
        b.inv[item] = (b.inv[item] || 0) + 1;
        return true;
      }
      default:
        return false;
    }
  }

  /** Push from building b out of side `dir`. */
  pushOut(b, dir, item) {
    const [dx, dy] = DIRS[dir];
    const t = this.at(b.x + dx, b.y + dy);
    if (!t || t === b) return false;
    if ((t.type === 'belt' || t.type === 'splitter') && t.item && !this.done.has(t)) this.advance(t);
    return this.accept(t, item, (dir + 2) % 4);
  }

  advance(b) {
    if (this.done.has(b)) return;
    this.done.add(b);
    if (!b.item) return;
    if (b.p < 1) {
      b.p = Math.min(1, b.p + BELT_SPEED);
      if (b.p < 1) return;
    }
    if (b.type === 'belt') {
      if (this.pushOut(b, b.dir, b.item)) {
        b.item = null;
        b.p = 0;
      }
      return;
    }
    // splitter: rotate between left, forward and right
    const outs = [(b.dir + 3) % 4, b.dir, (b.dir + 1) % 4];
    for (let k = 0; k < 3; k++) {
      const i = (b.toggle + k) % 3;
      if (this.pushOut(b, outs[i], b.item)) {
        b.item = null;
        b.p = 0;
        b.toggle = (i + 1) % 3;
        return;
      }
    }
  }

  deliver(item) {
    this.delivered[item] = (this.delivered[item] || 0) + 1;
    const v = ITEMS[item].value;
    this.money += v;
    this.totalValue += v;
    this.recent.push([this.tick, item]);
    if (this.recent.length > 2000) this.recent.splice(0, 1000);
    const g = this.goal();
    if (g && g.item === item && this.delivered[item] >= g.n) {
      this.milestone++;
      for (const u of g.unlock) this.unlocked.add(u);
      this.emit({ t: 'milestone', index: this.milestone, unlock: g.unlock, done: this.milestone >= MILESTONES.length });
    }
  }

  /** Items of a kind delivered per minute over the last 30 seconds. */
  rate(item) {
    const since = this.tick - 300;
    let n = 0;
    for (let i = this.recent.length - 1; i >= 0 && this.recent[i][0] > since; i--) if (this.recent[i][1] === item) n++;
    return n * 2;
  }

  // ---------------------------------------------------------------- simulation
  step() {
    this.tick++;
    this.done = new Set();
    const all = this.buildings();
    for (const b of all) {
      if (b.type === 'miner') this.stepMiner(b);
      else if (b.type === 'smelter') this.stepSmelter(b);
      else if (b.type === 'assembler') this.stepAssembler(b);
    }
    for (const b of all) if (b.type === 'belt' || b.type === 'splitter') this.advance(b);
  }

  stepMiner(b) {
    b.t += TICK;
    if (!b.out && b.t >= 1.6) {
      b.out = ORES[this.oreAt(b.x, b.y)];
      b.t = 0;
    }
    if (b.out && this.pushOut(b, b.dir, b.out)) b.out = null;
  }

  stepSmelter(b) {
    if (!b.cur && b.out.length < 5) {
      const opts = Object.keys(b.inv).filter((k) => b.inv[k] > 0);
      if (opts.length) {
        if (b.fuel <= 0 && b.coal > 0) {
          b.coal--;
          b.fuel = 4;
        }
        if (b.fuel > 0) {
          opts.sort((a, c) => b.inv[c] - b.inv[a]);
          const k = opts[0];
          b.inv[k]--;
          b.fuel--;
          b.cur = SMELT[k].out;
          b.dur = SMELT[k].t;
          b.t = 0;
        }
      }
    }
    if (b.cur) {
      b.t += TICK;
      if (b.t >= b.dur - 1e-9) {
        b.out.push(b.cur);
        b.cur = null;
      }
    }
    if (b.out.length && this.pushOut(b, b.dir, b.out[0])) b.out.shift();
  }

  stepAssembler(b) {
    const r = RECIPES[b.recipe];
    if (!b.cur && b.out.length < 5 && Object.entries(r.in).every(([k, n]) => (b.inv[k] || 0) >= n)) {
      for (const [k, n] of Object.entries(r.in)) b.inv[k] -= n;
      b.cur = r.out;
      b.t = 0;
    }
    if (b.cur) {
      b.t += TICK;
      if (b.t >= r.t - 1e-9) {
        for (let k = 0; k < r.n; k++) b.out.push(b.cur);
        b.cur = null;
      }
    }
    if (b.out.length && this.pushOut(b, b.dir, b.out[0])) b.out.shift();
  }

  isMachine(b) {
    return b && MACHINE.has(b.type);
  }
}
