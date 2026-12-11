// Ember Rift simulation: player, enemies, bullets, waves, bosses, upgrades.
// No DOM access, so it can run under node for tests.
import { Rng } from '../../core/rng.js';
import {
  ARENA, CHARACTERS, ENEMIES, BOSSES, UPGRADES, RARITY, ROOMS_PER_ACT, ACTS, SYNERGIES,
} from './data.js';

const TAU = Math.PI * 2;
const RANK = { common: 0, rare: 1, epic: 2, legendary: 3 };
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

export class Rift {
  constructor({ char = 'ranger', meta = {}, seed } = {}) {
    this.rng = new Rng(seed);
    this.char = char;
    this.meta = meta;
    this.ups = {};
    this.bonusHp = 0;
    this.st = null;
    this.recalc();
    this.hp = this.st.maxHp;
    this.coins = meta.coin1 ? 40 : 0;
    this.act = 1;
    this.room = 0;
    this.roomType = null;
    this.kills = 0;
    this.roomsCleared = 0;
    this.bossesKilled = 0;
    this.revivesUsed = 0;
    this.shopVisited = false;
    this.time = 0;
    this.uid = 1;
    this.hitstop = 0;
    this.orbAngle = 0;
    this.state = 'idle';
    this.over = false;
    this.won = false;
    this.p = {
      x: ARENA.w / 2, y: ARENA.h / 2, r: 13, inv: 0, dash: 0, dvx: 0, dvy: 0,
      dashCharges: this.st.dashCharges, dashT: 0, fx: 1, fy: 0, fireT: 0, specialT: 2, aimA: 0,
    };
    this.enemies = [];
    this.bullets = [];
    this.ebullets = [];
    this.drops = [];
    this.marks = [];
    this.blasts = [];
    this.events = [];
    this.boss = null;
  }

  // ---------------------------------------------------------------- stats & upgrades
  recalc() {
    const st = { ...CHARACTERS[this.char].stats };
    const m = this.meta;
    if (m.hp1) st.maxHp += 1;
    if (m.hp2) st.maxHp += 1;
    if (m.dmg1) st.dmg *= 1.1;
    if (m.dmg2) st.dmg *= 1.1;
    st.maxHp += this.bonusHp;
    for (const [id, n] of Object.entries(this.ups)) for (let k = 0; k < n; k++) UPGRADES[id].apply(st);
    this.st = st;
    if (this.hp > st.maxHp) this.hp = st.maxHp;
    if (this.p && this.p.dashCharges > st.dashCharges) this.p.dashCharges = st.dashCharges;
  }

  has(id) {
    return (this.ups[id] || 0) > 0;
  }

  synergy(a, b) {
    return this.has(a) && this.has(b);
  }

  activeSynergies() {
    return SYNERGIES.filter((s) => s.ids.every((id) => this.has(id)));
  }

  rollUpgrades(n = 3, minRarity = 'common', forceLegendary = false) {
    const pool = Object.keys(UPGRADES).filter((id) => (this.ups[id] || 0) < UPGRADES[id].max && RANK[UPGRADES[id].rarity] >= RANK[minRarity]);
    const out = [];
    if (forceLegendary) {
      const legs = pool.filter((id) => UPGRADES[id].rarity === 'legendary');
      if (legs.length) out.push(this.rng.pick(legs));
    }
    while (out.length < n) {
      const left = pool.filter((id) => !out.includes(id));
      if (!left.length) break;
      out.push(this.rng.weighted(left, left.map((id) => RARITY[UPGRADES[id].rarity].weight)));
    }
    return out;
  }

  takeUpgrade(id) {
    const u = UPGRADES[id];
    if (!u || (this.ups[id] || 0) >= u.max) return false;
    const before = this.activeSynergies().length;
    this.ups[id] = (this.ups[id] || 0) + 1;
    this.recalc();
    if (u.heal) this.hp = Math.min(this.st.maxHp, this.hp + u.heal);
    if (id === 'dash') this.p.dashCharges = this.st.dashCharges;
    const syn = this.activeSynergies();
    if (syn.length > before) this.emit({ t: 'synergy', name: syn[syn.length - 1].name });
    return true;
  }

  // ---------------------------------------------------------------- room flow
  pathOptions() {
    const next = this.room + 1;
    if (next === ROOMS_PER_ACT) return ['boss'];
    if (next === 1) return this.act === 1 ? ['fight'] : ['fight', 'elite'];
    const types = ['fight', 'elite', 'treasure', 'shop', 'rest'];
    const weights = [45, 18, 9, 14, 12];
    const a = this.rng.weighted(types, weights);
    let b = a;
    for (let k = 0; k < 20 && b === a; k++) b = this.rng.weighted(types, weights);
    const opts = [a, b];
    if (next === ROOMS_PER_ACT - 2 && !this.shopVisited && !opts.includes('shop')) opts[1] = 'shop';
    if (next === ROOMS_PER_ACT - 1 && !opts.includes('rest')) opts[1] = 'rest';
    return opts;
  }

