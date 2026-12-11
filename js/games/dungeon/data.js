// Static data for the Dungeon: tiles, themes, monsters, items, classes, perks.

export const W = 48;
export const H = 32;
export const MAX_FLOOR = 10;
export const FOV_RADIUS = 7;

export const T = { WALL: 0, FLOOR: 1, DOOR: 2, OPEN: 3, LOCKED: 4, LAVA: 5 };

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

// ai: melee | erratic | coward | ranged | slow | fast | heavy | summoner | dragon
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
};

export const BOSSES = {
  king: { name: 'Goblin King', color: '#ffd54f', hp: 70, lo: 5, hi: 9, xp: 60, ai: 'summoner', boss: true },
  dragon: { name: 'Dragon', color: '#ff5555', hp: 160, lo: 8, hi: 13, xp: 150, ai: 'dragon', boss: true, fire: true },
};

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

export const WEAPON_AFFIXES = {
  vampiric: { prefix: 'Vampiric', desc: 'heal 25% of damage dealt' },
  keen: { prefix: 'Keen', desc: '+10% critical chance' },
  flaming: { prefix: 'Flaming', desc: '+3 damage' },
};

export const ARMOR_AFFIXES = {
  thorns: { suffix: 'of Thorns', desc: 'attackers take 2 damage' },
  mending: { suffix: 'of Mending', desc: 'regenerate much faster' },
  shadows: { suffix: 'of Shadows', desc: '+8% dodge' },
};

export const CONSUMABLES = {
  potion: { name: 'Healing Potion', desc: 'Restore 40% of your HP.', color: '#ff6b6b' },
  fireball: { name: 'Scroll of Fireball', desc: 'Burn every enemy you can see.', color: '#ff9e64' },
  teleport: { name: 'Scroll of Teleport', desc: 'Vanish to a random spot on this floor.', color: '#c792ea' },
  mapping: { name: 'Scroll of Mapping', desc: 'Reveal the whole floor.', color: '#4dd0e1' },
  elixir: { name: 'Elixir of Life', desc: 'Permanently +6 max HP.', color: '#ffd54f' },
};

export const CLASSES = {
  warrior: {
    name: 'Warrior', color: '#e06c75', hp: 30, atk: 1, def: 1, crit: 0.08, dodge: 0.03,
    ability: 'cleave', weapon: 'Short Sword',
    desc: 'Tough and well armored. Cleave strikes every adjacent enemy.',
  },
  rogue: {
    name: 'Rogue', color: '#81c784', hp: 24, atk: 0, def: 0, crit: 0.18, dodge: 0.12,
    ability: 'shadow', weapon: 'Dagger',
    desc: 'High crits and dodge. Spots traps, sneaks past sleepers. Shadow Strike: next hit deals triple damage.',
  },
  mage: {
    name: 'Mage', color: '#64b5f6', hp: 18, atk: 0, def: 0, crit: 0.08, dodge: 0.05,
    ability: 'firebolt', weapon: 'Dagger',
    desc: 'Frail, but Firebolt hits the nearest visible enemy from range. Starts with a Fireball scroll.',
  },
};

export const ABILITIES = {
  cleave: { name: 'Cleave', cd: 6 },
  shadow: { name: 'Shadow Strike', cd: 8 },
  firebolt: { name: 'Firebolt', cd: 5 },
};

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
};

export const PERK_IDS = Object.keys(PERKS);
