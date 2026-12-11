// Pixel-art sprites for the Dungeon. Each sprite is 16 rows of 16 characters;
// every character is a palette key and '.' is transparent. Sprites face right.
// Baking (to small canvases) happens lazily in the browser; the data itself is
// plain so it can be validated in node.

import { QITEMS } from './quests.js';

export const SIZE = 16;

// Shared palette. Sprites can override or add keys with `pal`.
export const PAL = {
  k: '#1b1622', // outline / darkest
  w: '#f4f1ea', // white
  g: '#a3acb9', // grey
  G: '#5f6875', // dark grey
  s: '#efc39b', // skin
  S: '#c58f68', // skin shadow
  b: '#9a6334', // brown
  B: '#5e3b1f', // dark brown
  r: '#e04848', // red
  R: '#8e2522', // dark red
  o: '#ff9e45', // orange
  y: '#ffd54f', // yellow / gold
  Y: '#c08a22', // dark gold
  e: '#6cc04a', // green
  E: '#3b7a2a', // dark green
  c: '#5fd6e8', // cyan
  C: '#2b8fa3', // dark cyan
  u: '#4a7fd6', // blue
  U: '#2c4a8a', // dark blue
  p: '#a35fd6', // purple
  P: '#5e3592', // dark purple
  m: '#d5dce4', // metal light
  M: '#808b98', // metal dark
  f: '#fff0a0', // fire core
  z: '#f49ac1', // pink
  a: '#7a8796', // armour main (recoloured per tier)
  A: '#4b5563', // armour shade
  h: '#b0473d', // class colour main (recoloured per class)
  H: '#6e2a24', // class colour shade
};

// ---------------------------------------------------------------- heroes (layer 1: body)
// The right hand (holding the weapon) is around column 12, row 8.
const HERO = {
  warrior: {
    px: [
      '................',
      '.....kkkkkk.....',
      '....kmmmmmmk....',
      '....kmMMMMmk....',
      '....kMssskMk....',
      '....kMsskskk....',
      '.....kssssk.....',
      '...kkhhaahhkk...',
      '..ksahaaaahask..',
      '..ksaaAaaAaask..',
      '..ksaaaaaaaask..',
      '...kkAAyyAAkk...',
      '....kaak.aak....',
      '....kaak.aak....',
      '....kBBk.kBBk...',
      '...kBBBk.kBBBk..',
    ],
  },
  rogue: {
    pal: { h: '#3f6b3a', H: '#25421f' },
    px: [
      '................',
      '.....kkkkk......',
      '....khhhhhk.....',
      '...khhHHHhhk....',
      '...khHssskhk....',
      '...khHskskhk....',
      '...khhssssk.....',
      '...kkHhaahHkk...',
      '..ksHaaaaaaHsk..',
      '..ksHaAaaAaHsk..',
      '..kskaaaaaakk...',
      '...kkBByyBBk....',
      '....kaak.aak....',
      '....kaak.aak....',
      '....kBBk.kBBk...',
      '...kBBBk.kBBBk..',
    ],
  },
  mage: {
    pal: { h: '#3f63c9', H: '#243b80' },
    px: [
      '.......kk.......',
      '......khhk......',
      '.....khhyhk.....',
      '....khhhhhhk....',
      '..kkhhhhhhhhkk..',
      '...kkssssskk....',
      '....ksskskk.....',
      '....kwwssk......',
      '..kshwwwhhhhsk..',
      '..kshhwwhhhhsk..',
      '..kshhhwhhhhsk..',
      '...khhhhyhhhk...',
      '...khhhhhhhhk...',
      '...khhHhhHhhk...',
      '...khHHkkHHhk...',
      '...kkk....kkk...',
    ],
  },
  ranger: {
    pal: { h: '#6d8f2e', H: '#3f5a19' },
    px: [
      '................',
      '......kkkk......',
      '.....khhhhk.....',
      '....khhhhhhk....',
      '....khssskhk....',
      '....khskskhk....',
      '.....kssssk.....',
      '...kkHbaabHkk...',
      '..ksHabaaaaHsk..',
      '..ksHaabaaaHsk..',
      '..ksHaaabaaHsk..',
      '...kkBByyBBkk...',
      '....kaak.aak....',
      '....kHHk.kHHk...',
      '....kBBk.kBBk...',
      '...kBBBk.kBBBk..',
    ],
  },
};

// ---------------------------------------------------------------- weapon overlays (layer 2)
const WEAPON_LAYERS = {
  dagger: [
    '................', '................', '................', '................',
    '................', '..............k.', '.............kmk', '............kmk.',
    '..........kykk..', '...........kk...', '................', '................',
    '................', '................', '................', '................',
  ],
  sword: [
    '................', '..............k.', '.............kmk', '............kmMk',
    '...........kmMk.', '..........kmMk..', '.........kmMk...', '......k.kmMk....',
    '......kykMk.....', '.......kyk......', '......kBkyk.....', '.....kBk.k......',
    '......k.........', '................', '................', '................',
  ],
  mace: [
    '................', '................', '.............kk.', '............kMMk',
    '..........kMmMMk', '...........kMMMk', '............kMk.', '...........kBk..',
    '..........kBk...', '.........kBk....', '................', '................',
    '................', '................', '................', '................',
  ],
  axe: [
    '................', '...........kkk..', '..........kmmMk.', '..........kmMMMk',
    '..........kmMMMk', '...........kMMBk', '............kBk.', '...........kBk..',
    '..........kBk...', '.........kBk....', '........kBk.....', '................',
    '................', '................', '................', '................',
  ],
  hammer: [
    '................', '..........kkkkk.', '..........kMmMMk', '..........kMMMMk',
    '..........kkBkkk', '............kBk.', '...........kBk..', '..........kBk...',
    '.........kBk....', '........kBk.....', '................', '................',
    '................', '................', '................', '................',
  ],
  rune: [
    '..............k.', '.............kck', '............kcCk', '...........kcCk.',
    '..........kcCk..', '.........kcCk...', '........kcCk....', '......k.kcCk....',
    '......kpkCk.....', '.......kpk......', '......kPkpk.....', '.....kPk.k......',
    '......k.........', '................', '................', '................',
  ],
};

// Bow carried on the back (layer 0, drawn behind the body).
const BOW_BACK = [
  '................', '...kk...........', '..kbk...........', '..kbk...........',
  '.kbk.k..........', '.kbk..k.........', '.kbk...k........', '.kbk...k........',
  '.kbk...k........', '.kbk..k.........', '..kbkk..........', '..kbk...........',
  '...kk...........', '................', '................', '................',
];

