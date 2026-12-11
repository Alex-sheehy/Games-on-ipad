// Tower defense rules, ported from the terminal hub. Fixed 0.1 s ticks. No DOM.
import { Rng } from '../../core/rng.js';

export const TW = 24, TH = 11, MAX_WAVE = 15, DT = 0.1;
export const WAYPOINTS = [[0, 1], [20, 1], [20, 5], [3, 5], [3, 9], [23, 9]];

export const TOWERS = {
  arrow: { label: 'Arrow', cost: 50, dmg: 3, cd: 5, rng: 3.2, color: '#81c784', icon: '🏹' },
  cannon: { label: 'Cannon', cost: 100, dmg: 9, cd: 14, rng: 3.0, splash: 1.4, color: '#ff9e64', icon: '💣' },
  frost: { label: 'Frost', cost: 75, dmg: 1, cd: 8, rng: 2.7, slow: true, color: '#4dd0e1', icon: '❄️' },
};
export const ORDER = ['arrow', 'cannon', 'frost'];

export const ENEMIES = {
  grunt: { hp: 12, speed: 1.6, reward: 4, dmg: 1, color: '#e06c75', r: 0.26 },
  fast: { hp: 8, speed: 3.2, reward: 5, dmg: 1, color: '#ffd54f', r: 0.2 },
  tank: { hp: 70, speed: 1.0, reward: 11, dmg: 2, color: '#b48ead', r: 0.34 },
  boss: { hp: 400, speed: 0.9, reward: 60, dmg: 5, color: '#ff5555', r: 0.42 },
};

export function buildPath(wp = WAYPOINTS) {
  const pts = [wp[0].slice()];
  for (let i = 0; i + 1 < wp.length; i++) {
    let [x, y] = wp[i];
    const [x2, y2] = wp[i + 1];
    while (x !== x2 || y !== y2) {
      if (x !== x2) x += x2 > x ? 1 : -1;
      else y += y2 > y ? 1 : -1;
      pts.push([x, y]);
    }
  }
  return pts;
}

export const PATH = buildPath();
const PATH_SET = new Set(PATH.map(([x, y]) => y * TW + x));
export const onPath = (x, y) => PATH_SET.has(y * TW + x);

export class TD {
  constructor(seed) {
    this.rng = new Rng(seed);
    this.gold = 130;
    this.lives = 20;
    this.wave = 0;
    this.cleared = 0;
    this.kills = 0;
    this.countdown = 100;
    this.queue = [];
    this.enemies = [];
    this.towers = new Map();
    this.ticks = 0;
    this.over = false;
    this.won = false;
    this.score = 0;
    this.events = [];
    this.nextId = 1;
  }

  key(x, y) {
    return y * TW + x;
  }

  towerAt(x, y) {
    return this.towers.get(this.key(x, y)) || null;
  }

  range(tw) {
    return TOWERS[tw.kind].rng + 0.3 * (tw.lvl - 1);
  }

  upgradeCost(tw) {
    return Math.floor(TOWERS[tw.kind].cost * 0.8 * tw.lvl);
  }

  sellValue(tw) {
    return Math.floor(tw.spent * 0.6);
  }

  epos(e) {
    const i = Math.floor(e.pos);
    if (i >= PATH.length - 1) return PATH[PATH.length - 1];
    const f = e.pos - i;
    const [x0, y0] = PATH[i], [x1, y1] = PATH[i + 1];
    return [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f];
  }

  /** Why a tower can't be built here, or null. */
  buildError(kind, x, y) {
    if (x < 0 || y < 0 || x >= TW || y >= TH) return 'Out of bounds';
    if (onPath(x, y)) return "You can't build on the path.";
    if (this.towerAt(x, y)) return 'There is already a tower here.';
    if (this.gold < TOWERS[kind].cost) return `${TOWERS[kind].label} costs $${TOWERS[kind].cost}.`;
    return null;
  }

  build(kind, x, y) {
    if (this.over || this.buildError(kind, x, y)) return false;
    const st = TOWERS[kind];
    this.gold -= st.cost;
    this.towers.set(this.key(x, y), { kind, x, y, lvl: 1, cd: 0, spent: st.cost, aim: 0 });
    this.events.push({ t: 'build', x, y });
    return true;
  }

  upgrade(x, y) {
    const tw = this.towerAt(x, y);
    if (!tw || this.over) return 'No tower here.';
    if (tw.lvl >= 3) return 'That tower is already at max level.';
    const cost = this.upgradeCost(tw);
    if (this.gold < cost) return `Upgrade costs $${cost}.`;
    this.gold -= cost;
    tw.lvl++;
    tw.spent += cost;
    this.events.push({ t: 'upgrade', x, y, lvl: tw.lvl });
    return null;
  }

