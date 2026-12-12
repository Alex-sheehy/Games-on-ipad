// Static data for the Dungeon: tiles, themes, monsters, items, classes, perks.

export const W = 48;
export const H = 32;
export const MAX_FLOOR = 10;
export const FOV_RADIUS = 7;

export const T = {
  WALL: 0, FLOOR: 1, DOOR: 2, OPEN: 3, LOCKED: 4, LAVA: 5, WAYSTONE: 6,
  // town tiles
  GRASS: 7, PATH: 8, WATER: 9, TREE: 10, HOUSE: 11, ROOF: 12, HDOOR: 13, WELL: 14, FLOWERS: 15, BRIDGE: 16,
};
/** Tiles nobody can walk onto. */
export const SOLID = new Set([T.WALL, T.WATER, T.TREE, T.HOUSE, T.ROOF, T.HDOOR, T.WELL]);
/** Floors with a waystone back to town (it also unlocks that depth at the well). */
export const WAYSTONE_FLOORS = [2, 4, 6, 8];
export const TOWN_NAME = 'Brightwater';

export const THEMES = [
  {
    name: 'Crypt', wall: '#4a5263', wallTop: '#6a7488', floor: '#26231f', floor2: '#2b2823', dot: '#3a352d',
    wallPal: { 1: '#1c1e26', 2: '#3d4352', 3: '#586174', 4: '#76819a' },
    floorPal: { 1: '#24221d', 2: '#35322c', 3: '#454037', 4: '#575044' },
  },
  {
    name: 'Caves', wall: '#5e4634', wallTop: '#7f6049', floor: '#29211a', floor2: '#2e251d', dot: '#3f3326',
    wallPal: { 1: '#22170f', 2: '#5e4634', 3: '#7f6049', 4: '#9c7a5e' },
    floorPal: { 1: '#251c14', 2: '#3a2f24', 3: '#4c3e2f', 4: '#5d4c3a' },
  },
  {
    name: 'Inferno', wall: '#552626', wallTop: '#7a3636', floor: '#271917', floor2: '#2d1d1a', dot: '#3d2621',
    wallPal: { 1: '#200c0c', 2: '#552626', 3: '#7a3636', 4: '#9a4a40' },
    floorPal: { 1: '#221412', 2: '#382421', 3: '#4a302a', 4: '#5c3b33' },
  },
];

export function themeFor(floor) {
  return floor <= 3 ? 0 : floor <= 7 ? 1 : 2;
}

// ai: melee | erratic | coward | ranged | slow | fast | heavy | summoner | cultist | dragon
export const MONSTERS = {
  rat: { name: 'rat', color: '#b0a090', hp: 4, lo: 1, hi: 2, xp: 3, from: 1, to: 3, ai: 'melee' },
  bat: { name: 'bat', color: '#c792ea', hp: 5, lo: 1, hi: 3, xp: 4, from: 1, to: 4, ai: 'erratic' },
  goblin: { name: 'goblin', color: '#7bd88f', hp: 8, lo: 2, hi: 4, xp: 6, from: 2, to: 5, ai: 'coward' },
  archer: { name: 'skeleton archer', color: '#e5e9f0', hp: 9, lo: 2, hi: 4, xp: 9, from: 3, to: 7, ai: 'ranged', range: 5 },
  slime: { name: 'slime', color: '#9ccc65', hp: 16, lo: 2, hi: 5, xp: 8, from: 3, to: 6, ai: 'slow' },
  orc: { name: 'orc', color: '#ff9e64', hp: 18, lo: 4, hi: 7, xp: 14, from: 4, to: 8, ai: 'melee' },
  ogre: { name: 'ogre', color: '#d4a373', hp: 32, lo: 5, hi: 8, xp: 24, from: 6, to: 10, ai: 'heavy' },
  troll: { name: 'troll', color: '#e06c75', hp: 28, lo: 5, hi: 8, xp: 22, from: 6, to: 10, ai: 'melee', regen: 1 },
  wraith: { name: 'wraith', color: '#8fa1ff', hp: 22, lo: 6, hi: 10, xp: 30, from: 7, to: 10, ai: 'fast' },
  imp: { name: 'fire imp', color: '#ff7043', hp: 14, lo: 4, hi: 7, xp: 18, from: 8, to: 10, ai: 'ranged', range: 4, fire: true },
  spider: { name: 'cave spider', color: '#9a86a6', hp: 12, lo: 2, hi: 4, xp: 12, from: 4, to: 7, ai: 'melee', poison: true },
  cultist: { name: 'ash cultist', color: '#ff9e64', hp: 16, lo: 3, hi: 6, xp: 20, from: 7, to: 10, ai: 'cultist', range: 4, fire: true },
  // never rolled for a room: chests turn into these
  mimic: { name: 'mimic', color: '#c08a22', hp: 26, lo: 4, hi: 7, xp: 30, from: 99, to: 0, ai: 'melee' },
};