// ---------------------------------------------------------------- monsters
const MONSTER_SPRITES = {
  rat: {
    pal: { g: '#a89a86', G: '#6b5e4e' },
    px: [
      '................', '................', '................', '................',
      '................', '................', '................', '..........kk....',
      '.........kggk.kk', '........kgggkkgk', '...kkkkkgggggkgk', '..kgggggggggkggz',
      '.kgGggggggggggk.', 'k.kGGggggGGgk...', 'k..kkGk..kGk....', '.kk..k....k.....',
    ],
  },
  bat: {
    pal: { p: '#9b6fd0', P: '#5a3c86' },
    px: [
      '................', '................', 'k..............k', 'kk............kk',
      'kPk....k.k...kPk', 'kPPk..kpkpk.kPPk', 'kPppk.kpppkkPppk', 'kPpppkpypypkpppk',
      '.kPppppppppppPk.', '..kPPpppppppPk..', '...kkkpppppkk...', '......kpppk.....',
      '.......kpk......', '........k.......', '................', '................',
    ],
    alt: [
      '................', '................', '................', '................',
      '.......k.k......', '......kpkpk.....', '......kpppk.....', '..kkkkpypypkkkk.',
      '.kPPppppppppPPk.', 'kPpppppppppppppk', 'kPppkkpppppkkPpk', 'kPpk..kpppk..kPk',
      'kPk....kpk....kk', 'kk......k.......', '................', '................',
    ],
  },
  goblin: {
    px: [
      '................', '................', '................', '...k........k...',
      '..kek.kkkk.kek..', '..keekeeeekeek..', '...keeekeeekk...', '....keekeekek...',
      '....keeeeeek....', '.....kerrek.....', '....kbbbbbbk....', '...kebbbbbbek.k.',
      '...ke.bbbb.ekmk.', '.....kbBBbk.kk..', '.....kEkkEk.....', '....kEEk.kEEk...',
    ],
  },
  archer: {
    px: [
      '................', '.....kkkk.......', '....kwwwwk......', '...kwwkwwkk.....',
      '...kwwwkwwk..k..', '...kkwwwwk..kbk.', '.....kwk...kb.k.', '....kwkwkwkb..k.',
      '...kw.kwk.wkb.k.', '...kw.kwk..kb.k.', '.....kwkwk..kbk.', '.....kwkwk...k..',
      '....kwk.kwk.....', '....kwk.kwk.....', '...kwwk.kwwk....', '...kkk...kkk....',
    ],
  },
  slime: {
    pal: { e: '#8fd14f', E: '#4f8a24' },
    px: [
      '................', '................', '................', '................',
      '................', '................', '.......kkk......', '.....kkeeekk....',
      '....keeeeeweek..', '...keeeeeewweek.', '...keekeeekeeek.', '..keeekeeekeeeek',
      '..keeeeeeeeeeeek', '.kEeeeeeeeeeeeEk', '.kEEEeeeeeeeEEEk', '..kkkkkkkkkkkkk.',
    ],
  },
  orc: {
    pal: { e: '#7aa34a', E: '#4c6b2b' },
    px: [
      '................', '.....kkkkkk.....', '....keeeeeek....', '...keekeekeek...',
      '...keeeeeeeek...', '...kewEEEEwek...', '....keeeeeek....', '..kkkMMMMMMkkk..',
      '.keeMMmMMmMMeek.', '.keekMMMMMMkeek.', '.kek.MMMMMM.kek.', '..k.kBByyBBk.k..',
      '....kMMk.kMMk...', '....kEEk.kEEk...', '...kBBBk.kBBBk..', '...kkkk...kkkk..',
    ],
  },
  ogre: {
    pal: { s: '#d9a873', S: '#a67748' },
    px: [
      '.....kkkkkkk....', '....ksssssssk...', '...kssksssksk...', '...ksssssssssk..',
      '...kssSwSwSssk..', '....kssssssk....', '..kkbbbbbbbbkk..', '.ksssbbbbbbbsssk',
      'kssSkbbbbbbbkSsk', 'kssk.bbbbbbb.ksk', '.kk..bbbbbbb..kk', '....kBBBBBBBk...',
      '....ksssk.ksssk.', '....ksssk.ksssk.', '...kSSSSk.kSSSSk', '...kkkkk...kkkk.',
    ],
  },
  troll: {
    pal: { e: '#5f9c86', E: '#3a6657' },
    px: [
      '................', '.....kkkkk......', '....keeeeek.....', '...keekeekek....',
      '...keeeeeeek....', '...keezeezek....', '..kkkeeeeekkk...', '.keeeeeeeeeeek..',
      'keeEeeeeeeeEeek.', 'keek.eeeeee.keek', 'keek.eEEEEe.keek', '.kk.kBBBBBBk.kk.',
      '....keeek.keeek.', '....keeek.keeek.', '...kEEEEk.kEEEEk', '...kkkkk...kkkk.',
    ],
  },
  wraith: {
    pal: { u: '#8fa1ff', U: '#4d5bb3' },
    px: [
      '................', '......kkkk......', '.....kUUUUk.....', '....kUuuuuUk....',
      '....kUkcUkcUk...', '....kUuuuuUk....', '...kUuuuuuuUk...', '..kUuuUuuUuuUk..',
      '.kUuk.uuuu.kuUk.', '.kuk..uuuu..kuk.', '..k...uuuu...k..', '.....kuuuuuk....',
      '.....kuUuUuk....', '....kuU.u.Uuk...', '....ku..u..uk...', '.....k..k..k....',
    ],
  },
  imp: {
    pal: { r: '#ff6a3d', R: '#b0331a' },
    px: [
      '................', '................', '....k......k....', '...krk....krk...',
      '...krrkkkkrrk...', '....krrrrrrk....', '....krfrrfrk....', '....krrrrrrk..k.',
      '.....krRRrk..kok', '..kk.krrrrk.kfok', '.krrkkrrrrkk.kk.', '.kk..krrrrk.....',
      '.....kRrrRk.....', '....kRk..kRk....', '....kk....kk....', '................',
    ],
  },
  king: {
    pal: { p: '#8e44ad', P: '#5b2c6f' },
    px: [
      '....k.k..k.k....', '....kykkykyk....', '....kyyyyyyk....', '...kkeeeeeekk...',
      '..kekeekeekek...', '..keeeeeeeeeek..', '...keerrrreek...', '..kPPppppppPPk..',
      '.kPppyppppyppPk.', '.kPeppppppppePk.', '.kPeppYYYYppePk.', '.kPPpppppppppPk.',
      '..kPppppppppPk..', '...kEEk..kEEk...', '...kEEk..kEEk...', '..kkkkk..kkkkk..',
    ],
  },
  dragon: {
    pal: { r: '#d83a3a', R: '#7d1d1d', y: '#ffcf5c' },
    px: [
      '..........kk....', '.........krrk.k.', '..kk....krrrrkrk', '.kRRk...krykrrrk',
      '.kRrRk..krrrrrRk', 'kRrrrRkkrrrRRkk.', 'kRrrrrrrrrrk....', '.kRrrrrrrrrrk...',
      '..kRrryyyyrrrk..', '...krryyyyyrrrk.', '...krrryyyyrrrk.', '..kkrrrrrrrrrrk.',
      '.krk.krrrk.krrkk', 'krk..kRRk..kRRk.', 'kk..kRRk...kRRk.', '....kkk....kkk..',
    ],
  },
};