  sell(x, y) {
    const tw = this.towerAt(x, y);
    if (!tw || this.over) return 0;
    this.towers.delete(this.key(x, y));
    const v = this.sellValue(tw);
    this.gold += v;
    this.events.push({ t: 'sell', x, y, v });
    return v;
  }

  sendNow() {
    if (!this.over && this.countdown > 1) {
      this.countdown = 1;
      this.gold += 5;
      return true;
    }
    return false;
  }

  waveList(n) {
    let lst = Array(5 + 2 * n).fill('grunt');
    if (n >= 3) lst = lst.concat(Array(n + 1).fill('fast'));
    if (n >= 4) lst = lst.concat(Array(Math.floor(n / 2)).fill('tank'));
    this.rng.shuffle(lst);
    if (n % 5 === 0) lst.push('boss');
    return lst;
  }

  startWave() {
    this.wave++;
    this.queue = this.waveList(this.wave);
    this.events.push({ t: 'wave', n: this.wave, boss: this.wave % 5 === 0 });
  }

  spawnEnemy(kind) {
    const b = ENEMIES[kind];
    const hp = b.hp * (1 + 0.35 * (this.wave - 1));
    this.enemies.push({ id: this.nextId++, kind, hp, maxhp: hp, pos: 0, prev: 0, slow: 0, speed: b.speed, reward: b.reward, dmg: b.dmg });
  }

  updateScore() {
    this.score = this.cleared * 100 + this.kills + (this.won ? this.lives * 20 : 0);
  }

  tick() {
    if (this.over) return;
    this.ticks++;
    if (this.countdown > 0) {
      this.countdown--;
      if (this.countdown === 0) this.startWave();
    } else if (this.queue.length) {
      if (this.ticks % 8 === 0) this.spawnEnemy(this.queue.shift());
    } else if (!this.enemies.length && this.wave > 0) {
      this.cleared = this.wave;
      const bonus = 10 + this.wave * 2;
      this.gold += bonus;
      if (this.wave >= MAX_WAVE) {
        this.won = true;
        this.over = true;
        this.updateScore();
        this.events.push({ t: 'win' });
        return;
      }
      this.countdown = 80;
      this.events.push({ t: 'cleared', n: this.wave, bonus });
    }
    for (const e of this.enemies.slice()) {
      e.prev = e.pos;
      const factor = e.slow > 0 ? 0.5 : 1;
      if (e.slow > 0) e.slow--;
      e.pos += e.speed * DT * factor;
      if (e.pos >= PATH.length - 1) {
        this.enemies.splice(this.enemies.indexOf(e), 1);
        this.lives -= e.dmg;
        this.events.push({ t: 'leak', dmg: e.dmg });
        if (this.lives <= 0) {
          this.lives = 0;
          this.over = true;
          this.updateScore();
          this.events.push({ t: 'lose' });
          return;
        }
      }
    }
    for (const tw of this.towers.values()) {
      if (tw.cd > 0) {
        tw.cd--;
        continue;
      }
      const st = TOWERS[tw.kind], rng = this.range(tw);
      let target = null, best = -1;
      for (const e of this.enemies) {
        const [ex, ey] = this.epos(e);
        if (Math.hypot(ex - tw.x, ey - tw.y) <= rng && e.pos > best) {
          target = e;
          best = e.pos;
        }
      }
      if (!target) continue;
      const dmg = st.dmg * [1, 1.8, 2.8][tw.lvl - 1];
      tw.cd = st.cd;
      const [tx, ty] = this.epos(target);
      tw.aim = Math.atan2(ty - tw.y, tx - tw.x);
      this.events.push({ t: 'shot', kind: tw.kind, x: tw.x, y: tw.y, tx, ty });
      if (st.splash) {
        for (const e of this.enemies) {
          const [ex, ey] = this.epos(e);
          if (Math.hypot(ex - tx, ey - ty) <= st.splash) e.hp -= dmg;
        }
      } else if (st.slow) {
        for (const e of this.enemies) {
          const [ex, ey] = this.epos(e);
          if (Math.hypot(ex - tx, ey - ty) <= 1.5) {
            e.hp -= dmg;
            e.slow = 12 + 4 * tw.lvl;
          }
        }
      } else {
        target.hp -= dmg;
      }
    }
    for (const e of this.enemies.slice()) {
      if (e.hp <= 0) {
        this.enemies.splice(this.enemies.indexOf(e), 1);
        this.gold += e.reward;
        this.kills++;
        const [x, y] = this.epos(e);
        this.events.push({ t: 'kill', x, y, kind: e.kind, reward: e.reward });
      }
    }
    this.updateScore();
  }
}