/** Poison from a spider bite: damage per turn and how many turns it lasts. */
export const POISON_TURNS = 4;

/** Elite monsters (from floor 3): a stronger version with a coloured aura and better loot. */
export const ELITE_FLOOR = 3;
export const ELITE_CHANCE = 0.12;
export const ELITES = {
  brutal: { name: 'Brutal', color: '#ff5555', desc: 'hits much harder' },
  armored: { name: 'Armored', color: '#c0c8d0', desc: 'armor soaks 3 damage from every hit' },
  swift: { name: 'Swift', color: '#7fd8ff', desc: 'acts twice a turn' },
  vampiric: { name: 'Vampiric', color: '#c792ea', desc: 'heals when it hurts you' },
};
export const ELITE_IDS = Object.keys(ELITES);

// proper: a name, not a kind of creature ("Vyrnax", not "the Vyrnax").
export const BOSSES = {
  warden: { name: 'Bone Warden', color: '#e5e9f0', hp: 48, lo: 4, hi: 7, xp: 40, ai: 'warden', boss: true, floor: 3 },
  king: { name: 'Goblin King', color: '#ffd54f', hp: 70, lo: 5, hi: 9, xp: 60, ai: 'summoner', boss: true, floor: 5 },
  seren: { name: 'Seren the Ashen', color: '#ff7043', hp: 115, lo: 6, hi: 10, xp: 110, ai: 'seren', boss: true, fire: true, range: 5, proper: true, floor: 8 },
  dragon: { name: 'Vyrnax', color: '#ff5555', hp: 160, lo: 8, hi: 13, xp: 150, ai: 'dragon', boss: true, fire: true, proper: true, floor: 10 },
};

/** Boss banners and lines: when they wake, at half health, and when they fall. */
export const BOSS_INFO = {
  warden: {
    title: 'Keeper of the Crypt',
    wake: 'The Bone Warden rises: "NONE PASS THE SEAL."',
    half: 'The Warden\'s bones knit back together, bigger than before! It swings harder now.',
    death: '"The seal... is... broken..." The Warden falls apart.',
  },
  king: {
    title: 'Lord of the Deep Halls',
    wake: 'The Goblin King bellows: "Who dares enter my court?! GUARDS!"',
    half: 'The Goblin King gulps a potion and screams for every guard he has!',
    death: '"My shiny... my crown..." The Goblin King is dead.',
  },
  seren: {
    title: 'The Ashen Hand',
    wake: 'Seren turns from the flames: "Maren taught me to read the old runes. She never asked what I read."',
    half: 'Seren laughs and vanishes in a burst of flame, leaving fire all around!',
    death: '"Tell her... I only wanted to see him wake..." Seren crumbles into ash.',
  },
  dragon: {
    title: 'The Sunken Flame',
    wake: 'Vyrnax uncoils: "THREE HUNDRED YEARS I HAVE WAITED IN THE DARK."',
    half: 'Vyrnax roars and the whole dungeon shakes! His fire comes faster now.',
    death: 'Vyrnax falls! The ground stops shaking at last.',
  },
};