// ---------------------------------------------------------------- items
const ITEM_SPRITES = {
  gold: {
    px: [
      '................', '................', '................', '................',
      '................', '................', '.......kkk......', '......kyyyk.....',
      '.....kyywYk.....', '...kkkyyyYkkk...', '..kyyyk kkyyyk..', '..kywYYkkywYYk..',
      '.kkyyYkyykyyYkk.', 'kyywyykyyyyYyyk.', 'kyyyYYkkyyYYkkk.', '.kkkkk..kkkk....',
    ].map((r) => r.replace(/ /g, '.')),
  },
  key: {
    px: [
      '................', '................', '................', '................',
      '...kkkk.........', '..kyyyyk........', '.kyykkyykkkkkkk.', '.kyk..kyyyyyyyyk',
      '.kyykkyykkkykkyk', '..kyyyyk..kyk.kk', '...kkkk....k....', '................',
      '................', '................', '................', '................',
    ],
  },
  potion: {
    pal: { l: '#e8434a', L: '#9c1f2a' },
    px: [
      '................', '................', '......kkkk......', '......kbbk......',
      '......kkkk......', '.......kwk......', '.......kwk......', '......kwwwk.....',
      '.....kwllllk....', '....kwllwlllk...', '....kllwlllLk...', '....klllllLLk...',
      '....kLlllLLLk...', '.....kLLLLLk....', '......kkkkk.....', '................',
    ],
  },
  scroll: {
    pal: { q: '#efe3c2', Q: '#c9b88a', n: '#ff9e45' },
    px: [
      '................', '................', '................', '..kkk.......kkk.',
      '.kQqQkkkkkkkQqQk', '.kqQqqqqqqqqqQqk', '.kQqqqkkkqkqqQqk', '.kqQnnnnnnnnnQqk',
      '.kQqnnnnnnnnnQqk', '.kqQqkkqkkqqqQqk', '.kQqqqqqqqqqqQqk', '.kqQkkkkkkkkkQqk',
      '..kkk.......kkk.', '................', '................', '................',
    ],
  },
  i_dagger: {
    px: [
      '................', '................', '................', '...........kk...',
      '..........kmmk..', '.........kmMk...', '........kmMk....', '.......kmMk.....',
      '...kk.kmMk......', '....kykMk.......', '....kyyk........', '...kBkkyk.......',
      '..kBk...k.......', '..kk............', '................', '................',
    ],
  },
  i_sword: {
    px: [
      '.............kk.', '............kmmk', '...........kmMk.', '..........kmMk..',
      '.........kmMk...', '........kmMk....', '.......kmMk.....', '......kmMk......',
      '..kk.kmMk.......', '...kykMk........', '....kyk.........', '...kBkyk........',
      '..kBk..k........', '.kBk............', '.kk.............', '................',
    ],
  },
  i_mace: {
    px: [
      '................', '...........kk...', '..........kMMk.k', '.........kMmMMMk',
      '.........kMMMMk.', '..........kMMMk.', '.........kBkkk..', '........kBk.....',
      '.......kBk......', '......kBk.......', '.....kBk........', '....kBk.........',
      '...kBk..........', '...kk...........', '................', '................',
    ],
  },
  i_axe: {
    px: [
      '................', '..........kkk...', '.........kmmMk..', '.........kmMMMk.',
      '.........kmMMMk.', '..........kMMBk.', '..........kkBk..', '.........kBk....',
      '........kBk.....', '.......kBk......', '......kBk.......', '.....kBk........',
      '....kBk.........', '....kk..........', '................', '................',
    ],
  },
  i_hammer: {
    px: [
      '................', '.........kkkkk..', '.........kMmMMk.', '.........kMMMMk.',
      '.........kkBkkk.', '..........kBk...', '.........kBk....', '........kBk.....',
      '.......kBk......', '......kBk.......', '.....kBk........', '....kBk.........',
      '...kBk..........', '...kk...........', '................', '................',
    ],
  },
  i_rune: {
    px: [
      '.............kk.', '............kcck', '...........kcCk.', '..........kcCk..',
      '.........kcCk...', '........kcCk....', '.......kcCk.....', '......kcCk......',
      '..kk.kcCk.......', '...kpkCk........', '....kpk.........', '...kPkpk........',
      '..kPk..k........', '.kPk............', '.kk.............', '................',
    ],
  },
  armor: {
    px: [
      '................', '................', '....kkk..kkk....', '...kaak..kaak...',
      '..kaaaakkaaaak..', '..kaAaaaaaaAak..', '..kaaaaaaaaaak..', '...kaaAaaAaak...',
      '...kaaaaaaaak...', '...kaAaaaaAak...', '...kaaaaaaaak...', '...kAAAyyAAAk...',
      '....kkkkkkkk....', '................', '................', '................',
    ],
  },
  bow: {
    px: [
      '................', '....kk..........', '....kbkk........', '.....kbBk.......',
      '......kbBk......', '.......kbk......', '.....k.kbk......', '...kkkkkbBkkkkk.',
      '.....k.kbk......', '.......kbk......', '......kbBk......', '.....kbBk.......',
      '....kbkk........', '....kk..........', '................', '................',
    ],
  },
  crossbow: {
    px: [
      '................', '................', '................', '.........kk.....',
      '........kMk.....', '.......kMk......', '..kkkkkkbbbbbk..', '.kbbbbbbbBBBBbk.',
      '..kkkkkkbbbbbk..', '.......kMk......', '........kMk.....', '.........kk.....',
      '................', '................', '................', '................',
    ],
  },
  arrows: {
    px: [
      '................', '................', '..k.......k.....', '.kwk.....kwk....',
      '..kwk...kwk...k.', '...kbk.kbk...kwk', '....kbkbk...kbk.', '.....kbk...kbk..',
      '....kbkbk.kbk...', '...kbk.kbkbk....', '..kmk...kbk.....', '..kk...kbkbk....',
      '......kmk.kmk...', '......kk...kk...', '................', '................',
    ],
  },
  spellbook: {
    pal: { h: '#6a3fb5', H: '#3d2370' },
    px: [
      '................', '................', '...kkkkkkkkkk...', '..khhhhhhhhhhk..',
      '..khHHHHHHHHhkw.', '..khHhhyyhhHhkw.', '..khHhyffyhHhkw.', '..khHhyffyhHhkw.',
      '..khHhhyyhhHhkw.', '..khHHHHHHHHhkw.', '..khhhhhhhhhhkw.', '..kkkkkkkkkkkkw.',
      '...wwwwwwwwwwww.', '................', '................', '................',
    ],
  },
  ring: {
    pal: { j: '#5fd6e8' },
    px: [
      '................', '................', '................', '................',
      '.......kk.......', '......kjjk......', '......kjjk......', '.....kkkkkk.....',
      '....kyY..Yyk....', '....ky....yk....', '....ky....yk....', '....kYy..yYk....',
      '.....kyyyyk.....', '......kkkk......', '................', '................',
    ],
  },
  amulet: {
    pal: { j: '#e04848' },
    px: [
      '................', '...kk......kk...', '..kYk......kYk..', '..kYk......kYk..',
      '...kYk....kYk...', '....kYk..kYk....', '.....kYkkYk.....', '......kyyk......',
      '.....kyjjyk.....', '....kyjwjjyk....', '....kyjjjjyk....', '.....kyjjyk.....',
      '......kyyk......', '.......kk.......', '................', '................',
    ],
  },
  wand: {
    pal: { j: '#5fd6e8' },
    px: [
      '................', '..........k.k...', '...........j....', '.........kjwjk..',
      '...........j....', '.........kBk.k..', '........kBk.....', '.......kBk......',
      '......kBk.......', '.....kbk........', '....kbk.........', '...kbk..........',
      '..kyk...........', '..kk............', '................', '................',
    ],
  },
};

// Weapon base name → floor sprite and hand overlay.
export const WEAPON_ART = {
  Dagger: 'dagger',
  'Short Sword': 'sword',
  Mace: 'mace',
  'Battle Axe': 'axe',
  Longsword: 'sword',
  'War Hammer': 'hammer',
  'Rune Blade': 'rune',
};

// Armour base name → body colours.
export const ARMOR_TINTS = {
  none: null,
  'Leather Armor': ['#9a6334', '#5e3b1f'],
  'Studded Armor': ['#8a5a32', '#4f3018'],
  'Chain Mail': ['#a3acb9', '#5f6875'],
  'Scale Mail': ['#7fa38a', '#466352'],
  'Plate Armor': ['#d5dce4', '#808b98'],
  'Dragon Scale': ['#d83a3a', '#7d1d1d'],
};

export const POTION_TINTS = {
  potion: ['#e8434a', '#9c1f2a'],
  elixir: ['#ffd54f', '#c08a22'],
  mana: ['#4a7fd6', '#2c4a8a'],
};

export const SCROLL_TINTS = { fireball: '#ff9e45', teleport: '#a35fd6', mapping: '#5fd6e8', portal: '#ffd54f' };

