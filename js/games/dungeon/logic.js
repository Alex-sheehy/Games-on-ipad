// Dungeon rules: generation, field of view, combat, monster AI, items.
// Pure logic (no DOM) so it can be unit tested with node --test.
// Rendering code reads state and drains `events` for animations.
import { Rng } from '../../core/rng.js';
import {
  W, H, MAX_FLOOR, FOV_RADIUS, T, SOLID, THEMES, themeFor, MONSTERS, BOSSES, WEAPONS, ARMORS, BOWS,
  CONSUMABLES, CLASSES, ABILITIES, PERKS, PERK_IDS, SPELLS, SPELL_IDS, RARITIES, RARITY_IDS, AFFIXES, STATS,
  UNIQUES, UNIQUE_IDS, SLOTS, SLOT_OF, WAND_NAMES, SAVE_VERSION, BASE_BAG, STASH_SIZE, DEATH_GOLD_LOSS,
  WAYSTONE_FLOORS, TOWN_NAME, TRAINING, REFORGE_COST, POISON_TURNS, ELITE_FLOOR, ELITE_CHANCE, ELITES, ELITE_IDS,
  BOSS_INFO, SHRINE_BUFFS, SHRINE_IDS, DIFFICULTIES,
} from './data.js';
import { buildTown, TOWN_SPAWN, WELL_POS, NPCS, shopItems } from './town.js';
import { PETS, petStats, placePet, petTurn, hurtPet, petGainXp, activePet } from './pets.js';
import { QITEMS, QUESTS, LORE, questsOnFloor, questsOnKill, questsOnPickup, questState, rollBounty } from './quests.js';

