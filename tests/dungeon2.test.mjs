import test from 'node:test';
import assert from 'node:assert/strict';
import { SPRITES, PAL, SIZE, WEAPON_ART, ARMOR_TINTS, itemSprite } from '../js/games/dungeon/sprites.js';
import { MONSTERS, BOSSES, WEAPONS, ARMORS, CONSUMABLES, CLASSES, THEMES } from '../js/games/dungeon/data.js';

const frames = (s) => [s.px, s.alt].filter(Boolean);

test('every sprite is 16×16 and uses only defined palette colours', () => {
  const themeKeys = new Set(['1', '2', '3', '4']);
  for (const [key, s] of Object.entries(SPRITES)) {
    for (const rows of frames(s)) {
      assert.equal(rows.length, SIZE, `${key}: ${rows.length} rows`);
      rows.forEach((r, y) => {
        assert.equal(r.length, SIZE, `${key} row ${y}: ${r.length} chars`);
        for (const ch of r) {
          if (ch === '.') continue;
          const known = ch in PAL || (s.pal && ch in s.pal) || themeKeys.has(ch);
          assert.ok(known, `${key} row ${y}: unknown colour '${ch}'`);
        }
      });
    }
  }
});

test('every monster, boss, class, item and theme has art', () => {
  for (const t of [...Object.keys(MONSTERS), ...Object.keys(BOSSES)]) assert.ok(SPRITES[`m_${t}`], `monster ${t}`);
  for (const c of Object.keys(CLASSES)) assert.ok(SPRITES[`hero_${c}`], `class ${c}`);
  for (const w of WEAPONS) {
    const art = WEAPON_ART[w.name];
    assert.ok(art, `weapon ${w.name} has art`);
    assert.ok(SPRITES[`i_${art}`] && SPRITES[`w_${art}`], `weapon ${w.name} floor + hand sprites`);
  }
  for (const a of ARMORS) assert.ok(a.name in ARMOR_TINTS, `armor ${a.name} tint`);
  for (const k of [...Object.keys(CONSUMABLES), 'gold', 'key']) assert.ok(SPRITES[itemSprite({ kind: k })], `item ${k}`);
  for (const th of THEMES) assert.ok(th.wallPal && th.floorPal, `theme ${th.name} palettes`);
  for (const k of ['wall', 'wallface', 'floor', 'lava', 'door', 'locked', 'open', 'stairs', 'spike', 'alarm', 'tele', 'merchant', 'arrow']) {
    assert.ok(SPRITES[k], `tile ${k}`);
  }
});

// ---------------------------------------------------------------- mechanics
import { Dungeon, idx, soulsFor, itemStats, makeUnique } from '../js/games/dungeon/logic.js';
import { T as TT, SPELLS, UNIQUES, BOWS, SAVE_VERSION, UPGRADES } from '../js/games/dungeon/data.js';

/** An open 20×12 arena with the hero at (5, 5) and no monsters, items or traps. */
function arena(cls = 'warrior', opts = {}) {
  const g = Dungeon.newRun(cls, 42, opts);
  g.tiles.fill(TT.WALL);
  for (let y = 1; y < 12; y++) for (let x = 1; x < 20; x++) g.tiles[idx(x, y)] = TT.FLOOR;
  g.explored.fill(1);
  g.monsters = [];
  g.items = [];
  g.traps = [];
  g.merchant = null;
  g.stairs = null;
  g.p.x = 5;
  g.p.y = 5;
  g.updateFov();
  return g;
}

function spawn(g, type, x, y, extra = {}) {
  const m = g.makeMonster(type, x, y);
  Object.assign(m, { awake: true }, extra);
  g.monsters.push(m);
  g.updateFov();
  return m;
}

test('every bow, spell, rarity and unique has art', () => {
  for (const b of BOWS) assert.ok(SPRITES[itemSprite({ kind: 'bow', base: b.name })], `bow ${b.name}`);
  for (const k of ['ring', 'amulet', 'wand', 'spellbook', 'arrows', 'mana']) assert.ok(SPRITES[itemSprite({ kind: k })], k);
  for (const id of Object.keys(UNIQUES)) assert.ok(SPRITES[itemSprite(makeUnique(id))], `unique ${id}`);
  assert.ok(SPRITES.hero_ranger);
});