// ---------------------------------------------------------------- world
// Tiles use theme keys 1-4: 1 = mortar/darkest, 2 = main, 3 = light, 4 = highlight.
const TILE_SPRITES = {
  wall: {
    px: [
      '4444444442444444', '3333333332333333', '3333333332333333', '2222222222222222',
      '1111111111111111', '4442444444444244', '3332333333333233', '3332333333333233',
      '2222222222222222', '1111111111111111', '4444444442444444', '3333333332333333',
      '3333333332333333', '2222222222222222', '1111111111111111', '1111111111111111',
    ],
  },
  wallface: {
    px: [
      '4444444442444444', '3333333332333333', '2222222222222222', '1111111111111111',
      '4442444444444244', '3332333333333233', '2222222222222222', '1111111111111111',
      '4444444442444444', '3333333332333333', '2222222222222222', '1111111111111111',
      '1111111111111111', '1111111111111111', '1111111111111111', '1111111111111111',
    ],
  },
  floor: {
    px: [
      '2222222122222221', '2222222122222221', '2232222122222221', '2222222122223221',
      '2222222122222221', '2222222122222221', '2222222122222221', '1111111111111111',
      '2221222222212222', '2221222222212222', '2221222222212322', '2221223222212222',
      '2221222222212222', '2221222222212222', '2221222222212222', '1111111111111111',
    ],
  },
  floor2: {
    px: [
      '2222222222222222', '2223222222222222', '2222222222222222', '2222222232222222',
      '2222222222222222', '2222222222222222', '2222222222223222', '2222222222222222',
      '2222322222222222', '2222222222222222', '2222222222222222', '2222222222322222',
      '2222222222222222', '2232222222222222', '2222222222222222', '2222222222222222',
    ],
  },
  floor3: {
    px: [
      '2222222222222222', '2222221112222222', '2222211311222222', '2222213331222222',
      '2222211311222222', '2222221112222222', '2222222222222222', '2222222222222222',
      '2222222222222222', '2222222222222122', '2222222222221312', '2222222222222122',
      '2222222222222222', '2222222222222222', '2222222222222222', '2222222222222222',
    ],
  },
  lava: {
    pal: { 1: '#7d1d10', 2: '#b3361a', 3: '#ff7a2f', 4: '#ffd06a' },
    px: [
      '2222333222222222', '2223444322222222', '2223343322222332', '2222333222223443',
      '2222222222222332', '2211222222222222', '2111122223332222', '2211222234443222',
      '2222222233433222', '2222222222222222', '2333222222221122', '3444322222211112',
      '3343322222221122', '2333222222222222', '2222222233322222', '2222222234432222',
    ],
    alt: [
      '2222222222222222', '2223332222222222', '2234443222222222', '2233433222222222',
      '2222222222222222', '2222222233322222', '2222222344432222', '2222222334332222',
      '2211222222222222', '2111122222222332', '2211222222223443', '2222222222222332',
      '2222333222222222', '2223444322221122', '2223343322211112', '2222333222221122',
    ],
  },
  door: {
    px: [
      '1kkkkkkkkkkkkkk1', '1kbbbbbbbbbbbbk1', '1kbBbbbBbbbbBbk1', '1kbBbbbBbbbbBbk1',
      '1kbBbbbBbbbbBbk1', '1kbBbbbBbbbbBbk1', '1kbbbbbbbbbbbbk1', '1kMMMMMMMMMMMMk1',
      '1kbBbbbBbbbbBbk1', '1kbBbbbBbbbykBk1', '1kbBbbbBbbbbBbk1', '1kbBbbbBbbbbBbk1',
      '1kbbbbbbbbbbbbk1', '1kMMMMMMMMMMMMk1', '1kbBbbbBbbbbBbk1', '1kkkkkkkkkkkkkk1',
    ],
  },
  locked: {
    px: [
      '1kkkkkkkkkkkkkk1', '1kYYYYYYYYYYYYk1', '1kYbbbbbbbbbbYk1', '1kYbBbbbbbbBbYk1',
      '1kYbBbbkkbbBbYk1', '1kYbBbkyykbBbYk1', '1kYbBbkyykbBbYk1', '1kYYYYkkkkYYYYk1',
      '1kYbBbbkkbbBbYk1', '1kYbBbbkkbbBbYk1', '1kYbBbbbbbbBbYk1', '1kYbBbbbbbbBbYk1',
      '1kYbbbbbbbbbbYk1', '1kYYYYYYYYYYYYk1', '1kYbBbbbbbbBbYk1', '1kkkkkkkkkkkkkk1',
    ],
  },
  open: {
    px: [
      'kk222222222222kk', 'bk222222222222kb', 'bk222222222222kb', 'bk222222222222kb',
      'bk222222222222kb', 'bk222222222222kb', 'Mk222222222222kM', 'bk222222222222kb',
      'bk222222222222kb', 'bk222222222222kb', 'bk222222222222kb', 'bk222222222222kb',
      'Mk222222222222kM', 'bk222222222222kb', 'bk222222222222kb', 'kk222222222222kk',
    ],
  },
  stairs: {
    pal: { 3: '#7d6a4a', 4: '#b59c6e' },
    px: [
      '1111111111111111', '1kkkkkkkkkkkkkk1', '1k44444444444k11', '1k33333333333k11',
      '1kkkkkkkkkkkkk11', '11k4444444444k11', '11k3333333333k11', '11kkkkkkkkkkkk11',
      '111k444444444k11', '111k333333333k11', '111kkkkkkkkkkk11', '1111k44444444k11',
      '1111k33333333k11', '1111kkkkkkkkkk11', '11111kkkkkkkkk11', '1111111111111111',
    ],
  },
  spike: {
    px: [
      '................', '................', '................', '...k.......k....',
      '..kmk.....kmk...', '..kmk.....kmk...', '.kmMMk...kmMMk..', '.kkkkk...kkkkk..',
      '................', '.......k........', '......kmk.......', '......kmk.......',
      '.....kmMMk......', '.....kkkkk......', '................', '................',
    ],
  },
  alarm: {
    px: [
      '................', '................', '................', '.......kk.......',
      '......kyyk......', '.....kyyyyk.....', '.....kyyyyk.....', '....kyyyyyyk....',
      '....kyyyyyyk....', '...kYYYYYYYYk...', '...kkkkkkkkkk...', '.......kk.......',
      '......kyyk......', '.......kk.......', '................', '................',
    ],
  },
  tele: {
    px: [
      '................', '................', '.....kkkkkk.....', '....kpppppPk....',
      '...kpPkkkkpPk...', '..kpPk....kpPk..', '..kpk..kk..kpk..', '..kpk.kppk.kpk..',
      '..kpk.kppk.kpk..', '..kpk..kk..kpk..', '..kpPk....kpPk..', '...kpPkkkkpPk...',
      '....kPppppPk....', '.....kkkkkk.....', '................', '................',
    ],
  },
  merchant: {
    pal: { h: '#6d3fa0', H: '#462470' },
    px: [
      '......kkkk......', '.....khhhhk.....', '....khhhhhhk....', '...kkkkkkkkkk...',
      '....kssssssk....', '....ksksskks....', '....kssssssk....', '....kwwwwwwk....',
      '...khwwwwwwhk...', '..kshhhhhhhhsk..', '..kshhhyyhhhsk..', '...khhhhhhhhk.k.',
      '...khhhhhhhhkkyk', '...khhHhhHhhkyYk', '...khHHkkHHhkkk.', '...kkk....kkk...',
    ],
  },
};

// ---------------------------------------------------------------- projectiles
const SHOT_SPRITES = {
  arrow: {
    px: [
      '................', '................', '................', '................',
      '................', '................', '.kk.........k...', 'kwbkkkkkkkkkmk..',
      '.kk.........k...', '................', '................', '................',
      '................', '................', '................', '................',
    ],
  },
};

// ---------------------------------------------------------------- the new bosses
const BOSS_SPRITES = {
  warden: {
    pal: { w: '#d8d4c8', g: '#9a958a' },
    px: [
      '.....kkkkk......', '....kwwwwwk.....', '...kwwwwwwwk....', '...kwkkwkkwk....',
      '...kwkrwkrwk....', '....kwwwwwk..kk.', '.....kwkwk..kmmk', '...kkkkwkkkkkmMk',
      '..kwk.kwk.kwbmk.', '..kwkwwwwwkwbk..', '..kw.kwkwk.kb...', '.....kwwwk.kb...',
      '....kwk.kwkkb...', '....kwk.kwk.b...', '...kwwk.kwwk....', '...kkk...kkk....',
    ],
  },
  seren: {
    pal: { G: '#8d8d96', r: '#e0522d', R: '#8e2a14', o: '#ffb347' },
    px: [
      '................', '.....kkkkk......', '....kGGGGGk.....', '...kGGsssGGk....',
      '...kGskssksGk...', '...kGssssssGk...', '...kGGsssGGk....', '....kRrrrrRk..k.',
      '...kRrrorrrRkkok', '..kRrrrorrrrRkfk', '..ksRrrorrrRsk..', '...kRrrorrrRk...',
      '...kRrrrrrrrRk..', '..kRrrrrrrrrrRk.', '..kRRrRrrRrRRRk.', '..kkkkkkkkkkkkk.',
    ],
  },
};