  enterRoom(type) {
    this.room++;
    this.roomType = type;
    this.enemies.length = 0;
    this.bullets.length = 0;
    this.ebullets.length = 0;
    this.marks.length = 0;
    this.blasts.length = 0;
    this.collectAll();
    this.boss = null;
    Object.assign(this.p, { x: 110, y: ARENA.h / 2, inv: 0.5, dash: 0 });
    this.p.dashCharges = this.st.dashCharges;
    if (type === 'fight' || type === 'elite') {
      this.state = 'fight';
      this.waves = this.planWaves(type);
      this.waveIdx = 0;
      this.waveT = 1.0;
      this.waveAge = 0;
    } else if (type === 'boss') {
      this.state = 'fight';
      this.waves = [];
      this.waveIdx = 0;
      this.waveT = 99;
      this.bossT = 1.4;
    } else {
      this.state = 'peace';
      if (type === 'shop') {
        this.shopVisited = true;
        this.shop = this.rollUpgrades(4).map((id) => ({ id, price: Math.round(RARITY[UPGRADES[id].rarity].price * (1 + 0.15 * (this.act - 1))), sold: false }));
      }
      if (type === 'treasure') this.coins += 25 + this.act * 10;
    }
    this.emit({ t: 'enter', type });
  }

  nextAct() {
    this.act++;
    this.room = 0;
    this.shopVisited = false;
    this.hp = this.st.maxHp;
  }

  /** Called by the view after a peaceful room's panel is done. */
  leavePeace() {
    if (this.state === 'peace') this.state = 'reward';
  }

  restHeal() {
    this.hp = this.st.maxHp;
  }

  restMaxHp() {
    this.bonusHp += 1;
    this.recalc();
    this.hp = Math.min(this.st.maxHp, this.hp + 1);
  }

  buy(i) {
    const s = this.shop && this.shop[i];
    if (!s || s.sold || this.coins < s.price || (this.ups[s.id] || 0) >= UPGRADES[s.id].max) return false;
    this.coins -= s.price;
    s.sold = true;
    this.takeUpgrade(s.id);
    return true;
  }

  buyHeal() {
    const price = 20 + this.act * 5;
    if (this.coins < price || this.hp >= this.st.maxHp) return false;
    this.coins -= price;
    this.hp = Math.min(this.st.maxHp, this.hp + 2);
    return true;
  }

  rewardOptions() {
    const t = this.roomType;
    if (t === 'boss') return this.rollUpgrades(3, 'epic', true);
    if (t === 'elite' || t === 'treasure') return this.rollUpgrades(3, 'rare');
    return this.rollUpgrades(3);
  }

  planWaves(type) {
    const r = this.rng, act = this.act, room = this.room;
    const kinds = Object.keys(ENEMIES).filter((k) => {
      const e = ENEMIES[k];
      return e.cost > 0 && e.from <= act && (act > 1 || !e.minRoom || room >= e.minRoom);
    });
    const weight = { grunt: 4, bat: 3, shooter: 2.5, dasher: 2, splitter: 2, turret: 1.2 };
    const n = type === 'elite' ? 2 : 3;
    const budget = 4 + act * 3 + room * 1.3;
    const waves = [];
    for (let w = 0; w < n; w++) {
      let b = budget * (0.75 + w * 0.25);
      const list = [];
      let turrets = 0;
      while (b > 0) {
        let k = r.weighted(kinds, kinds.map((kk) => weight[kk]));
        if (k === 'turret' && turrets >= 2) k = 'grunt';
        if (k === 'turret') turrets++;
        list.push({ type: k });
        b -= ENEMIES[k].cost;
      }
      waves.push(list);
    }
    if (type === 'elite') {
      const n2 = act >= 2 ? 2 : 1;
      for (let k = 0; k < n2; k++) waves[waves.length - 1].push({ type: r.pick(['grunt', 'shooter', 'dasher', 'splitter', 'turret'].filter((kk) => kinds.includes(kk))), elite: true });
    }
    return waves;
  }

  spawnWave(list) {
    const r = this.rng;
    list.forEach((s, i) => {
      let x, y;
      for (let k = 0; k < 30; k++) {
        x = r.range(50, ARENA.w - 50);
        y = r.range(50, ARENA.h - 50);
        if ((x - this.p.x) ** 2 + (y - this.p.y) ** 2 > 230 * 230) break;
      }
      this.marks.push({ x, y, t: 0.9 + i * 0.09, max: 0.9 + i * 0.09, type: s.type, elite: !!s.elite });
    });
  }