/** Shrine blessings: they last until you leave the floor. */
export const SHRINE_BUFFS = {
  might: { name: 'Blessing of Might', desc: '+2 attack' },
  guard: { name: 'Blessing of Stone', desc: '+2 defense' },
  keen: { name: 'Blessing of the Hawk', desc: '+15% critical chance' },
};
export const SHRINE_IDS = Object.keys(SHRINE_BUFFS);

export const WEAPONS = [
  { name: 'Dagger', atk: 1, tier: 1 },
  { name: 'Short Sword', atk: 2, tier: 2 },
  { name: 'Mace', atk: 3, tier: 3 },
  { name: 'Battle Axe', atk: 4, tier: 5 },
  { name: 'Longsword', atk: 5, tier: 6 },
  { name: 'War Hammer', atk: 7, tier: 8 },
  { name: 'Rune Blade', atk: 9, tier: 10 },
];

export const ARMORS = [
  { name: 'Leather Armor', def: 1, tier: 1 },
  { name: 'Studded Armor', def: 2, tier: 3 },
  { name: 'Chain Mail', def: 3, tier: 4 },
  { name: 'Scale Mail', def: 4, tier: 6 },
  { name: 'Plate Armor', def: 5, tier: 8 },
  { name: 'Dragon Scale', def: 7, tier: 10 },
];

export const BOWS = [
  { name: 'Shortbow', lo: 2, hi: 4, range: 6, tier: 1 },
  { name: 'Longbow', lo: 3, hi: 6, range: 8, tier: 4 },
  { name: 'Crossbow', lo: 4, hi: 7, range: 6, tier: 6, pierce: true },
  { name: 'Elven Bow', lo: 5, hi: 8, range: 8, tier: 8 },
];

export const SAVE_VERSION = 3;
export const BASE_BAG = 10;
export const STASH_SIZE = 20;
/** Share of gold lost when the hero falls in the dungeon (on Normal; see DIFFICULTIES). */
export const DEATH_GOLD_LOSS = 0.3;

/**
 * Difficulty, chosen with a new hero and changeable at any time.
 * hp / dmg: monster health and damage. elite: elite chance. goldLoss: gold lost on death.
 * reward: extra gold and XP for playing on a harder setting.
 */
export const DIFFICULTIES = {
  easy: { name: 'Easy', color: '#81c784', desc: 'Weaker monsters, fewer elites, you lose little gold when you fall.', hp: 0.75, dmg: 0.7, elite: 0.5, goldLoss: 0.1, reward: 1 },
  normal: { name: 'Normal', color: '#64b5f6', desc: 'The dungeon as it was meant to be.', hp: 1, dmg: 1, elite: 1, goldLoss: DEATH_GOLD_LOSS, reward: 1 },
  hard: { name: 'Hard', color: '#ff9e64', desc: 'Tougher, harder-hitting monsters and more elites. +15% gold and XP.', hp: 1.25, dmg: 1.3, elite: 1.75, goldLoss: 0.4, reward: 1.15 },
  nightmare: { name: 'Nightmare', color: '#ff5555', desc: 'For heroes who want to suffer. +30% gold and XP.', hp: 1.5, dmg: 1.6, elite: 2.5, goldLoss: 0.5, reward: 1.3 },
};
export const DIFFICULTY_IDS = Object.keys(DIFFICULTIES);

// Equipment slots on the hero; an item's kind says which slot it goes in.
export const SLOTS = ['weapon', 'armor', 'ranged', 'ring', 'amulet'];
export const SLOT_OF = { weapon: 'weapon', armor: 'armor', bow: 'ranged', ring: 'ring', amulet: 'amulet' };

export const RARITIES = {
  common: { name: 'Common', color: '#e6edf3', affixes: 0, bonus: 0, rank: 0 },
  magic: { name: 'Magic', color: '#64b5f6', affixes: 1, bonus: 1, rank: 1 },
  rare: { name: 'Rare', color: '#ffd54f', affixes: 2, bonus: 1, rank: 2 },
  epic: { name: 'Epic', color: '#c792ea', affixes: 3, bonus: 2, rank: 3 },
  legendary: { name: 'Legendary', color: '#ff9e45', affixes: 0, bonus: 0, rank: 4 },
};
export const RARITY_IDS = Object.keys(RARITIES);