// ---------------------------------------------------------------- pets
const PET_SPRITES = {
  dog: {
    pal: { b: '#c8955c', B: '#8a5a2b' },
    px: [
      '................', '................', '................', '................',
      '................', '................', '...........kk...', '..........kbbk..',
      '.k........kbkbk.', 'kbk.......kbbbbk', '.kbkkkkkkkbbbBkk', '..kbbbbbbbbbbkk.',
      '..kbbwbbbbbbk...', '..kbBkkkkkbBk...', '..kbk.....kbk...', '..kk......kk....',
    ],
  },
  cat: {
    pal: { o: '#ffa040', O: '#c06a1a', y: '#9ccc65' },
    px: [
      '................', '................', '................', '................',
      '................', '................', '................', '..........k..k..',
      '..........kokok.', '.k........kooook', 'kok.......koyoyk', '.kok......kooook',
      '..kokkkkkkooook.', '...kooOooOoook..', '...koOkkkkOok...', '...kk......kk...',
    ],
  },
  hawk: {
    pal: { b: '#a07850', B: '#6a4a2a', w: '#efe6d6' },
    px: [
      '................', '................', '................', '................',
      '.......kkk......', '......kbbbk.....', '......kbbkyk....', '.....kbbbbkyyk..',
      '.kkk.kbwwbbkk...', 'kBbbkkbwwwbk....', '.kBbbbbwwwbk....', '..kBBbbbwbk.....',
      '...kkBBbbk......', '....kBBBk.......', '.....kykyk......', '.....k.k.k......',
    ],
  },
  salamander: {
    pal: { r: '#ff7043', R: '#b0331a', o: '#ffd54f' },
    px: [
      '................', '................', '................', '................',
      '................', '................', '................', '................',
      '..........kkkk..', '.........krkrrk.', 'k.......krrrrrrk', 'rk..kkkkrrorrkk.',
      '.rkkrrrrorrrk...', '..krrorrrorrk...', '..kRkkRkkRkRk...', '..kk..kk.kk.....',
    ],
  },
};

// ---------------------------------------------------------------- townspeople
// Templates: q/Q hair (or hood), h/H clothes, a apron, b/B legs and boots.
const WORKER = [
  '................', '.....kkkkkk.....', '....kqqqqqqk....', '....kqqqqqqqk...',
  '....kqsssssk....', '....kskssksk....', '.....kssssk.....', '....kkhhhhkk....',
  '...kshhhhhhsk...', '...kshhhhhhsk...', '...kshhHHhhsk...', '....kkhhhhkk....',
  '.....kbbbbk.....', '.....kbkkbk.....', '.....kBkkBk.....', '.....kkkkkk.....',
];
const APRON = WORKER.map((r, y) => ({
  9: '...kshaaaahsk...', 10: '...kshaaaahsk...', 11: '....kkaaaakk....', 12: '.....kaaaak.....',
})[y] || r);
const ROBE = WORKER.map((r, y) => ({
  10: '...kshhyyhhsk...', 11: '....khhhhhhk....', 12: '....khhhhhhk....', 13: '...khhHhhHhhk...',
  14: '...khHhhHhhHk...', 15: '...kkkkkkkkkk...',
})[y] || r);
const CHILD = [
  '................', '................', '................', '................',
  '......kkkkk.....', '.....kqqqqqk....', '.....kqsssqk....', '.....ksksksk....',
  '......ksssk.....', '.....khhhhhk....', '....kshhhhhsk...', '....kshhhhhsk...',
  '.....khhhhhk....', '.....kbk.kbk....', '.....kBk.kBk....', '.....kk..kk.....',
];
/** A staff in the right hand (column 13), gem on top. */
const withStaff = (rows, gem = 'y') => rows.map((r, y) => (y < 2 ? r : r.slice(0, 13) + (y === 2 ? gem : 'b') + r.slice(14)));

const NPC_SPRITES = {
  maren: { px: withStaff(ROBE, 'c'), pal: { q: '#eceff4', Q: '#b0b7c3', h: '#7e57c2', H: '#4a2f7a' } },
  hale: { px: WORKER, pal: { q: '#c0c8d0', Q: '#808b98', h: '#3f6fb5', H: '#25467a', b: '#5f6875', B: '#3b4252' } },
  bram: { px: APRON, pal: { q: '#2b2b2b', Q: '#111111', h: '#8e2522', H: '#5e1714', a: '#6b4a2a', b: '#4b3b2b', B: '#2b2018' } },
  lila: { px: ROBE, pal: { q: '#c0502e', Q: '#8a341b', h: '#4f9a52', H: '#2f6a32' } },
  orsa: { px: withStaff(ROBE, 'p'), pal: { q: '#5e3592', Q: '#3a1f5e', h: '#a35fd6', H: '#5e3592' } },
  mira: { px: WORKER, pal: { q: '#3b2a1f', Q: '#1f160f', h: '#e0a92e', H: '#a37415', b: '#6b4a2a', B: '#3b2a1f' } },
  ivy: { px: WORKER, pal: { q: '#e8c766', Q: '#b8973a', h: '#6c9a3a', H: '#45662a', b: '#6b4a2a', B: '#3b2a1f' } },
  gus: { px: APRON, pal: { q: '#8a5a2b', Q: '#5e3b1f', h: '#b0473d', H: '#6e2a24', a: '#e8e2d4', b: '#4b3b2b', B: '#2b2018' } },
  wren: { px: CHILD, pal: { q: '#d9a05b', Q: '#a3712f', h: '#e57373', H: '#a54545', b: '#4a7fd6', B: '#2c4a8a' } },
  pip: { px: withStaff(WORKER, 'b'), pal: { q: '#eceff4', Q: '#b0b7c3', h: '#4a7fd6', H: '#2c4a8a', b: '#6b5e4e', B: '#3b322a' } },
};

// ---------------------------------------------------------------- quest items and town objects
const QUEST_SPRITES = {
  q_journal: {
    px: [
      '................', '................', '................', '................',
      '....kkkkkkkk....', '...kbbbbbbbbk...', '...kbbbbbbbbk...', '...kbbkkkkbbk...',
      '...kbbkwwkbbk...', '...kbbkkkkbbk...', '...kbbbbbbbbk...', '...kbbbbbbbbk...',
      '...kwwwwwwwwk...', '...kkkkkkkkkk...', '................', '................',
    ],
  },
  q_ore: {
    pal: { G: '#6b5e55', R: '#c0603f' },
    px: [
      '................', '................', '................', '................',
      '................', '................', '.....kkkk.......', '....kGRGGk......',
      '...kGGGRGGkk....', '..kGRGGGGRGGk...', '..kGGGRGGGGRGk..', '..kGGGGGRGGGGk..',
      '...kGRGGGGGRk...', '....kkkkkkkk....', '................', '................',
    ],
  },
  q_glowcap: {
    px: [
      '................', '................', '................', '................',
      '.....kkkkkk.....', '...kkcccccckk...', '..kccwccccwcck..', '..kcccccccccck..',
      '..kCCCCCCCCCCk..', '...kkkkwwkkkk...', '......kwwk......', '......kwwk......',
      '......kwwk......', '.....kkkkkk.....', '................', '................',
    ],
  },
  q_egg: {
    pal: { w: '#efe6d6', g: '#b9a787' },
    px: [
      '................', '................', '................', '................',
      '.......kk.......', '......kwwk......', '.....kwwwwk.....', '.....kwgwwk.....',
      '....kwwwwgwk....', '....kwgwwwwk....', '....kwwwgwwk....', '....kgwwwwgk....',
      '.....kwwwgk.....', '......kkkk......', '................', '................',
    ],
  },
  q_ember: {
    px: [
      '................', '................', '................', '................',
      '................', '.......k........', '......kok.......', '.....koyok......',
      '....koyfyok.....', '....kyfffyk.....', '...koyfffyok....', '...korryrrok....',
      '....krRRRrk.....', '.....kkkkk......', '................', '................',
    ],
  },
  q_tablet: {
    px: [
      '................', '................', '................', '.....kkkkkk.....',
      '....kggggggk....', '...kgggggggGk...', '...kgkkgkgkGk...', '...kgggggggGk...',
      '...kgkgkkgkGk...', '...kgggggggGk...', '...kgkkgkkgGk...', '...kgggggggGk...',
      '...kgkgkgkkGk...', '...kGGGGGGGGk...', '...kkkkkkkkkk...', '................',
    ],
  },
  chest: {
    px: [
      '................', '................', '................', '................',
      '................', '...kkkkkkkkkk...', '..kbbbbbbbbbbk..', '..kbBBBBBBBBbk..',
      '..kyyyyyyyyyyk..', '..kbbbbkkbbbbk..', '..kbbbkyykbbbk..', '..kbbbbkkbbbbk..',
      '..kbBBBBBBBBbk..', '..kyyyyyyyyyyk..', '..kkkkkkkkkkkk..', '................',
    ],
  },
  kennel: {
    pal: { r: '#a8443a', R: '#6e2a24' },
    px: [
      '................', '................', '................', '.......kk.......',
      '......kRRk......', '.....kRrrRk.....', '....kRrrrrRk....', '...kRrrrrrrRk...',
      '..kRrrrrrrrrRk..', '.kkkkkkkkkkkkkk.', '..kbbbbkkbbbbk..', '..kbbbkkkkbbbk..',
      '..kbbkkkkkkbbk..', '..kbbkkkkkkbbk..', '..kBBkkkkkkBBk..', '..kkkkkkkkkkkk..',
    ],
  },
};

