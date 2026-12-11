import test from 'node:test';
import assert from 'node:assert/strict';
import { Dungeon, bfs, idx, sellPrice, itemPrice } from '../js/games/dungeon/logic.js';
import { T, SOLID, SAVE_VERSION, STASH_SIZE, WAYSTONE_FLOORS, BOSSES } from '../js/games/dungeon/data.js';
import { buildTown, NPCS, NPC_IDS, TOWN_SPAWN, WELL_POS, SHOPS } from '../js/games/dungeon/town.js';
import { PETS, petStats } from '../js/games/dungeon/pets.js';
import {
  QUESTS, QITEMS, MAIN_IDS, questsOffered, acceptQuest, turnInQuest, npcMarker, mainQuest, acceptBounty, turnInBounty,
} from '../js/games/dungeon/quests.js';
import { SPRITES, itemSprite } from '../js/games/dungeon/sprites.js';

const near = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** Walk the hero onto (x, y) by teleporting next to it and stepping in. */
function stepOnto(g, x, y) {
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const ax = x - dx, ay = y - dy;
    if (g.walkable(ax, ay) && !g.monsterAt(ax, ay)) {
      g.p.x = ax;
      g.p.y = ay;
      g.monsters = g.monsters.filter((m) => near(m, { x, y }) > 3);
      return g.move(dx, dy);
    }
  }
  throw new Error('no way onto that tile');
}

test('the town: everyone stands on open ground and can be reached from the well', () => {
  const town = buildTown();
  const walk = (t) => !SOLID.has(t);
  const dist = bfs(town.tiles, TOWN_SPAWN.x, TOWN_SPAWN.y, walk);
  assert.ok(walk(town.tiles[idx(TOWN_SPAWN.x, TOWN_SPAWN.y)]));
  assert.equal(town.tiles[idx(WELL_POS.x, WELL_POS.y)], T.WELL);
  const reachableNextTo = (x, y) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => dist[idx(x + dx, y + dy)] >= 0);
  assert.ok(reachableNextTo(WELL_POS.x, WELL_POS.y), 'well');
  assert.equal(town.npcs.length, NPC_IDS.length);
  for (const n of town.npcs) {
    assert.ok(walk(town.tiles[idx(n.x, n.y)]), `${n.id} stands on open ground`);
    assert.ok(reachableNextTo(n.x, n.y), `${n.id} can be reached`);
    assert.ok(SPRITES[NPCS[n.id].sprite], `${n.id} has a sprite`);
  }
  for (const n of Object.values(NPCS)) if (n.shop) assert.ok(SHOPS[n.shop], `${n.name}'s shop`);
});

test('a new hero starts in town; the well, waystones and portal scrolls move them around', () => {
  const g = Dungeon.newHero('warrior', 11);
  assert.equal(g.zone, 'town');
  assert.deepEqual(g.wellFloors(), [1]);
  assert.ok(g.p.bag.some((it) => it.kind === 'portal'), 'starts with a portal scroll');
  g.enterDungeon(4);
  assert.equal(g.floor, 1, 'cannot start deeper without a waystone');
  g.descend();
  assert.equal(g.floor, 2);
  assert.ok(WAYSTONE_FLOORS.includes(2));
  assert.ok(g.waystone, 'floor 2 has a waystone');
  assert.equal(g.tile(g.waystone.x, g.waystone.y), T.WAYSTONE);
  stepOnto(g, g.waystone.x, g.waystone.y);
  assert.ok(g.waystones.includes(2));
  g.returnToTown('waystone');
  assert.equal(g.zone, 'town');
  assert.deepEqual(g.wellFloors(), [1, 2]);
  g.enterDungeon(2);
  assert.equal(g.floor, 2);
  g.p.hp = 3;
  const portal = g.p.bag.findIndex((it) => it.kind === 'portal');
  assert.ok(g.useItem(portal));
  assert.equal(g.zone, 'town');
  assert.equal(g.p.hp, g.p.maxhp, 'healed in town');
  assert.equal(g.useItem(g.p.bag.findIndex((it) => it.kind === 'portal')), false, 'no portal in town');
});

test('falling in the dungeon sends the hero home and costs some gold, nothing else', () => {
  const g = Dungeon.newRun('rogue', 12);
  g.p.gold = 100;
  g.p.lvl = 4;
  const bag = g.p.bag.length;
  g.hurtPlayer(999, 'a test');
  assert.ok(g.over);
  // a save made while dead loads straight into town
  const loaded = Dungeon.load(JSON.parse(JSON.stringify(g.serialize())));
  assert.equal(loaded.over, false);
  assert.equal(loaded.zone, 'town');
  assert.ok(g.respawn());
  assert.equal(g.zone, 'town');
  assert.equal(g.p.gold, 70);
  assert.equal(g.p.hp, g.p.maxhp);
  assert.equal(g.p.lvl, 4);
  assert.equal(g.p.bag.length, bag);
  assert.equal(g.respawn(), false, 'only once');
});

