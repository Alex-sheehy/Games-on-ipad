import test from 'node:test';
import assert from 'node:assert/strict';
import { Dungeon, idx, bfs } from '../js/games/dungeon/logic.js';
import { T, WAYSTONE_FLOORS, BOSSES } from '../js/games/dungeon/data.js';
import { LORE, MAIN_IDS, QUESTS, CHAPTER_CARDS, barkFor } from '../js/games/dungeon/quests.js';
import { NPCS, NPC_IDS } from '../js/games/dungeon/town.js';
import { SPRITES, itemSprite } from '../js/games/dungeon/sprites.js';

const near = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** Let auto-explore run for a while, counting the times it lands on the waystone. */
function exploreFloor(g, steps = 400) {
  let onStone = 0;
  for (let k = 0; k < steps && !g.over; k++) {
    g.monsters = g.monsters.filter((m) => near(m, g.p) > 4);
    const path = g.explorePath();
    if (!path || !path.length) break;
    const [dx, dy] = path[0];
    g.move(dx, dy);
    g.drainEvents();
    if (g.tile(g.p.x, g.p.y) === T.WAYSTONE) onStone++;
  }
  return onStone;
}

test('auto-explore never walks onto a waystone', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const g = Dungeon.newRun('warrior', seed);
    g.p.maxhp = g.p.hp = 9999;
    g.floor = WAYSTONE_FLOORS[0] - 1;
    g.descend();
    g.drainEvents();
    assert.ok(g.waystone, 'this floor has a waystone');
    assert.equal(exploreFloor(g), 0, `seed ${seed}`);
    // tapping it on purpose still works (with no monster in the way)
    g.monsters = [];
    const path = g.pathTo(g.waystone.x, g.waystone.y);
    assert.ok(path && path.length, 'can still walk there on purpose');
    assert.equal(g.tiles[idx(g.waystone.x, g.waystone.y)], T.WAYSTONE);
  }
});

test('torches hang on room walls; pillars never cut a floor in two', () => {
  let torches = 0, pillars = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const g = Dungeon.newRun('warrior', seed);
    for (let f = 1; f <= 4; f++) {
      for (const t of g.torches) {
        assert.equal(g.tile(t.x, t.y), T.WALL);
        assert.notEqual(g.tile(t.x, t.y + 1), T.WALL);
        torches++;
      }
      // every floor tile is reachable from the start (through doors and vault gates)
      const dist = bfs(g.tiles, g.p.x, g.p.y, (t) => t !== T.WALL);
      for (let i = 0; i < g.tiles.length; i++) if (g.tiles[i] === T.FLOOR) assert.ok(dist[i] >= 0, `seed ${seed} floor ${f}`);
      for (let i = 0; i < g.tiles.length; i++) {
        const x = i % 48, y = (i / 48) | 0;
        if (g.tiles[i] === T.WALL && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => g.tile(x + dx, y + dy) === T.FLOOR)) pillars++;
      }
      g.descend();
      g.drainEvents();
    }
  }
  assert.ok(torches > 100, `${torches} torches`);
  assert.ok(pillars > 20, `${pillars} pillars`);
});

/** A floor-`f` run with a sturdy hero and no monsters around. */
function quiet(f = 5, seed = 3) {
  const g = Dungeon.newRun('warrior', seed);
  g.p.hp = g.p.maxhp = 500;
  if (f > 1) {
    g.floor = f - 1;
    g.descend();
  }
  g.monsters = [];
  g.traps = [];
  g.drainEvents();
  return g;
}

/** An open floor tile next to the hero (and the step towards it). */
function besideHero(g) {
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const x = g.p.x + dx, y = g.p.y + dy;
    if (g.tile(x, y) === T.FLOOR && !g.monsterAt(x, y) && !g.isProp(x, y) && !g.itemAt(x, y)) return { x, y, dx, dy };
  }
  throw new Error('no room next to the hero');
}