  makeEnemy(type, x, y, elite = false) {
    const b = ENEMIES[type];
    const hpMul = (1 + (this.act - 1) * 0.8 + Math.max(0, this.room - 1) * 0.07) * (elite ? 3.2 : 1);
    const hp = b.hp * hpMul;
    return {
      id: this.uid++, type, x, y, r: b.r * (elite ? 1.35 : 1), hp, maxhp: hp, speed: b.speed * (elite ? 0.95 : 1),
      color: b.color, elite, t: this.rng.range(0.6, 1.8), mode: 'walk', ang: 0, kx: 0, ky: 0,
      flash: 0, slowT: 0, burnT: 0, burnDps: 0, burnTick: 0, orbCd: 0, rot: this.rng.range(0, TAU), wob: this.rng.range(0, TAU),
    };
  }

  spawnBoss() {
    const b = BOSSES[this.act - 1];
    const e = {
      id: this.uid++, type: 'boss', bossIdx: this.act - 1, name: b.name, x: ARENA.w * 0.72, y: ARENA.h / 2, r: b.r,
      hp: b.hp, maxhp: b.hp, speed: b.speed, color: b.color, elite: false, boss: true,
      t: 1.5, mode: 'idle', mt: 0, step: 0, ang: 0, kx: 0, ky: 0, flash: 0, slowT: 0, burnT: 0, burnDps: 0,
      burnTick: 0, orbCd: 0, rot: 0, alpha: 1, orbit: 0, spiral: 0,
    };
    this.boss = e;
    this.enemies.push(e);
    this.emit({ t: 'boss', name: b.name });
  }

  score() {
    return this.roomsCleared * 100 + this.kills + this.bossesKilled * 500 + (this.won ? 2000 : 0);
  }

  emit(e) {
    this.events.push(e);
  }

  drainEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  // ---------------------------------------------------------------- main update
  /** input: {mx, my, dash, special, aim: {x,y}|null} */
  update(dt, input) {
    if (this.over) return;
    if (this.hitstop > 0) {
      this.hitstop -= dt;
      return;
    }
    this.time += dt;
    this.updatePlayer(dt, input);
    if (this.state === 'fight' || this.state === 'cleared') {
      this.updateWaves(dt);
      this.updateMarks(dt);
      this.updateEnemies(dt);
      this.updateBullets(dt);
      this.updateEnemyBullets(dt);
      this.updateOrbitals(dt);
      this.processBlasts();
    }
    this.updateDrops(dt);
    if (this.state === 'cleared') {
      this.clearT -= dt;
      if (this.clearT <= 0) {
        this.collectAll();
        this.state = 'reward';
        this.emit({ t: 'reward' });
      }
    }
  }

  updatePlayer(dt, inp) {
    const p = this.p, st = this.st;
    if (p.dashCharges < st.dashCharges) {
      p.dashT -= dt;
      if (p.dashT <= 0) {
        p.dashCharges++;
        p.dashT = st.dashCd;
      }
    }
    let mx = inp.mx || 0, my = inp.my || 0;
    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }
    if (len > 0.05) {
      p.fx = mx / Math.max(len, 1e-6);
      p.fy = my / Math.max(len, 1e-6);
    }
    if (inp.dash && p.dashCharges > 0 && p.dash <= 0 && this.state !== 'reward') {
      if (p.dashCharges === st.dashCharges) p.dashT = st.dashCd;
      p.dashCharges--;
      p.dash = 0.17;
      p.dvx = p.fx * st.speed * 3.6;
      p.dvy = p.fy * st.speed * 3.6;
      p.dashHit = [];
      this.emit({ t: 'dash' });
    }
    if (p.dash > 0) {
      p.dash -= dt;
      p.x += p.dvx * dt;
      p.y += p.dvy * dt;
      if (st.dashDmg) {
        for (const e of this.enemies) {
          if (!p.dashHit.includes(e.id) && dist2(e, p) < (e.r + p.r + 6) ** 2) {
            p.dashHit.push(e.id);
            this.damageEnemy(e, st.dashDmg * (st.dmg / 10), { kx: p.dvx, ky: p.dvy, src: 'dash' });
          }
        }
      }
    } else {
      p.x += mx * st.speed * dt;
      p.y += my * st.speed * dt;
    }
    p.x = Math.min(ARENA.w - p.r, Math.max(p.r, p.x));
    p.y = Math.min(ARENA.h - p.r, Math.max(p.r, p.y));
    if (p.inv > 0) p.inv -= dt;