test('shops: buying, selling, the chest and Lila\'s discount', () => {
  const g = Dungeon.newHero('mage', 13);
  for (const shop of Object.keys(SHOPS)) assert.ok(g.shops[shop].length > 0, `${shop} has stock`);
  const s = g.shops.herbs[0];
  g.p.gold = s.price - 1;
  assert.equal(g.buyFrom('herbs', 0), false, 'too poor');
  g.p.gold = 1000;
  const n = g.p.bag.length;
  assert.ok(g.buyFrom('herbs', 0));
  assert.equal(g.p.gold, 1000 - s.price);
  assert.equal(g.p.bag.length, n + 1);
  assert.equal(g.buyFrom('herbs', 0), false, 'sold out');
  const it = g.p.bag[0];
  const gold = g.p.gold;
  assert.ok(g.sell(0));
  assert.equal(g.p.gold, gold + sellPrice(it, 1));
  assert.ok(sellPrice(it, 1) < itemPrice(it, 1), 'shops buy cheaper than they sell');
  // discount
  const full = g.priceIn('herbs', { kind: 'potion' });
  g.flags.herbDiscount = true;
  assert.equal(g.priceIn('herbs', { kind: 'potion' }), Math.round(full * 0.8));
  // chest
  g.stash = [];
  const before = g.p.bag.length;
  assert.ok(g.stashPut(0));
  assert.equal(g.stash.length, 1);
  assert.equal(g.p.bag.length, before - 1);
  assert.ok(g.stashTake(0));
  for (let k = 0; k < STASH_SIZE; k++) g.stash.push({ kind: 'potion' });
  assert.equal(g.stashPut(0), false, 'chest full');
  // reforge
  g.p.gold = 1000;
  const w = g.p.weapon;
  const atk = g.atk();
  assert.ok(g.reforge('weapon'));
  assert.equal(w.rarity, 'magic');
  assert.ok(g.atk() >= atk + 1);
  assert.equal(w.affixes.length, 1);
});

test('the main story unlocks one chapter at a time', () => {
  const g = Dungeon.newHero('warrior', 14);
  assert.deepEqual(questsOffered(g, 'maren'), ['tremors']);
  assert.equal(npcMarker(g, 'maren'), '!');
  assert.equal(questsOffered(g, 'hale').length, 0, 'chapter 3 not yet');
  for (const id of MAIN_IDS) {
    assert.equal(mainQuest(g), id);
    assert.ok(questsOffered(g, QUESTS[id].giver).includes(id), `${id} is on offer`);
    assert.ok(acceptQuest(g, id));
    assert.equal(turnInQuest(g, id), null, 'not done yet');
    g.quests[id].state = 'ready';
    assert.equal(npcMarker(g, QUESTS[id].giver), '?');
    const lines = turnInQuest(g, id);
    assert.ok(lines && lines.length, `${id} pays out`);
    assert.equal(turnInQuest(g, id), null, 'rewards are paid once');
  }
  assert.equal(mainQuest(g), null);
  assert.ok(g.flags.dawnkeeper);
  assert.ok(g.flags.stable);
});

test('fetch quests put their item on the right floor; picking it up readies the quest', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const g = Dungeon.newHero('warrior', 100 + seed);
    acceptQuest(g, 'tremors');
    g.enterDungeon(1);
    assert.ok(!g.items.some((o) => o.item.kind === 'quest'), 'nothing on floor 1');
    g.descend();
    const o = g.items.find((oo) => oo.item.kind === 'quest' && oo.item.qid === 'tremors');
    assert.ok(o, `seed ${seed}: journal on floor 2`);
    assert.ok(bfs(g.tiles, g.p.x, g.p.y, (t) => !SOLID.has(t) && t !== T.LOCKED)[idx(o.x, o.y)] >= 0, 'reachable');
    const gold = g.p.gold;
    const bag = g.p.bag.length;
    stepOnto(g, o.x, o.y);
    assert.equal(g.quests.tremors.state, 'ready');
    assert.equal(g.p.bag.length, bag, 'quest items do not use bag space');
    g.returnToTown('portal');
    turnInQuest(g, 'tremors');
    assert.equal(g.p.gold, gold + QUESTS.tremors.reward.gold);
  }
});