test('shooting needs a bow, arrows, range and line of sight', () => {
  const g = arena('ranger');
  const m = spawn(g, 'ogre', 10, 5, { hp: 999, maxhp: 999 });
  assert.equal(g.bowRange(), 7, 'shortbow 6 + eagle eye 1');
  const arrows = g.p.arrows;
  assert.ok(g.shoot(m.uid));
  assert.equal(g.p.arrows, arrows - 1);
  // out of range
  m.x = 15;
  g.updateFov();
  assert.equal(g.canShoot(m), false);
  // blocked by a wall
  m.x = 9;
  g.tiles[idx(7, 5)] = TT.WALL;
  g.updateFov();
  assert.equal(g.canShoot(m), false);
  g.tiles[idx(7, 5)] = TT.FLOOR;
  g.updateFov();
  assert.equal(g.canShoot(m), true);
  g.p.arrows = 0;
  assert.equal(g.shoot(m.uid), false, 'no arrows, no shot');
  g.p.arrows = 5;
  g.p.ranged = null;
  assert.equal(g.shoot(m.uid), false, 'no bow, no shot');
});

test('about half of the arrows can be picked up again', () => {
  const g = arena('ranger');
  let dropped = 0;
  for (let k = 0; k < 200; k++) {
    g.items = [];
    const m = spawn(g, 'ogre', 9, 5, { hp: 999, maxhp: 999 });
    g.fireArrow(m);
    const o = g.itemAt(9, 5);
    if (o && o.item.kind === 'arrows') dropped += o.item.amount;
    g.monsters = [];
  }
  assert.ok(dropped > 70 && dropped < 130, `${dropped} of 200 recovered`);
  // walking over them adds to the quiver, not the bag
  g.items = [{ x: 6, y: 5, item: { kind: 'arrows', amount: 3 } }];
  const before = g.p.arrows, bag = g.p.bag.length;
  g.move(1, 0);
  assert.equal(g.p.arrows, before + 3);
  assert.equal(g.p.bag.length, bag);
});

test('spells cost mana; Frost Ray freezes, Firebolt burns, lightning chains', () => {
  const g = arena('mage');
  assert.deepEqual(g.p.spells, ['firebolt', 'frost']);
  const a = spawn(g, 'ogre', 9, 5, { hp: 999, maxhp: 999 });
  const mp = g.p.mp;
  assert.ok(g.cast('frost', a.uid));
  assert.ok(g.p.mp <= mp - SPELLS.frost.mp + 1, 'mana spent (at most 1 regenerated)');
  assert.ok(a.frozen > 0);
  // a frozen monster next to the hero does not attack
  a.x = 6;
  a.frozen = 2;
  const hp = g.p.hp;
  g.wait();
  assert.equal(g.p.hp, hp, 'frozen monsters skip their turn');
  // firebolt burns over time
  a.frozen = 0;
  a.x = 10;
  g.p.mp = 20;
  g.cast('firebolt', a.uid);
  assert.ok(a.burn > 0);
  const before = a.hp;
  g.p.x = 2;
  g.wait();
  assert.ok(a.hp < before, 'burning deals damage each turn');
  // fire creatures shrug it off
  const imp = spawn(g, 'imp', 4, 9, { hp: 999, maxhp: 999 });
  g.ignite(imp, 3);
  assert.equal(imp.burn, 0);
  // chain lightning jumps between close enemies
  g.monsters = [];
  g.p.x = 5;
  g.p.spells.push('lightning');
  g.p.mp = 20;
  const ms = [spawn(g, 'ogre', 9, 5, { hp: 999, maxhp: 999 }), spawn(g, 'ogre', 10, 6, { hp: 999, maxhp: 999 }), spawn(g, 'ogre', 11, 7, { hp: 999, maxhp: 999 })];
  g.cast('lightning', ms[0].uid);
  for (const m of ms) assert.ok(m.hp < 999, 'every enemy in the chain is hit');
  // not enough mana
  g.p.mp = 0;
  assert.equal(g.cast('firebolt', ms[0].uid), false);
});

test('blink only lands on visible free tiles in range', () => {
  const g = arena('mage');
  g.p.spells.push('blink');
  g.p.mp = 30;
  assert.equal(g.canBlinkTo(5 + 8, 5), false, 'too far');
  spawn(g, 'rat', 8, 5);
  assert.equal(g.canBlinkTo(8, 5), false, 'occupied');
  assert.ok(g.cast('blink', { x: 8, y: 7 }));
  assert.equal(g.p.x, 8);
  assert.equal(g.p.y, 7);
});

