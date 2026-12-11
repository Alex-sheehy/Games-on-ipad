// Ember Rift data: characters, enemies, upgrades, meta unlocks.

export const ARENA = { w: 960, h: 600 };
export const ROOMS_PER_ACT = 6; // the 6th room of each act is the boss
export const ACTS = 3;
export const ACT_COLORS = ['#4dd0e1', '#b388ff', '#ff6e6e'];
export const ACT_NAMES = ['The Ashen Gate', 'The Hollow Hive', 'The Rift Heart'];

const base = {
  maxHp: 6, dmg: 10, rate: 4, bspeed: 640, range: 460, count: 1, spread: 0.14, pierce: 0, bounce: 0,
  size: 5, crit: 0.05, critMult: 2, burn: 0, frost: 0, orbitals: 0, orbDmg: 14, homing: 0,
  dashCharges: 1, dashCd: 1.1, dashDmg: 0, speed: 240, magnet: 90, specialCd: 10, nova: 16,
  vamp: 0, volatile: 0, knock: 120, revive: 0, regenRoom: 0,
};

export const CHARACTERS = {
  ranger: {
    name: 'Ranger', color: '#4dd0e1', cost: 0,
    desc: 'Balanced. Fast auto-aimed shots.',
    stats: { ...base },
  },
  brawler: {
    name: 'Brawler', color: '#ff9e64', cost: 120,
    desc: 'Tanky. Short-range shotgun blasts with heavy knockback.',
    stats: { ...base, maxHp: 8, dmg: 8, rate: 2.6, count: 4, spread: 0.32, range: 290, bspeed: 560, speed: 228, knock: 260 },
  },
  arcanist: {
    name: 'Arcanist', color: '#c792ea', cost: 250,
    desc: 'Fragile. Homing orbs and two orbiting blades. Faster Nova.',
    stats: { ...base, maxHp: 5, dmg: 9, rate: 3.2, bspeed: 470, homing: 1, orbitals: 2, specialCd: 7.5, size: 6 },
  },
};

// cost: spawn budget, hp at act 1
export const ENEMIES = {
  grunt: { hp: 30, r: 14, speed: 100, cost: 1, color: '#ff6b6b', from: 1 },
  bat: { hp: 12, r: 10, speed: 165, cost: 0.6, color: '#ffd54f', from: 1 },
  shooter: { hp: 28, r: 14, speed: 85, cost: 1.5, color: '#b388ff', from: 1 },
  dasher: { hp: 42, r: 15, speed: 70, cost: 2, color: '#ff9e64', from: 1, minRoom: 2 },
  splitter: { hp: 55, r: 19, speed: 70, cost: 2.5, color: '#81c784', from: 2 },
  mini: { hp: 16, r: 10, speed: 135, cost: 0, color: '#a5d6a7', from: 99 },
  turret: { hp: 70, r: 17, speed: 0, cost: 3, color: '#90a4ae', from: 2 },
};

export const BOSSES = [
  { name: 'The Brute', hp: 2200, r: 40, speed: 70, color: '#ff7043' },
  { name: 'The Hive Queen', hp: 3900, r: 44, speed: 45, color: '#b388ff' },
  { name: 'The Rift Eye', hp: 5600, r: 38, speed: 0, color: '#ff5252' },
];

export const RARITY = {
  common: { color: '#c9d1d9', weight: 60, price: 30 },
  rare: { color: '#388bfd', weight: 28, price: 55 },
  epic: { color: '#a371f7', weight: 10, price: 90 },
  legendary: { color: '#d29922', weight: 2.5, price: 150 },
};