// ---------------------------------------------------------------- town tiles (own colours, no theme)
const GRASS_PAL = { 1: '#355a28', 2: '#467a34', 3: '#588f40', 4: '#6fa84e' };
const TOWN_TILES = {
  waystone: {
    pal: { g: '#8a93a3', G: '#5a6272' },
    px: [
      '................', '......kkkk......', '.....kgggGk.....', '....kgggggGk....',
      '....kgcgggGk....', '....kgccggGk....', '....kggcggGk....', '....kgcgcgGk....',
      '....kggcggGk....', '....kgggggGk....', '....kgggggGk....', '...kGgggggGGk...',
      '..kGGGGGGGGGGk..', '..kkkkkkkkkkkk..', '................', '................',
    ],
  },
  grass: {
    pal: GRASS_PAL,
    px: [
      '2222222222222222', '2223222222222222', '2232222222222222', '2222222232222222',
      '2222222322222222', '2222222222222222', '2222222222223222', '2222212222232222',
      '2222322222222222', '2222222222222222', '2222222222222222', '2222222222322222',
      '2222222222232222', '2232222222222222', '2322222222222122', '2222222222222222',
    ],
  },
  grass2: {
    pal: GRASS_PAL,
    px: [
      '2222222222222222', '2222222222242222', '2222222222423222', '2222322222222222',
      '2223222222222222', '2222222222222222', '2222222212222222', '2222222222222222',
      '2222222222222322', '2242222222223222', '2423222222222222', '2222222222222222',
      '2222222322222222', '2222223222222222', '2222222222222222', '2222222222222222',
    ],
  },
  path: {
    pal: { 1: '#5e5444', 2: '#9a8a6c', 3: '#b3a283', 4: '#c9b997' },
    px: [
      '2222222122222221', '2232222122232221', '2222222122222221', '1111111111111111',
      '2221222222212222', '2221223222212232', '2221222222212222', '1111111111111111',
      '2222222122222221', '2222322122222321', '2222222122222221', '1111111111111111',
      '2221222222212222', '2321222222212222', '2221222222212222', '1111111111111111',
    ],
  },
  water: {
    pal: { 1: '#1d3f66', 2: '#2a5a8c', 3: '#4a86bf', 4: '#8cc4ef' },
    px: [
      '2222222222222222', '2223332222222222', '2234443222222222', '2222222222222222',
      '2222222222222222', '2222222233322222', '2222222344432222', '2222222222222222',
      '2211222222222222', '2222222222222332', '2222222222223443', '2222222222222222',
      '2222333222222222', '2223444322221122', '2222222222222222', '2222222222222222',
    ],
    alt: [
      '2222222222222222', '2222222222222222', '2222333222222222', '2223444322222222',
      '2222222222222222', '2222222222222222', '2222222223332222', '2222222234443222',
      '2222222222222222', '2211222222222222', '2222222222223332', '2222222222234443',
      '2222222222222222', '2222333222222222', '2223444322221122', '2222222222222222',
    ],
  },
  tree: {
    px: [
      '.....kkkkkk.....', '...kkeeeeeekk...', '..keeEeeeeEeek..', '.keeeeeEeeeeeek.',
      '.keEeeeeeeeEeek.', 'keeeeEeeeeeeeeek', 'keEeeeeeEeeeeEek', 'keeeeeEeeeeeeeek',
      '.keeEeeeeeEeeek.', '.kEeeeeeEeeeeEk.', '..kEEeeeeeeEEk..', '...kkEEEEEEkk...',
      '......kbbk......', '......kbBk......', '.....kbbBBk.....', '.....kkkkkk.....',
    ],
  },
  house: {
    pal: { w: '#e6d8b8', b: '#7a5232', B: '#4a3020' },
    px: [
      'BBBBBBBBBBBBBBBB', 'bwwwwwwbwwwwwwwb', 'bwwwwwwbwwwwwwwb', 'bwwwwwwbwwwwwwwb',
      'bwwwwwwbwwwwwwwb', 'bwwwwwwbwwwwwwwb', 'bwwwwwwbwwwwwwwb', 'bbbbbbbbbbbbbbbb',
      'wwwbwwwwwwwbwwww', 'wwwbwwwwwwwbwwww', 'wwwbwwwwwwwbwwww', 'wwwbwwwwwwwbwwww',
      'wwwbwwwwwwwbwwww', 'wwwbwwwwwwwbwwww', 'bbbbbbbbbbbbbbbb', 'BBBBBBBBBBBBBBBB',
    ],
  },
  house2: {
    pal: { w: '#e6d8b8', b: '#7a5232', B: '#4a3020', c: '#f2d27a' },
    px: [
      'BBBBBBBBBBBBBBBB', 'bwwwwwwbwwwwwwwb', 'bwkkkkwbwkkkkwwb', 'bwkcckwbwkcckwwb',
      'bwkcckwbwkcckwwb', 'bwkkkkwbwkkkkwwb', 'bwwwwwwbwwwwwwwb', 'bbbbbbbbbbbbbbbb',
      'wwwbwwwwwwwbwwww', 'wwwbwwwwwwwbwwww', 'wwwbwwwwwwwbwwww', 'wwwbwwwwwwwbwwww',
      'wwwbwwwwwwwbwwww', 'wwwbwwwwwwwbwwww', 'bbbbbbbbbbbbbbbb', 'BBBBBBBBBBBBBBBB',
    ],
  },
  roof: {
    pal: { r: '#a8443a', R: '#6e2a24' },
    px: [
      'rrrrrrrRrrrrrrrR', 'rrrrrrrRrrrrrrrR', 'rrrrrrrrrrrrrrrr', 'RRRRRRRRRRRRRRRR',
      'rrrRrrrrrrrRrrrr', 'rrrRrrrrrrrRrrrr', 'rrrrrrrrrrrrrrrr', 'RRRRRRRRRRRRRRRR',
      'rrrrrrrRrrrrrrrR', 'rrrrrrrRrrrrrrrR', 'rrrrrrrrrrrrrrrr', 'RRRRRRRRRRRRRRRR',
      'rrrRrrrrrrrRrrrr', 'rrrRrrrrrrrRrrrr', 'rrrrrrrrrrrrrrrr', 'RRRRRRRRRRRRRRRR',
    ],
  },
  hdoor: {
    pal: { w: '#e6d8b8', b: '#7a5232', B: '#4a3020' },
    px: [
      'BBBBBBBBBBBBBBBB', 'bwwkkkkkkkkkkwwb', 'bwkbbbbbbbbbbkwb', 'bwkbBbbbbbbBbkwb',
      'bwkbBbbbbbbBbkwb', 'bwkbBbbbbbbBbkwb', 'bwkbBbbbbbbBbkwb', 'bwkbBbbbbbbBbkwb',
      'bwkbBbbbbbyBbkwb', 'bwkbBbbbbbbBbkwb', 'bwkbBbbbbbbBbkwb', 'bwkbBbbbbbbBbkwb',
      'bwkbBbbbbbbBbkwb', 'bwkbBbbbbbbBbkwb', 'bwkbbbbbbbbbbkwb', 'BBkkkkkkkkkkkkBB',
    ],
  },
  well: {
    pal: { r: '#a8443a', R: '#6e2a24' },
    px: [
      '................', '..kkkkkkkkkkkk..', '.kRRRRRRRRRRRRk.', 'kRrrrrrrrrrrrrRk',
      '..kb........bk..', '..kb...kk...bk..', '..kb...kk...bk..', '..kb..kMMk..bk..',
      '.kkkkkkkkkkkkkk.', 'kgggGggggGggggGk', 'kGgggggGgggggGgk', 'kgGgggggGgggggGk',
      'kgggGggggGggggGk', 'kGgggggGgggggGgk', '.kkkkkkkkkkkkkk.', '................',
    ],
  },
  flowers: {
    px: [
      '................', '................', '...z......y.....', '..zyz....yry....',
      '...z......y.....', '...e......e.....', '................', '................',
      '................', '.......w........', '......wyw.......', '.......w........',
      '.......e........', '................', '................', '................',
    ],
  },
  bridge: {
    pal: { b: '#9a6a3a', B: '#5e3b1f' },
    px: [
      'kkkkkkkkkkkkkkkk', 'bbbbbbbbbbbbbbbb', 'bbbbbBbbbbbbbbbb', 'BBBBBBBBBBBBBBBB',
      'bbbbbbbbbbbbbbbb', 'bbbbbbbbbbbBbbbb', 'bbbbbbbbbbbbbbbb', 'BBBBBBBBBBBBBBBB',
      'bbbbbbbbbbbbbbbb', 'bbBbbbbbbbbbbbbb', 'bbbbbbbbbbbbbbbb', 'BBBBBBBBBBBBBBBB',
      'bbbbbbbbbbbbbbbb', 'bbbbbbbbbBbbbbbb', 'bbbbbbbbbbbbbbbb', 'BBBBBBBBBBBBBBBB',
    ],
  },
};