test('elites: tougher, worth more, and always drop magic gear', () => {
  const g = quiet(5);
  const elites = [];
  for (let k = 0; k < 400; k++) {
    const m = g.spawnMonster('orc', 1, 1);
    if (m.elite) elites.push(m);
  }
  assert.ok(elites.length > 20 && elites.length < 90, `${elites.length} elites in 400`);
  const plain = g.makeMonster('orc', 1, 1);
  const brute = g.makeElite(g.makeMonster('orc', 1, 1), 'brutal');
  assert.ok(brute.maxhp > plain.maxhp && brute.hi > plain.hi && brute.xp === plain.xp * 2);
  assert.match(brute.name, /^brutal orc$/);
  // armor soaks damage
  const tank = g.makeElite(g.makeMonster('orc', 1, 1), 'armored');
  const s = besideHero(g);
  Object.assign(tank, { x: s.x, y: s.y, awake: true });
  g.monsters.push(tank);
  g.damageMonster(tank, 5);
  assert.equal(tank.maxhp - tank.hp, 2);
  // the drop
  tank.hp = 1;
  g.items = [];
  g.damageMonster(tank, 10);
  assert.ok(!g.monsters.includes(tank));
  const drop = g.items.find((o) => ['weapon', 'armor', 'ring', 'amulet', 'bow'].includes(o.item.kind));
  assert.ok(drop && drop.item.rarity !== 'common', 'magic or better');
});

test('spiders poison; poison ticks, stops regen and a potion cures it', () => {
  const g = quiet(5);
  const s = besideHero(g);
  const sp = g.makeMonster('spider', s.x, s.y);
  sp.awake = true;
  g.monsters.push(sp);
  g.p.dodge = -1; // always hit
  for (let k = 0; k < 20 && !g.p.poison; k++) g.monsterHit(sp, 1);
  assert.equal(g.p.poison, 4);
  g.monsters = [];
  const hp = g.p.hp;
  g.wait();
  assert.equal(g.p.hp, hp - 1);
  assert.equal(g.p.poison, 3);
  g.p.bag.push({ kind: 'potion' });
  g.useItem(g.p.bag.length - 1);
  assert.equal(g.p.poison, 0);
});

test('ash cultists mend wounded allies', () => {
  const g = quiet(8);
  const s = besideHero(g);
  // the cultist stands right behind its wounded friend
  const orc = g.makeMonster('orc', s.x, s.y);
  orc.awake = true;
  orc.hp = 3;
  const cx = s.x + s.dx, cy = s.y + s.dy;
  g.tiles[idx(cx, cy)] = T.FLOOR;
  const cu = g.makeMonster('cultist', cx, cy);
  cu.awake = true;
  g.monsters.push(orc, cu);
  g.monsterTurn(cu, g.playerDistMap());
  assert.ok(orc.hp > 3, 'healed');
  assert.ok(g.drainEvents().some((e) => e.t === 'mheal'));
});

test('every boss changes once at half health; Seren leaves fire that burns out', () => {
  for (const type of ['warden', 'king', 'seren', 'dragon']) {
    const g = quiet(BOSSES[type].floor);
    g.monsters = [];
    const s = besideHero(g);
    const b = g.makeMonster(type, s.x, s.y);
    b.awake = true;
    g.monsters.push(b);
    g.drainEvents();
    g.damageMonster(b, Math.ceil(b.maxhp * 0.55));
    assert.ok(b.phase2, type);
    const ev = g.drainEvents();
    assert.ok(ev.some((e) => e.t === 'boss' && e.phase === 'half'), `${type} half`);
    assert.ok(ev.some((e) => e.t === 'boss' && e.phase === 'wake'), `${type} banner`);
    const hp = b.hp;
    g.damageMonster(b, 1);
    assert.ok(!g.drainEvents().some((e) => e.t === 'boss' && e.phase === 'half'), `${type} only once`);
    if (type === 'warden') assert.ok(b.enraged);
    if (type === 'king') assert.ok(hp > b.maxhp * 0.45 && g.monsters.length > 1, 'king heals and calls guards');
    if (type === 'seren') {
      assert.ok(g.flames.length > 0, 'fire ring');
      const lava = g.flames.map((f) => idx(f.x, f.y));
      for (const i of lava) assert.equal(g.tiles[i], T.LAVA);
      g.monsters = [];
      for (let k = 0; k < 6; k++) g.wait();
      assert.equal(g.flames.length, 0);
      for (const i of lava) assert.equal(g.tiles[i], T.FLOOR);
    }
  }
});

