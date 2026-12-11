// Brightwater, the town above the dungeon: its map, its people and what they sell.
// Pure data and functions (no DOM) so they can be tested in node.
import { W, H, T } from './data.js';

/**
 * Townspeople and interactive objects. Positions are filled in by buildTown().
 * shop: which stock they sell (they also buy anything). services: extra dialog buttons.
 */
export const NPCS = {
  maren: { name: 'Elder Maren', title: 'Town elder', sprite: 'npc_maren', color: '#c792ea',
    lines: ['The Dawn keep you, child.', 'Every night the tremors grow a little stronger.', 'Brightwater has stood for three hundred years. I mean to see it stand three hundred more.'] },
  hale: { name: 'Captain Hale', title: 'Town guard and trainer', sprite: 'npc_hale', color: '#64b5f6', services: ['bounty', 'train'],
    lines: ['Keep your guard up and your blade sharp.', 'Gold for monster heads. Simple work, honest pay.', 'Train with me. Coin well spent keeps you breathing.'] },
  bram: { name: 'Bram', title: 'Blacksmith', sprite: 'npc_bram', color: '#ff9e64', shop: 'smith', services: ['reforge'],
    lines: ['Steel, iron, and a hot forge. What else does a body need?', 'Bring me something worth reforging.', 'Mind the anvil.'] },
  lila: { name: 'Lila', title: 'Herbalist', sprite: 'npc_lila', color: '#81c784', shop: 'herbs',
    lines: ['Fresh potions, brewed this morning!', 'A healing draught a day keeps the grave away.', 'Smell that? Moonmint. Lovely.'] },
  orsa: { name: 'Madame Orsa', title: 'Mystic', sprite: 'npc_orsa', color: '#ba68c8', shop: 'mystic',
    lines: ['The cards said you would come.', 'Magic has a price. Mine is very reasonable.', 'I see... a dragon. And gold. Mostly gold.'] },
  mira: { name: 'Mira', title: 'Merchant', sprite: 'npc_mira', color: '#ffd54f', shop: 'general',
    lines: ['Scrolls, arrows, odds and ends!', 'I buy anything. Well, almost anything.', 'Never go down without a Town Portal scroll, dear.'] },
  ivy: { name: 'Ivy', title: 'Fletcher', sprite: 'npc_ivy', color: '#a3c255', shop: 'fletcher',
    lines: ['Straight shafts and true feathers.', 'A good bow is worth ten swords. Don\'t tell Bram.', 'Out of arrows? Not on my watch.'] },
  gus: { name: 'Gus', title: 'Tavern keeper', sprite: 'npc_gus', color: '#d4a373', services: ['rumor'],
    lines: ['Welcome to the Sleeping Dragon! Bad name these days, I know.', 'Pull up a stool. First ale\'s on the house, for heroes.', 'You hear all sorts of things behind a bar.'] },
  wren: { name: 'Wren', title: 'Village kid', sprite: 'npc_wren', color: '#ffab91',
    lines: ['Are you a real hero? Can I see your sword?', 'When I grow up I\'m going down the well too!', 'Mum says I can\'t go near the well.'] },
  pip: { name: 'Old Pip', title: 'Fisherman', sprite: 'npc_pip', color: '#90caf9',
    lines: ['Fish ain\'t biting since the quake.', 'Fifty years I\'ve fished this river.', 'Hmph. Heroes. In my day we just called them people with swords.'] },
  chest: { name: 'Your chest', title: 'Stash', sprite: 'chest', color: '#d4a373', object: true, services: ['stash'] },
  kennel: { name: 'Pet kennel', title: 'Your companions', sprite: 'kennel', color: '#d4a373', object: true, services: ['pets'] },
};
export const NPC_IDS = Object.keys(NPCS);

/** Shown by Gus. */
export const RUMORS = [
  'Waystones on floors 2, 4, 6 and 8 take you home, and the well can send you straight back down to them.',
  'Ogres wind up before a big swing. When one raises its club, step away!',
  'The dragon has to breathe in before it breathes fire. Break line of sight.',
  'Rogues spot traps from far away. The rest of us have to search (wait a turn next to suspicious floor).',
  'Vault keys are always somewhere on the same floor as the vault.',
  'Bram can reforge your gear into something rarer. Costs a pretty penny, though.',
  'Pets that get knocked out limp home to rest. They\'ll be back on their feet by the time you are.',
  'Frost Ray freezes everything in a line. Lovely for corridors.',
  'Mira swears by Town Portal scrolls. Never go deep without one.',
  'Captain Hale pays well for bounties. Check his board whenever you\'re back.',
];

/** Where you appear in town: just south of the well. */
export const TOWN_SPAWN = { x: 23, y: 13 };
export const WELL_POS = { x: 23, y: 12 };

const NPC_POS = {
  maren: [25, 9], hale: [26, 12], bram: [10, 12], lila: [17, 12], orsa: [34, 12], gus: [43, 12],
  mira: [20, 17], chest: [5, 21], kennel: [9, 21], wren: [13, 21], ivy: [41, 21], pip: [12, 25],
};

/** Small stable hash for scenery. */
const hash = (x, y) => (((x * 73856093) ^ (y * 19349663)) >>> 0) % 997;