// ---------------------------------------------------------------- dungeon dressing
/** Cobweb in the top-left corner, drawn from a few radial threads and two arcs. */
function cobweb() {
  const g = Array.from({ length: SIZE }, () => Array(SIZE).fill('.'));
  const put = (x, y, ch = 'g') => {
    if (x >= 0 && y >= 0 && x < SIZE && y < SIZE) g[y][x] = ch;
  };
  for (let i = 0; i < 10; i++) {
    put(i, 0, 'w');
    put(0, i, 'w');
    if (i < 8) put(i, i);
    if (i < 5) {
      put(i * 2, i);
      put(i, i * 2);
    }
  }
  for (const r of [3.5, 6.5]) {
    for (let a = 0; a <= 90; a += 6) {
      const t = (a * Math.PI) / 180;
      put(Math.round(Math.cos(t) * r), Math.round(Math.sin(t) * r));
    }
  }
  return g.map((row) => row.join(''));
}

// Tile overlays use the theme keys 1-4 where they should match the floor.
const DECOR_SPRITES = {
  torch: {
    pal: { b: '#6b4a2a', B: '#3b2a1f' },
    px: [
      '................', '.......f........', '......fyf.......', '.....oyfyo......',
      '.....oyffo......', '......offo......', '.......oo.......', '......kbbk......',
      '......kbBk......', '.....kMMMMk.....', '......kMMk......', '.......kk.......',
      '................', '................', '................', '................',
    ],
    alt: [
      '................', '........f.......', '.......fyf......', '......oyfyo.....',
      '.....oyffyo.....', '......offo......', '.......oo.......', '......kbbk......',
      '......kbBk......', '.....kMMMMk.....', '......kMMk......', '.......kk.......',
      '................', '................', '................', '................',
    ],
  },
  bones: {
    pal: { w: '#d9d2c0', g: '#9a9282' },
    px: [
      '................', '................', '................', '................',
      '................', '................', '................', '................',
      '................', '..kk.......kk...', '.kwwk.....kwwk..', '..kwwkkkkkwwk...',
      '...kgwwwwwgk....', '..kwwkkkkkwwk...', '.kwwk.....kwwk..', '..kk.......kk...',
    ],
  },
  skull: {
    pal: { w: '#d9d2c0', g: '#9a9282' },
    px: [
      '................', '................', '................', '................',
      '................', '................', '................', '.........kkkkk..',
      '........kwwwwwk.', '.......kwwwwwwwk', '.......kwkkwkkwk', '.......kwkkwkkwk',
      '........kwwgwwk.', '.........kwkwk..', '..........kkk...', '................',
    ],
  },
  web: { pal: { w: '#c9d1d9', g: '#8b949e' }, px: cobweb() },
  crack: {
    px: [
      '................', '................', '.....1..........', '......1.........',
      '......11........', '.......1...1....', '.......11.1.....', '........11......',
      '........1.......', '.......1........', '......1.11......', '.....1....1.....',
      '..........1.....', '................', '................', '................',
    ],
  },
  moss: {
    px: [
      '................', '................', '................', '...EE...........',
      '..EeeE.....E....', '..EeeeE...EeE...', '...EEE.....E....', '................',
      '.........EE.....', '.......EEeeE....', '......EeeeeeE...', '.......EEEEE....',
      '..E.............', '.EeE............', '..E.............', '................',
    ],
  },
  shroom: {
    pal: { w: '#cfe8e8' },
    px: [
      '................', '................', '................', '................',
      '................', '................', '..........kk....', '.........kcck...',
      '........kcCcck..', '.........kwwk...', '...kk.....kwk...', '..kcck....kwk...',
      '.kcCcck...kwk...', '..kwwk..........', '...kwk..........', '...kk...........',
    ],
  },
  ash: {
    px: [
      '................', '................', '....GG..........', '...GgGG.........',
      '....GG......G...', '...........GgG..', '............G...', '.....o..........',
      '................', '..G.......GG....', '.GgG.....GgGG...', '..G.......GG....',
      '................', '.......G........', '......GoG.......', '.......G........',
    ],
  },
  fountain: {
    px: [
      '................', '.......kk.......', '......kcck......', '.......cc.......',
      '......kmmk......', '......kmMk......', '...kkkkmMkkkk...', '..kmmmmmmmmmmk..',
      '.kmccccccccccmk.', '.kmcCccccCcccmk.', '.kmccccccccccmk.', '.kMmmmmmmmmmmMk.',
      '..kMMMMMMMMMMk..', '...kMMMMMMMMk...', '....kkkkkkkk....', '................',
    ],
  },
  shrine: {
    px: [
      '......kkkk......', '.....kyffyk.....', '.....kyffyk.....', '......kyyk......',
      '.......kk.......', '.....kkkkkk.....', '....kmmmmmmk....', '.....kmMMmk.....',
      '.....kmyymk.....', '.....kmMymk.....', '.....kmyMmk.....', '.....kmyymk.....',
      '.....kmMMmk.....', '....kmmmmmmk....', '...kMMMMMMMMk...', '...kkkkkkkkkk...',
    ],
  },
  note: {
    pal: { w: '#e8d9b0', G: '#7a6a4a' },
    px: [
      '................', '................', '................', '....kkkkkkkk....',
      '...kwwwwwwwwk...', '...kwGGGGGwwk...', '...kwwwwwwwwk...', '...kwGGGGwGwk...',
      '...kwwwwwwwwk...', '...kwGGwGGGwk...', '...kwwwwwwwwk...', '...kwGGGGwwwk...',
      '...kwwwwwwwwk...', '....kkkkkkkk....', '................', '................',
    ],
  },
  lantern: {
    pal: { r: '#e04848' },
    px: [
      '.......kk.......', '.......kk.......', '......kkkk......', '.....krrrrk.....',
      '....kryffyrk....', '....kryffyrk....', '....kryffyrk....', '.....krrrrk.....',
      '......kkkk......', '.......yy.......', '................', '................',
      '................', '................', '................', '................',
    ],
  },
};

const NEW_MONSTERS = {
  spider: {
    pal: { P: '#4a3b52', p: '#7a6a86', r: '#ff5555' },
    px: [
      '................', '................', '................', '................',
      '................', '.k..k......k..k.', '..k..k....k..k..', '...k..kkkk..k...',
      '.kk.kkPPPPkk.kk.', 'k..kPPPpPPPPk..k', '...kPPPPPPPrrk..', '..kkPPPPPPPPPk..',
      '.k..kPPPPPPPk.k.', 'k..k.kkkkkkk.k.k', '..k..k....k..k..', '................',
    ],
  },
  cultist: {
    pal: { G: '#4b4650', g: '#6e6874' },
    px: [
      '......kkkk......', '.....kGGGGk.....', '....kGGGGGGk....', '....kGkkkkGk....',
      '....kGkokoGk....', '....kGkkkkGk....', '.....kGGGGk.....', '....kGGooGGk....',
      '...kGGGooGGGk...', '...kGgGooGgGk...', '..ksGGGGGGGGsk..', '...kGGGGGGGGk...',
      '...kGGgGGgGGk...', '...kGGGGGGGGk...', '..kGGGGGGGGGGk..', '..kkkkkkkkkkkk..',
    ],
  },
  mimic: {
    px: [
      '................', '................', '...kkkkkkkkkk...', '..kbbbbbbbbbbk..',
      '..kbBBBBBBBBbk..', '..kyyyyyyyyyyk..', '..kwkwkwkwkwkk..', '..kRRRRRRRRRRk..',
      '..kRrrRRRRrrRk..', '..kwkwkwkwkwkk..', '..kyyyyyyyyyyk..', '..kbbbkyykbbbk..',
      '..kbBBBBBBBBbk..', '..kyyyyyyyyyyk..', '..kkkkkkkkkkkk..', '................',
    ],
  },
};