// What an affix or item adds. Percent stats are whole numbers (10 = 10%).
export const STATS = {
  atk: { label: 'attack' },
  def: { label: 'defense' },
  dmg: { label: 'damage' },
  range: { label: 'range' },
  crit: { label: 'critical chance', pct: true },
  dodge: { label: 'dodge', pct: true },
  maxhp: { label: 'max HP' },
  maxmp: { label: 'max mana' },
  mpregen: { label: 'mana regen' },
  bowdmg: { label: 'bow damage' },
  spell: { label: 'spell power' },
  gold: { label: 'gold found', pct: true },
  light: { label: 'sight radius' },
  thorns: { label: 'thorns damage' },
  lifesteal: { label: 'life steal', pct: true },
  regen: { label: 'hp regen' },
  fire: { label: 'ignite chance', pct: true },
};

// roll(floor, rng) → value. slots: item kinds the affix can appear on.
export const AFFIXES = {
  might: { prefix: 'Mighty', suffix: 'of Might', stat: 'atk', slots: ['weapon', 'ring', 'amulet'], roll: (f, r) => 1 + r.int(0, Math.floor(f / 4)) },
  guard: { prefix: 'Sturdy', suffix: 'of Warding', stat: 'def', slots: ['armor', 'ring', 'amulet'], roll: (f, r) => 1 + r.int(0, Math.floor(f / 4)) },
  keen: { prefix: 'Keen', suffix: 'of Precision', stat: 'crit', slots: ['weapon', 'bow', 'ring', 'amulet'], roll: (f, r) => r.int(5, 9) + Math.floor(f / 3) },
  nimble: { prefix: 'Nimble', suffix: 'of Shadows', stat: 'dodge', slots: ['armor', 'ring', 'amulet'], roll: (f, r) => r.int(4, 7) + Math.floor(f / 4) },
  vigor: { prefix: 'Hale', suffix: 'of Vigor', stat: 'maxhp', slots: ['armor', 'ring', 'amulet'], roll: (f, r) => r.int(4, 6) + f },
  mind: { prefix: 'Wise', suffix: 'of the Mind', stat: 'maxmp', slots: ['armor', 'ring', 'amulet'], roll: (f, r) => r.int(2, 4) + Math.floor(f / 4) },
  flow: { prefix: 'Flowing', suffix: 'of Flow', stat: 'mpregen', slots: ['ring', 'amulet'], roll: () => 1 },
  aim: { prefix: 'True', suffix: 'of the Hawk', stat: 'bowdmg', slots: ['bow', 'ring', 'amulet'], roll: (f, r) => 1 + r.int(0, 1 + Math.floor(f / 4)) },
  arcane: { prefix: 'Arcane', suffix: 'of Sorcery', stat: 'spell', slots: ['weapon', 'ring', 'amulet'], roll: (f, r) => 1 + r.int(0, 1 + Math.floor(f / 4)) },
  fortune: { prefix: 'Lucky', suffix: 'of Fortune', stat: 'gold', slots: ['ring', 'amulet'], roll: (f, r) => r.int(15, 30) },
  light: { prefix: 'Bright', suffix: 'of Light', stat: 'light', slots: ['amulet', 'ring'], roll: () => 1 },
  thorns: { prefix: 'Spiked', suffix: 'of Thorns', stat: 'thorns', slots: ['armor'], roll: (f, r) => 2 + r.int(0, Math.floor(f / 3)) },
  leech: { prefix: 'Vampiric', suffix: 'of the Leech', stat: 'lifesteal', slots: ['weapon', 'ring'], roll: (f, r) => r.int(10, 20) },
  mending: { prefix: 'Mending', suffix: 'of Mending', stat: 'regen', slots: ['armor', 'amulet'], roll: (f, r) => r.int(2, 4) },
  flaming: { prefix: 'Flaming', suffix: 'of Embers', stat: 'fire', slots: ['weapon', 'bow'], roll: (f, r) => r.int(20, 35) },
};