test('collect and boss quests: ore lying around, imp embers, the Bone Warden', () => {
  const g = Dungeon.newHero('warrior', 21);
  acceptQuest(g, 'ore');
  let seen = 0;
  g.enterDungeon(1);
  for (let f = 2; f <= 6; f++) {
    g.descend();
    seen += g.items.filter((o) => o.item.kind === 'quest' && o.item.q === 'ore').length;
  }
  assert.ok(seen >= 2, `ore appears on floors 2-6 (${seen})`);
  // embers drop from imps
  acceptQuest(g, 'tremors');
  g.quests.tremors.state = 'done';
  g.quests.crypt = { state: 'done', n: 1 };
  g.quests.thieves = { state: 'done', n: 1 };
  assert.ok(acceptQuest(g, 'ale'));
  g.floor = 8;
  for (let k = 0; k < 40 && g.quests.ale.state === 'active'; k++) {
    const m = g.makeMonster('imp', g.p.x + 1, g.p.y);
    g.monsters.push(m);
    g.items = g.items.filter((o) => !(o.x === m.x && o.y === m.y));
    g.killMonster(m);
    const o = g.itemAt(m.x, m.y);
    if (o && o.item.kind === 'quest') {
      g.p.x = m.x;
      g.pickup();
      g.p.x = m.x - 1;
    }
  }
  assert.equal(g.quests.ale.state, 'ready', 'three embers collected');
  // the warden guards floor 3 and his death readies chapter 2
  const h = Dungeon.newHero('mage', 22);
  h.quests.tremors = { state: 'done', n: 1 };
  acceptQuest(h, 'crypt');
  h.enterDungeon(1);
  h.descend();
  h.descend();
  const warden = h.monsters.find((m) => m.type === 'warden');
  assert.ok(warden, 'the Bone Warden is on floor 3');
  assert.equal(BOSSES.warden.floor, 3);
  h.killMonster(warden);
  assert.equal(h.quests.crypt.state, 'ready');
});

test('Seren stays dead; the dragon leaves a waystone; bounties count kills', () => {
  const g = Dungeon.newHero('warrior', 31);
  g.enterDungeon(1);
  while (g.floor < 8) g.descend();
  const seren = g.monsters.find((m) => m.type === 'seren');
  assert.ok(seren, 'Seren waits on floor 8');
  g.killMonster(seren);
  g.descend();
  g.floor = 7;
  g.descend();
  assert.ok(!g.monsters.some((m) => m.type === 'seren'), 'Seren does not come back');
  g.descend();
  g.descend();
  assert.equal(g.floor, 10);
  const dragon = g.monsters.find((m) => m.type === 'dragon');
  g.killMonster(dragon);
  assert.ok(g.won);
  assert.equal(g.over, false, 'the game goes on');
  assert.equal(g.tile(dragon.x, dragon.y), T.WAYSTONE);
  // bounty
  g.returnToTown();
  const b = g.bounty;
  assert.equal(b.state, 'offer');
  assert.ok(acceptBounty(g));
  for (let k = 0; k < b.n; k++) {
    const m = g.makeMonster(b.type, 1, 1);
    g.monsters.push(m);
    g.killMonster(m);
  }
  assert.equal(b.state, 'ready');
  const gold = g.p.gold;
  assert.ok(turnInBounty(g));
  assert.equal(g.p.gold, gold + b.gold);
  assert.equal(g.bounty.state, 'offer', 'a new bounty goes up');
});