test('rarity odds rise with depth and uniques never repeat', () => {
  const g = arena();
  const share = (floor) => {
    g.floor = floor;
    let good = 0;
    for (let k = 0; k < 2000; k++) if (g.rollRarity(0, false) !== 'common') good++;
    return good / 2000;
  };
  assert.ok(share(9) > share(1) + 0.15, 'deeper floors give better loot');
  g.uniques = [];
  const seen = new Set();
  for (let k = 0; k < 40; k++) {
    const it = g.makeGear('ring', { rarity: 'legendary' });
    if (it.unique) {
      assert.ok(!seen.has(it.unique), `${it.unique} dropped twice`);
      seen.add(it.unique);
    }
  }
  assert.equal(seen.size, Object.keys(UNIQUES).length, 'all uniques found, then no more');
});

test('equipped items add up through stat()', () => {
  const g = arena('warrior');
  const atk = g.atk(), crit = g.critChance(), hp = g.p.maxhp;
  g.p.bag = [
    { kind: 'ring', base: 'Ring', rarity: 'rare', mods: { atk: 2, crit: 10 }, affixes: ['might', 'keen'] },
    { kind: 'amulet', base: 'Amulet', rarity: 'magic', mods: { maxhp: 7 }, affixes: ['vigor'] },
  ];
  g.useItem(0);
  g.useItem(0);
  assert.equal(g.atk(), atk + 2);
  assert.ok(Math.abs(g.critChance() - (crit + 0.1)) < 1e-9);
  assert.equal(g.p.maxhp, hp + 7);
  // swapping the amulet out removes its HP again
  g.p.bag.push({ kind: 'amulet', base: 'Amulet', rarity: 'magic', mods: { gold: 20 }, affixes: ['fortune'] });
  g.useItem(g.p.bag.length - 1);
  assert.equal(g.p.maxhp, hp);
  assert.ok(g.p.hp <= g.p.maxhp);
  assert.ok(itemStats(g.p.ring).some((s) => s.key === 'crit' && s.value === 10));
});

test('save/load keeps the new fields; old saves are refused', () => {
  const g = arena('ranger');
  g.p.spells.push('heal');
  g.uniques.push('aegis');
  g.killsBy.rat = 3;
  const copy = Dungeon.load(JSON.parse(JSON.stringify(g.serialize())));
  assert.equal(copy.version, SAVE_VERSION);
  assert.deepEqual(copy.p, g.p);
  assert.deepEqual(copy.uniques, g.uniques);
  assert.deepEqual(copy.killsBy, g.killsBy);
  const old = g.serialize();
  delete old.version;
  assert.throws(() => Dungeon.load(old));
});

test('souls and permanent upgrades', () => {
  assert.equal(soulsFor({ floor: 1, kills: 0 }), 4);
  assert.equal(soulsFor({ floor: 6, kills: 30, bossKills: 1 }), 24 + 7 + 20);
  assert.equal(soulsFor({ floor: 10, kills: 80, bossKills: 2, won: true }), 40 + 20 + 40 + 60);
  const base = Dungeon.newRun('warrior', 3);
  const up = Dungeon.newRun('warrior', 3, { upgrades: { vitality: 3, pockets: 2, fortune: 1, wisdom: 2, quiver: 1, lore: 1 }, kit: 'archer' });
  assert.equal(up.p.maxhp, base.p.maxhp + 9);
  assert.equal(up.bagSize(), base.bagSize() + 2);
  assert.ok(Math.abs(up.goldMul() - base.goldMul() - 0.1) < 1e-9);
  assert.equal(up.p.maxmp, base.p.maxmp + 4);
  assert.ok(up.p.ranged, 'archer kit gives a bow');
  assert.equal(up.p.arrows, 30);
  assert.ok(up.p.bag.some((it) => it.kind === 'mapping'), 'lore gives a map');
  for (const u of Object.values(UPGRADES)) assert.ok(u.cost.length >= 1);
});

test('every run finds a spellbook by floor 3', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const g = Dungeon.newRun('warrior', seed);
    let found = g.items.some((o) => o.item.kind === 'spellbook');
    for (let f = 2; f <= 3 && !found; f++) {
      g.descend();
      found = g.items.some((o) => o.item.kind === 'spellbook') || (g.merchant && g.merchant.stock.some((s) => s.item.kind === 'spellbook'));
    }
    assert.ok(found || g.bookSeen, `seed ${seed}: no spellbook by floor 3`);
  }
});
