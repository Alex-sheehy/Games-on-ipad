// Companions: one active pet follows the hero and fights beside them in the dungeon.
// Pure logic on top of a Dungeon instance `g` (no DOM).
import { W, T } from './data.js';

const idx = (x, y) => y * W + x;

/**
 * Pet kinds. taunt: chance a monster next to the pet attacks it instead of the hero.
 * range: >1 attacks from a distance. fly: crosses lava and ignores traps.
 */
export const PETS = {
  dog: {
    name: 'Biscuit', kind: 'Dog', hp: 22, lo: 2, hi: 4, def: 1, dodge: 0.05, crit: 0.05, taunt: 0.5, color: '#d4a373',
    desc: 'A brave tank. Monsters next to Biscuit often attack him instead of you.',
  },
  hawk: {
    name: 'Skye', kind: 'Hawk', hp: 13, lo: 2, hi: 3, def: 0, dodge: 0.25, crit: 0.1, taunt: 0.25, range: 3, fly: true, sight: 3, color: '#c0a080',
    desc: 'Pecks enemies from 3 tiles away, flies over lava, and spots monsters around her.',
  },
  cat: {
    name: 'Whiskers', kind: 'Cat', hp: 15, lo: 2, hi: 5, def: 0, dodge: 0.3, crit: 0.25, taunt: 0.25, gold: 0.25, color: '#ffab40',
    desc: 'Quick and sneaky: high dodge and crits, and +25% gold found while he is with you.',
  },
  salamander: {
    name: 'Ember', kind: 'Salamander', hp: 20, lo: 3, hi: 5, def: 1, dodge: 0.1, crit: 0.08, taunt: 0.35, fire: true, cost: 500, color: '#ff7043',
    desc: 'A fire salamander. Its bite sets enemies burning, and lava does not hurt it.',
  },
};
export const PET_IDS = Object.keys(PETS);

export const petXpNeeded = (lvl) => 15 * lvl + 5 * lvl * lvl;

/** Max HP and damage of an owned pet at its current level. */
export function petStats(g, id) {
  const b = PETS[id];
  const lvl = (g.petData[id] && g.petData[id].lvl) || 1;
  const bonus = Math.floor((lvl - 1) * 0.8);
  return { ...b, lvl, maxhp: b.hp + 6 * (lvl - 1), lo: b.lo + bonus, hi: b.hi + bonus, def: b.def + Math.floor((lvl - 1) / 3) };
}

/** The pet that is with the hero right now (on the map and not knocked out), or null. */
export function activePet(g) {
  return g.pet && !g.pet.ko ? g.pet : null;
}

/** Put the active pet on the map next to the hero (new floor, town, or when it got lost). */
export function placePet(g) {
  if (!g.activePet) {
    g.pet = null;
    return;
  }
  const st = petStats(g, g.activePet);
  if (!g.pet || g.pet.id !== g.activePet) g.pet = { id: g.activePet, x: g.p.x, y: g.p.y, hp: st.maxhp, ko: false };
  if (g.pet.ko) return;
  const spot = freeNear(g, g.p.x, g.p.y);
  if (spot) {
    g.pet.x = spot[0];
    g.pet.y = spot[1];
  } else {
    g.pet.x = g.p.x;
    g.pet.y = g.p.y;
  }
}

const D8 = [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]];
const D4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];

function freeNear(g, x, y) {
  for (let r = 1; r <= 3; r++) {
    for (const [dx, dy] of D8) {
      const nx = x + dx * r, ny = y + dy * r;
      if (petCanEnter(g, nx, ny)) return [nx, ny];
    }
  }
  return null;
}

export function petCanEnter(g, x, y) {
  if (!g.walkable(x, y)) return false;
  if (x === g.p.x && y === g.p.y) return false;
  if (g.monsterAt(x, y) || g.npcAt(x, y) || g.isMerchant(x, y)) return false;
  if (g.zone === 'dungeon') {
    const t = g.tile(x, y);
    const b = PETS[g.pet.id];
    if (t === T.LAVA && !b.fly && !b.fire) return false;
    if (g.stairs && x === g.stairs.x && y === g.stairs.y) return false;
  }
  return true;
}

/** The pet's turn: attack the nearest awake enemy it can reach, otherwise stay close to the hero. */
export function petTurn(g, playerDist) {
  const pet = activePet(g);
  if (!pet) return;
  const st = petStats(g, pet.id);
  const p = g.p;
  const far = Math.abs(pet.x - p.x) + Math.abs(pet.y - p.y);
  // lost (teleport, blink, stairs): catch up
  if (far > 9 || playerDist[idx(pet.x, pet.y)] < 0) {
    placePet(g);
    return;
  }
  if (g.zone === 'dungeon') {
    const foes = g.monsters
      .filter((m) => m.awake && g.isVisible(m.x, m.y) && Math.abs(m.x - pet.x) + Math.abs(m.y - pet.y) <= 7)
      .sort((a, b) => Math.abs(a.x - pet.x) + Math.abs(a.y - pet.y) - (Math.abs(b.x - pet.x) + Math.abs(b.y - pet.y)));
    const reach = st.range || 1;
    const inReach = foes.find((m) => (reach > 1
      ? Math.hypot(m.x - pet.x, m.y - pet.y) <= reach + 0.5 && g.los(pet.x, pet.y, m.x, m.y)
      : Math.abs(m.x - pet.x) + Math.abs(m.y - pet.y) === 1));
    if (inReach) {
      petAttack(g, pet, st, inReach);
      return;
    }
    // close in on an enemy near the hero (but never wander far from them)
    const target = foes.find((m) => Math.abs(m.x - p.x) + Math.abs(m.y - p.y) <= 6);
    if (target && stepToward(g, pet, target.x, target.y)) return;
  }
  if (far > 2) stepAlong(g, pet, playerDist);
}