// ---------------------------------------------------------------- registry
export const SPRITES = {};
const add = (group, prefix = '') => {
  for (const [k, v] of Object.entries(group)) SPRITES[prefix + k] = v;
};
add(MONSTER_SPRITES, 'm_');
add(BOSS_SPRITES, 'm_');
add(PET_SPRITES, 'pet_');
add(NPC_SPRITES, 'npc_');
add(ITEM_SPRITES);
add(QUEST_SPRITES);
add(TILE_SPRITES);
add(TOWN_TILES);
add(SHOT_SPRITES);
add(DECOR_SPRITES);
add(NEW_MONSTERS, 'm_');
SPRITES.q_ring = { px: ITEM_SPRITES.ring.px, pal: { j: '#ffd54f' } };
for (const [k, v] of Object.entries(HERO)) SPRITES[`hero_${k}`] = v;
for (const [k, v] of Object.entries(WEAPON_LAYERS)) SPRITES[`w_${k}`] = { px: v };
SPRITES.bow_back = { px: BOW_BACK };

/** Sprite key for an item on the floor or in the bag. */
export function itemSprite(it) {
  switch (it.kind) {
    case 'weapon': return `i_${WEAPON_ART[it.base] || 'sword'}`;
    case 'bow': return it.base === 'Crossbow' ? 'crossbow' : 'bow';
    case 'potion': case 'elixir': case 'mana': return 'potion';
    case 'fireball': case 'teleport': case 'mapping': case 'portal': return 'scroll';
    case 'quest': return QITEMS[it.q] ? QITEMS[it.q].sprite : 'gold';
    case 'lore': return 'note';
    default: return SPRITES[it.kind] ? it.kind : 'gold';
  }
}

const GEM = { common: '#e6edf3', magic: '#5fa8ff', rare: '#ffd54f', epic: '#c77dff', legendary: '#ff8a3d' };
const SPELL_TINTS = {
  firebolt: ['#d8552e', '#7d2412'], frost: ['#4fa8d8', '#24597d'], lightning: ['#d8c22e', '#7d6a12'],
  heal: ['#4fae5a', '#24642c'], blink: ['#8a4fd8', '#4a247d'], nova: ['#d8402e', '#7d1a12'],
};
const WAND_TIPS = { firebolt: '#ff9e45', frost: '#7fd8ff', lightning: '#fff27a' };
const BOW_TINTS = { 'Elven Bow': { b: '#d9c27a', B: '#8a7330' }, Longbow: { b: '#7a4a24', B: '#4a2a12' } };

/** Palette overrides that recolour an item's sprite (potion colour, armour tier, gem…). */
export function itemPalette(it) {
  if (it.kind in POTION_TINTS) {
    const [l, L] = POTION_TINTS[it.kind];
    return { l, L };
  }
  if (it.kind in SCROLL_TINTS) return { n: SCROLL_TINTS[it.kind] };
  if (it.kind === 'armor') {
    const t = ARMOR_TINTS[it.base];
    if (t) return { a: t[0], A: t[1] };
  }
  if (it.kind === 'ring' || it.kind === 'amulet') return { j: GEM[it.rarity] || GEM.magic };
  if (it.kind === 'spellbook') {
    const [h, H] = SPELL_TINTS[it.spell] || SPELL_TINTS.blink;
    return { h, H };
  }
  if (it.kind === 'wand') return { j: WAND_TIPS[it.spell] || '#5fd6e8' };
  if (it.kind === 'bow' && BOW_TINTS[it.base]) return BOW_TINTS[it.base];
  return null;
}

/** Cache key that matches itemPalette's output. */
export function itemPalKey(it) {
  return `${it.kind}|${it.base || ''}|${it.rarity || ''}|${it.spell || ''}`;
}

// ---------------------------------------------------------------- baking (browser only)
const cache = new Map();

function makeCanvas(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function paint(ctx, rows, pal, { silhouette = null, dy = 0 } = {}) {
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') continue;
      const col = silhouette || pal[ch];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(x, y + dy, 1, 1);
    }
  }
}

/** Idle frame 2 when a sprite has none: the top part bobs down by one pixel. */
function breathe(rows) {
  const out = rows.slice();
  const cut = 10;
  for (let y = cut; y > 0; y--) out[y] = rows[y - 1];
  out[0] = '.'.repeat(SIZE);
  return out;
}

/**
 * Bake sprite `key` with optional palette overrides. Returns a 16×16 canvas.
 * opts: { pal (overrides), base (theme colours under the sprite's own), frame (0|1), silhouette, cacheKey }
 */
export function baked(key, opts = {}) {
  const { pal = null, base = null, frame = 0, silhouette = null, cacheKey = '' } = opts;
  const id = `${key}|${frame}|${silhouette || ''}|${cacheKey || JSON.stringify([pal, base])}`;
  let c = cache.get(id);
  if (c) return c;
  const s = SPRITES[key];
  if (!s) throw new Error(`No sprite ${key}`);
  const rows = frame && s.alt ? s.alt : frame && opts.bob !== false && !TILE_SPRITES[key] && !TOWN_TILES[key] ? breathe(s.px) : s.px;
  const palette = { ...PAL, ...base, ...s.pal, ...pal };
  c = makeCanvas(SIZE, SIZE);
  paint(c.getContext('2d'), rows, palette, { silhouette });
  cache.set(id, c);
  return c;
}

/** Hero composite: bow on the back, class body with armour tint, weapon in hand. */
export function heroCanvas(cls, { armor = null, weapon = null, bow = false, frame = 0, silhouette = null } = {}) {
  const id = `hero|${cls}|${armor}|${weapon}|${bow}|${frame}|${silhouette || ''}`;
  let c = cache.get(id);
  if (c) return c;
  c = makeCanvas(SIZE, SIZE);
  const ctx = c.getContext('2d');
  const tint = armor && ARMOR_TINTS[armor];
  const pal = tint ? { a: tint[0], A: tint[1] } : null;
  if (bow) ctx.drawImage(baked('bow_back', { frame, silhouette }), 0, 0);
  ctx.drawImage(baked(`hero_${cls}`, { pal, frame, silhouette, cacheKey: armor || 'none' }), 0, 0);
  const w = weapon && WEAPON_ART[weapon];
  if (w) ctx.drawImage(baked(`w_${w}`, { frame, silhouette }), 0, 0);
  cache.set(id, c);
  return c;
}

/**
 * Draw a baked canvas centred on (cx, cy) at `size` pixels.
 * opts: { flip, alpha, rot }
 */
export function blit(ctx, canvas, cx, cy, size, { flip = false, alpha = 1, rot = 0 } = {}) {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha *= alpha;
  ctx.translate(cx, cy);
  if (rot) ctx.rotate(rot);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(canvas, -size / 2, -size / 2, size, size);
  ctx.restore();
}

/** Convenience: bake and draw in one call. */
export function drawSprite(ctx, key, cx, cy, size, opts = {}) {
  blit(ctx, baked(key, opts), cx, cy, size, opts);
}

/** Colours used by a sprite (for particles when it dies). */
export function spriteColors(key, pal = null) {
  const s = SPRITES[key];
  if (!s) return ['#ffffff'];
  const palette = { ...PAL, ...s.pal, ...pal };
  const counts = new Map();
  for (const row of s.px) for (const ch of row) if (ch !== '.' && ch !== 'k' && palette[ch]) counts.set(palette[ch], (counts.get(palette[ch]) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c]) => c);
}