/** The town map: { tiles, npcs: [{id, x, y}] }. Always the same layout. */
export function buildTown() {
  const tiles = new Array(W * H).fill(T.GRASS);
  const set = (x, y, t) => {
    if (x >= 0 && y >= 0 && x < W && y < H) tiles[y * W + x] = t;
  };
  const get = (x, y) => (x >= 0 && y >= 0 && x < W && y < H ? tiles[y * W + x] : T.TREE);
  const rect = (x0, y0, x1, y1, t) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, t);
  };
  // forest border, a little ragged
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const edge = Math.min(x, y, W - 1 - x, H - 1 - y);
      if (edge <= 1 || (edge === 2 && hash(x, y) % 3 === 0)) set(x, y, T.TREE);
    }
  }
  // the river along the south, with a bridge
  rect(2, 26, W - 3, 27, T.WATER);
  rect(23, 26, 24, 27, T.BRIDGE);
  // streets and the square
  rect(3, 14, 44, 15, T.PATH);
  rect(23, 8, 24, 29, T.PATH);
  rect(4, 22, 43, 22, T.PATH);
  rect(19, 11, 28, 18, T.PATH);
  rect(23, 26, 24, 27, T.BRIDGE);
  // houses: two rows of roof, walls below, a door in the bottom wall
  const house = (x0, y0, w, h, doorX) => {
    rect(x0, y0, x0 + w - 1, y0 + 1, T.ROOF);
    rect(x0, y0 + 2, x0 + w - 1, y0 + h - 1, T.HOUSE);
    set(doorX, y0 + h - 1, T.HDOOR);
  };
  house(19, 3, 10, 5, 23); // Elder's hall
  rect(20, 8, 27, 10, T.PATH);
  house(4, 6, 8, 5, 8); // forge
  rect(6, 11, 11, 13, T.PATH);
  house(13, 7, 6, 4, 15); // herbalist
  rect(14, 11, 17, 13, T.PATH);
  house(30, 6, 6, 5, 32); // mystic
  rect(30, 11, 34, 13, T.PATH);
  house(37, 5, 8, 6, 41); // tavern
  rect(38, 11, 43, 13, T.PATH);
  house(4, 17, 7, 4, 7); // the hero's home
  rect(7, 21, 7, 21, T.PATH);
  house(36, 17, 7, 4, 39); // fletcher
  rect(39, 21, 39, 21, T.PATH);
  set(WELL_POS.x, WELL_POS.y, T.WELL);

  // scenery: flowers and the odd tree, never next to a path, house or person
  const near = (x, y) => {
    for (const [nx, ny] of Object.values(NPC_POS)) if (Math.abs(nx - x) <= 1 && Math.abs(ny - y) <= 1) return true;
    return false;
  };
  const openGrass = (x, y) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (get(x + dx, y + dy) !== T.GRASS && get(x + dx, y + dy) !== T.TREE) return false;
    return true;
  };
  for (let y = 2; y < H - 2; y++) {
    for (let x = 2; x < W - 2; x++) {
      if (get(x, y) !== T.GRASS || near(x, y)) continue;
      const h = hash(x, y);
      if (h % 23 === 0 && openGrass(x, y) && y !== 25) set(x, y, T.TREE);
      else if (h % 11 === 0) set(x, y, T.FLOWERS);
    }
  }
  const npcs = Object.entries(NPC_POS).map(([id, [x, y]]) => ({ id, x, y }));
  return { tiles, npcs };
}

// ---------------------------------------------------------------- shops
/** Display names of the shops (keyed like NPCS[*].shop). */
export const SHOPS = {
  general: 'General goods',
  smith: 'Forge',
  herbs: 'Herbs and potions',
  mystic: 'Magic',
  fletcher: 'Bows and arrows',
};

/**
 * What each shop sells. `g` is the game (for its rng and gear makers); gear is
 * made for the deepest floor reached, so stock improves as you go deeper.
 */
export function shopItems(id, g) {
  const r = g.rng;
  const gear = (kind, boost = {}) => g.makeGear(kind, { tierBoost: 1, rarityBoost: 0.5, noLegendary: true, ...boost });
  switch (id) {
    case 'general':
      return [
        { kind: 'portal' }, { kind: 'portal' }, { kind: 'portal' },
        { kind: 'mapping' }, { kind: 'teleport' }, { kind: 'fireball' },
        { kind: 'potion' }, { kind: 'arrows', amount: 20 },
      ];
    case 'smith':
      return [gear('weapon'), gear('weapon', { rarityBoost: 1 }), gear('armor'), gear('armor', { rarityBoost: 1 }), gear(r.pick(['weapon', 'armor']), { tierBoost: 2 })];
    case 'herbs':
      return [{ kind: 'potion' }, { kind: 'potion' }, { kind: 'potion' }, { kind: 'potion' }, { kind: 'mana' }, { kind: 'mana' }, { kind: 'elixir' }];
    case 'mystic':
      return [g.randomBook(), g.randomBook(), g.randomWand(), gear('ring'), gear('amulet'), gear(r.pick(['ring', 'amulet']), { rarityBoost: 1 })];
    case 'fletcher':
      return [gear('bow'), gear('bow', { rarityBoost: 1 }), { kind: 'arrows', amount: 30 }, { kind: 'arrows', amount: 30 }, { kind: 'arrows', amount: 60 }];
    default:
      return [];
  }
}
