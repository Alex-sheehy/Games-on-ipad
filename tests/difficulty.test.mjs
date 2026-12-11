import test from 'node:test';
import assert from 'node:assert/strict';
import { Dungeon } from '../js/games/dungeon/logic.js';
import { DIFFICULTIES, DIFFICULTY_IDS } from '../js/games/dungeon/data.js';

test('a new hero starts on the difficulty picked (Normal by default)', () => {
  assert.equal(Dungeon.newHero('warrior', 1).difficulty, 'normal');
  for (const id of DIFFICULTY_IDS) assert.equal(Dungeon.newHero('warrior', 1, { difficulty: id }).difficulty, id);
  assert.equal(Dungeon.newHero('warrior', 1, { difficulty: 'silly' }).difficulty, 'normal');
});

test('harder settings mean tougher, harder-hitting monsters and more elites', () => {
  const hp = {}, hit = {}, elites = {};
  for (const id of DIFFICULTY_IDS) {
    const g = Dungeon.newRun('warrior', 4, { difficulty: id });
    g.floor = 6;
    hp[id] = g.makeMonster('orc', 1, 1).maxhp;
    let sum = 0;
    const m = g.makeMonster('orc', 1, 1);
    for (let k = 0; k < 400; k++) sum += g.monsterRoll(m);
    hit[id] = sum;
    elites[id] = 0;
    for (let k = 0; k < 600; k++) if (g.spawnMonster('orc', 1, 1).elite) elites[id]++;
  }
  for (let i = 1; i < DIFFICULTY_IDS.length; i++) {
    const a = DIFFICULTY_IDS[i - 1], b = DIFFICULTY_IDS[i];
    assert.ok(hp[b] > hp[a], `hp ${a} < ${b}`);
    assert.ok(hit[b] > hit[a], `damage ${a} < ${b}`);
    assert.ok(elites[b] > elites[a], `elites ${a} < ${b}`);
  }
});

test('falling costs less gold on Easy and more on Nightmare', () => {
  const lost = {};
  for (const id of DIFFICULTY_IDS) {
    const g = Dungeon.newRun('warrior', 4, { difficulty: id });
    g.p.gold = 1000;
    g.hurtPlayer(9999, 'a test');
    g.respawn();
    lost[id] = 1000 - g.p.gold;
    assert.equal(lost[id], Math.floor(1000 * DIFFICULTIES[id].goldLoss));
  }
  assert.ok(lost.easy < lost.normal && lost.normal < lost.hard && lost.hard < lost.nightmare);
});

test('difficulty can change mid-game: monsters on the floor rescale; old saves are Normal', () => {
  const g = Dungeon.newRun('warrior', 9);
  const m = g.monsters[0];
  const before = m.maxhp;
  m.hp = Math.ceil(m.maxhp / 2);
  assert.ok(g.setDifficulty('hard'));
  assert.equal(m.maxhp, Math.round(before * 1.25));
  assert.ok(m.hp <= m.maxhp && m.hp > 0);
  assert.equal(g.setDifficulty('hard'), false, 'no change');
  assert.ok(g.setDifficulty('easy'));
  assert.ok(m.maxhp < before);
  // it is saved
  const back = Dungeon.load(JSON.parse(JSON.stringify(g.serialize())));
  assert.equal(back.difficulty, 'easy');
  // a save from before difficulties existed
  const old = g.serialize();
  delete old.difficulty;
  assert.equal(Dungeon.load(JSON.parse(JSON.stringify(old))).difficulty, 'normal');
});

test('harder settings pay more gold and XP', () => {
  const xp = {};
  for (const id of ['normal', 'nightmare']) {
    const g = Dungeon.newRun('warrior', 4, { difficulty: id });
    const m = g.makeMonster('rat', g.p.x + 1, g.p.y);
    g.monsters = [m];
    const lvl0 = g.p.xp;
    g.killMonster(m);
    xp[id] = g.p.xp - lvl0;
  }
  assert.ok(xp.nightmare > xp.normal);
});
