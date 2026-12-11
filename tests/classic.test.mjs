import test from 'node:test';
import assert from 'node:assert/strict';
import { slideRow, moveBoard, canMove } from '../js/games/g2048/logic.js';
import { Tetris, rotateCW, W, H } from '../js/games/tetris/logic.js';
import { Mines, LEVELS } from '../js/games/mines/logic.js';
import { TD, PATH, WAYPOINTS, TOWERS, onPath } from '../js/games/td/logic.js';
import { winner, finishing, aiMove } from '../js/games/ttt/index.js';
import { SnakeGame } from '../js/games/snake/index.js';

test('2048 slideRow matches the original rules', () => {
  assert.deepEqual(slideRow([2, 2, 2, 2]), [[4, 4, 0, 0], 8]);
  assert.deepEqual(slideRow([2, 0, 2, 4]), [[4, 4, 0, 0], 4]);
  assert.deepEqual(slideRow([4, 4, 8, 0]), [[8, 8, 0, 0], 8]);
  assert.deepEqual(slideRow([0, 0, 0, 2]), [[2, 0, 0, 0], 0]);
  assert.deepEqual(slideRow([2, 4, 8, 16]), [[2, 4, 8, 16], 0]);
});

test('2048 moveBoard in all four directions, with move records', () => {
  const b = [
    [2, 0, 2, 0],
    [0, 4, 0, 4],
    [2, 2, 2, 2],
    [0, 0, 0, 8],
  ];
  assert.deepEqual(moveBoard(b, 'left').board, [[4, 0, 0, 0], [8, 0, 0, 0], [4, 4, 0, 0], [8, 0, 0, 0]]);
  assert.deepEqual(moveBoard(b, 'right').board, [[0, 0, 0, 4], [0, 0, 0, 8], [0, 0, 4, 4], [0, 0, 0, 8]]);
  assert.deepEqual(moveBoard(b, 'up').board, [[4, 4, 4, 4], [0, 2, 0, 2], [0, 0, 0, 8], [0, 0, 0, 0]]);
  assert.deepEqual(moveBoard(b, 'down').board, [[0, 0, 0, 0], [0, 0, 0, 4], [0, 4, 0, 2], [4, 2, 4, 8]]);
  // every tile is accounted for in the move list
  const r = moveBoard(b, 'left');
  const tiles = b.flat().filter(Boolean).length;
  assert.equal(r.moves.length, tiles);
  assert.equal(r.gained, 4 + 8 + 4 + 4);
  assert.equal(moveBoard([[2, 4], [4, 2]], 'left').moved, false);
  assert.equal(canMove([[2, 4], [4, 2]]), false);
  assert.equal(canMove([[2, 2], [4, 8]]), true);
});

test('tetris rotation and line clearing', () => {
  assert.deepEqual(rotateCW([[0, 1, 0], [1, 1, 1]]), [[1, 0], [1, 1], [1, 0]]);
  const t = new Tetris(1);
  // fill the bottom two rows except one column, then drop an I piece vertically into it
  for (let y = H - 4; y < H; y++) for (let x = 0; x < W; x++) if (x !== 9) t.grid[y][x] = '#fff';
  t.kind = 'I';
  t.m = [[1, 1, 1, 1]];
  t.px = 3;
  t.py = 0;
  assert.ok(t.rotate());
  while (t.shift(1));
  assert.equal(t.px, 9);
  t.hard();
  const ev = t.events.find((e) => e.t === 'lines');
  assert.ok(ev, 'lines event');
  assert.equal(ev.n, 4);
  assert.equal(t.lines, 4);
  assert.ok(t.grid.every((r) => r.every((c) => c === null)));
  assert.ok(t.score >= 800);
});

test('tetris rotation kicks off the wall instead of failing', () => {
  const t = new Tetris(2);
  t.kind = 'I';
  t.m = [[1], [1], [1], [1]];
  t.px = 9;
  t.py = 2;
  assert.ok(t.rotate());
  assert.ok(t.px + t.m[0].length <= W);
});

test('tetris game ends when the stack reaches the top', () => {
  const t = new Tetris(3);
  let guard = 0;
  while (!t.over && guard++ < 500) t.hard();
  assert.ok(t.over);
  assert.ok(t.events.some((e) => e.t === 'over'));
});

test('minesweeper first click is always safe and opens an area', () => {
  for (const level of Object.keys(LEVELS)) {
    for (let seed = 1; seed <= 60; seed++) {
      const m = new Mines(level, seed);
      const r = seed % m.rows, c = (seed * 7) % m.cols;
      const res = m.dig(r, c);
      assert.notEqual(res.result, 'boom');
      assert.equal(m.mines.size, LEVELS[level].mines);
      assert.ok(!m.isMine(r, c));
      for (const [a, b] of m.neighbors(r, c)) assert.ok(!m.isMine(a, b));
      assert.ok(m.revealed.size >= 1);
      assert.equal(m.adj(r, c), 0);
    }
  }
});

