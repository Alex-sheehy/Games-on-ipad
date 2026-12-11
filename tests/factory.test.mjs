import test from 'node:test';
import assert from 'node:assert/strict';
import { Factory, GW, GH } from '../js/games/factory/logic.js';

/** Blank factory with ore placed by hand. */
function blank() {
  const f = Factory.create(1);
  f.ore.fill(null);
  f.money = 100000;
  f.unlocked = new Set(['belt', 'miner', 'smelter', 'assembler', 'splitter', 'gear', 'wire', 'circuit', 'brick', 'engine']);
  return f;
}

function beltLine(f, x0, x1, y, dir) {
  for (let x = x0; x <= x1; x++) f.place('belt', x, y, dir);
}

test('a miner feeds a belt into the hub at the expected rate', () => {
  const f = blank();
  const hy = f.hub.y + 1;
  f.ore[hy * GW + 2] = 'iron';
  f.place('miner', 2, hy, 0);
  beltLine(f, 3, f.hub.x - 1, hy, 0);
  for (let i = 0; i < 600; i++) f.step(); // 60 s
  const n = f.delivered.iron_ore || 0;
  // one ore per 1.6 s, minus the travel time on the belt
  assert.ok(n >= 30 && n <= 38, `delivered ${n}`);
});

test('a smelter needs coal and makes plates', () => {
  const f = blank();
  const y = f.hub.y + 1;
  f.ore[y * GW + 2] = 'iron';
  f.ore[(y - 1) * GW + 4] = 'coal';
  f.place('miner', 2, y, 0);
  f.place('belt', 3, y, 0);
  f.place('miner', 4, y - 1, 1); // drops coal straight down into the smelter
  f.place('smelter', 4, y, 0);
  beltLine(f, 5, f.hub.x - 1, y, 0);
  for (let i = 0; i < 600; i++) f.step();
  assert.ok((f.delivered.iron_plate || 0) >= 25, `plates ${f.delivered.iron_plate}`);
  assert.equal(f.delivered.iron_ore || 0, 0);

  const g = blank();
  g.ore[y * GW + 2] = 'iron';
  g.place('miner', 2, y, 0);
  g.place('belt', 3, y, 0);
  g.place('smelter', 4, y, 0);
  beltLine(g, 5, g.hub.x - 1, y, 0);
  for (let i = 0; i < 300; i++) g.step();
  assert.equal(g.delivered.iron_plate || 0, 0, 'no coal, no plates');
});

test('belts never hold two items and items are never lost on a merge', () => {
  const f = blank();
  const y = f.hub.y + 1;
  for (const [x, yy] of [[2, y - 2], [2, y + 2]]) f.ore[yy * GW + x] = 'iron';
  f.place('miner', 2, y - 2, 1);
  f.place('miner', 2, y + 2, 3);
  f.place('belt', 2, y - 1, 1);
  f.place('belt', 2, y + 1, 3);
  beltLine(f, 2, f.hub.x - 1, y, 0);
  let mined = 0;
  const origStep = f.stepMiner.bind(f);
  f.stepMiner = (b) => {
    const t0 = b.t;
    origStep(b);
    if (b.t < t0) mined++;
  };
  for (let i = 0; i < 900; i++) f.step();
  const onBelts = f.buildings().filter((b) => b.item).length;
  const inMiners = f.buildings().filter((b) => b.out).length;
  assert.equal(mined, (f.delivered.iron_ore || 0) + onBelts + inMiners, 'conservation of ore');
});

test('splitter alternates outputs', () => {
  const f = blank();
  f.place('splitter', 5, 5, 0);
  f.place('belt', 5, 4, 3);
  f.place('belt', 6, 5, 0);
  f.place('belt', 5, 6, 1);
  f.at(5, 5).item = 'gear';
  f.at(5, 5).p = 1;
  const outs = [];
  for (let k = 0; k < 3; k++) {
    for (const [x, y] of [[5, 4], [6, 5], [5, 6]]) f.at(x, y).item = null;
    f.at(5, 5).item = 'gear';
    f.at(5, 5).p = 1;
    f.step();
    outs.push([[5, 4], [6, 5], [5, 6]].findIndex(([x, y]) => f.at(x, y).item));
  }
  assert.deepEqual(outs.slice().sort(), [0, 1, 2]);
});

test('milestones unlock buildings and save/load round-trips', () => {
  const f = Factory.create(5);
  assert.ok(!f.unlocked.has('smelter'));
  for (let i = 0; i < 15; i++) f.deliver('iron_ore');
  assert.ok(f.unlocked.has('smelter'));
  assert.equal(f.milestone, 1);
  f.place('belt', 0, 0, 1);
  const copy = Factory.load(JSON.parse(JSON.stringify(f.serialize())));
  assert.equal(copy.milestone, 1);
  assert.equal(copy.at(0, 0).type, 'belt');
  assert.equal(copy.at(copy.hub.x + 1, copy.hub.y + 1).type, 'hub');
  assert.equal(copy.money, f.money);
});

test('ore patches never sit under the hub', () => {
  for (let s = 1; s < 30; s++) {
    const f = Factory.create(s);
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) if (f.at(x, y)?.type === 'hub') assert.equal(f.oreAt(x, y), null);
  }
});
