import test from 'node:test';
import assert from 'node:assert/strict';
import { Rift } from '../js/games/rift/sim.js';
import { UPGRADES, ROOMS_PER_ACT } from '../js/games/rift/data.js';

/** Dodging bot: flee the nearest threat, dash when a bullet is close. */
function botInput(g) {
  const p = g.p;
  let fx = 0, fy = 0, dash = false;
  for (const e of g.enemies) {
    const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
    if (d < 220) { fx += (dx / d) * (220 - d); fy += (dy / d) * (220 - d); }
  }
  for (const b of g.ebullets) {
    const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy) || 1;
    if (d < 90) { fx += (dx / d) * (90 - d) * 3; fy += (dy / d) * (90 - d) * 3; if (d < 40) dash = true; }
  }
  // drift to the centre when safe
  fx += (480 - p.x) * 0.05;
  fy += (300 - p.y) * 0.05;
  return { mx: fx, my: fy, dash, special: g.enemies.length > 4, aim: null };
}

function playRun(seed, maxSeconds = 1500) {
  const g = new Rift({ seed });
  g.enterRoom(g.pathOptions()[0]);
  const dt = 1 / 60;
  for (let t = 0; t < maxSeconds * 60 && !g.over; t++) {
    g.update(dt, botInput(g));
    g.drainEvents();
    if (g.state === 'peace') {
      if (g.roomType === 'rest') g.restHeal();
      if (g.roomType === 'shop') g.buy(0);
      g.leavePeace();
    }
    if (g.state === 'reward') {
      if (g.roomType !== 'shop' && g.roomType !== 'rest') {
        const opts = g.rewardOptions();
        if (opts.length) g.takeUpgrade(opts[0]);
      }
      if (g.room === ROOMS_PER_ACT) g.nextAct();
      g.enterRoom(g.pathOptions()[0]);
    }
  }
  return g;
}

test('upgrades stack up to their cap and change stats', () => {
  const g = new Rift({ seed: 1 });
  const dmg = g.st.dmg;
  for (let i = 0; i < 10; i++) g.takeUpgrade('power');
  assert.equal(g.ups.power, UPGRADES.power.max);
  assert.ok(Math.abs(g.st.dmg - dmg * 1.2 ** UPGRADES.power.max) < 1e-9);
  g.takeUpgrade('vitality');
  assert.equal(g.st.maxHp, 7);
  assert.ok(!g.rollUpgrades(30).includes('power'), 'maxed upgrades are not offered');
});

test('a bullet hits an enemy in its path', () => {
  const g = new Rift({ seed: 2 });
  g.enterRoom('fight');
  g.waves = [];
  const e = g.makeEnemy('grunt', g.p.x + 120, g.p.y);
  e.speed = 0;
  g.enemies.push(e);
  const hp = e.hp;
  for (let i = 0; i < 30; i++) g.update(1 / 60, { mx: 0, my: 0 });
  assert.ok(e.hp < hp || !g.enemies.includes(e), 'enemy took damage');
});

test('synergy is announced when both parts are owned', () => {
  const g = new Rift({ seed: 3 });
  g.takeUpgrade('burn');
  g.drainEvents();
  g.takeUpgrade('frost');
  assert.ok(g.drainEvents().some((e) => e.t === 'synergy' && e.name === 'Thermal Shock'));
});

test('whole runs play out without errors and make progress', () => {
  let best = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const g = playRun(seed);
    best = Math.max(best, g.roomsCleared);
    assert.ok(g.hp >= 0 && g.hp <= g.st.maxHp);
    assert.ok(g.bullets.length < 2000 && g.ebullets.length < 2000);
  }
  assert.ok(best >= 3, `bot cleared ${best} rooms`);
});