export const idx = (x, y) => y * W + x;
const inBounds = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
const D4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const D8 = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
export const BAG_SIZE = BASE_BAG;
const article = (name) => `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const GEAR = new Set(['weapon', 'armor', 'bow', 'ring', 'amulet']);
const FEATURE_NAMES = { fountain: 'a healing fountain', shrine: 'an old shrine', chest: 'a treasure chest' };

/** "the goblin" / "Vyrnax". */
export const theName = (m) => (m.proper ? m.name : `the ${m.name}`);

// ----------------------------------------------------------------- items
export const isGear = (it) => !!it && GEAR.has(it.kind);
export const rarityOf = (it) => RARITIES[(it && it.rarity) || 'common'];

export function itemName(it) {
  if (!it) return '';
  if (it.unique) return UNIQUES[it.unique].name;
  if (isGear(it)) {
    const a = it.affixes || [];
    const pre = a[0] ? AFFIXES[a[0]].prefix + ' ' : '';
    const suf = a[1] ? ' ' + AFFIXES[a[1]].suffix : '';
    return `${pre}${it.base}${suf}`;
  }
  if (it.kind === 'gold') return `${it.amount} gold`;
  if (it.kind === 'arrows') return `${it.amount} arrow${it.amount === 1 ? '' : 's'}`;
  if (it.kind === 'key') return 'Vault Key';
  if (it.kind === 'spellbook') return `Spellbook: ${SPELLS[it.spell].name}`;
  if (it.kind === 'wand') return WAND_NAMES[it.spell];
  if (it.kind === 'quest') return QITEMS[it.q].name;
  if (it.kind === 'lore') return LORE[it.id] ? LORE[it.id].title : 'A torn page';
  return CONSUMABLES[it.kind].name;
}

/** Stat lines of a gear item: [{key, value, text}] (value is numeric, for comparisons). */
export function itemStats(it) {
  const out = [];
  if (!isGear(it)) return out;
  const add = (key, value, text) => out.push({ key, value, text: text || fmtStat(key, value) });
  if (it.kind === 'weapon') add('atk', it.atk);
  if (it.kind === 'armor') add('def', it.def);
  if (it.kind === 'bow') {
    add('dmg', (it.lo + it.hi) / 2, `Damage ${it.lo}–${it.hi}`);
    add('range', it.range, `Range ${it.range}${it.pierce ? ', pierces' : ''}`);
  }
  for (const [k, v] of Object.entries(it.mods || {})) {
    const i = out.findIndex((o) => o.key === k);
    if (i >= 0) {
      out[i].value += v;
      out[i].text = fmtStat(k, out[i].value);
    } else add(k, v);
  }
  return out;
}

export function fmtStat(key, v) {
  const s = STATS[key];
  return `${v >= 0 ? '+' : ''}${v}${s.pct ? '%' : ''} ${s.label}`;
}

export function itemDesc(it) {
  if (isGear(it)) {
    const parts = itemStats(it).map((s) => s.text);
    if (it.unique) parts.push(UNIQUES[it.unique].power);
    return parts.join(', ');
  }
  if (it.kind === 'gold') return 'Shiny.';
  if (it.kind === 'arrows') return 'Ammunition for bows.';
  if (it.kind === 'key') return 'Opens a locked vault door.';
  if (it.kind === 'spellbook') return `Learn ${SPELLS[it.spell].name}: ${SPELLS[it.spell].desc}`;
  if (it.kind === 'wand') {
    const extra = it.unique ? ` ${UNIQUES[it.unique].power}` : '';
    return `${it.charges}/${it.max} charges of ${SPELLS[it.spell].name}, no mana needed.${extra}`;
  }
  if (it.kind === 'quest') return `Quest item: ${QITEMS[it.q].desc}`;
  return CONSUMABLES[it.kind].desc;
}

/** Rough worth of an item: rarity first, then raw power. */
export function itemScore(it) {
  if (!it) return 0;
  const r = rarityOf(it).rank * 100;
  const mods = Object.keys(it.mods || {}).length * 8;
  if (it.kind === 'weapon') return r + it.atk * 10 + mods;
  if (it.kind === 'armor') return r + it.def * 10 + mods;
  if (it.kind === 'bow') return r + (it.lo + it.hi) * 5 + it.range + mods;
  if (it.kind === 'ring' || it.kind === 'amulet') return r + mods;
  if (it.kind === 'wand') return 60 + r;
  return 0;
}

export function itemPrice(it, floor) {
  const f = floor;
  switch (it.kind) {
    case 'potion': return 20 + f * 3;
    case 'mana': return 18 + f * 3;
    case 'fireball': case 'teleport': case 'mapping': return 30 + f * 3;
    case 'elixir': return 90 + f * 4;
    case 'portal': return 25 + f * 2;
    case 'quest': return 0;
    case 'arrows': return 2 * it.amount;
    case 'spellbook': return 70 + f * 5;
    case 'wand': return 60 + f * 4;
    default: {
      const rank = rarityOf(it).rank;
      return 25 + Math.round((itemScore(it) - rank * 100) * 0.9) + rank * 45;
    }
  }
}

/** What a shop pays for an item. */
export function sellPrice(it, floor) {
  if (it.kind === 'quest') return 0;
  return Math.max(1, Math.floor(itemPrice(it, floor) * 0.4));
}

function weaponByName(name) {
  const b = WEAPONS.find((w) => w.name === name);
  return { kind: 'weapon', base: b.name, atk: b.atk, rarity: 'common', mods: {}, affixes: [] };
}

function armorByName(name) {
  const b = ARMORS.find((w) => w.name === name);
  return { kind: 'armor', base: b.name, def: b.def, rarity: 'common', mods: {}, affixes: [] };
}

function bowByName(name) {
  const b = BOWS.find((w) => w.name === name);
  return { kind: 'bow', base: b.name, lo: b.lo, hi: b.hi, range: b.range, pierce: !!b.pierce, rarity: 'common', mods: {}, affixes: [] };
}

/** A copy of a unique item. */
export function makeUnique(id) {
  const u = UNIQUES[id];
  const it = { kind: u.kind, base: u.base || u.name, rarity: 'legendary', unique: id, mods: { ...(u.mods || {}) }, affixes: [] };
  if (u.kind === 'weapon') it.atk = u.atk;
  if (u.kind === 'armor') it.def = u.def;
  if (u.kind === 'bow') Object.assign(it, { lo: u.lo, hi: u.hi, range: u.range, pierce: !!u.pierce });
  if (u.kind === 'wand') Object.assign(it, { spell: u.spell, charges: u.charges, max: u.charges });
  return it;
}

// ------------------------------------------------------------------ game
export class Dungeon {
  /** A new hero standing in town. opts: { trained: {id: level}, gold } */
  static newHero(cls, seed, opts = {}) {
    const g = new Dungeon();
    g.init(cls, seed, opts);
    return g;
  }

  /** A new hero sent straight down to floor 1 (handy for tests and bots). */
  static newRun(cls, seed, opts = {}) {
    const g = Dungeon.newHero(cls, seed, opts);
    g.enterDungeon(1);
    g.drainEvents();
    return g;
  }

  static load(obj) {
    if (!obj || obj.version !== SAVE_VERSION) throw new Error('Old save format');
    const g = new Dungeon();
    Object.assign(g, obj);
    g.rng = new Rng(obj.rngS);
    delete g.rngS;
    g.events = [];
    // fields added after v3 saves were first written
    g.torches = g.torches || [];
    g.features = g.features || [];
    g.lore = g.lore || [];
    g.flames = g.flames || [];
    if (!DIFFICULTIES[g.difficulty]) g.difficulty = 'normal';
    g.p.poison = g.p.poison || 0;
    g.p.buff = g.p.buff || null;
    g.updateFov();
    // closed the game while lying dead: wake up in town
    if (g.over) g.respawn();
    return g;
  }

  serialize() {
    const { rng, events, seen, ...rest } = this;
    return JSON.parse(JSON.stringify({ ...rest, rngS: rng.s }));
  }

  init(cls, seed = (Math.random() * 4294967296) >>> 0, opts = {}) {
    const c = CLASSES[cls];
    this.version = SAVE_VERSION;
    this.difficulty = DIFFICULTIES[opts.difficulty] ? opts.difficulty : 'normal';
    this.rng = new Rng(seed);
    this.seed = seed;
    this.cls = cls;
    this.zone = 'town';
    this.floor = 0;
    this.deepest = 0;
    this.waystones = [];
    this.turn = 0;
    this.over = false;
    this.won = false;
    this.deathBy = '';
    this.deaths = 0;
    this.uid = 1;
    this.log = [];
    this.events = [];
    this.uniques = [];
    this.bossKills = 0;
    this.killsBy = {};
    this.best = null;
    this.bookSeen = false;
    // town life
    this.quests = {};
    this.flags = {};
    this.trained = {};
    this.stash = [];
    this.shops = {};
    this.petData = {};
    this.activePet = null;
    this.pet = null;
    this.bounty = null;
    this.bountiesDone = 0;
    this.torches = [];
    this.features = [];
    this.lore = [];
    this.p = {
      x: 0, y: 0, hp: c.hp, maxhp: c.hp, lvl: 1, xp: 0,
      baseAtk: c.atk, baseDef: c.def, crit: c.crit, dodge: c.dodge,
      gold: 30 + (opts.gold || 0), kills: 0, keys: 0,
      mp: c.mp, maxmp: c.mp, mpEvery: c.mpEvery, mpT: 0, spells: c.spells.slice(), surge: false,
      weapon: weaponByName(c.weapon),
      armor: c.armor ? armorByName(c.armor) : null,
      ranged: c.bow ? bowByName(c.bow) : null,
      ring: null, amulet: null,
      arrows: c.arrows || 0,
      bag: [{ kind: 'potion' }, { kind: 'potion' }, { kind: 'portal' }],
      cd: 0, empowered: false, perks: {},
      potMul: 1, regenEvery: 10, goldMul: 1, killHeal: 0, cdBonus: 0,
      bagBonus: 0, spellBonus: 0, bowBonus: 0, rangeBonus: 0,
      freeBlink: false, aegisUsed: false, poison: 0, buff: null,
    };
    if (cls === 'mage') this.p.bag.push({ kind: 'mana' });
    for (const [id, lvl] of Object.entries(opts.trained || {})) {
      for (let k = 0; k < lvl && k < (TRAINING[id] ? TRAINING[id].cost.length : 0); k++) this.applyTraining(id);
    }
    this.perkChoices = null;
    this.pendingPerks = 0;
    this.bounty = rollBounty(this);
    this.restock();
    this.buildTown();
    this.say(`Welcome to ${TOWN_NAME}, ${c.name}. Elder Maren is waiting for you by the hall.`, '#ebcb8b');
  }

  // ---------------------------------------------------------------- zones
  get inTown() {
    return this.zone === 'town';
  }

  /** Run `fn` with this.floor temporarily set (gear and prices scale with the floor). */
  atFloor(f, fn) {
    const old = this.floor;
    this.floor = f;
    try {
      return fn();
    } finally {
      this.floor = old;
    }
  }

  buildTown() {
    const town = buildTown();
    this.zone = 'town';
    this.floor = 0;
    this.tiles = town.tiles;
    this.npcs = town.npcs;
    this.explored = new Array(W * H).fill(1);
    this.monsters = [];
    this.items = [];
    this.traps = [];
    this.merchant = null;
    this.stairs = null;
    this.torches = [];
    this.features = [];
    this.flames = [];
    this.p.x = TOWN_SPAWN.x;
    this.p.y = TOWN_SPAWN.y;
    this.p.aegisUsed = false;
    placePet(this);
    this.updateFov();
  }

  /** Go down the well to floor `f` (1 or a waystone floor). */
  enterDungeon(f = 1) {
    if (f !== 1 && !this.waystones.includes(f)) f = 1;
    this.zone = 'dungeon';
    this.npcs = [];
    this.floor = f;
    this.deepest = Math.max(this.deepest, f);
    this.buildLevel();
    this.say(`You climb down into the dungeon: floor ${f} (${this.theme().name}).`, '#ebcb8b');
    this.floorNotes();
    this.emit({ t: 'enter' });
  }

  /** Back to town: full health and mana, the pet recovers, the shops restock. */
  returnToTown(reason = 'portal') {
    const p = this.p;
    if (reason === 'death') {
      const lost = Math.floor(p.gold * this.diff().goldLoss);
      p.gold -= lost;
      this.deaths++;
      this.say(`You wake up in ${TOWN_NAME}, battered but alive. You lost ${lost} gold.`, '#ff9e64');
    } else {
      this.say(reason === 'waystone' ? `The waystone carries you home to ${TOWN_NAME}.` : `The portal carries you home to ${TOWN_NAME}.`, '#ffe08a');
    }
    p.hp = p.maxhp;
    p.mp = p.maxmp;
    p.cd = 0;
    p.empowered = false;
    p.surge = false;
    p.keys = 0;
    p.poison = 0;
    p.buff = null;
    if (this.pet) {
      this.pet.ko = false;
      this.pet.hp = petStats(this, this.pet.id).maxhp;
    }
    for (const it of p.bag) if (it.unique === 'storms') it.charges = it.max;
    if (!this.bounty) this.bounty = rollBounty(this);
    this.restock();
    this.buildTown();
    this.emit({ t: 'town', reason });
  }

  /** Called when the hero has fallen (this.over): back to town, minus some gold. */
  respawn() {
    if (!this.over) return false;
    this.over = false;
    this.returnToTown('death');
    return true;
  }

  /** Floors you can start from at the well. */
  wellFloors() {
    return [1, ...this.waystones.slice().sort((a, b) => a - b)];
  }

  floorNotes() {
    if (this.floor === 3 && this.monsters.some((m) => m.type === 'warden')) this.say('Bones rattle somewhere in the dark: the Bone Warden stands guard here.', '#ffd54f');
    if (this.floor === 5) this.say('You hear the Goblin King holding court nearby...', '#ffd54f');
    if (this.floor === 8 && this.monsters.some((m) => m.type === 'seren')) this.say('The smell of smoke and incense... Seren is here.', '#ff7043');
    if (this.tiles.includes(T.LOCKED)) this.say('Somewhere on this floor lies a locked vault.', '#ffd54f');
    if (this.tiles.includes(T.WAYSTONE)) this.say('A waystone hums nearby. Step on it to return to town.', '#ffe08a');
    if (this.floor === MAX_FLOOR) this.say('The air is scorching. Vyrnax is near!', '#ff5555');
  }

  /** Item to the bag, or to the stash if the bag is full. Returns a line for reward lists. */
  giveItem(it) {
    if (this.p.bag.length < this.bagSize()) {
      this.p.bag.push(it);
      this.noteItem(it);
      return itemName(it);
    }
    this.stash.push(it);
    return `${itemName(it)} (bag full: sent to your chest)`;
  }

  // ---------------------------------------------------------------- town: people and services
  npcAt(x, y) {
    if (!this.npcs) return null;
    for (const n of this.npcs) if (n.x === x && n.y === y) return n;
    return null;
  }

  /** Fresh stock in every shop (on each return to town). */
  restock() {
    const f = Math.max(1, this.deepest);
    this.atFloor(f, () => {
      for (const n of Object.values(NPCS)) {
        if (!n.shop) continue;
        this.shops[n.shop] = shopItems(n.shop, this).map((item) => ({ item, price: this.priceIn(n.shop, item) }));
      }
    });
  }

  /** Buying price in a shop (Lila's discount included). */
  priceIn(shop, it) {
    const base = itemPrice(it, Math.max(1, this.deepest));
    return shop === 'herbs' && this.flags.herbDiscount ? Math.round(base * 0.8) : base;
  }

  buyFrom(shop, i) {
    const s = this.shops[shop] && this.shops[shop][i];
    if (!s || s.sold) return false;
    if (this.p.gold < s.price) {
      this.say('You cannot afford that.');
      return false;
    }
    const arrows = s.item.kind === 'arrows';
    if (!arrows && this.p.bag.length >= this.bagSize()) {
      this.say('Your bag is full.');
      return false;
    }
    this.p.gold -= s.price;
    if (arrows) this.p.arrows += s.item.amount;
    else this.p.bag.push(s.item);
    s.sold = true;
    this.noteItem(s.item);
    this.say(`You buy the ${itemName(s.item)} for ${s.price} gold.`, '#ffd54f');
    this.emit({ t: 'buy' });
    return true;
  }

  sellValue(it) {
    return sellPrice(it, Math.max(1, this.deepest));
  }

  /** Sell bag item i. */
  sell(i) {
    const it = this.p.bag[i];
    if (!it || it.kind === 'quest') return false;
    const v = this.sellValue(it);
    this.p.bag.splice(i, 1);
    this.p.gold += v;
    this.say(`You sell the ${itemName(it)} for ${v} gold.`, '#ffd54f');
    this.emit({ t: 'gold', n: v, x: this.p.x, y: this.p.y });
    return true;
  }

  /** Bag item i into the chest. */
  stashPut(i) {
    const it = this.p.bag[i];
    if (!it) return false;
    if (this.stash.length >= STASH_SIZE) {
      this.say('Your chest is full.');
      return false;
    }
    this.p.bag.splice(i, 1);
    this.stash.push(it);
    return true;
  }

  /** Chest item i into the bag. */
  stashTake(i) {
    const it = this.stash[i];
    if (!it) return false;
    if (this.p.bag.length >= this.bagSize()) {
      this.say('Your bag is full.');
      return false;
    }
    this.stash.splice(i, 1);
    this.p.bag.push(it);
    return true;
  }

  trainCost(id) {
    const lvl = this.trained[id] || 0;
    const t = TRAINING[id];
    return lvl < t.cost.length ? t.cost[lvl] : null;
  }

  /** Pay Captain Hale for a level of training. */
  train(id) {
    const cost = this.trainCost(id);
    if (cost === null) return false;
    if (this.p.gold < cost) {
      this.say('You cannot afford that training.');
      return false;
    }
    this.p.gold -= cost;
    this.applyTraining(id);
    this.say(`Training complete: ${TRAINING[id].name} (${TRAINING[id].desc}).`, '#81c784');
    this.emit({ t: 'levelup', quiet: true });
    return true;
  }

  applyTraining(id) {
    const p = this.p;
    this.trained[id] = (this.trained[id] || 0) + 1;
    switch (id) {
      case 'vitality': p.maxhp += 4; p.hp += 4; break;
      case 'wisdom': p.maxmp += 2; p.mp += 2; break;
      case 'pockets': p.bagBonus += 1; break;
      case 'fortune': p.goldMul += 0.1; break;
      case 'weapons': p.baseAtk += 1; break;
      case 'guard': p.baseDef += 1; break;
      default: break;
    }
  }

  /** Price to reforge an equipped weapon/armour (slot), 0 if free, null if it can't be. */
  reforgeCost(slot) {
    const it = this.p[slot];
    if (!it || !(slot === 'weapon' || slot === 'armor') || it.unique || !(it.rarity in REFORGE_COST)) return null;
    return this.flags.freeReforge ? 0 : REFORGE_COST[it.rarity];
  }

  /** Bram raises the item one rarity: +1 base stat and one more affix. */
  reforge(slot) {
    const cost = this.reforgeCost(slot);
    if (cost === null) return false;
    if (this.p.gold < cost) {
      this.say('You cannot afford the reforge.');
      return false;
    }
    const it = this.p[slot];
    this.p.gold -= cost;
    if (cost === 0) this.flags.freeReforge = false;
    this.applyMods(it, -1);
    const next = RARITY_IDS[RARITY_IDS.indexOf(it.rarity) + 1];
    it.rarity = next;
    if (it.kind === 'weapon') it.atk += 1;
    else it.def += 1;
    const pool = Object.keys(AFFIXES).filter((a) => AFFIXES[a].slots.includes(it.kind) && !it.affixes.includes(a));
    if (pool.length) {
      const a = this.rng.pick(pool);
      it.affixes.push(a);
      const st = AFFIXES[a].stat;
      it.mods[st] = (it.mods[st] || 0) + this.atFloor(Math.max(1, this.deepest), () => AFFIXES[a].roll(this.floor, this.rng));
    }
    this.applyMods(it, 1);
    this.say(`Bram reforges your ${it.base}: it is now ${RARITIES[next].name.toLowerCase()}!`, RARITIES[next].color);
    this.emit({ t: 'equip' });
    return true;
  }

  // ---------------------------------------------------------------- pets
  petMax() {
    return this.pet ? petStats(this, this.pet.id).maxhp : 0;
  }

  addPet(id) {
    if (!this.petData[id]) this.petData[id] = { lvl: 1, xp: 0 };
    if (!this.activePet) this.setPet(id);
  }

  /** Choose the companion (null = none). */
  setPet(id) {
    if (id && !this.petData[id]) return false;
    this.activePet = id;
    this.pet = null;
    placePet(this);
    if (id) this.say(`${PETS[id].name} the ${PETS[id].kind.toLowerCase()} is with you now.`, '#ffd54f');
    return true;
  }

  /** Buy the fire salamander at the kennel (after chapter 3). */
  buyPet(id) {
    const b = PETS[id];
    if (!b.cost || this.petData[id] || !this.flags.stable) return false;
    if (this.p.gold < b.cost) {
      this.say('You cannot afford that.');
      return false;
    }
    this.p.gold -= b.cost;
    this.addPet(id);
    this.say(`You buy ${b.name} the ${b.kind.toLowerCase()}!`, '#ffd54f');
    return true;
  }

  // ---------------------------------------------------------------- stats
  /** Sum of a stat over everything equipped. */
  stat(name) {
    let n = 0;
    for (const s of SLOTS) {
      const it = this.p[s];
      if (it && it.mods && it.mods[name]) n += it.mods[name];
    }
    return n;
  }

  hasUnique(id) {
    const p = this.p;
    if (SLOTS.some((s) => p[s] && p[s].unique === id)) return true;
    return UNIQUES[id].kind === 'wand' && p.bag.some((it) => it.unique === id);
  }

  atk() {
    return this.p.baseAtk + (this.p.weapon ? this.p.weapon.atk : 0) + this.stat('atk') + (this.p.buff === 'might' ? 2 : 0);
  }

  def() {
    return this.p.baseDef + (this.p.armor ? this.p.armor.def : 0) + this.stat('def') + (this.p.buff === 'guard' ? 2 : 0);
  }

  critChance() {
    return this.p.crit + this.stat('crit') / 100 + (this.p.buff === 'keen' ? 0.15 : 0);
  }

  dodgeChance() {
    return Math.min(0.6, this.p.dodge + this.stat('dodge') / 100);
  }

  regenEvery() {
    return Math.max(2, this.p.regenEvery - this.stat('regen'));
  }

  manaEvery() {
    return Math.max(1, this.p.mpEvery - this.stat('mpregen'));
  }

  goldMul() {
    const pet = activePet(this);
    return (this.p.goldMul + this.stat('gold') / 100 + (pet && PETS[pet.id].gold ? PETS[pet.id].gold : 0)) * this.diff().reward;
  }

  /** The current difficulty settings. */
  diff() {
    return DIFFICULTIES[this.difficulty] || DIFFICULTIES.normal;
  }

  /** Change difficulty mid-game: monsters already on the floor are rescaled too. */
  setDifficulty(id) {
    if (!DIFFICULTIES[id] || id === this.difficulty) return false;
    const k = DIFFICULTIES[id].hp / this.diff().hp;
    for (const m of this.monsters) {
      m.maxhp = Math.max(1, Math.round(m.maxhp * k));
      m.hp = Math.max(1, Math.min(m.maxhp, Math.round(m.hp * k)));
    }
    this.difficulty = id;
    this.say(`Difficulty is now ${DIFFICULTIES[id].name}.`, DIFFICULTIES[id].color);
    return true;
  }

  /** A monster's damage roll, scaled by difficulty. */
  monsterRoll(m, mult = 1) {
    return Math.round(this.rng.int(m.lo, m.hi) * mult * this.diff().dmg);
  }

  spellPower() {
    return this.stat('spell') + this.p.spellBonus + Math.floor(this.p.lvl * 0.8) + (this.cls === 'mage' ? 1 : 0);
  }

  fovRadius() {
    return FOV_RADIUS + this.stat('light');
  }

  bagSize() {
    return BASE_BAG + this.p.bagBonus;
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

  /** Hub high score: depth, level, story and deeds. */
  score() {
    const done = Object.values(this.quests).filter((q) => q.state === 'done').length;
    return this.deepest * 100 + this.p.lvl * 50 + this.p.kills * 5 + done * 150 + (this.bountiesDone || 0) * 40 + (this.won ? 1000 : 0);
  }

  theme() {
    return THEMES[themeFor(Math.max(1, this.floor))];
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
    return t === T.WALL || t === T.DOOR || t === T.LOCKED || t === T.HOUSE || t === T.ROOF || t === T.TREE || t === T.HDOOR;
  }

  /** Ground a creature can stand on (ignores who is standing there). */
  walkable(x, y) {
    const t = this.tile(x, y);
    return inBounds(x, y) && !SOLID.has(t) && t !== T.LOCKED;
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

  featureAt(x, y) {
    return (this.features || []).find((f) => f.x === x && f.y === y) || null;
  }

  /** Something solid standing on the floor: the merchant or a fountain, shrine or chest. */
  isProp(x, y) {
    return this.isMerchant(x, y) || !!this.featureAt(x, y);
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

    // stone pillars in big rooms: cover from archers, and less boxy rooms
    const reachable = (d) => rooms.filter((rm) => d[idx(rm.cx, rm.cy)] >= 0).length;
    const allRooms = reachable(reach());
    rooms.forEach((rm, i) => {
      if (i === startRoom || rm.w < 8 || rm.h < 5 || !r.chance(0.55)) return;
      const spots = [[rm.x + 2, rm.y + 1], [rm.x + rm.w - 3, rm.y + 1], [rm.x + 2, rm.y + rm.h - 2], [rm.x + rm.w - 3, rm.y + rm.h - 2]]
        .filter(([x, y]) => tiles[idx(x, y)] === T.FLOOR);
      for (const [x, y] of spots) tiles[idx(x, y)] = T.WALL;
      if (reachable(reach()) < allRooms) for (const [x, y] of spots) tiles[idx(x, y)] = T.FLOOR;
    });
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
    // wall torches: on the top wall of most rooms, where the wall shows its face
    this.torches = [];
    rooms.forEach((rm, i) => {
      if (i !== startRoom && !r.chance(0.65)) return;
      const spots = [];
      for (let x = rm.x; x < rm.x + rm.w; x++) {
        const y = rm.y - 1;
        if (y > 0 && tiles[idx(x, y)] === T.WALL && tiles[idx(x, y + 1)] === T.FLOOR) spots.push({ x, y });
      }
      if (spots.length) this.torches.push(r.pick(spots));
    });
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

    // the shops are in town now; a waystone home on some floors
    const shopRoom = -1;
    this.waystone = null;
    if (WAYSTONE_FLOORS.includes(this.floor)) {
      const ws = freeIn(rooms[startRoom]);
      if (ws) {
        tiles[idx(ws[0], ws[1])] = T.WAYSTONE;
        this.waystone = { x: ws[0], y: ws[1] };
      }
    }

    // a fountain, a shrine and a chest or two, in open spots (never a chokepoint)
    this.features = [];
    this.flames = [];
    const featRooms = r.shuffle(rooms.map((_, i) => i).filter((i) => i !== startRoom && i !== vault && i !== stairsRoom && dist[idx(rooms[i].cx, rooms[i].cy)] >= 0));
    const want = [];
    if (r.chance(0.35)) want.push('fountain');
    if (r.chance(0.4)) want.push('shrine');
    for (let k = r.int(0, 2); k > 0; k--) want.push('chest');
    const open = ([x, y]) => D8.every(([dx, dy]) => tiles[idx(x + dx, y + dy)] === T.FLOOR);
    for (const type of want) {
      const ri = featRooms.pop();
      if (ri === undefined) break;
      for (let k = 0; k < 8; k++) {
        const pos = freeIn(rooms[ri]);
        if (pos && open(pos)) {
          this.features.push({ x: pos[0], y: pos[1], type, used: false, seen: false, mimic: type === 'chest' && this.floor >= 4 && r.chance(0.2) });
          break;
        }
      }
    }

    // monsters and loot
    const pool = Object.keys(MONSTERS).filter((k) => MONSTERS[k].from <= this.floor && this.floor <= MONSTERS[k].to);
    rooms.forEach((rm, i) => {
      if (i === startRoom || i === shopRoom) return;
      if (i === vault) {
        const loot = [
          this.makeGear(r.pick(['weapon', 'bow']), { tierBoost: 2, rarityBoost: 1 }),
          this.makeGear(r.pick(['armor', 'ring', 'amulet']), { tierBoost: 2, rarityBoost: 1 }),
          { kind: r.pick(['potion', 'elixir', 'fireball', 'mana']) },
        ];
        for (const it of loot) {
          const p = freeIn(rm);
          if (p) this.items.push({ x: p[0], y: p[1], item: it });
        }
        return;
      }
      let n = r.int(1, 2) + (this.floor >= 4 && r.chance(0.5) ? 1 : 0) + (this.floor >= 8 && r.chance(0.4) ? 1 : 0);
      for (; n > 0; n--) {
        const p = freeIn(rm);
        if (p) this.monsters.push(this.spawnMonster(r.pick(pool), p[0], p[1]));
      }
      for (let k = r.int(0, 2); k > 0; k--) {
        const p = freeIn(rm);
        if (p) this.items.push({ x: p[0], y: p[1], item: this.randomItem() });
      }
    });

    // every run finds a spellbook by floor 3
    if (this.floor >= 2 && this.floor <= 3 && !this.bookSeen && (this.floor === 3 || r.chance(0.5))) {
      const cands = rooms.map((_, i) => i).filter((i) => i !== startRoom && i !== vault && i !== shopRoom && dist[idx(rooms[i].cx, rooms[i].cy)] >= 0);
      const p = cands.length && freeIn(rooms[r.pick(cands)]);
      if (p) {
        this.items.push({ x: p[0], y: p[1], item: this.randomBook() });
        this.bookSeen = true;
      }
    }

    // a page of the story, once per floor until you have read it
    if (LORE[this.floor] && !(this.lore || []).includes(this.floor)) {
      const cands = rooms.map((_, i) => i).filter((i) => i !== startRoom && i !== vault && dist[idx(rooms[i].cx, rooms[i].cy)] >= 0);
      const p = cands.length && freeIn(rooms[r.pick(cands)]);
      if (p) this.items.push({ x: p[0], y: p[1], item: { kind: 'lore', id: this.floor } });
    }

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

    // bosses guard the stairs: the Warden (3), the Goblin King (5), Seren (8, until defeated)
    const bossHere = Object.keys(BOSSES).find((b) => BOSSES[b].floor === this.floor && b !== 'dragon');
    if (bossHere && !(bossHere === 'seren' && this.flags.serenSlain)) {
      const rm = rooms[stairsRoom];
      const p = freeIn(rm) || [rm.cx + 1, rm.cy];
      this.monsters = this.monsters.filter((m) => roomOf[idx(m.x, m.y)] !== stairsRoom);
      this.monsters.push(this.makeMonster(bossHere, p[0], p[1]));
    }
    if (last) {
      const rm = rooms[stairsRoom];
      this.monsters = this.monsters.filter((m) => roomOf[idx(m.x, m.y)] !== stairsRoom);
      this.monsters.push(this.makeMonster('dragon', rm.cx, rm.cy));
      occupied.add(idx(rm.cx, rm.cy));
    }

    // things the townsfolk asked you to find
    questsOnFloor(this, {
      rooms,
      vault,
      freeIn,
      okRoom: (i) => i !== startRoom && i !== vault && dist[idx(rooms[i].cx, rooms[i].cy)] >= 0,
    });

    // traps, never in the start room
    const nTraps = r.int(1, 2 + Math.floor(this.floor / 3));
    for (let k = 0, tries = 0; k < nTraps && tries < 200; tries++) {
      const x = r.int(1, W - 2), y = r.int(1, H - 2), i = idx(x, y);
      if (tiles[i] !== T.FLOOR || occupied.has(i) || roomOf[i] === startRoom || dist[i] < 0) continue;
      occupied.add(i);
      this.traps.push({ x, y, type: r.weighted(['spike', 'alarm', 'teleport'], [60, 25, 15]), known: false });
      k++;
    }

    placePet(this);
    this.updateFov();
  }

  makeMonster(type, x, y) {
    const b = MONSTERS[type] || BOSSES[type];
    const over = b.boss ? 0 : Math.max(0, this.floor - b.from);
    const hp = Math.max(1, Math.round(b.hp * (1 + 0.2 * over) * this.diff().hp));
    const bonus = Math.floor(over / 2);
    return {
      uid: this.uid++, type, name: b.name, color: b.color, hp, maxhp: hp, frozen: 0, burn: 0, burnDmg: 0,
      lo: b.lo + bonus, hi: b.hi + bonus, xp: b.xp, ai: b.ai, range: b.range || 0,
      boss: !!b.boss, fire: !!b.fire, regen: b.regen || 0,
      x, y, awake: b.boss ? false : this.rng.chance(0.4), charge: false, breath: false, cd: b.ai === 'summoner' ? 3 : 2,
      poison: !!b.poison, def: 0,
    };
  }

  /** A monster of `type`, now and then an elite one (from floor 3). */
  spawnMonster(type, x, y) {
    const m = this.makeMonster(type, x, y);
    if (this.floor >= ELITE_FLOOR && this.rng.chance(ELITE_CHANCE * this.diff().elite)) this.makeElite(m, this.rng.pick(ELITE_IDS));
    return m;
  }

  makeElite(m, id) {
    m.elite = id;
    m.name = `${ELITES[id].name.toLowerCase()} ${m.name}`;
    m.hp = m.maxhp = Math.round(m.maxhp * 1.6);
    m.xp *= 2;
    if (id === 'brutal') {
      m.lo = Math.round(m.lo * 1.5);
      m.hi = Math.round(m.hi * 1.5);
    }
    if (id === 'armored') m.def = 3;
    return m;
  }

  /** Rarity roll; higher floors and `boost` shift the odds toward better items. */
  rollRarity(boost = 0, allowLegendary = true) {
    const f = this.floor;
    const w = [
      Math.max(8, 64 - 5 * f) * (1 - Math.min(0.8, boost * 0.6)),
      22 + f,
      (5 + 1.3 * f) * (1 + boost),
      (0.8 + 0.7 * f) * (1 + boost),
      allowLegendary ? (0.3 + 0.2 * f) * (1 + boost) : 0,
    ];
    return this.rng.weighted(['common', 'magic', 'rare', 'epic', 'legendary'], w);
  }

  /** A unique the run has not found yet (optionally of one kind), or null. */
  rollUnique(kind = null) {
    const left = UNIQUE_IDS.filter((id) => !this.uniques.includes(id) && (!kind || UNIQUES[id].kind === kind));
    if (!left.length) return null;
    const id = this.rng.pick(left);
    this.uniques.push(id);
    return makeUnique(id);
  }

  /**
   * Random gear of `kind` (weapon | armor | bow | ring | amulet).
   * opts: { tierBoost, rarityBoost, rarity, noLegendary }
   */
  makeGear(kind, { tierBoost = 0, rarityBoost = 0, rarity = null, noLegendary = false } = {}) {
    const r = this.rng;
    rarity = rarity || this.rollRarity(rarityBoost, !noLegendary);
    if (rarity === 'legendary') {
      const u = this.rollUnique(kind) || this.rollUnique();
      if (u) return u;
      rarity = 'epic';
    }
    if ((kind === 'ring' || kind === 'amulet') && rarity === 'common') rarity = 'magic';
    const R = RARITIES[rarity];
    let it;
    if (kind === 'ring' || kind === 'amulet') {
      it = { kind, base: kind === 'ring' ? 'Ring' : 'Amulet' };
    } else {
      const list = kind === 'weapon' ? WEAPONS : kind === 'armor' ? ARMORS : BOWS;
      const maxTier = this.floor + 1 + tierBoost;
      const options = list.filter((g) => g.tier <= maxTier && g.tier >= this.floor - 4);
      const base = options.length ? options[Math.min(options.length - 1, Math.floor(Math.sqrt(r.next()) * options.length))] : list[0];
      if (kind === 'weapon') it = { kind, base: base.name, atk: base.atk + R.bonus };
      else if (kind === 'armor') it = { kind, base: base.name, def: base.def + R.bonus };
      else it = { kind, base: base.name, lo: base.lo + R.bonus, hi: base.hi + R.bonus, range: base.range, pierce: !!base.pierce };
    }
    it.rarity = rarity;
    it.mods = {};
    it.affixes = [];
    const pool = r.shuffle(Object.keys(AFFIXES).filter((a) => AFFIXES[a].slots.includes(kind)));
    for (const a of pool.slice(0, R.affixes)) {
      it.affixes.push(a);
      const st = AFFIXES[a].stat;
      it.mods[st] = (it.mods[st] || 0) + AFFIXES[a].roll(this.floor, r);
    }
    return it;
  }

  /** Old name kept for callers: weapon or armor with boosts. */
  randomGear(kind, tierBoost = 0, rarityBoost = 0) {
    return this.makeGear(kind, { tierBoost, rarityBoost });
  }

  randomBook() {
    const unknown = SPELL_IDS.filter((s) => !this.p.spells.includes(s));
    this.bookSeen = true;
    return { kind: 'spellbook', spell: this.rng.pick(unknown.length ? unknown : SPELL_IDS) };
  }

  randomWand() {
    const spell = this.rng.pick(['lightning', 'frost', 'firebolt']);
    const n = this.rng.int(3, 6);
    return { kind: 'wand', spell, charges: n, max: n, rarity: 'magic' };
  }

  randomItem() {
    const r = this.rng;
    const k = r.weighted(
      ['gold', 'potion', 'mana', 'scroll', 'weapon', 'armor', 'bow', 'ring', 'amulet', 'arrows', 'spellbook', 'wand', 'elixir'],
      [34, 20, 7, 12, 6, 6, 4, 3, 2, 8, 3, 2, 3],
    );
    if (k === 'gold') return { kind: 'gold', amount: r.int(3, 9) + this.floor * 2 };
    if (k === 'arrows') return { kind: 'arrows', amount: r.int(6, 12) };
    if (k === 'scroll') return { kind: r.weighted(['fireball', 'teleport', 'mapping'], [40, 30, 30]) };
    if (k === 'spellbook') return this.randomBook();
    if (k === 'wand') return this.randomWand();
    if (GEAR.has(k)) return this.makeGear(k);
    return { kind: k };
  }

  makeStock() {
    const r = this.rng;
    const items = [
      { kind: 'potion' },
      { kind: r.pick(['potion', 'mana']) },
      { kind: r.pick(['fireball', 'teleport', 'mapping']) },
      { kind: 'arrows', amount: 15 },
      r.chance(0.6) ? this.randomBook() : this.randomWand(),
      this.makeGear('weapon', { tierBoost: 1, rarityBoost: 0.5, noLegendary: true }),
      this.makeGear('armor', { tierBoost: 1, rarityBoost: 0.5, noLegendary: true }),
      this.makeGear(r.pick(['bow', 'ring', 'amulet']), { tierBoost: 1, rarityBoost: 0.5, noLegendary: true }),
      { kind: 'elixir' },
    ];
    return items.map((item) => ({ item, price: itemPrice(item, this.floor) }));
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
    const R = this.fovRadius(), { x: px, y: py } = this.p;
    const seen = new Set();
    if (this.inTown) {
      for (let i = 0; i < W * H; i++) seen.add(i);
      this.seen = seen;
      return;
    }
    // a hawk companion spots what is around her
    const pet = activePet(this);
    if (pet && PETS[pet.id].sight) {
      const r = PETS[pet.id].sight;
      for (let y = Math.max(0, pet.y - r); y <= Math.min(H - 1, pet.y + r); y++) {
        for (let x = Math.max(0, pet.x - r); x <= Math.min(W - 1, pet.x + r); x++) {
          if ((x - pet.x) ** 2 + (y - pet.y) ** 2 <= r * r + 1 && this.los(pet.x, pet.y, x, y)) {
            seen.add(idx(x, y));
            this.explored[idx(x, y)] = 1;
          }
        }
      }
    }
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
    for (const f of this.features || []) {
      if (f.seen || !seen.has(idx(f.x, f.y))) continue;
      f.seen = true;
      this.say(`You spot ${FEATURE_NAMES[f.type]}.`, '#ebcb8b');
      this.emit({ t: 'spot', x: f.x, y: f.y });
    }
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
    const feat = this.featureAt(nx, ny);
    if (feat) return this.useFeature(feat);
    if (this.isMerchant(nx, ny)) {
      this.emit({ t: 'shop' });
      return false;
    }
    const npc = this.npcAt(nx, ny);
    if (npc) {
      this.emit({ t: 'npc', id: npc.id });
      return false;
    }
    const t = this.tile(nx, ny), i = idx(nx, ny);
    if (t === T.WELL) {
      this.emit({ t: 'well' });
      return false;
    }
    if (SOLID.has(t)) return false;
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
    const pet = activePet(this);
    if (pet && pet.x === nx && pet.y === ny) {
      // trade places with the pet
      pet.x = p.x;
      pet.y = p.y;
    }
    p.x = nx;
    p.y = ny;
    this.emit({ t: 'step' });
    if (this.inTown) {
      this.endTurn();
      return true;
    }
    this.pickup();
    if (t === T.WAYSTONE) {
      if (!this.waystones.includes(this.floor)) {
        this.waystones.push(this.floor);
        this.say(`The waystone glows at your touch. From now on the well can take you straight to floor ${this.floor}.`, '#ffe08a');
      }
      this.emit({ t: 'waystone' });
    }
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

  /** Bump into a fountain, shrine or chest. */
  useFeature(f) {
    const p = this.p;
    if (f.used) {
      this.say(f.type === 'fountain' ? 'The fountain has run dry.' : f.type === 'shrine' ? 'The shrine is silent now.' : 'The chest is empty.');
      this.emit({ t: 'bump' });
      return false;
    }
    if (f.type === 'chest' && f.mimic) {
      this.features.splice(this.features.indexOf(f), 1);
      const m = this.makeMonster('mimic', f.x, f.y);
      m.awake = true;
      this.monsters.push(m);
      this.say('The chest has teeth! It\'s a mimic!', '#ff5555');
      this.emit({ t: 'mimic', uid: m.uid, x: f.x, y: f.y });
      this.endTurn();
      return true;
    }
    f.used = true;
    if (f.type === 'fountain') {
      const got = p.maxhp - p.hp;
      p.hp = p.maxhp;
      p.mp = p.maxmp;
      p.poison = 0;
      this.say('You drink from the fountain. Cool water washes your wounds away.', '#64b5f6');
      this.emit({ t: 'heal', n: got });
      this.emit({ t: 'fountain', x: f.x, y: f.y });
    } else if (f.type === 'shrine') {
      const id = this.rng.pick(SHRINE_IDS);
      p.buff = id;
      this.say(`You kneel at the shrine. ${SHRINE_BUFFS[id].name}: ${SHRINE_BUFFS[id].desc} until you leave this floor.`, '#ffd54f');
      this.emit({ t: 'shrine', x: f.x, y: f.y });
    } else {
      const gold = Math.round((this.rng.int(5, 12) + this.floor * 3) * this.goldMul());
      p.gold += gold;
      this.emit({ t: 'gold', n: gold, x: f.x, y: f.y });
      const it = this.rng.chance(0.5) ? this.randomGear(this.rng.pick(['weapon', 'armor', 'ring', 'amulet', 'bow']), 0, 0.5) : this.randomItem();
      if (p.bag.length < this.bagSize()) {
        p.bag.push(it);
        this.noteItem(it);
        this.say(`You open the chest: ${gold} gold and ${article(itemName(it))}.`, '#ffd54f');
      } else {
        if (!this.itemAt(p.x, p.y)) this.items.push({ x: p.x, y: p.y, item: it, ignored: true });
        this.say(`You open the chest: ${gold} gold. Your bag is full, so ${itemName(it)} stays at your feet.`, '#ffd54f');
      }
      this.emit({ t: 'chest', x: f.x, y: f.y });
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
    if (kind === 'surge') {
      p.mp = Math.min(p.maxmp, p.mp + Math.ceil(p.maxmp / 2));
      p.surge = true;
      p.cd = this.abilityCooldown();
      this.say('Arcane power surges through you! Mana restored, next spell is free.', '#64b5f6');
      this.emit({ t: 'surge' });
      return true;
    }
    // volley
    const targets = this.shootTargets();
    if (!p.ranged || !p.arrows) {
      this.say(p.ranged ? 'You are out of arrows.' : 'You need a bow for Volley.');
      return false;
    }
    if (!targets.length) {
      this.say('No enemy in range.');
      return false;
    }
    this.say('You loose a volley of arrows!', '#a3c255');
    this.emit({ t: 'volley' });
    for (const m of targets) {
      if (!p.arrows) break;
      if (this.monsters.includes(m)) this.fireArrow(m, 0.85);
      if (this.over) return true;
    }
    p.cd = this.abilityCooldown();
    this.endTurn();
    return true;
  }

  /** Put on gear from the bag (swapping out what was worn). */
  equip(i) {
    const p = this.p, it = p.bag[i];
    const slot = SLOT_OF[it.kind];
    const old = p[slot];
    if (old) {
      this.applyMods(old, -1);
      p.bag.splice(i, 1, old);
    } else p.bag.splice(i, 1);
    p[slot] = it;
    this.applyMods(it, 1);
    this.noteItem(it);
    this.say(`You equip the ${itemName(it)}.`, rarityOf(it).color);
    this.emit({ t: 'equip' });
  }

  /** Max HP and max mana from gear are applied directly to the hero. */
  applyMods(it, sign) {
    const p = this.p, m = it.mods || {};
    if (m.maxhp) {
      p.maxhp += sign * m.maxhp;
      p.hp = sign > 0 ? p.hp + m.maxhp : Math.max(1, Math.min(p.hp, p.maxhp));
    }
    if (m.maxmp) {
      p.maxmp += sign * m.maxmp;
      p.mp = sign > 0 ? p.mp + m.maxmp : Math.max(0, Math.min(p.mp, p.maxmp));
    }
  }

  /** Remember the best item found this run (for the run summary). */
  noteItem(it) {
    const sc = itemScore(it);
    if (sc > 0 && (!this.best || sc > this.best.score)) this.best = { item: JSON.parse(JSON.stringify(it)), score: sc };
  }

  useItem(i) {
    if (this.over) return false;
    const p = this.p, it = p.bag[i];
    if (!it) return false;
    if (isGear(it)) {
      this.equip(i);
      this.endTurn();
      return true;
    }
    if (it.kind === 'potion') {
      if (p.hp >= p.maxhp && !p.poison) {
        this.say('You are already at full health.');
        return false;
      }
      const heal = Math.max(10, Math.round(p.maxhp * 0.4 * p.potMul));
      const got = Math.min(heal, p.maxhp - p.hp);
      p.hp += got;
      p.bag.splice(i, 1);
      this.say(`You drink a potion (+${got} HP).${p.poison ? ' The poison is gone.' : ''}`, '#81c784');
      p.poison = 0;
      this.emit({ t: 'heal', n: got });
      this.endTurn();
      return true;
    }
    if (it.kind === 'mana') {
      if (p.mp >= p.maxmp) {
        this.say('Your mana is already full.');
        return false;
      }
      const got = Math.min(Math.max(5, Math.round(p.maxmp * 0.6 * p.potMul)), p.maxmp - p.mp);
      p.mp += got;
      p.bag.splice(i, 1);
      this.say(`You drink a mana potion (+${got} mana).`, '#64b5f6');
      this.emit({ t: 'mana', n: got });
      this.endTurn();
      return true;
    }
    if (it.kind === 'spellbook') {
      p.bag.splice(i, 1);
      const sp = SPELLS[it.spell];
      if (p.spells.includes(it.spell)) {
        p.maxmp += 2;
        p.mp += 2;
        this.say(`You already know ${sp.name}. Studying it again grants +2 max mana.`, '#64b5f6');
      } else {
        p.spells.push(it.spell);
        this.say(`You learn ${sp.name}! (${sp.mp} mana)`, '#64b5f6');
      }
      this.emit({ t: 'learn', spell: it.spell });
      this.endTurn();
      return true;
    }
    if (it.kind === 'wand') {
      this.say('Aim the wand at an enemy (Spells menu).');
      return false;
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
    if (it.kind === 'portal') {
      if (this.inTown) {
        this.say(`You are already in ${TOWN_NAME}.`);
        return false;
      }
      p.bag.splice(i, 1);
      this.say('You read the scroll. A shimmering portal opens...', '#ffe08a');
      this.returnToTown('portal');
      return true;
    }
    if (it.kind === 'teleport') {
      if (this.inTown) {
        this.say('Save it for the dungeon.');
        return false;
      }
      p.bag.splice(i, 1);
      this.teleportPlayer();
      this.endTurn();
      return true;
    }
    if (it.kind === 'mapping') {
      if (this.inTown) {
        this.say('You know this town by heart already.');
        return false;
      }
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
    if (this.inTown) {
      this.say('Sell it at a shop or keep it in your chest instead.');
      return false;
    }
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
    const arrows = s.item.kind === 'arrows';
    if (!arrows && this.p.bag.length >= this.bagSize()) {
      this.say('Your bag is full.');
      return false;
    }
    this.p.gold -= s.price;
    if (arrows) this.p.arrows += s.item.amount;
    else this.p.bag.push(s.item);
    s.sold = true;
    this.noteItem(s.item);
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
      case 'arcana': p.maxmp += 3; p.mp += 3; p.spellBonus += 1; break;
      case 'marksman': p.bowBonus += 2; p.rangeBonus += 1; break;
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
    if (!this.p.ranged) ids = ids.filter((k) => k !== 'marksman');
    if (!this.p.spells.length) ids = ids.filter((k) => k !== 'arcana');
    return this.rng.shuffle(ids).slice(0, 3);
  }

  // ---------------------------------------------------------------- bows
  bowRange() {
    const b = this.p.ranged;
    if (!b) return 0;
    return b.range + this.p.rangeBonus + (this.cls === 'rogue' || this.cls === 'ranger' ? 1 : 0);
  }

  dist(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  /** Can the hero shoot this monster right now? */
  canShoot(m) {
    const p = this.p;
    return !!p.ranged && p.arrows > 0 && this.monsters.includes(m) && this.isVisible(m.x, m.y)
      && this.dist(p, m) <= this.bowRange() + 0.5 && this.los(p.x, p.y, m.x, m.y);
  }

  /** Monsters in bow range, nearest first. */
  shootTargets() {
    if (!this.p.ranged || !this.p.arrows) return [];
    return this.monsters.filter((m) => this.canShoot(m)).sort((a, b) => this.dist(this.p, a) - this.dist(this.p, b));
  }

  enemyAdjacent() {
    const p = this.p;
    return this.monsters.some((m) => Math.abs(m.x - p.x) <= 1 && Math.abs(m.y - p.y) <= 1);
  }

  hitChance(m) {
    if (!m.awake || m.frozen) return 1;
    const range = this.bowRange();
    let c = 0.9 - 0.04 * Math.max(0, this.dist(this.p, m) - range / 2);
    if (this.enemyAdjacent()) c -= 0.25;
    if (this.cls === 'ranger') c += 0.05;
    return Math.max(0.25, Math.min(0.97, c));
  }

  /** [lo, hi] damage of one arrow (before crits). */
  shotDamage() {
    const b = this.p.ranged;
    if (!b) return [0, 0];
    const add = this.stat('bowdmg') + this.p.bowBonus + Math.floor(this.p.lvl * 0.6);
    const mul = this.cls === 'rogue' ? 1.25 : 1;
    return [Math.round((b.lo + add) * mul), Math.round((b.hi + add) * mul)];
  }

  /** Shoot at monster `uid`. Takes a turn. */
  shoot(uid) {
    if (this.over) return false;
    const p = this.p;
    const m = this.monsters.find((mm) => mm.uid === uid);
    if (!p.ranged) {
      this.say('You have no bow.');
      return false;
    }
    if (!p.arrows) {
      this.say('You are out of arrows.');
      return false;
    }
    if (!m || !this.canShoot(m)) {
      this.say('You cannot get a clear shot.');
      return false;
    }
    this.fireArrow(m, 1);
    this.endTurn();
    return true;
  }

  fireArrow(m, mult = 1) {
    const p = this.p, b = p.ranged;
    p.arrows--;
    let hits = [m];
    if (b.pierce) {
      // the bolt carries on along the line and can hit one more enemy behind
      const line = this.rayTiles(p.x, p.y, m.x, m.y, this.bowRange());
      const past = line.slice(line.findIndex(([x, y]) => x === m.x && y === m.y) + 1);
      for (const [x, y] of past) {
        const o = this.monsterAt(x, y);
        if (o) {
          hits.push(o);
          break;
        }
      }
    }
    const end = hits[hits.length - 1];
    this.emit({ t: 'bolt', kind: 'arrow', x0: p.x, y0: p.y, x1: end.x, y1: end.y, color: '#e5e9f0' });
    const [lo, hi] = this.shotDamage();
    hits.forEach((t, k) => {
      if (!this.monsters.includes(t)) return;
      const chance = this.hitChance(t) * (k ? 0.8 : 1);
      const tx = t.x, ty = t.y;
      if (!this.rng.chance(chance)) {
        this.say(`Your arrow misses the ${t.name}.`);
        this.emit({ t: 'mmiss', x: tx, y: ty });
      } else {
        const sneak = !t.awake;
        const crit = sneak || this.rng.chance(this.critChance() + (this.cls === 'ranger' ? 0.1 : 0));
        const dmg = Math.max(1, Math.round(this.rng.int(lo, hi) * mult * (crit ? 2 : 1)));
        this.damageMonster(t, dmg, { crit, sneak, verb: 'Your arrow hits' });
        if (this.monsters.includes(t) && this.stat('fire') && this.rng.chance(this.stat('fire') / 100)) this.ignite(t, 3);
      }
      if (k === 0) this.recoverArrow(tx, ty);
    });
  }

  /** Arrows have a chance to survive and land where they hit. */
  recoverArrow(x, y) {
    const always = this.hasUnique('whisperwind');
    if (!always && !this.rng.chance(0.5)) return;
    const t = this.tile(x, y);
    if (t !== T.FLOOR && t !== T.OPEN) return;
    const o = this.itemAt(x, y);
    if (o && o.item.kind === 'arrows') o.item.amount++;
    else if (!o && !this.isProp(x, y)) this.items.push({ x, y, item: { kind: 'arrows', amount: 1 } });
  }

  /** Tiles along a line from (x0,y0) through (x1,y1), up to `len` away, stopping at walls. */
  rayTiles(x0, y0, x1, y1, len) {
    const dx = x1 - x0, dy = y1 - y0;
    const n = Math.max(Math.abs(dx), Math.abs(dy)) || 1;
    const k = Math.ceil(len / Math.hypot(dx, dy) * n) || 1;
    const ex = x0 + Math.round((dx / n) * k), ey = y0 + Math.round((dy / n) * k);
    const out = [];
    const adx = Math.abs(ex - x0), ady = Math.abs(ey - y0);
    const sx = x0 < ex ? 1 : -1, sy = y0 < ey ? 1 : -1;
    let err = adx - ady, x = x0, y = y0;
    while (x !== ex || y !== ey) {
      const e2 = 2 * err;
      if (e2 > -ady) { err -= ady; x += sx; }
      if (e2 < adx) { err += adx; y += sy; }
      if (Math.hypot(x - x0, y - y0) > len + 0.5 || this.blocksSight(x, y)) break;
      out.push([x, y]);
    }
    return out;
  }

  // ---------------------------------------------------------------- spells
  spellCost(id) {
    const p = this.p;
    if (p.surge) return 0;
    if (id === 'blink' && p.freeBlink) return 0;
    return SPELLS[id].mp;
  }

  /** Enemies a targeted spell can hit, nearest first. */
  spellTargets(id) {
    const sp = SPELLS[id], p = this.p;
    if (sp.aim !== 'enemy') return [];
    return this.visibleMonsters()
      .filter((m) => this.dist(p, m) <= sp.range + 0.5 && this.los(p.x, p.y, m.x, m.y))
      .sort((a, b) => this.dist(p, a) - this.dist(p, b));
  }

  canBlinkTo(x, y) {
    const p = this.p;
    const t = this.tile(x, y);
    if (t !== T.FLOOR && t !== T.OPEN && t !== T.WAYSTONE) return false;
    if (!this.isVisible(x, y) || (x === p.x && y === p.y)) return false;
    if (Math.hypot(x - p.x, y - p.y) > SPELLS.blink.range + 0.5) return false;
    if (this.monsterAt(x, y) || this.isProp(x, y)) return false;
    if (this.stairs && x === this.stairs.x && y === this.stairs.y) return false;
    const pet = activePet(this);
    if (pet && pet.x === x && pet.y === y) return false;
    const tr = this.trapAt(x, y);
    return !(tr && tr.known);
  }

  /**
   * Cast a known spell. target: monster uid (enemy spells), {x, y} (Blink) or nothing.
   * With `wand` (a bag index) the spell is cast from that wand for free. Takes a turn.
   */
  cast(id, target = null, { wand = null } = {}) {
    if (this.over) return false;
    const p = this.p, sp = SPELLS[id];
    const w = wand !== null ? p.bag[wand] : null;
    if (wand !== null && (!w || w.kind !== 'wand' || w.spell !== id || w.charges <= 0)) {
      this.say(w && w.kind === 'wand' ? 'The wand is out of charges.' : 'No such wand.');
      return false;
    }
    if (!w && !p.spells.includes(id)) return false;
    const cost = w ? 0 : this.spellCost(id);
    if (p.mp < cost) {
      this.say(`Not enough mana for ${sp.name}.`);
      return false;
    }
    let m = null;
    if (sp.aim === 'enemy') {
      m = this.spellTargets(id).find((mm) => mm.uid === target);
      if (!m) {
        this.say('No target in range.');
        return false;
      }
    }
    if (id === 'heal' && p.hp >= p.maxhp) {
      this.say('You are already at full health.');
      return false;
    }
    if (id === 'blink' && !(target && this.canBlinkTo(target.x, target.y))) {
      this.say('You cannot blink there.');
      return false;
    }
    if (id === 'nova' && !this.enemyAdjacent()) {
      this.say('No enemies next to you.');
      return false;
    }
    // pay
    if (w) {
      w.charges--;
      if (w.charges <= 0 && !w.unique) {
        p.bag.splice(wand, 1);
        this.say('The wand crumbles to dust.');
      }
    } else if (cost > 0 && this.hasUnique('echoes') && this.rng.chance(0.25)) {
      this.say('The Ring of Echoes hums: the spell costs nothing!', '#c792ea');
    } else {
      p.mp -= cost;
      if (p.surge) p.surge = false;
      else if (id === 'blink' && p.freeBlink) p.freeBlink = false;
    }
    const spw = this.spellPower();
    const R = this.rng;
    switch (id) {
      case 'firebolt': {
        this.emit({ t: 'bolt', kind: 'fire', x0: p.x, y0: p.y, x1: m.x, y1: m.y, color: sp.color });
        this.damageMonster(m, 3 + spw + R.int(0, 3), { verb: 'Your firebolt hits' });
        if (this.monsters.includes(m)) this.ignite(m, 3);
        break;
      }
      case 'frost': {
        const line = this.rayTiles(p.x, p.y, m.x, m.y, sp.range);
        const end = line.length ? line[line.length - 1] : [m.x, m.y];
        this.emit({ t: 'ray', x0: p.x, y0: p.y, x1: end[0], y1: end[1], color: sp.color });
        for (const [x, y] of line) {
          const o = this.monsterAt(x, y);
          if (!o) continue;
          this.damageMonster(o, 2 + spw + R.int(0, 2), { verb: 'The frost ray hits' });
          if (this.monsters.includes(o)) {
            o.frozen = Math.max(o.frozen, o.boss ? 1 : 2);
            o.charge = false;
            this.emit({ t: 'freeze', uid: o.uid, x: o.x, y: o.y });
          }
        }
        break;
      }
      case 'lightning': {
        const chain = [m];
        while (chain.length < 3) {
          const last = chain[chain.length - 1];
          const next = this.visibleMonsters()
            .filter((o) => !chain.includes(o) && this.dist(o, last) <= 3.5 && this.los(last.x, last.y, o.x, o.y))
            .sort((a, b) => this.dist(a, last) - this.dist(b, last))[0];
          if (!next) break;
          chain.push(next);
        }
        this.emit({ t: 'zap', pts: [[p.x, p.y], ...chain.map((o) => [o.x, o.y])] });
        const base = 4 + spw + R.int(0, 3);
        chain.forEach((o, k) => this.damageMonster(o, Math.max(1, Math.round(base * [1, 0.75, 0.55][k])), { verb: 'Lightning strikes' }));
        break;
      }
      case 'heal': {
        const got = Math.min(Math.round(p.maxhp * 0.35), p.maxhp - p.hp);
        p.hp += got;
        p.poison = 0;
        this.say(`Healing light mends you (+${got} HP).`, '#81c784');
        this.emit({ t: 'heal', n: got });
        break;
      }
      case 'blink': {
        const x0 = p.x, y0 = p.y;
        p.x = target.x;
        p.y = target.y;
        this.emit({ t: 'blink', x0, y0, x1: p.x, y1: p.y });
        this.say('You blink across the room.', '#c792ea');
        this.pickup();
        break;
      }
      case 'nova': {
        const adj = this.monsters.filter((o) => Math.abs(o.x - p.x) <= 1 && Math.abs(o.y - p.y) <= 1);
        this.emit({ t: 'nova', x: p.x, y: p.y });
        this.say('A ring of fire bursts from you!', '#ff7043');
        for (const o of adj) {
          this.damageMonster(o, 5 + spw + R.int(0, 3), { verb: 'The nova burns' });
          if (this.monsters.includes(o)) this.ignite(o, 2);
        }
        break;
      }
      default:
        break;
    }
    this.endTurn();
    return true;
  }

  /** Set a monster on fire (fire creatures are immune). */
  ignite(m, turns) {
    if (m.fire) return;
    m.burn = Math.max(m.burn, turns);
    m.burnDmg = Math.max(m.burnDmg, 2 + Math.floor(this.floor / 4));
    this.emit({ t: 'burn', uid: m.uid });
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
    let heal = Math.floor((dmg * this.stat('lifesteal')) / 100);
    const fang = this.hasUnique('dragonfang');
    if (fang) heal += 2;
    if (heal > 0 && p.hp < p.maxhp) {
      p.hp = Math.min(p.maxhp, p.hp + heal);
      this.emit({ t: 'heal', n: heal, quiet: true });
    }
    if (this.monsters.includes(m) && (fang || (this.stat('fire') && this.rng.chance(this.stat('fire') / 100)))) this.ignite(m, 3);
  }

  damageMonster(m, dmg, { crit = false, sneak = false, verb = 'You hit', quiet = false } = {}) {
    if (m.def) dmg = Math.max(1, dmg - m.def);
    m.hp -= dmg;
    m.awake = true;
    this.emit({ t: 'hit', uid: m.uid, x: m.x, y: m.y, dmg, crit });
    if (m.hp <= 0) {
      this.killMonster(m);
      return;
    }
    if (!quiet) {
      const pre = sneak ? 'Sneak attack! ' : crit ? 'Critical! ' : '';
      this.say(`${pre}${verb} the ${m.name} for ${dmg}.`, crit ? '#ffd54f' : '#c9d1d9');
    }
    if (m.boss) {
      this.announceBoss(m);
      if (!m.phase2 && m.hp <= m.maxhp / 2) this.bossPhase(m);
    }
  }

  /** A boss's banner and opening line, once. */
  announceBoss(m) {
    if (m.announced) return;
    m.announced = true;
    const info = BOSS_INFO[m.type];
    this.say(info ? info.wake : `${cap(theName(m))} notices you!`, '#ff5555');
    this.emit({ t: 'boss', phase: 'wake', uid: m.uid, type: m.type });
  }

  /** At half health every boss changes how it fights. */
  bossPhase(m) {
    m.phase2 = true;
    const info = BOSS_INFO[m.type];
    if (info) this.say(info.half, '#ff9e64');
    this.emit({ t: 'boss', phase: 'half', uid: m.uid, type: m.type });
    if (m.type === 'warden') {
      m.lo += 2;
      m.hi += 2;
      m.enraged = true;
    } else if (m.type === 'king') {
      const n = Math.round(m.maxhp * 0.25);
      m.hp = Math.min(m.maxhp, m.hp + n);
      this.emit({ t: 'mheal', uid: m.uid, x: m.x, y: m.y, n });
      m.cd = 0;
      this.summon(m, ['goblin'], 7, 'Goblin guards come running!', 3);
    } else if (m.type === 'seren') {
      this.serenFlees(m);
    } else if (m.type === 'dragon') {
      m.cd = Math.min(m.cd, 1);
      for (const o of this.monsters) o.awake = true;
    }
  }

  /** Seren vanishes to a spot 4-7 tiles from the hero and leaves a ring of fire behind. */
  serenFlees(m) {
    const p = this.p, ox = m.x, oy = m.y;
    const spots = [];
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const d = Math.abs(x - p.x) + Math.abs(y - p.y);
        if (d >= 4 && d <= 7 && this.tile(x, y) === T.FLOOR && this.canEnter(m, x, y) && this.isVisible(x, y)) spots.push([x, y]);
      }
    }
    if (spots.length) {
      [m.x, m.y] = this.rng.pick(spots);
      this.emit({ t: 'mblink', uid: m.uid, x0: ox, y0: oy, x1: m.x, y1: m.y });
    }
    for (const [dx, dy] of [[0, 0], ...D8]) {
      const x = ox + dx, y = oy + dy;
      if (this.tile(x, y) !== T.FLOOR || (x === p.x && y === p.y) || this.monsterAt(x, y) || this.itemAt(x, y) || this.isProp(x, y)) continue;
      const pet = activePet(this);
      if (pet && pet.x === x && pet.y === y) continue;
      this.tiles[idx(x, y)] = T.LAVA;
      this.flames.push({ x, y, t: 6 });
    }
    this.emit({ t: 'flames' });
  }

  killMonster(m) {
    const p = this.p;
    const i = this.monsters.indexOf(m);
    if (i < 0) return;
    if (m.boss && BOSS_INFO[m.type] && m.type !== 'dragon') this.say(BOSS_INFO[m.type].death, '#ffd54f');
    this.monsters.splice(i, 1);
    p.kills++;
    this.killsBy[m.type] = (this.killsBy[m.type] || 0) + 1;
    if (m.boss) {
      this.bossKills++;
      this.emit({ t: 'boss', phase: 'death', uid: m.uid, type: m.type });
    }
    this.emit({ t: 'kill', uid: m.uid, type: m.type, x: m.x, y: m.y, color: m.color, boss: m.boss });
    this.say(`You slay ${theName(m)}! (+${m.xp} xp)`, '#81c784');
    if (this.rng.chance(m.boss ? 1 : 0.3)) {
      const g = Math.round((this.rng.int(2, 6) + this.floor) * (m.boss ? 8 : 1) * this.goldMul());
      p.gold += g;
      this.emit({ t: 'gold', n: g, x: m.x, y: m.y });
    }
    if (p.killHeal && p.hp < p.maxhp) {
      p.hp = Math.min(p.maxhp, p.hp + p.killHeal);
    }
    if (this.hasUnique('bloodstone') && p.mp < p.maxmp) p.mp = Math.min(p.maxmp, p.mp + 2);
    if (this.hasUnique('shadowstep') && !p.freeBlink) {
      p.freeBlink = true;
      if (p.spells.includes('blink')) this.say('Shadows gather: your next Blink is free.', '#c792ea');
    }
    if (m.boss) {
      // bosses always drop a legendary (if any are left) plus good gear
      const u = this.rollUnique();
      const drops = [u || this.makeGear(this.rng.pick(['weapon', 'bow']), { tierBoost: 2, rarity: 'epic' }), this.makeGear(this.rng.pick(['armor', 'ring', 'amulet']), { tierBoost: 2, rarityBoost: 1.5 })];
      if (u) this.say(`${cap(theName(m))} drops something legendary: ${itemName(u)}!`, '#ff9e45');
      const spots = [[m.x, m.y], ...D8.map(([dx, dy]) => [m.x + dx, m.y + dy])];
      for (const it of drops) {
        const s = spots.find(([x, y]) => this.tile(x, y) === T.FLOOR && !this.itemAt(x, y) && !(x === p.x && y === p.y));
        if (s) this.items.push({ x: s[0], y: s[1], item: it });
      }
    } else if (m.elite || m.type === 'mimic') {
      // elites and mimics always drop magic gear or better
      const rarity = this.rng.weighted(['magic', 'rare', 'epic'], m.type === 'mimic' ? [20, 60, 20] : [60, 32, 8]);
      const it = this.makeGear(this.rng.pick(['weapon', 'armor', 'ring', 'amulet', 'bow']), { tierBoost: 1, rarity });
      const spots = [[m.x, m.y], ...D8.map(([dx, dy]) => [m.x + dx, m.y + dy])];
      const s = spots.find(([x, y]) => this.tile(x, y) === T.FLOOR && !this.itemAt(x, y) && !this.isProp(x, y) && !(x === p.x && y === p.y));
      if (s) this.items.push({ x: s[0], y: s[1], item: it });
    } else if (this.rng.chance(0.1) && !this.itemAt(m.x, m.y)) {
      this.items.push({ x: m.x, y: m.y, item: { kind: this.rng.weighted(['potion', 'mana', 'fireball', 'teleport'], [50, 20, 15, 15]) } });
    } else if (m.type === 'archer' && this.rng.chance(0.35) && !this.itemAt(m.x, m.y)) {
      this.items.push({ x: m.x, y: m.y, item: { kind: 'arrows', amount: this.rng.int(3, 6) } });
    }
    this.gainXp(Math.round(m.xp * this.diff().reward));
    petGainXp(this, m.xp);
    questsOnKill(this, m);
    if (m.type === 'dragon') {
      const first = !this.won;
      this.won = true;
      this.say(first ? BOSS_INFO.dragon.death : 'Vyrnax falls again. Will this dragon never stay dead?', '#ffd54f');
      // a way home: the dragon's lair has no stairs
      if (this.tile(m.x, m.y) === T.FLOOR || this.tile(m.x, m.y) === T.OPEN) {
        this.tiles[idx(m.x, m.y)] = T.WAYSTONE;
        this.waystone = { x: m.x, y: m.y };
        this.say('A waystone rises where the dragon fell.', '#ffe08a');
      }
      this.emit({ t: 'win', first });
    } else if (m.type === 'seren') {
      this.flags.serenSlain = true;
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
      this.say(`You were struck down by ${by} on floor ${this.floor}.`, '#ff5555');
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
      if (this.tile(x, y) !== T.FLOOR || this.monsterAt(x, y) || this.itemAt(x, y) || this.trapAt(x, y) || this.isProp(x, y)) continue;
      if (this.pet && this.pet.x === x && this.pet.y === y) continue;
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
    p.aegisUsed = false;
    if (p.buff) {
      this.say(`Your ${SHRINE_BUFFS[p.buff].name.toLowerCase()} fades.`);
      p.buff = null;
    }
    for (const it of p.bag) if (it.unique === 'storms') it.charges = it.max;
    this.deepest = Math.max(this.deepest, this.floor);
    this.buildLevel();
    const th = this.theme();
    this.say(`You descend to floor ${this.floor} (${th.name}).`, '#ebcb8b');
    this.floorNotes();
    this.emit({ t: 'descend' });
  }

  pickup() {
    const p = this.p;
    const o = this.itemAt(p.x, p.y);
    if (!o) return;
    const it = o.item;
    if (it.kind === 'gold') {
      const g = Math.round(it.amount * this.goldMul());
      p.gold += g;
      this.items.splice(this.items.indexOf(o), 1);
      this.say(`You find ${g} gold.`, '#ffd54f');
      this.emit({ t: 'gold', n: g, x: p.x, y: p.y });
    } else if (it.kind === 'key') {
      p.keys++;
      this.items.splice(this.items.indexOf(o), 1);
      this.say('You found the vault key!', '#ffd54f');
      this.emit({ t: 'pickup' });
    } else if (it.kind === 'quest') {
      this.items.splice(this.items.indexOf(o), 1);
      questsOnPickup(this, it);
      this.emit({ t: 'pickup' });
    } else if (it.kind === 'lore') {
      this.items.splice(this.items.indexOf(o), 1);
      if (!this.lore.includes(it.id)) this.lore.push(it.id);
      this.say(`You find a page: "${itemName(it)}". (It's in your journal.)`, '#e8d9b0');
      this.emit({ t: 'lore', id: it.id });
    } else if (it.kind === 'arrows') {
      p.arrows += it.amount;
      this.items.splice(this.items.indexOf(o), 1);
      this.say(`You pick up ${itemName(it)}.`, '#c9d1d9');
      this.emit({ t: 'pickup', quiet: true });
    } else if (p.bag.length < this.bagSize()) {
      p.bag.push(it);
      this.items.splice(this.items.indexOf(o), 1);
      this.noteItem(it);
      const rar = isGear(it) && it.rarity !== 'common' ? `${rarityOf(it).name.toLowerCase()} ` : '';
      this.say(`You pick up the ${rar}${itemName(it)}.`, isGear(it) ? rarityOf(it).color : '#4dd0e1');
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
    if (this.inTown) {
      if (activePet(this)) petTurn(this, this.playerDistMap());
      return;
    }
    if (p.cd > 0) p.cd--;
    if (p.poison > 0) {
      p.poison--;
      this.emit({ t: 'poison' });
      this.hurtPlayer(1, 'poison');
      if (this.over) return;
      if (!p.poison) this.say('The poison wears off.', '#9ccc65');
    } else if (this.turn % this.regenEvery() === 0 && p.hp < p.maxhp) p.hp++;
    if (this.flames && this.flames.length) {
      for (const f of this.flames) if (--f.t <= 0 && this.tiles[idx(f.x, f.y)] === T.LAVA) this.tiles[idx(f.x, f.y)] = T.FLOOR;
      const before = this.flames.length;
      this.flames = this.flames.filter((f) => f.t > 0);
      if (this.flames.length < before) this.emit({ t: 'flames' });
    }
    if (p.mp < p.maxmp && ++p.mpT >= this.manaEvery()) {
      p.mpT = 0;
      p.mp++;
    }
    this.updateFov();
    const dist = this.playerDistMap();
    if (activePet(this)) {
      petTurn(this, dist);
      this.updateFov();
    }
    this.monstersAct(dist);
    if (!this.over) this.updateFov();
  }

  /** Distance from the player over tiles monsters can walk (lava excluded). */
  playerDistMap() {
    if (this.inTown) return bfs(this.tiles, this.p.x, this.p.y, (t) => !SOLID.has(t));
    return bfs(this.tiles, this.p.x, this.p.y, (t) => t === T.FLOOR || t === T.OPEN || t === T.DOOR || t === T.WAYSTONE);
  }

  monstersAct(dist = this.playerDistMap()) {
    for (const m of this.monsters.slice()) {
      if (this.over) return;
      if (!this.monsters.includes(m)) continue;
      if (m.burn > 0) {
        m.burn--;
        this.damageMonster(m, m.burnDmg, { verb: 'Flames sear', quiet: true });
        if (!this.monsters.includes(m)) continue;
      }
      if (m.frozen > 0) {
        m.frozen--;
        continue;
      }
      this.monsterTurn(m, dist);
      if (m.elite === 'swift' && m.awake && !this.over && this.monsters.includes(m) && !m.charge) this.monsterTurn(m, dist);
    }
  }

  canEnter(m, x, y) {
    const t = this.tile(x, y);
    if (!(t === T.FLOOR || t === T.OPEN || t === T.DOOR || t === T.WAYSTONE || (t === T.LAVA && m.fire))) return false;
    if (x === this.p.x && y === this.p.y) return false;
    const pet = activePet(this);
    if (pet && pet.x === x && pet.y === y) return false;
    if (this.isProp(x, y)) return false;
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
        if (m.boss) this.announceBoss(m);
      }
      return;
    }
    if (m.boss && vis) this.announceBoss(m);

    if (m.charge) {
      m.charge = false;
      if (md === 1) this.monsterHit(m, 2.2);
      else {
        this.say(`The ${m.name}'s blow smashes the empty floor.`);
        this.emit({ t: 'whiff', uid: m.uid });
      }
      return;
    }

    if (m.type === 'goblin' && this.hasUnique('crown') && md <= 6 && this.stepAway(m, dist)) {
      if (!m.fled) this.say('The goblin bows before the crown and flees!');
      m.fled = 1;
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
        if (this.summon(m, ['goblin'], 7, 'The Goblin King calls for his guards!')) return;
        break;
      case 'warden':
        if (this.summon(m, ['rat', 'bat'], 8, 'The Bone Warden rattles: vermin pour out of the walls!')) return;
        if (md === 1 && this.rng.chance(m.enraged ? 0.7 : 0.4)) {
          m.charge = true;
          this.say('The Bone Warden lifts its great axe! (step away)', '#ff9e64');
          this.emit({ t: 'charge', uid: m.uid });
          return;
        }
        break;
      case 'cultist': {
        m.hcd = (m.hcd || 0) - 1;
        if (m.hcd <= 0) {
          const ally = this.monsters.find((o) => o !== m && o.hp < o.maxhp * 0.7 && Math.abs(o.x - m.x) + Math.abs(o.y - m.y) <= 6 && this.los(m.x, m.y, o.x, o.y));
          if (ally) {
            const n = Math.max(3, Math.round(ally.maxhp * (ally.boss ? 0.08 : 0.35)));
            ally.hp = Math.min(ally.maxhp, ally.hp + n);
            m.hcd = 4;
            this.emit({ t: 'mheal', uid: ally.uid, x: ally.x, y: ally.y, n, from: m.uid });
            if (vis || this.isVisible(ally.x, ally.y)) this.say(`The ash cultist chants and mends ${theName(ally)} (+${n}).`, '#ff9e64');
            return;
          }
        }
        if (vis && md <= m.range && this.los(m.x, m.y, p.x, p.y)) {
          if (md === 1 && this.rng.chance(0.5) && this.stepAway(m, dist)) return;
          this.monsterShoot(m);
          return;
        }
        break;
      }
      case 'seren':
        if (this.summon(m, ['imp'], 9, 'Seren chants: imps crawl out of the flames!')) return;
        if (vis && md <= m.range && this.los(m.x, m.y, p.x, p.y)) {
          if (md === 1 && this.rng.chance(0.5) && this.stepAway(m, dist)) return;
          this.monsterShoot(m);
          return;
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

  /** Bosses calling for help every `every` turns. Returns true if it used the turn. */
  summon(m, types, every, msg, max = 2) {
    m.cd--;
    if (m.cd > 0 || !this.isVisible(m.x, m.y)) return false;
    m.cd = every;
    let n = 0;
    for (const [dx, dy] of this.rng.shuffle(D8.slice())) {
      if (n >= max) break;
      if (this.canEnter(m, m.x + dx, m.y + dy) && this.tile(m.x + dx, m.y + dy) !== T.DOOR) {
        const g = this.makeMonster(this.rng.pick(types), m.x + dx, m.y + dy);
        g.awake = true;
        g.xp = 2;
        this.monsters.push(g);
        this.emit({ t: 'summon', x: g.x, y: g.y });
        n++;
      }
    }
    if (n) this.say(msg, '#ffd54f');
    return n > 0;
  }

  dragonTurn(m, md, vis) {
    const p = this.p;
    if (m.breath) {
      m.breath = false;
      m.cd = m.phase2 ? 2 : 4;
      const inRange = Math.hypot(m.x - p.x, m.y - p.y) <= 7.5;
      if (inRange && this.los(m.x, m.y, p.x, p.y)) {
        let dmg = Math.max(4, Math.round(this.rng.int(11, 17) * this.diff().dmg) - Math.floor(this.def() / 2));
        const stone = questState(this, 'flame') === 'active';
        if (stone) dmg = Math.round(dmg * 0.7);
        this.emit({ t: 'breath', x0: m.x, y0: m.y, x1: p.x, y1: p.y });
        this.say(`Vyrnax breathes fire! (-${dmg} HP)${stone ? ' The Sunstone flares and dulls the flames.' : ''}`, '#ff5555');
        this.hurtPlayer(dmg, 'dragon fire');
      } else {
        this.emit({ t: 'breath', x0: m.x, y0: m.y, x1: p.x, y1: p.y, miss: true });
        this.say("Vyrnax's fire roars past you.", '#ff9e64');
      }
      return true;
    }
    m.cd--;
    if (m.cd <= 0 && vis && md > 1 && md <= 7) {
      m.breath = true;
      this.say('Vyrnax inhales deeply... break line of sight!', '#ff5555');
      this.emit({ t: 'charge', uid: m.uid });
      return true;
    }
    return false;
  }

  chase(m, dist) {
    const p = this.p;
    const nextToHero = Math.abs(m.x - p.x) + Math.abs(m.y - p.y) === 1;
    // a pet next to it may draw the attack (dogs more often)
    const pet = activePet(this);
    if (pet && Math.abs(m.x - pet.x) + Math.abs(m.y - pet.y) === 1 && (!nextToHero || this.rng.chance(PETS[pet.id].taunt))) {
      hurtPet(this, m);
      return;
    }
    if (nextToHero) {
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

  /** Aegis of Dawn soaks the first hit on each floor. */
  aegisBlock(m) {
    if (this.p.aegisUsed || !this.hasUnique('aegis')) return false;
    this.p.aegisUsed = true;
    this.say(`The Aegis of Dawn flares and blocks the ${m.name}'s attack!`, '#ffd54f');
    this.emit({ t: 'block' });
    return true;
  }

  monsterHit(m, mult) {
    const p = this.p;
    this.emit({ t: 'mattack', uid: m.uid });
    if (this.rng.chance(this.dodgeChance() + 0.12)) {
      this.say(`The ${m.name} misses you.`);
      this.emit({ t: 'miss' });
      return;
    }
    if (this.aegisBlock(m)) return;
    const dmg = Math.max(1, this.monsterRoll(m, mult) - this.def());
    this.say(`${cap(theName(m))} ${mult > 1 ? 'smashes' : 'hits'} you for ${dmg}.`, '#ff6b6b');
    this.hurtPlayer(dmg, m.boss ? theName(m) : article(m.name));
    if (!this.over && m.elite === 'vampiric') {
      const n = Math.min(m.maxhp - m.hp, Math.ceil(dmg / 2));
      if (n > 0) {
        m.hp += n;
        this.emit({ t: 'mheal', uid: m.uid, x: m.x, y: m.y, n });
      }
    }
    if (!this.over && m.poison) this.poisonPlayer(m);
    const thorns = this.stat('thorns');
    if (!this.over && thorns > 0 && this.monsters.includes(m)) {
      this.damageMonster(m, thorns, { verb: 'Thorns prick' });
    }
  }

  poisonPlayer(m) {
    const p = this.p;
    if (!p.poison) this.say(`The ${m.name}'s bite burns: you are poisoned! (a potion cures it)`, '#9ccc65');
    p.poison = POISON_TURNS;
    this.emit({ t: 'poisoned' });
  }

  monsterShoot(m) {
    const p = this.p;
    this.emit({ t: 'bolt', kind: m.fire ? 'fire' : 'arrow', x0: m.x, y0: m.y, x1: p.x, y1: p.y, color: m.fire ? '#ff7043' : '#e5e9f0' });
    if (this.rng.chance(this.dodgeChance() + 0.2)) {
      this.say(`${cap(theName(m))}'s ${m.fire ? 'fire' : 'arrow'} misses.`);
      this.emit({ t: 'miss' });
      return;
    }
    if (this.aegisBlock(m)) return;
    const dmg = Math.max(1, this.monsterRoll(m) - this.def());
    this.say(`${cap(theName(m))} ${m.fire ? 'scorches' : 'shoots'} you for ${dmg}.`, '#ff6b6b');
    this.hurtPlayer(dmg, m.boss ? theName(m) : article(m.name));
  }

  // ---------------------------------------------------------------- pathing for tap-to-move / explore
  playerPassable(x, y, target, risky = false) {
    const t = this.tile(x, y);
    if (!this.explored[idx(x, y)]) return false;
    if (t === T.LOCKED) return target && this.p.keys > 0;
    if (target) return t !== T.WALL;
    if (SOLID.has(t) || this.npcAt(x, y)) return false;
    if (t === T.LAVA && !risky) return false;
    if (this.isProp(x, y)) return false;
    const tr = this.trapAt(x, y);
    if (tr && tr.known && !risky) return false;
    if (this.stairs && x === this.stairs.x && y === this.stairs.y) return false;
    // stepping on a waystone asks to go home: only walk there on purpose
    if (t === T.WAYSTONE) return false;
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
    if (this.inTown) return null;
    if (toStairs) {
      if (!this.stairs || !this.explored[idx(this.stairs.x, this.stairs.y)]) return null;
      return this.pathTo(this.stairs.x, this.stairs.y);
    }
    const bagFull = this.p.bag.length >= this.bagSize();
    const goal = (x, y) => {
      const o = this.itemAt(x, y);
      if (o && !o.ignored && (!bagFull || o.item.kind === 'gold' || o.item.kind === 'key' || o.item.kind === 'arrows')) return true;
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
