import test from 'node:test';
import assert from 'node:assert/strict';
import { Dungeon, bfs, idx } from '../js/games/dungeon/logic.js';
import { T, W, H, MAX_FLOOR } from '../js/games/dungeon/data.js';

const walk = (t) => t !== T.WALL && t !== T.LOCKED;

test('every floor has its stairs (or the dragon) reachable from the start', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const g = Dungeon.newRun('warrior', seed);
    for (let f = 1; f <= MAX_FLOOR; f++) {
      const d = bfs(g.tiles, g.p.x, g.p.y, walk);
      if (g.stairs) {
        assert.ok(d[idx(g.stairs.x, g.stairs.y)] > 0, `seed ${seed} floor ${f}: stairs unreachable`);
      } else {
        const dragon = g.monsters.find((m) => m.type === 'dragon');
        assert.ok(dragon, 'final floor has a dragon');
        assert.ok(d[idx(dragon.x, dragon.y)] > 0, `seed ${seed}: dragon unreachable`);
      }
      const key = g.items.find((o) => o.item.kind === 'key');
      if (g.tiles.includes(T.LOCKED)) {
        assert.ok(key, `seed ${seed} floor ${f}: vault without key`);
        assert.ok(d[idx(key.x, key.y)] >= 0, `seed ${seed} floor ${f}: key unreachable`);
      }
      if (f < MAX_FLOOR) g.descend();
    }
  }
});

test('monsters, items and traps never overlap walls or the player', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const g = Dungeon.newRun('rogue', seed);
    for (const m of g.monsters) {
      assert.notEqual(g.tile(m.x, m.y), T.WALL);
      assert.ok(!(m.x === g.p.x && m.y === g.p.y));
    }
    for (const o of g.items) assert.notEqual(g.tile(o.x, o.y), T.WALL);
  }
});

test('line of sight is blocked by walls', () => {
  const g = Dungeon.newRun('mage', 7);
  g.tiles.fill(T.FLOOR);
  g.tiles[idx(5, 5)] = T.WALL;
  assert.equal(g.los(3, 5, 7, 5), false);
  assert.equal(g.los(3, 4, 7, 4), true);
  assert.equal(g.los(3, 5, 5, 5), true, 'the wall itself is visible');
});

test('save and load round-trips the run', () => {
  const g = Dungeon.newRun('rogue', 99);
  g.p.hp = g.p.maxhp = 999; // this test is about saving, not surviving
  for (let i = 0; i < 30; i++) g.wait();
  const copy = Dungeon.load(JSON.parse(JSON.stringify(g.serialize())));
  assert.equal(copy.floor, g.floor);
  assert.equal(copy.p.hp, g.p.hp);
  assert.deepEqual(copy.tiles, g.tiles);
  // same RNG state => same future
  g.wait();
  copy.wait();
  assert.deepEqual(copy.p, g.p);
});

test('a bot using explore + attacks makes progress and the game stays consistent', () => {
  let deepest = 0;
  for (let seed = 1; seed <= 25; seed++) {
    const g = Dungeon.newRun(['warrior', 'rogue', 'mage'][seed % 3], seed * 31);
    for (let turn = 0; turn < 4000 && !g.over; turn++) {
      while (g.perkChoices) g.choosePerk(g.perkChoices[0]);
      const p = g.p;
      if (p.hp < p.maxhp * 0.4) {
        const pi = p.bag.findIndex((it) => it.kind === 'potion');
        if (pi >= 0 && g.useItem(pi)) continue;
      }
      const adj = g.monsters.find((m) => Math.abs(m.x - p.x) + Math.abs(m.y - p.y) === 1);
      if (adj) {
        g.move(adj.x - p.x, adj.y - p.y);
        continue;
      }
      for (let i = 0; i < p.bag.length; i++) {
        const it = p.bag[i];
        if ((it.kind === 'weapon' && (!p.weapon || it.atk > p.weapon.atk)) || (it.kind === 'armor' && (!p.armor || it.def > p.armor.def))) {
          g.useItem(i);
          break;
        }
      }
      const path = g.explorePath() || g.explorePath(true);
      if (path && path.length) g.move(path[0][0], path[0][1]);
      else g.wait();
      assert.ok(g.p.hp <= g.p.maxhp);
      assert.ok(g.p.x >= 0 && g.p.x < W && g.p.y >= 0 && g.p.y < H);
    }
    deepest = Math.max(deepest, g.floor);
  }
  assert.ok(deepest >= 3, `bot reached floor ${deepest}`);
});