// apply(st) mutates the stat block. max = stack cap.
export const UPGRADES = {
  power: { name: 'Power', rarity: 'common', max: 6, desc: '+20% damage', apply: (s) => { s.dmg *= 1.2; } },
  rapid: { name: 'Rapid Fire', rarity: 'common', max: 6, desc: '+18% fire rate', apply: (s) => { s.rate *= 1.18; } },
  velocity: { name: 'Velocity', rarity: 'common', max: 4, desc: '+25% shot speed and range', apply: (s) => { s.bspeed *= 1.25; s.range *= 1.15; } },
  vitality: { name: 'Vitality', rarity: 'common', max: 5, desc: '+1 max HP and heal 1', apply: (s) => { s.maxHp += 1; }, heal: 1 },
  swift: { name: 'Swift', rarity: 'common', max: 4, desc: '+12% move speed', apply: (s) => { s.speed *= 1.12; } },
  magnet: { name: 'Magnet', rarity: 'common', max: 3, desc: '+70% coin pickup radius', apply: (s) => { s.magnet *= 1.7; } },
  multishot: { name: 'Multishot', rarity: 'rare', max: 4, desc: '+1 projectile', apply: (s) => { s.count += 1; s.spread = Math.max(s.spread, 0.12); } },
  pierce: { name: 'Piercing', rarity: 'rare', max: 4, desc: 'Shots pass through +1 enemy', apply: (s) => { s.pierce += 1; } },
  ricochet: { name: 'Ricochet', rarity: 'rare', max: 3, desc: 'Shots bounce to +1 more enemy', apply: (s) => { s.bounce += 1; } },
  crit: { name: 'Deadeye', rarity: 'rare', max: 4, desc: '+12% critical chance', apply: (s) => { s.crit += 0.12; } },
  burn: { name: 'Ignite', rarity: 'rare', max: 3, desc: 'Hits set enemies on fire', apply: (s) => { s.burn += 1; } },
  frost: { name: 'Frostbite', rarity: 'rare', max: 2, desc: 'Hits slow enemies', apply: (s) => { s.frost += 1; } },
  dash: { name: 'Second Wind', rarity: 'rare', max: 2, desc: '+1 dash charge', apply: (s) => { s.dashCharges += 1; } },
  big: { name: 'Heavy Rounds', rarity: 'rare', max: 3, desc: 'Bigger shots, +15% damage, more knockback', apply: (s) => { s.size *= 1.35; s.dmg *= 1.15; s.knock *= 1.3; } },
  orbital: { name: 'Orbital Blade', rarity: 'rare', max: 4, desc: '+1 blade orbiting you', apply: (s) => { s.orbitals += 1; } },
  seeker: { name: 'Seeker', rarity: 'epic', max: 1, desc: 'Shots home in on enemies', apply: (s) => { s.homing += 1; } },
  vampire: { name: 'Vampire', rarity: 'epic', max: 2, desc: 'Kills have a 5% chance to heal 1', apply: (s) => { s.vamp += 0.05; } },
  volatile: { name: 'Volatile', rarity: 'epic', max: 2, desc: 'Enemies explode on death', apply: (s) => { s.volatile += 1; } },
  nova: { name: 'Supernova', rarity: 'epic', max: 2, desc: 'Nova recharges 30% faster, +8 bolts', apply: (s) => { s.specialCd *= 0.7; s.nova += 8; } },
  ram: { name: 'Battering Dash', rarity: 'epic', max: 2, desc: 'Dashing through enemies deals heavy damage', apply: (s) => { s.dashDmg += 45; } },
  overclock: { name: 'Overclock', rarity: 'epic', max: 2, desc: '+35% fire rate, +15% damage', apply: (s) => { s.rate *= 1.35; s.dmg *= 1.15; } },
  medic: { name: 'Field Medic', rarity: 'epic', max: 1, desc: 'Heal 1 HP after every room', apply: (s) => { s.regenRoom += 1; } },
  hell: { name: 'Bullet Storm', rarity: 'legendary', max: 1, desc: '+2 projectiles and +20% fire rate', apply: (s) => { s.count += 2; s.rate *= 1.2; s.spread = Math.max(s.spread, 0.14); } },
  phoenix: { name: 'Phoenix Feather', rarity: 'legendary', max: 1, desc: 'Once per run, revive with half HP', apply: (s) => { s.revive += 1; } },
  godspeed: { name: 'Godspeed', rarity: 'legendary', max: 1, desc: '+25% speed, +1 dash, dash recharges 40% faster', apply: (s) => { s.speed *= 1.25; s.dashCharges += 1; s.dashCd *= 0.6; } },
  titan: { name: 'Titan Heart', rarity: 'legendary', max: 1, desc: '+3 max HP, full heal, +25% damage', apply: (s) => { s.maxHp += 3; s.dmg *= 1.25; }, heal: 99 },
};

export const SYNERGIES = [
  { ids: ['burn', 'frost'], name: 'Thermal Shock', desc: 'burning + slowed enemies take +50% damage' },
  { ids: ['volatile', 'burn'], name: 'Wildfire', desc: 'explosions set enemies on fire' },
  { ids: ['orbital', 'frost'], name: 'Cryo Blades', desc: 'blades slow enemies' },
];

// meta progression bought with shards
export const META = {
  hp1: { name: '+1 starting HP', cost: 60 },
  dmg1: { name: '+10% starting damage', cost: 90 },
  coin1: { name: 'Start each run with 40 coins', cost: 70 },
  hp2: { name: '+1 more starting HP', cost: 180, needs: 'hp1' },
  reroll: { name: 'One free reroll per reward', cost: 150 },
  dmg2: { name: '+10% more starting damage', cost: 240, needs: 'dmg1' },
};

export const ROOM_TYPES = {
  fight: { name: 'Fight', icon: '⚔️', desc: 'Clear the waves, choose an upgrade.' },
  elite: { name: 'Elite', icon: '💀', desc: 'Tougher foes, rarer upgrade.' },
  treasure: { name: 'Treasure', icon: '💎', desc: 'A free rare upgrade and coins.' },
  shop: { name: 'Shop', icon: '🛒', desc: 'Spend coins on upgrades and healing.' },
  rest: { name: 'Campfire', icon: '🔥', desc: 'Heal fully, or gain +1 max HP.' },
  boss: { name: 'Boss', icon: '👑', desc: 'The guardian of this act.' },
};