// One of each per run at most. Bosses always drop one.
export const UNIQUES = {
  dragonfang: { name: 'Dragonfang', kind: 'weapon', base: 'Longsword', atk: 7, mods: { crit: 10 }, power: 'Every hit sets the enemy burning and heals you 2 HP.' },
  whisperwind: { name: 'Whisperwind', kind: 'bow', base: 'Longbow', lo: 5, hi: 8, range: 9, pierce: true, mods: { bowdmg: 1 }, power: 'Arrows pierce and are always recovered.' },
  crown: { name: 'Crown of the Goblin King', kind: 'amulet', base: 'Amulet', mods: { gold: 50, maxhp: 6 }, power: 'Goblins flee in terror from you.' },
  echoes: { name: 'Ring of Echoes', kind: 'ring', base: 'Ring', mods: { maxmp: 4, spell: 1 }, power: '25% of your spells cost no mana.' },
  aegis: { name: 'Aegis of Dawn', kind: 'armor', base: 'Plate Armor', def: 6, mods: { maxhp: 8 }, power: 'Blocks the first hit you take on each floor.' },
  storms: { name: 'Staff of Storms', kind: 'wand', spell: 'lightning', charges: 6, power: 'Chain Lightning wand that recharges on every new floor.' },
  bloodstone: { name: 'Bloodstone Ring', kind: 'ring', base: 'Ring', mods: { lifesteal: 12, atk: 1 }, power: 'Every kill restores 2 mana.' },
  shadowstep: { name: 'Shadowstep Cloak', kind: 'armor', base: 'Leather Armor', def: 3, mods: { dodge: 12 }, power: 'After a kill, your next Blink costs no mana.' },
};
export const UNIQUE_IDS = Object.keys(UNIQUES);

export const SPELLS = {
  firebolt: { name: 'Firebolt', mp: 3, aim: 'enemy', range: 8, color: '#ff9e45', desc: 'Hurl fire at an enemy and set it burning.' },
  frost: { name: 'Frost Ray', mp: 4, aim: 'enemy', range: 7, color: '#7fd8ff', desc: 'Hits every enemy in a line and freezes them for 2 turns.' },
  lightning: { name: 'Chain Lightning', mp: 6, aim: 'enemy', range: 8, color: '#fff27a', desc: 'Strikes an enemy, then jumps to up to 2 more nearby.' },
  heal: { name: 'Heal', mp: 5, aim: 'self', color: '#81c784', desc: 'Restore 35% of your HP.' },
  blink: { name: 'Blink', mp: 4, aim: 'tile', range: 5, color: '#c792ea', desc: 'Teleport to a spot you can see, up to 5 tiles away.' },
  nova: { name: 'Fire Nova', mp: 7, aim: 'self', color: '#ff7043', desc: 'Flames burst out and burn every enemy next to you.' },
};
export const SPELL_IDS = Object.keys(SPELLS);

export const WAND_NAMES = { lightning: 'Wand of Lightning', frost: 'Wand of Frost', firebolt: 'Wand of Fire' };

export const CONSUMABLES = {
  potion: { name: 'Healing Potion', desc: 'Restore 40% of your HP.', color: '#ff6b6b' },
  mana: { name: 'Mana Potion', desc: 'Restore 60% of your mana.', color: '#4a7fd6' },
  fireball: { name: 'Scroll of Fireball', desc: 'Burn every enemy you can see.', color: '#ff9e64' },
  teleport: { name: 'Scroll of Teleport', desc: 'Vanish to a random spot on this floor.', color: '#c792ea' },
  mapping: { name: 'Scroll of Mapping', desc: 'Reveal the whole floor.', color: '#4dd0e1' },
  elixir: { name: 'Elixir of Life', desc: 'Permanently +6 max HP.', color: '#ffd54f' },
  portal: { name: 'Scroll of Town Portal', desc: 'Return to Brightwater from anywhere in the dungeon.', color: '#ffe08a' },
};