test('fountains heal, shrines bless until the next floor, chests pay, mimics bite', () => {
  const g = quiet(5);
  const s = besideHero(g);
  const put = (type, extra = {}) => {
    g.features = [{ x: s.x, y: s.y, type, used: false, seen: true, mimic: false, ...extra }];
    g.monsters = [];
  };
  put('fountain');
  g.p.hp = 10;
  g.p.poison = 3;
  assert.ok(g.move(s.dx, s.dy));
  assert.equal(g.p.hp, g.p.maxhp);
  assert.equal(g.p.poison, 0);
  assert.equal(g.p.x === s.x && g.p.y === s.y, false, 'a fountain blocks the way');
  assert.equal(g.move(s.dx, s.dy), false, 'only once');

  put('shrine');
  const atk = g.atk(), def = g.def(), crit = g.critChance();
  g.move(s.dx, s.dy);
  assert.ok(g.p.buff);
  assert.ok(g.atk() > atk || g.def() > def || g.critChance() > crit);
  g.descend();
  assert.equal(g.p.buff, null, 'the blessing fades on the next floor');

  const h = quiet(5);
  const t = besideHero(h);
  h.features = [{ x: t.x, y: t.y, type: 'chest', used: false, seen: true, mimic: false }];
  const gold = h.p.gold, bag = h.p.bag.length;
  h.move(t.dx, t.dy);
  assert.ok(h.p.gold > gold && h.p.bag.length === bag + 1);

  h.features = [{ x: t.x, y: t.y, type: 'chest', used: false, seen: true, mimic: true }];
  h.monsters = [];
  h.move(t.dx, t.dy);
  assert.equal(h.features.length, 0);
  assert.equal(h.monsterAt(t.x, t.y).type, 'mimic');
});

test('floors get features in open spots that never block the way', () => {
  let n = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const g = Dungeon.newRun('warrior', seed);
    for (let f = 1; f <= 6; f++) {
      for (const ft of g.features) {
        n++;
        assert.equal(g.tile(ft.x, ft.y), T.FLOOR);
        assert.ok(!g.monsterAt(ft.x, ft.y) && !g.itemAt(ft.x, ft.y));
      }
      // stairs reachable without walking through a feature
      const blocked = new Set(g.features.map((ft) => idx(ft.x, ft.y)));
      const tiles = g.tiles.map((t, i) => (blocked.has(i) ? T.WALL : t));
      if (g.stairs) assert.ok(bfs(tiles, g.p.x, g.p.y, (t) => t !== T.WALL && t !== T.LOCKED)[idx(g.stairs.x, g.stairs.y)] >= 0, `seed ${seed}`);
      g.descend();
      g.drainEvents();
    }
  }
  assert.ok(n > 100, `${n} features`);
});

test('saves from before this update still load', () => {
  const g = quiet(3);
  const old = g.serialize();
  for (const k of ['torches', 'features', 'lore', 'flames']) delete old[k];
  delete old.p.poison;
  delete old.p.buff;
  const back = Dungeon.load(JSON.parse(JSON.stringify(old)));
  assert.deepEqual(back.torches, []);
  assert.deepEqual(back.features, []);
  assert.deepEqual(back.flames, []);
  assert.equal(back.p.poison, 0);
  back.wait();
  back.descend();
  assert.ok(back.torches.length > 0);
});

test('a lore page lies on every floor until you pick it up; they are saved', () => {
  const g = quiet(1, 21);
  for (let f = 1; f <= 10; f++) {
    const o = g.items.find((it) => it.item.kind === 'lore');
    assert.ok(o, `page on floor ${f}`);
    assert.equal(o.item.id, f);
    assert.ok(LORE[f].title && LORE[f].text.length > 40);
    // walk onto it
    g.p.x = o.x;
    g.p.y = o.y;
    g.pickup();
    assert.ok(g.lore.includes(f));
    assert.ok(g.drainEvents().some((e) => e.t === 'lore' && e.id === f));
    if (f < 10) {
      g.descend();
      g.drainEvents();
    }
  }
  // a floor you have read has no page any more
  g.floor = 2;
  g.buildLevel();
  assert.ok(!g.items.some((it) => it.item.kind === 'lore'));
  const back = Dungeon.load(JSON.parse(JSON.stringify(g.serialize())));
  assert.equal(back.lore.length, 10);
  assert.ok(SPRITES[itemSprite({ kind: 'lore', id: 1 })]);
});

test('townsfolk say new things as the story moves on; every chapter has a card', () => {
  const g = Dungeon.newHero('warrior', 5);
  const early = NPC_IDS.filter((id) => !NPCS[id].object).map((id) => barkFor(g, id));
  assert.ok(early.every(Boolean), 'everyone has something to say');
  for (const id of MAIN_IDS) g.quests[id] = { state: 'done' };
  const late = NPC_IDS.filter((id) => !NPCS[id].object).map((id) => barkFor(g, id));
  assert.ok(late.every(Boolean));
  assert.ok(late.filter((l, i) => l !== early[i]).length >= 9, 'most lines change');
  for (const id of MAIN_IDS) if (!QUESTS[id].epilogue) assert.ok(CHAPTER_CARDS[id], `card for ${id}`);
});