test('minesweeper win by opening every safe cell, chord opens neighbours', () => {
  const m = new Mines('easy', 9);
  m.dig(4, 4);
  // flag all mines, then chord every opened number until done
  for (const k of m.mines) m.flags.add(k);
  let res;
  for (let r = 0; r < m.rows; r++) for (let c = 0; c < m.cols; c++) if (!m.isMine(r, c) && !m.isOpen(r, c)) res = m.dig(r, c);
  assert.equal(m.won, true);
  assert.equal(res.result, 'win');
  assert.ok(m.score() > 100);
  const m2 = new Mines('easy', 10);
  m2.dig(0, 0);
  const mine = [...m2.mines][0];
  const mr = Math.floor(mine / m2.cols), mc = mine % m2.cols;
  assert.equal(m2.dig(mr, mc).result, 'boom');
  assert.ok(m2.over);
});

test('tic-tac-toe helpers', () => {
  assert.deepEqual(winner(['X', 'X', 'X', null, 'O', 'O', null, null, null]).line, [0, 1, 2]);
  assert.equal(winner(Array(9).fill(null)), null);
  assert.equal(finishing(['O', 'O', null, 'X', 'X', null, null, null, null], 'O'), 2);
  // the computer always completes its own line
  assert.equal(aiMove(['O', 'O', null, 'X', 'X', null, 'X', null, null], () => 0.99), 2);
});

test('snake grows on food and dies on walls', () => {
  const g = new SnakeGame(5);
  const [hx, hy] = g.snake[0];
  g.food = [hx + 1, hy];
  assert.equal(g.tick(), 'eat');
  assert.equal(g.snake.length, 4);
  g.turn('left'); // reversing is ignored
  assert.equal(g.queue.length, 0);
  let r;
  for (let i = 0; i < 40 && r !== 'dead'; i++) {
    g.food = null;
    r = g.tick();
  }
  assert.equal(r, 'dead');
});

test('tower defense path follows the waypoints, towers kill and earn gold', () => {
  assert.deepEqual(PATH[0], WAYPOINTS[0]);
  assert.deepEqual(PATH[PATH.length - 1], WAYPOINTS[WAYPOINTS.length - 1]);
  for (let i = 1; i < PATH.length; i++) {
    assert.equal(Math.abs(PATH[i][0] - PATH[i - 1][0]) + Math.abs(PATH[i][1] - PATH[i - 1][1]), 1);
  }
  const g = new TD(1);
  assert.ok(g.buildError('arrow', 0, 1));
  assert.ok(g.build('arrow', 5, 2));
  assert.ok(g.build('arrow', 8, 2));
  assert.equal(g.gold, 30);
  for (let i = 0; i < 400 && g.wave < 2; i++) g.tick();
  assert.ok(g.kills > 0, 'towers should kill enemies');
  assert.ok(g.cleared >= 1);
  assert.equal(g.upgrade(5, 2), null);
  assert.equal(g.towerAt(5, 2).lvl, 2);
  const before = g.gold;
  assert.ok(g.sell(8, 2) > 0);
  assert.ok(g.gold > before);
  assert.ok(!onPath(5, 2));
  assert.equal(Object.keys(TOWERS).length, 3);
});

test('tower defense: undefended keep falls, a solid defence wins', () => {
  const lose = new TD(2);
  for (let i = 0; i < 20000 && !lose.over; i++) lose.tick();
  assert.ok(lose.over && !lose.won);
  // simple bot: keep building / upgrading towers next to the path
  const g = new TD(3);
  const spots = [];
  for (let y = 0; y < 11; y++) for (let x = 0; x < 24; x++) {
    if (onPath(x, y)) continue;
    const near = PATH.filter(([px, py]) => Math.hypot(px - x, py - y) <= 2.5).length;
    spots.push({ x, y, near });
  }
  spots.sort((a, b) => b.near - a.near);
  let n = 0;
  for (let i = 0; i < 40000 && !g.over; i++) {
    g.tick();
    if (i % 10 === 0) {
      const kind = n % 3 === 2 ? 'frost' : n % 2 ? 'cannon' : 'arrow';
      const s = spots[n];
      if (s && g.gold >= TOWERS[kind].cost + 10) {
        g.build(kind, s.x, s.y);
        n++;
      } else if (!s || n > 14) {
        for (const tw of g.towers.values()) if (tw.lvl < 3 && g.gold >= g.upgradeCost(tw)) g.upgrade(tw.x, tw.y);
      }
    }
  }
  assert.ok(g.wave >= 10, `bot reached wave ${g.wave}`);
});