function petAttack(g, pet, st, m) {
  const crit = !m.awake || g.rng.chance(st.crit);
  const dmg = g.rng.int(st.lo, st.hi) * (crit ? 2 : 1);
  g.emit({ t: 'petattack', x: m.x, y: m.y, ranged: (st.range || 1) > 1 });
  g.damageMonster(m, dmg, { crit, verb: `${st.name} ${st.range ? 'swoops at' : 'bites'}` });
  if (st.fire && g.monsters.includes(m) && g.rng.chance(0.5)) g.ignite(m, 3);
}

/** One step along the shortest free path to (tx, ty), going around the hero and other monsters. */
function stepToward(g, pet, tx, ty) {
  const dist = new Int32Array(g.tiles.length).fill(-1);
  const start = idx(tx, ty), goal = idx(pet.x, pet.y);
  dist[start] = 0;
  const q = [start];
  for (let h = 0; h < q.length && dist[goal] < 0; h++) {
    const c = q[h], cx = c % W, cy = (c / W) | 0;
    if (dist[c] > 14) break;
    for (const [dx, dy] of D4) {
      const nx = cx + dx, ny = cy + dy, ni = idx(nx, ny);
      if (nx < 0 || nx >= W || ni < 0 || ni >= dist.length || dist[ni] !== -1) continue;
      if (ni !== goal && !petCanEnter(g, nx, ny)) continue;
      dist[ni] = dist[c] + 1;
      q.push(ni);
    }
  }
  if (dist[goal] < 0) return false;
  for (const [dx, dy] of g.rng.shuffle(D4.slice())) {
    const nx = pet.x + dx, ny = pet.y + dy, ni = idx(nx, ny);
    if (dist[ni] >= 0 && dist[ni] < dist[goal] && (ni === start || petCanEnter(g, nx, ny))) {
      if (ni === start) return false;
      pet.x = nx;
      pet.y = ny;
      return true;
    }
  }
  return false;
}

/** Step down the hero's distance map (follows around corners). */
function stepAlong(g, pet, dist) {
  const d0 = dist[idx(pet.x, pet.y)];
  let best = null, bestD = d0;
  for (const [dx, dy] of D4) {
    const nx = pet.x + dx, ny = pet.y + dy;
    const nd = dist[idx(nx, ny)];
    if (nd >= 1 && nd < bestD && petCanEnter(g, nx, ny)) {
      best = [nx, ny];
      bestD = nd;
    }
  }
  if (best) {
    pet.x = best[0];
    pet.y = best[1];
  }
}

/** A monster attacks the pet. */
export function hurtPet(g, m, mult = 1) {
  const pet = activePet(g);
  if (!pet) return;
  const st = petStats(g, pet.id);
  g.emit({ t: 'mattack', uid: m.uid, tx: pet.x, ty: pet.y });
  if (g.rng.chance(st.dodge + 0.1)) {
    g.say(`${st.name} dodges the ${m.name}.`);
    g.emit({ t: 'petmiss', x: pet.x, y: pet.y });
    return;
  }
  const dmg = Math.max(1, Math.round(g.rng.int(m.lo, m.hi) * mult) - st.def);
  pet.hp -= dmg;
  g.emit({ t: 'pethurt', x: pet.x, y: pet.y, dmg });
  if (pet.hp <= 0) {
    pet.hp = 0;
    pet.ko = true;
    g.say(`${st.name} is knocked out and limps home to rest.`, '#ff9e64');
    g.emit({ t: 'petko', x: pet.x, y: pet.y });
  } else {
    g.say(`The ${m.name} hits ${st.name} for ${dmg}.`, '#ffab91');
  }
}

/** Kill xp shared with the pet. */
export function petGainXp(g, n) {
  const pet = activePet(g);
  if (!pet) return;
  const d = g.petData[pet.id];
  d.xp += Math.max(1, Math.round(n / 2));
  while (d.xp >= petXpNeeded(d.lvl)) {
    d.xp -= petXpNeeded(d.lvl);
    d.lvl++;
    const st = petStats(g, pet.id);
    pet.hp = st.maxhp;
    g.say(`${st.name} grows stronger! (pet level ${d.lvl})`, '#ffd54f');
    g.emit({ t: 'petlevel', x: pet.x, y: pet.y });
  }
}
