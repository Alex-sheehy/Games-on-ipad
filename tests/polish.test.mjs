import test from 'node:test';
import assert from 'node:assert/strict';
import { Dungeon, idx } from '../js/games/dungeon/logic.js';
import { T, WAYSTONE_FLOORS } from '../js/games/dungeon/data.js';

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
    // tapping it on purpose still works
    const path = g.pathTo(g.waystone.x, g.waystone.y);
    assert.ok(path && path.length, 'can still walk there on purpose');
    assert.equal(g.tiles[idx(g.waystone.x, g.waystone.y)], T.WAYSTONE);
  }
});