export const CLASSES = {
  warrior: {
    name: 'Warrior', color: '#e06c75', hp: 30, atk: 1, def: 1, crit: 0.08, dodge: 0.03,
    ability: 'cleave', weapon: 'Short Sword', armor: 'Leather Armor', mp: 4, mpEvery: 6, spells: [],
    desc: 'Tough and well armored. Cleave strikes every adjacent enemy.',
  },
  rogue: {
    name: 'Rogue', color: '#81c784', hp: 24, atk: 0, def: 0, crit: 0.18, dodge: 0.12,
    ability: 'shadow', weapon: 'Dagger', mp: 4, mpEvery: 5, spells: [],
    desc: 'High crits and dodge, spots traps, +1 range and +25% damage with bows. Shadow Strike: next hit deals triple damage.',
  },
  mage: {
    name: 'Mage', color: '#64b5f6', hp: 18, atk: 0, def: 0, crit: 0.08, dodge: 0.05,
    ability: 'surge', weapon: 'Dagger', mp: 14, mpEvery: 4, spells: ['firebolt', 'frost'],
    desc: 'Frail, but knows Firebolt and Frost Ray and regains mana fast. Arcane Surge restores half your mana and makes the next spell free.',
  },
  ranger: {
    name: 'Ranger', color: '#a3c255', hp: 26, atk: 1, def: 0, crit: 0.1, dodge: 0.08,
    ability: 'volley', weapon: 'Dagger', bow: 'Shortbow', arrows: 30, mp: 4, mpEvery: 5, spells: [],
    desc: 'Starts with a Shortbow and 30 arrows. Eagle Eye: +1 range and +10% crit with bows. Volley shoots every enemy in range.',
  },
};

export const ABILITIES = {
  cleave: { name: 'Cleave', cd: 6 },
  shadow: { name: 'Shadow Strike', cd: 8 },
  surge: { name: 'Arcane Surge', cd: 18 },
  volley: { name: 'Volley', cd: 7 },
};

// ---------------------------------------------------------------- town services
/** Training with Captain Hale: permanent, paid in gold. cost[i] is the price of level i+1. */
export const TRAINING = {
  vitality: { name: 'Vitality', desc: '+4 max HP', cost: [60, 120, 200, 320, 480] },
  wisdom: { name: 'Wisdom', desc: '+2 max mana', cost: [80, 160, 280, 420] },
  pockets: { name: 'Deep Pockets', desc: '+1 bag slot', cost: [120, 300, 600] },
  fortune: { name: 'Fortune', desc: '+10% gold found', cost: [100, 220, 400] },
  weapons: { name: 'Weapon Drills', desc: '+1 attack', cost: [250, 650] },
  guard: { name: 'Shield Drills', desc: '+1 defense', cost: [250, 650] },
};

/** Bram's reforge: raise a weapon or armour one rarity (adds an affix). Price by current rarity. */
export const REFORGE_COST = { common: 60, magic: 160, rare: 380 };

export const PERKS = {
  vitality: { name: 'Vitality', desc: '+10 max HP' },
  might: { name: 'Might', desc: '+1 attack' },
  toughness: { name: 'Toughness', desc: '+1 defense' },
  precision: { name: 'Precision', desc: '+6% critical chance' },
  evasion: { name: 'Evasion', desc: '+6% dodge chance' },
  bloodlust: { name: 'Bloodlust', desc: 'Heal 3 HP on every kill' },
  alchemy: { name: 'Alchemy', desc: 'Potions heal 50% more' },
  regeneration: { name: 'Regeneration', desc: 'Regenerate HP faster' },
  greed: { name: 'Greed', desc: '+30% gold found' },
  focus: { name: 'Focus', desc: 'Ability cooldown -1 turn' },
  arcana: { name: 'Arcana', desc: '+3 max mana and +1 spell power' },
  marksman: { name: 'Marksman', desc: '+2 bow damage and +1 bow range' },
};

export const PERK_IDS = Object.keys(PERKS);