    if (this.state !== 'fight') return;
    // auto fire
    p.fireT -= dt;
    if (p.fireT <= 0) {
      let ang = null;
      if (inp.aim) ang = Math.atan2(inp.aim.y - p.y, inp.aim.x - p.x);
      else {
        let best = null, bd = st.range * st.range;
        for (const e of this.enemies) {
          if (e.alpha === 0) continue;
          const d = dist2(e, p);
          if (d < bd) {
            bd = d;
            best = e;
          }
        }
        if (best) ang = Math.atan2(best.y - p.y, best.x - p.x);
      }
      if (ang !== null) {
        p.aimA = ang;
        this.fire(ang);
        p.fireT += 1 / st.rate;
        if (p.fireT < 0) p.fireT = 0;
      } else p.fireT = 0;
    }
    // special: nova
    p.specialT -= dt;
    if (inp.special && p.specialT <= 0) {
      p.specialT = st.specialCd;
      const n = st.nova;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        this.bullets.push(this.makeBullet(p.x, p.y, a, st.bspeed * 0.9, st.dmg * 1.6, false, 1, 0, 0.9));
      }
      this.ebullets = this.ebullets.filter((b) => dist2(b, p) > 170 * 170);
      this.emit({ t: 'nova' });
    }
  }

  makeBullet(x, y, a, speed, dmg, crit, pierce, bounce, life) {
    return { x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, speed, r: this.st.size * (crit ? 1.2 : 1), dmg, crit, pierce, bounce, life, hits: [] };
  }

  fire(angle) {
    const st = this.st, p = this.p;
    const n = st.count;
    for (let i = 0; i < n; i++) {
      const a = angle + (i - (n - 1) / 2) * st.spread + (this.char === 'brawler' ? this.rng.range(-0.06, 0.06) : 0);
      const crit = this.rng.chance(st.crit);
      this.bullets.push(this.makeBullet(p.x + Math.cos(a) * 14, p.y + Math.sin(a) * 14, a, st.bspeed, st.dmg * (crit ? st.critMult : 1), crit, st.pierce, st.bounce, st.range / st.bspeed));
    }
    this.emit({ t: 'shoot' });
  }

  updateWaves(dt) {
    if (this.state !== 'fight') return;
    if (this.roomType === 'boss') {
      if (!this.boss && this.bossT > 0) {
        this.bossT -= dt;
        if (this.bossT <= 0) this.spawnBoss();
      }
      return;
    }
    this.waveAge += dt;
    const alive = this.enemies.length;
    if (this.waveIdx < this.waves.length) {
      if (this.waveIdx === 0 || (this.marks.length === 0 && (alive <= 2 || this.waveAge > 14))) {
        this.waveT -= dt;
        if (this.waveT <= 0) {
          this.spawnWave(this.waves[this.waveIdx++]);
          this.waveT = 0.8;
          this.waveAge = 0;
          this.emit({ t: 'wave', n: this.waveIdx, of: this.waves.length });
        }
      }
    } else if (alive === 0 && this.marks.length === 0) {
      this.roomClear();
    }
  }

  roomClear() {
    this.state = 'cleared';
    this.clearT = 1.1;
    this.roomsCleared++;
    this.ebullets.length = 0;
    if (this.st.regenRoom) this.hp = Math.min(this.st.maxHp, this.hp + this.st.regenRoom);
    this.emit({ t: 'clear' });
  }

  updateMarks(dt) {
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const m = this.marks[i];
      m.t -= dt;
      if (m.t <= 0) {
        this.marks.splice(i, 1);
        this.enemies.push(this.makeEnemy(m.type, m.x, m.y, m.elite));
        this.emit({ t: 'spawn', x: m.x, y: m.y });
      }
    }
  }

  // ---------------------------------------------------------------- enemies
  updateEnemies(dt) {
    const p = this.p;
    const list = this.enemies;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (e.flash > 0) e.flash -= dt;
      if (e.orbCd > 0) e.orbCd -= dt;
      const slow = e.slowT > 0 ? 0.55 : 1;
      if (e.slowT > 0) e.slowT -= dt;
      if (e.burnT > 0) {
        e.burnT -= dt;
        e.burnTick -= dt;
        if (e.burnTick <= 0) {
          e.burnTick = 0.25;
          this.damageEnemy(e, e.burnDps * 0.25, { src: 'burn' });
          if (e.hp <= 0) {
            i--;
            continue;
          }
        }
      }
      const kd = Math.exp(-9 * dt);
      e.x += e.kx * dt;
      e.y += e.ky * dt;
      e.kx *= kd;
      e.ky *= kd;
      const dx = p.x - e.x, dy = p.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      const sp = e.speed * slow;
      switch (e.type) {
        case 'grunt':
        case 'mini':
        case 'splitter':
          e.x += (dx / d) * sp * dt;
          e.y += (dy / d) * sp * dt;
          break;
        case 'bat': {
          e.wob += dt * 6;
          const w = Math.sin(e.wob) * 0.9;
          e.x += ((dx / d) - (dy / d) * w) * sp * dt;
          e.y += ((dy / d) + (dx / d) * w) * sp * dt;
          break;
        }
        case 'shooter': {
          let f = 0;
          if (d > 310) f = 1;
          else if (d < 210) f = -1;
          e.wob += dt;
          const side = Math.sin(e.wob * 0.9) > 0 ? 1 : -1;
          e.x += ((dx / d) * f - (dy / d) * side * 0.6) * sp * dt;
          e.y += ((dy / d) * f + (dx / d) * side * 0.6) * sp * dt;
          e.t -= dt;
          if (e.t <= 0) {
            e.t = e.elite ? 1.3 : 1.9;
            const a = Math.atan2(dy, dx);
            if (e.elite) for (let k = -1; k <= 1; k++) this.shoot(e.x, e.y, a + k * 0.22, 230);
            else this.shoot(e.x, e.y, a, 230);
          }
          break;
        }
        case 'dasher':
          e.t -= dt;
          if (e.mode === 'walk') {
            e.x += (dx / d) * sp * dt;
            e.y += (dy / d) * sp * dt;
            if (e.t <= 0 && d < 460) {
              e.mode = 'aim';
              e.t = 0.6;
              e.ang = Math.atan2(dy, dx);
            }
          } else if (e.mode === 'aim') {
            if (e.t <= 0) {
              e.mode = 'dash';
              e.t = 0.45;
            }
          } else {
            e.x += Math.cos(e.ang) * 560 * slow * dt;
            e.y += Math.sin(e.ang) * 560 * slow * dt;
            if (e.t <= 0) {
              e.mode = 'walk';
              e.t = this.rng.range(1.4, 2.2);
            }
          }
          break;
        case 'turret':
          e.t -= dt;
          if (e.t <= 0) {
            e.t = 2.5;
            const n = e.elite ? 12 : 8;
            e.rot += 0.35;
            for (let k = 0; k < n; k++) this.shoot(e.x, e.y, e.rot + (k / n) * TAU, 170);
          }
          break;
        case 'boss':
          this.updateBoss(e, dt, dx, dy, d, slow);
          break;
        default:
          break;
      }
      // separation from other enemies
      for (let j = i + 1; j < list.length; j++) {
        const o = list[j];
        const sx = o.x - e.x, sy = o.y - e.y, rr = e.r + o.r;
        const dd = sx * sx + sy * sy;
        if (dd < rr * rr && dd > 0.01) {
          const dl = Math.sqrt(dd), push = (rr - dl) * 0.5;
          const ex = (sx / dl) * push, ey = (sy / dl) * push;
          const ew = e.boss ? 0 : o.boss ? 2 : 1, ow = o.boss ? 0 : e.boss ? 2 : 1;
          e.x -= ex * ew;
          e.y -= ey * ew;
          o.x += ex * ow;
          o.y += ey * ow;
        }
      }
      e.x = Math.min(ARENA.w - e.r, Math.max(e.r, e.x));
      e.y = Math.min(ARENA.h - e.r, Math.max(e.r, e.y));
      if (e.alpha !== 0 && dist2(e, p) < (e.r + p.r - 3) ** 2) this.hurtPlayer();
      if (this.over) return;
    }
  }

  shoot(x, y, a, speed, r = 6) {
    this.ebullets.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, r, life: 7 });
  }

  updateBoss(e, dt, dx, dy, d, slow) {
    const frac = e.hp / e.maxhp;
    const aim = Math.atan2(dy, dx);
    e.mt -= dt;
    if (e.bossIdx === 0) {
      // The Brute: walks at you, slams (radial burst) and charges
      const phase = frac < 0.5 ? 2 : 1;
      if (e.mode === 'idle') {
        e.x += (dx / d) * e.speed * slow * dt;
        e.y += (dy / d) * e.speed * slow * dt;
        e.t -= dt;
        if (e.t <= 0) {
          e.step++;
          e.mode = e.step % 2 ? 'slamTele' : 'chargeTele';
          e.mt = e.mode === 'slamTele' ? 0.6 : 0.7;
          e.ang = aim;
        }
      } else if (e.mode === 'slamTele' && e.mt <= 0) {
        const n = phase === 2 ? 26 : 18;
        for (let k = 0; k < n; k++) this.shoot(e.x, e.y, (k / n) * TAU + e.step * 0.1, 190, 7);
        if (phase === 2) for (let k = 0; k < 2; k++) this.enemies.push(this.makeEnemy('grunt', e.x + this.rng.range(-60, 60), e.y + this.rng.range(-60, 60)));
        this.emit({ t: 'slam', x: e.x, y: e.y });
        e.mode = 'idle';
        e.t = phase === 2 ? 1.3 : 1.9;
      } else if (e.mode === 'chargeTele' && e.mt <= 0) {
        e.mode = 'charge';
        e.mt = 0.6;
      } else if (e.mode === 'charge') {
        e.x += Math.cos(e.ang) * 620 * dt;
        e.y += Math.sin(e.ang) * 620 * dt;
        if (e.mt <= 0) {
          e.mode = 'idle';
          e.t = phase === 2 ? 1.1 : 1.6;
          if (phase === 2) for (let k = 0; k < 10; k++) this.shoot(e.x, e.y, (k / 10) * TAU, 160, 7);
        }
      }
    } else if (e.bossIdx === 1) {
      // The Hive Queen: drifts around, spirals, summons bats, aimed fans
      const phase = frac < 0.5 ? 2 : 1;
      e.orbit += dt * 0.35;
      const tx = ARENA.w / 2 + Math.cos(e.orbit) * 220, ty = ARENA.h / 2 + Math.sin(e.orbit * 1.3) * 130;
      const td = Math.hypot(tx - e.x, ty - e.y) || 1;
      e.x += ((tx - e.x) / td) * Math.min(td, e.speed * 2 * dt);
      e.y += ((ty - e.y) / td) * Math.min(td, e.speed * 2 * dt);
      if (e.mode === 'idle') {
        e.t -= dt;
        if (e.t <= 0) {
          e.step++;
          e.mode = ['spiral', 'swarm', 'aimed'][e.step % 3];
          e.mt = e.mode === 'spiral' ? 2.8 : e.mode === 'aimed' ? 1.1 : 0.4;
          e.sub = 0;
        }
      } else if (e.mode === 'spiral') {
        e.sub -= dt;
        e.spiral += dt * (phase === 2 ? 2.4 : 1.8);
        if (e.sub <= 0) {
          e.sub = 0.11;
          const arms = phase === 2 ? 5 : 3;
          for (let k = 0; k < arms; k++) this.shoot(e.x, e.y, e.spiral + (k / arms) * TAU, 175);
        }
        if (e.mt <= 0) {
          e.mode = 'idle';
          e.t = 1.0;
        }
      } else if (e.mode === 'swarm') {
        if (e.mt <= 0) {
          const n = phase === 2 ? 6 : 4;
          for (let k = 0; k < n; k++) {
            const a = (k / n) * TAU;
            this.enemies.push(this.makeEnemy('bat', e.x + Math.cos(a) * 60, e.y + Math.sin(a) * 60));
          }
          this.emit({ t: 'spawn', x: e.x, y: e.y });
          e.mode = 'idle';
          e.t = 1.2;
        }
      } else if (e.mode === 'aimed') {
        e.sub -= dt;
        if (e.sub <= 0) {
          e.sub = 0.35;
          for (let k = -2; k <= 2; k++) this.shoot(e.x, e.y, aim + k * 0.2, 240);
        }
        if (e.mt <= 0) {
          e.mode = 'idle';
          e.t = 1.0;
        }
      }
    } else {
      // The Rift Eye: teleports, fans, rings, streams; spirals when desperate
      const phase = frac < 0.3 ? 3 : frac < 0.6 ? 2 : 1;
      if (phase === 3) {
        e.spiral += dt * 1.3;
        e.sub2 = (e.sub2 || 0) - dt;
        if (e.sub2 <= 0) {
          e.sub2 = 0.22;
          for (let k = 0; k < 4; k++) this.shoot(e.x, e.y, e.spiral + (k / 4) * TAU, 140);
        }
      }
      if (e.mode === 'idle') {
        e.t -= dt;
        if (e.t <= 0) {
          e.mode = 'fadeOut';
          e.mt = 0.35;
        }
      } else if (e.mode === 'fadeOut') {
        e.alpha = Math.max(0, e.mt / 0.35);
        if (e.mt <= 0) {
          const p = this.p;
          for (let k = 0; k < 30; k++) {
            e.x = this.rng.range(80, ARENA.w - 80);
            e.y = this.rng.range(80, ARENA.h - 80);
            if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 > 260 * 260) break;
          }
          e.alpha = 0;
          e.mode = 'fadeIn';
          e.mt = 0.35;
        }
      } else if (e.mode === 'fadeIn') {
        e.alpha = Math.min(1, 1 - e.mt / 0.35);
        if (e.mt <= 0) {
          e.alpha = 1;
          e.step++;
          e.mode = ['fan', 'ring', 'stream'][e.step % 3];
          e.mt = e.mode === 'stream' ? 1.3 : 0.7;
          e.sub = 0;
          e.shots = 0;
        }
      } else if (e.mode === 'fan') {
        e.sub -= dt;
        if (e.sub <= 0 && e.shots < (phase >= 2 ? 3 : 2)) {
          e.sub = 0.3;
          e.shots++;
          for (let k = -3; k <= 3; k++) this.shoot(e.x, e.y, aim + k * 0.17, 250);
        }
        if (e.mt <= 0) this.eyeRest(e, phase);
      } else if (e.mode === 'ring') {
        e.sub -= dt;
        if (e.sub <= 0 && e.shots < (phase >= 2 ? 3 : 2)) {
          e.sub = 0.3;
          e.shots++;
          const n = 22;
          for (let k = 0; k < n; k++) this.shoot(e.x, e.y, (k + e.shots * 0.5) / n * TAU, 180);
        }
        if (e.mt <= 0) this.eyeRest(e, phase);
      } else if (e.mode === 'stream') {
        e.sub -= dt;
        if (e.sub <= 0) {
          e.sub = 0.09;
          this.shoot(e.x, e.y, aim + this.rng.range(-0.08, 0.08), 330, 5);
        }
        if (e.mt <= 0) this.eyeRest(e, phase);
      }
    }
  }

  eyeRest(e, phase) {
    e.mode = 'idle';
    e.t = phase === 1 ? 1.1 : phase === 2 ? 0.8 : 0.6;
  }

  damageEnemy(e, dmg, { crit = false, kx = 0, ky = 0, src = 'bullet' } = {}) {
    if (e.hp <= 0) return;
    const st = this.st;
    if (this.synergy('burn', 'frost') && e.burnT > 0 && e.slowT > 0) dmg *= 1.5;
    e.hp -= dmg;
    e.flash = 0.08;
    if ((kx || ky) && !e.boss && e.type !== 'turret') {
      const k = st.knock / Math.hypot(kx, ky) / (e.elite ? 2.5 : 1) * (14 / e.r);
      e.kx += kx * k;
      e.ky += ky * k;
    }
    if (src === 'bullet' || src === 'orb') {
      if (st.burn && src === 'bullet') {
        e.burnT = 3;
        e.burnDps = 5 * st.burn * (st.dmg / 10);
      }
      if (st.frost && (src === 'bullet' || this.synergy('orbital', 'frost'))) e.slowT = 1 + 0.5 * st.frost;
    }
    this.emit({ t: 'hit', x: e.x, y: e.y, dmg, crit, boss: !!e.boss, src });
    if (e.boss) this.hitstop = Math.max(this.hitstop, crit ? 0.03 : 0);
    if (e.hp <= 0) this.killEnemy(e);
  }

  killEnemy(e) {
    const i = this.enemies.indexOf(e);
    if (i < 0) return;
    this.enemies.splice(i, 1);
    this.kills++;
    const n = e.boss ? 40 : e.elite ? 10 : e.type === 'mini' ? 0 : this.rng.int(0, 2);
    for (let k = 0; k < n; k++) {
      const a = this.rng.range(0, TAU), s = this.rng.range(40, e.boss ? 260 : 140);
      this.drops.push({ x: e.x, y: e.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 14 });
    }
    if (e.type === 'splitter') {
      for (let k = 0; k < 2; k++) {
        const m = this.makeEnemy('mini', e.x + (k ? 12 : -12), e.y, false);
        m.kx = (k ? 1 : -1) * 160;
        this.enemies.push(m);
      }
    }
    if (this.st.vamp && this.rng.chance(this.st.vamp) && this.hp < this.st.maxHp) {
      this.hp++;
      this.emit({ t: 'heal', x: this.p.x, y: this.p.y });
    }
    if (this.st.volatile && !e.boss) this.blasts.push({ x: e.x, y: e.y, r: 70 + 20 * (this.st.volatile - 1), dmg: 18 * this.st.volatile * (this.st.dmg / 10) });
    this.emit({ t: 'kill', x: e.x, y: e.y, color: e.color, r: e.r, boss: !!e.boss, elite: e.elite });
    if (e.boss) this.bossDefeated();
  }

  processBlasts() {
    let guard = 0;
    while (this.blasts.length && guard++ < 50) {
      const b = this.blasts.shift();
      this.emit({ t: 'blast', x: b.x, y: b.y, r: b.r });
      for (const e of this.enemies.slice()) {
        if (dist2(e, b) < (b.r + e.r) ** 2) {
          if (this.synergy('volatile', 'burn')) {
            e.burnT = 3;
            e.burnDps = Math.max(e.burnDps, 5 * this.st.burn * (this.st.dmg / 10));
          }
          this.damageEnemy(e, b.dmg, { kx: e.x - b.x || 1, ky: e.y - b.y, src: 'blast' });
        }
      }
    }
  }

  bossDefeated() {
    this.bossesKilled++;
    this.boss = null;
    for (const e of this.enemies) this.emit({ t: 'kill', x: e.x, y: e.y, color: e.color, r: e.r });
    this.enemies.length = 0;
    this.ebullets.length = 0;
    this.marks.length = 0;
    if (this.act >= ACTS) {
      this.roomsCleared++;
      this.won = true;
      this.over = true;
      this.emit({ t: 'win' });
      return;
    }
    this.roomClear();
    this.clearT = 2.2;
  }

  // ---------------------------------------------------------------- bullets & orbitals
  nearestEnemy(x, y, maxD, exclude) {
    let best = null, bd = maxD * maxD;
    for (const e of this.enemies) {
      if (e.alpha === 0 || (exclude && exclude.includes(e.id))) continue;
      const d = (e.x - x) ** 2 + (e.y - y) ** 2;
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  updateBullets(dt) {
    const st = this.st;
    const list = this.bullets;
    for (let i = list.length - 1; i >= 0; i--) {
      const b = list[i];
      if (st.homing) {
        const t = this.nearestEnemy(b.x, b.y, 280, b.hits);
        if (t) {
          const want = Math.atan2(t.y - b.y, t.x - b.x);
          let cur = Math.atan2(b.vy, b.vx);
          let diff = ((want - cur + Math.PI * 3) % TAU) - Math.PI;
          const turn = 7 * st.homing * dt;
          cur += Math.max(-turn, Math.min(turn, diff));
          b.vx = Math.cos(cur) * b.speed;
          b.vy = Math.sin(cur) * b.speed;
        }
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      let dead = b.life <= 0 || b.x < -20 || b.y < -20 || b.x > ARENA.w + 20 || b.y > ARENA.h + 20;
      if (!dead) {
        for (const e of this.enemies) {
          if (e.alpha === 0 || b.hits.includes(e.id)) continue;
          const rr = e.r + b.r;
          if ((e.x - b.x) ** 2 + (e.y - b.y) ** 2 > rr * rr) continue;
          b.hits.push(e.id);
          this.damageEnemy(e, b.dmg, { crit: b.crit, kx: b.vx, ky: b.vy });
          if (b.bounce > 0) {
            const t = this.nearestEnemy(b.x, b.y, 320, b.hits);
            b.bounce--;
            if (t) {
              const a = Math.atan2(t.y - b.y, t.x - b.x);
              b.vx = Math.cos(a) * b.speed;
              b.vy = Math.sin(a) * b.speed;
              b.life = Math.max(b.life, 0.7);
              break;
            }
          }
          if (b.pierce > 0) {
            b.pierce--;
            continue;
          }
          dead = true;
          break;
        }
      }
      if (dead) {
        list[i] = list[list.length - 1];
        list.pop();
      }
    }
  }

  updateEnemyBullets(dt) {
    const p = this.p, list = this.ebullets;
    for (let i = list.length - 1; i >= 0; i--) {
      const b = list[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      let dead = b.life <= 0 || b.x < -30 || b.y < -30 || b.x > ARENA.w + 30 || b.y > ARENA.h + 30;
      if (!dead && (b.x - p.x) ** 2 + (b.y - p.y) ** 2 < (b.r + p.r - 4) ** 2 && p.inv <= 0 && p.dash <= 0) {
        this.hurtPlayer();
        dead = true;
      }
      if (dead) {
        list[i] = list[list.length - 1];
        list.pop();
      }
      if (this.over) return;
    }
  }

  orbitalPositions() {
    const n = this.st.orbitals, p = this.p, out = [];
    for (let k = 0; k < n; k++) {
      const a = this.orbAngle + (k / n) * TAU;
      out.push({ x: p.x + Math.cos(a) * 52, y: p.y + Math.sin(a) * 52, a });
    }
    return out;
  }

  updateOrbitals(dt) {
    if (!this.st.orbitals) return;
    this.orbAngle += dt * 3.4;
    for (const o of this.orbitalPositions()) {
      for (const e of this.enemies.slice()) {
        if (e.orbCd > 0 || e.alpha === 0) continue;
        if ((e.x - o.x) ** 2 + (e.y - o.y) ** 2 < (e.r + 10) ** 2) {
          e.orbCd = 0.35;
          this.damageEnemy(e, this.st.orbDmg * (this.st.dmg / 10), { kx: e.x - this.p.x, ky: e.y - this.p.y, src: 'orb' });
        }
      }
    }
  }

  updateDrops(dt) {
    const p = this.p, vacuum = this.state !== 'fight';
    const mag = this.st.magnet;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const c = this.drops[i];
      const dx = p.x - c.x, dy = p.y - c.y, d = Math.hypot(dx, dy) || 1;
      const fr = Math.exp(-4 * dt);
      c.vx *= fr;
      c.vy *= fr;
      if (vacuum || d < mag) {
        const pull = vacuum ? 900 : 520;
        c.vx += (dx / d) * pull * dt * 3;
        c.vy += (dy / d) * pull * dt * 3;
      }
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.life -= dt;
      if (d < p.r + 8) {
        this.coins++;
        this.drops.splice(i, 1);
        this.emit({ t: 'coin' });
      } else if (c.life <= 0) this.drops.splice(i, 1);
    }
  }

  collectAll() {
    this.coins += this.drops.length;
    this.drops.length = 0;
  }

  hurtPlayer() {
    const p = this.p;
    if (p.inv > 0 || p.dash > 0 || this.over) return;
    this.hp -= 1;
    p.inv = 1.0;
    this.hitstop = 0.07;
    this.ebullets = this.ebullets.filter((b) => dist2(b, p) > 70 * 70);
    this.emit({ t: 'hurt' });
    if (this.hp <= 0) {
      if (this.st.revive > this.revivesUsed) {
        this.revivesUsed++;
        this.hp = Math.ceil(this.st.maxHp / 2);
        p.inv = 2.2;
        this.ebullets.length = 0;
        this.emit({ t: 'revive' });
      } else {
        this.hp = 0;
        this.over = true;
        this.emit({ t: 'death' });
      }
    }
  }
}