test('pets follow, fight, get knocked out and recover in town', () => {
  const g = Dungeon.newHero('warrior', 41);
  g.quests.biscuit = { state: 'ready', n: 1 };
  turnInQuest(g, 'biscuit');
  assert.equal(g.activePet, 'dog');
  assert.ok(g.pet && near(g.pet, g.p) <= 3, 'Biscuit is next to you in town');
  g.enterDungeon(1);
  // an open arena
  g.tiles.fill(T.WALL);
  for (let y = 1; y < 12; y++) for (let x = 1; x < 20; x++) g.tiles[idx(x, y)] = T.FLOOR;
  g.explored.fill(1);
  g.monsters = [];
  g.items = [];
  g.traps = [];
  g.stairs = null;
  g.p.x = 5;
  g.p.y = 5;
  g.pet.x = 6;
  g.pet.y = 5;
  g.updateFov();
  // follows
  g.p.x = 12;
  for (let k = 0; k < 8; k++) g.wait();
  assert.ok(near(g.pet, g.p) <= 2, 'the pet catches up');
  // bites an awake enemy next to it
  const m = g.makeMonster('ogre', g.pet.x, g.pet.y + 1);
  Object.assign(m, { awake: true, hp: 999, maxhp: 999, lo: 0, hi: 0 });
  if (g.monsterAt(m.x, m.y) || !g.walkable(m.x, m.y) || (m.x === g.p.x && m.y === g.p.y)) m.y = g.pet.y - 1;
  g.monsters.push(m);
  g.updateFov();
  g.wait();
  assert.ok(m.hp < 999, 'the pet attacks');
  // a heavy hitter knocks it out
  Object.assign(m, { lo: 200, hi: 200 });
  g.p.x = 18;
  g.p.y = 10;
  for (let k = 0; k < 30 && !g.pet.ko; k++) {
    m.charge = false;
    m.x = g.pet.x;
    m.y = g.pet.y + 1 <= 11 && g.walkable(g.pet.x, g.pet.y + 1) ? g.pet.y + 1 : g.pet.y - 1;
    g.p.hp = g.p.maxhp;
    g.wait();
  }
  assert.ok(g.pet.ko, 'knocked out');
  assert.equal(g.goldMul(), g.p.goldMul + g.stat('gold') / 100);
  g.returnToTown();
  assert.equal(g.pet.ko, false);
  assert.equal(g.pet.hp, petStats(g, 'dog').maxhp);
  // pets level up from shared kill xp
  const lvl = g.petData.dog.lvl;
  for (let k = 0; k < 20; k++) {
    const r = g.makeMonster('orc', 1, 1);
    g.monsters.push(r);
    g.killMonster(r);
  }
  assert.ok(g.petData.dog.lvl > lvl);
  // the salamander is for sale after chapter 3
  g.p.gold = 5000;
  assert.equal(g.buyPet('salamander'), false);
  g.flags.stable = true;
  assert.ok(g.buyPet('salamander'));
  assert.ok(g.setPet('salamander'));
  assert.equal(g.pet.id, 'salamander');
  for (const id of Object.keys(PETS)) assert.ok(SPRITES[`pet_${id}`], `${id} sprite`);
});

test('a cat finds more gold; quest items and bosses have art', () => {
  const g = Dungeon.newHero('rogue', 51);
  const base = g.goldMul();
  g.addPet('cat');
  assert.ok(Math.abs(g.goldMul() - base - PETS.cat.gold) < 1e-9);
  for (const q of Object.keys(QITEMS)) assert.ok(SPRITES[itemSprite({ kind: 'quest', q })], `quest item ${q}`);
  for (const b of Object.keys(BOSSES)) assert.ok(SPRITES[`m_${b}`], `boss ${b}`);
  for (const k of ['grass', 'grass2', 'path', 'water', 'tree', 'house', 'house2', 'roof', 'hdoor', 'well', 'flowers', 'bridge', 'waystone', 'chest', 'kennel']) assert.ok(SPRITES[k], k);
  assert.ok(SPRITES[itemSprite({ kind: 'portal' })]);
});

test('v3 saves keep quests, pets, the chest and the town', () => {
  const g = Dungeon.newHero('ranger', 61);
  acceptQuest(g, 'biscuit');
  g.addPet('hawk');
  g.stash.push({ kind: 'elixir' });
  g.train('vitality');
  const copy = Dungeon.load(JSON.parse(JSON.stringify(g.serialize())));
  assert.equal(copy.version, SAVE_VERSION);
  assert.deepEqual(copy.quests, g.quests);
  assert.deepEqual(copy.petData, g.petData);
  assert.deepEqual(copy.stash, g.stash);
  assert.deepEqual(copy.pet, g.pet);
  assert.equal(copy.zone, 'town');
  assert.deepEqual(copy.npcs, g.npcs);
});

test('a pet walks around the hero to reach an enemy on the other side', () => {
  const g = Dungeon.newHero('warrior', 71);
  g.addPet('dog');
  g.enterDungeon(1);
  g.tiles.fill(T.WALL);
  for (let y = 1; y < 12; y++) for (let x = 1; x < 20; x++) g.tiles[idx(x, y)] = T.FLOOR;
  g.explored.fill(1);
  Object.assign(g, { monsters: [], items: [], traps: [], stairs: null });
  Object.assign(g.p, { x: 8, y: 5 });
  Object.assign(g.pet, { x: 7, y: 5 });
  const m = g.makeMonster('ogre', 9, 5);
  Object.assign(m, { awake: true, hp: 999, maxhp: 999, lo: 0, hi: 0, ai: 'slow' });
  g.monsters.push(m);
  g.updateFov();
  for (let k = 0; k < 6; k++) {
    m.x = 9;
    m.y = 5;
    m.charge = false;
    g.wait();
  }
  assert.ok(m.hp < 999, 'Biscuit found a way round');
});
