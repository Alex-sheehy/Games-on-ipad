// The story of Brightwater and the townspeople's side quests, plus Captain Hale's bounties.
// Quest data and a small engine that logic.js calls from its hooks (kills, pickups, new floors).
// Pure logic (no DOM).
import { MONSTERS, BOSSES } from './data.js';
import { PETS } from './pets.js';

export const STORY_INTRO = [
  'Three hundred years ago the Dawnkeepers sealed the dragon Vyrnax deep beneath the hill of Brightwater, and set the Sunstone over him as a lock.',
  'Last month the earth shook. The Sunstone cracked, the old fortress under the town split open, and now monsters crawl up out of the town well at night.',
  'You arrived this morning, sword on your back and hardly a coin in your purse. Elder Maren has been asking for you.',
];

export const STORY_EPILOGUE = [
  'Vyrnax is dead. With the Sunstone made whole, the tremors stop for good.',
  'Brightwater throws a feast that lasts three days. Wren tells everyone that Biscuit did most of the work.',
  'You are the first Dawnkeeper in three hundred years. The dungeon is still down there, though, and its treasures never run out. Captain Hale has a new bounty for you whenever you are ready.',
];

/** Things you carry for a quest. They live in a quest pouch, not the bag. */
export const QITEMS = {
  journal: { name: "Tobin's Journal", sprite: 'q_journal', desc: 'A watchman\'s battered notebook.' },
  tablet7: { name: 'Dawnkeeper Tablet', sprite: 'q_tablet', desc: 'Runes of the last Dawnkeeper, from his tomb.' },
  puppy: { name: 'Biscuit', sprite: 'pet_dog', desc: 'A muddy, delighted puppy.' },
  nellring: { name: "Nell's Ring", sprite: 'q_ring', desc: 'A plain gold wedding band.' },
  ore: { name: 'Iron Ore', sprite: 'q_ore', desc: 'Heavy, rust-red rock.' },
  glowcap: { name: 'Glowcap', sprite: 'q_glowcap', desc: 'A softly glowing blue mushroom.' },
  egg: { name: 'Hawk Egg', sprite: 'q_egg', desc: 'Speckled and warm.' },
  cat: { name: 'Whiskers', sprite: 'pet_cat', desc: 'A smug orange cat.' },
  ember: { name: 'Fire Ember', sprite: 'q_ember', desc: 'Still glowing hot.' },
  tablet: { name: 'Dawnkeeper Tablet', sprite: 'q_tablet', desc: 'Stone covered in old runes.' },
};

/**
 * Quests. chapter: main story. requires: quests that must be turned in first.
 * goal types:
 *   fetch   { item, floors:[a,b], vault? }  one item lies somewhere on those floors (in a vault if `vault`)
 *   collect { item, n, floors, ground?, from?, drop? }  items lie around (chance `ground` per floor)
 *           or drop from monsters in `from` (chance `drop`)
 *   boss    { boss }  slay a boss
 * reward: { xp, gold, items:[item | 'book'], gear:{kind?, rarity, affix?}, pet, arrows, flag }
 */
export const QUESTS = {
  // ------------------------------------------------------------ main story
  tremors: {
    giver: 'maren', chapter: 1, title: 'Tremors', requires: [],
    offer: 'Thank the Dawn you came. Since the quake, beasts crawl up out of the old well every night. Our watchman Tobin went down two days ago and never came back. Find him, or at least his journal. He can\'t have gone deeper than the second level.',
    progress: 'Tobin\'s journal should be on floor 2. The well in the town square leads down.',
    done: 'Tobin\'s journal... "The Sunstone is cracked. One shard glows in the crypt below, guarded by the dead." Poor Tobin. And the Sunstone... it is worse than I feared.',
    goal: { type: 'fetch', item: 'journal', floors: [2, 2] },
    reward: { xp: 40, gold: 50, items: [{ kind: 'portal' }, { kind: 'portal' }] },
  },
  crypt: {
    giver: 'maren', chapter: 2, title: 'The Crypt Seal', requires: ['tremors'],
    offer: 'Three hundred years ago the Dawnkeepers sealed the dragon Vyrnax beneath this hill with the Sunstone. If the stone has cracked, the seal is failing. The journal says a shard lies in the crypt on floor 3, watched over by a Bone Warden. Bring that shard back to me.',
    progress: 'Defeat the Bone Warden on floor 3 and take the first Sunstone shard.',
    done: 'The first shard! Still warm. Two more are out there, I can feel them. Take this blade: it served my brother well, and he would want it used.',
    goal: { type: 'boss', boss: 'warden' },
    found: 'Among the Warden\'s bones lies a glowing shard: Sunstone Shard I!',
    reward: { xp: 80, gold: 100, gear: { kind: 'weapon', rarity: 'rare' } },
  },
  thieves: {
    giver: 'hale', chapter: 3, title: 'Crown of Thieves', requires: ['crypt'],
    offer: 'The Elder told me about the shards. My scouts saw goblins dragging something glowing down to floor 5, where their king holds court. He won\'t give it up kindly. Bring me that shard. Keep the crown, if you like.',
    progress: 'Slay the Goblin King on floor 5 and take the second shard.',
    done: 'Two shards. You\'re making my guards look lazy. Here\'s your pay. And there\'s a beast trader in town: he\'s left a fire salamander at your kennel, if you have the coin.',
    goal: { type: 'boss', boss: 'king' },
    found: 'The Goblin King clutched a glowing shard: Sunstone Shard II!',
    reward: { xp: 150, gold: 200, flag: 'stable' },
  },
  whispers: {
    giver: 'orsa', chapter: 4, title: 'Whispers Below', requires: ['thieves'],
    offer: 'The cards show me a tomb in the caves, on floor 7, where the last Dawnkeeper lies. His tablet will say where the third shard went. And beware: the cards also show a traitor\'s hand.',
    progress: 'Find the Dawnkeeper\'s tablet in his tomb on floor 7.',
    done: '"...the last shard was taken by one who wears the ash..." Ash. Maren\'s apprentice Seren has smelled of smoke for months, and she vanished the night of the quake. Go and tell the Elder. Gently.',
    goal: { type: 'fetch', item: 'tablet7', floors: [7, 7] },
    reward: { xp: 200, gear: { kind: 'amulet', rarity: 'epic' } },
  },
  ashen: {
    giver: 'maren', chapter: 5, title: 'The Ashen Hand', requires: ['whispers'],
    offer: 'Seren... I taught her to read. She was always asking about the dragon. If she has the last shard, she means to break the seal herself and set Vyrnax free. She will be in the fire caverns, floor 8. Stop her. Bring her home if you can, and the shard if you can\'t.',
    progress: 'Defeat Seren the Ashen on floor 8 and take the third shard.',
    done: 'So she chose the fire. With all three shards I can make the Sunstone whole, but the seal is already broken: Vyrnax is waking. Only steel can finish this now. Take this. It was meant for the last Dawnkeeper.',
    goal: { type: 'boss', boss: 'seren' },
    found: 'Seren crumbles into ash. Sunstone Shard III is yours.',
    reward: { xp: 300, gold: 400, gear: { rarity: 'legendary' } },
  },
  flame: {
    giver: 'maren', chapter: 6, title: 'The Sunken Flame', requires: ['ashen'],
    offer: 'The Sunstone is whole again, and it will shield you from the worst of his fire... I hope. Vyrnax waits on floor 10. End this, and Brightwater will sing your name for three hundred years.',
    progress: 'Descend to floor 10 and slay Vyrnax. The Sunstone softens his fire breath.',
    done: 'You did it. The tremors have stopped, the well is quiet, and the children are already making up songs about you. From this day you are a Dawnkeeper of Brightwater.',
    goal: { type: 'boss', boss: 'dragon' },
    found: 'Vyrnax is slain! Return to Elder Maren.',
    reward: { xp: 600, gold: 1000, flag: 'dawnkeeper' },
    epilogue: true,
  },

  // ------------------------------------------------------------ side quests
  biscuit: {
    giver: 'wren', title: 'Find Biscuit', requires: [],
    offer: 'My puppy Biscuit chased a rat down the well! He\'s only little. Please, please find him? He\'s probably on the first or second level, he can\'t have gone far.',
    progress: 'Find Biscuit the puppy on floor 1 or 2.',
    done: 'BISCUIT! You found him! ...He really likes you. Do you want to keep him? He\'d be a good dungeon dog, he\'s very brave. I\'ll visit him every day!',
    goal: { type: 'fetch', item: 'puppy', floors: [1, 2] },
    reward: { xp: 20, pet: 'dog' },
  },
  ring: {
    giver: 'pip', title: 'Pip\'s Lost Ring', requires: [],
    offer: 'Rats got into my cottage after the quake and ran off with my Nell\'s wedding ring. Shiny things end up in their nests, a couple of levels down. I\'m too old for stairs.',
    progress: 'Find Nell\'s ring on floor 2 or 3.',
    done: 'That\'s it, that\'s her ring. Thank you, friend. Here: this old lucky charm never did much for me. Maybe it\'ll do better with you.',
    goal: { type: 'fetch', item: 'nellring', floors: [2, 3] },
    reward: { xp: 30, gold: 60, gear: { kind: 'ring', rarity: 'magic', affix: 'fortune' } },
  },
  ore: {
    giver: 'bram', title: 'Iron for the Forge', requires: [],
    offer: 'The mine flooded in the quake, but there\'s iron ore in the dungeon between floors 2 and 6. Bring me 5 lumps and I\'ll reforge a piece of your gear for free.',
    progress: 'Collect iron ore on floors 2 to 6.',
    done: 'Good iron, this. As promised: your next reforge is on the house.',
    goal: { type: 'collect', item: 'ore', n: 5, floors: [2, 6], ground: 0.75 },
    reward: { xp: 50, flag: 'freeReforge' },
  },
  glowcap: {
    giver: 'lila', title: 'Glowcaps', requires: [],
    offer: 'Glowcap mushrooms grow in the deep caves, floors 4 to 7. They make the best healing draughts there are. Bring me 4 and I\'ll give you a discount for life.',
    progress: 'Collect glowcaps on floors 4 to 7.',
    done: 'Oh, they\'re perfect! Here are some potions from the last batch, and from now on you pay 20% less in my shop.',
    goal: { type: 'collect', item: 'glowcap', n: 4, floors: [4, 7], ground: 0.8 },
    reward: { xp: 80, items: [{ kind: 'potion' }, { kind: 'potion' }, { kind: 'potion' }], flag: 'herbDiscount' },
  },
  egg: {
    giver: 'ivy', title: 'The Hawk\'s Egg', requires: [],
    offer: 'A hawk nested in the old fortress, on floors 4 and 5. A hawk raised from the egg is loyal for life. Find me that egg and the chick is yours, with a quiver of my best arrows.',
    progress: 'Find the hawk egg on floor 4 or 5.',
    done: 'Not a crack on it! And look, it\'s hatching already... She thinks you\'re her mother. Take good care of Skye.',
    goal: { type: 'fetch', item: 'egg', floors: [4, 5] },
    reward: { xp: 60, pet: 'hawk', arrows: 50 },
  },
  whiskers: {
    giver: 'mira', title: 'Whiskers Went Exploring', requires: [],
    offer: 'My cat Whiskers slipped down the well after a mouse. Cats love locked rooms, don\'t ask me how they get in. Look inside any vault you open from floor 3 down.',
    progress: 'Open a vault on floor 3 or deeper to find Whiskers.',
    done: 'Whiskers! You silly thing. ...He won\'t leave your side, will he? Fine, keep him. He\'ll find you more gold than he ever found me.',
    goal: { type: 'fetch', item: 'cat', floors: [3, 10], vault: true },
    reward: { xp: 60, gold: 80, pet: 'cat' },
  },
  ale: {
    giver: 'gus', title: 'Dragon\'s Ember Ale', requires: ['thieves'],
    offer: 'I brew the finest ale in the valley, but I\'ve run out of my secret ingredient: fire-imp embers, still glowing. The imps live in the fire caverns, floor 8 and below. Three embers, friend.',
    progress: 'Collect 3 embers from fire imps (floors 8 to 10).',
    done: 'Smell that! Here\'s your cut of the next barrel, paid in advance, and two of my special tonics.',
    goal: { type: 'collect', item: 'ember', n: 3, floors: [8, 10], from: ['imp'], drop: 0.5 },
    reward: { xp: 150, gold: 250, items: [{ kind: 'elixir' }, { kind: 'elixir' }] },
  },
  echoes: {
    giver: 'orsa', title: 'Echoes of the Dawn', requires: ['crypt'],
    offer: 'The Dawnkeepers left stone tablets all through the old fortress. Bring me three and I\'ll copy out a spell from them for you.',
    progress: 'Find 3 Dawnkeeper tablets anywhere in the dungeon (floor 2 and deeper).',
    done: 'Such clear runes... Here: I copied one of their spells out for you.',
    goal: { type: 'collect', item: 'tablet', n: 3, floors: [2, 10], ground: 0.35 },
    reward: { xp: 120, items: ['book'] },
  },
};
export const QUEST_IDS = Object.keys(QUESTS);
export const MAIN_IDS = QUEST_IDS.filter((id) => QUESTS[id].chapter);

const need = (q) => (q.goal.type === 'collect' ? q.goal.n : 1);
const onFloors = (q, f) => q.goal.floors && f >= q.goal.floors[0] && f <= q.goal.floors[1];

export const questState = (g, id) => (g.quests[id] ? g.quests[id].state : null);

/** Quests this person can give right now. */
export function questsOffered(g, npc) {
  return QUEST_IDS.filter((id) => {
    const q = QUESTS[id];
    return q.giver === npc && !g.quests[id] && q.requires.every((r) => questState(g, r) === 'done');
  });
}

/** Quests from this person: [{id, state}] for started ones that are not done. */
export function questsOpen(g, npc) {
  return QUEST_IDS.filter((id) => QUESTS[id].giver === npc && g.quests[id] && g.quests[id].state !== 'done');
}

/** '?' when something can be turned in, '!' when a quest is on offer, else ''. */
export function npcMarker(g, npc) {
  if (questsOpen(g, npc).some((id) => g.quests[id].state === 'ready')) return '?';
  if (npc === 'hale' && g.bounty && g.bounty.state === 'ready') return '?';
  if (questsOffered(g, npc).length) return '!';
  return '';
}

/** The current main-story quest id (the first one not turned in), or null when the story is over. */
export function mainQuest(g) {
  return MAIN_IDS.find((id) => questState(g, id) !== 'done') || null;
}

export function acceptQuest(g, id) {
  const q = QUESTS[id];
  if (!q || g.quests[id] || !q.requires.every((r) => questState(g, r) === 'done')) return false;
  g.quests[id] = { state: 'active', n: 0 };
  g.say(`New quest: ${q.title}.`, '#ffd54f');
  g.emit({ t: 'quest', id, state: 'active' });
  return true;
}

/** Progress text, e.g. "3/5 Iron Ore". */
export function questProgress(g, id) {
  const q = QUESTS[id], s = g.quests[id];
  if (!s) return '';
  if (s.state === 'ready') return `Return to ${q.giver === 'maren' ? 'Elder Maren' : 'the quest giver'}.`;
  if (s.state === 'done') return 'Complete.';
  if (q.goal.type === 'collect') return `${s.n}/${q.goal.n} ${QITEMS[q.goal.item].name}`;
  return q.progress;
}

function advance(g, id, by = 1) {
  const q = QUESTS[id], s = g.quests[id];
  if (!s || s.state !== 'active') return;
  s.n += by;
  if (s.n >= need(q)) {
    s.state = 'ready';
    g.say(q.found || `Quest ready: ${q.title}. Return to town to claim your reward.`, '#ffd54f');
    if (q.found) g.say(`Quest ready: ${q.title}.`, '#ffd54f');
    g.emit({ t: 'quest', id, state: 'ready' });
  } else {
    g.emit({ t: 'quest', id, state: 'active', n: s.n, of: need(q) });
  }
}

export function makeQuestItem(id) {
  return { kind: 'quest', qid: id, q: QUESTS[id].goal.item };
}

// ---------------------------------------------------------------- hooks called by logic.js
/**
 * A new floor was built: place quest items.
 * ctx: { rooms, freeIn(room) → [x,y] | null, okRoom(i) → bool, vault (room index or -1) }
 */
export function questsOnFloor(g, ctx) {
  const f = g.floor;
  for (const id of QUEST_IDS) {
    const q = QUESTS[id];
    if (questState(g, id) !== 'active' || !onFloors(q, f)) continue;
    const goal = q.goal;
    const put = (roomIdx) => {
      const spot = roomIdx >= 0 && ctx.freeIn(ctx.rooms[roomIdx]);
      if (spot) g.items.push({ x: spot[0], y: spot[1], item: makeQuestItem(id) });
      return !!spot;
    };
    const anyRoom = () => {
      const cands = ctx.rooms.map((_, i) => i).filter((i) => ctx.okRoom(i));
      return cands.length ? g.rng.pick(cands) : -1;
    };
    if (goal.type === 'fetch') {
      if (goal.vault) {
        if (ctx.vault >= 0) put(ctx.vault);
      } else if (f === goal.floors[1] || g.rng.chance(0.6)) {
        put(anyRoom());
      }
    } else if (goal.type === 'collect' && goal.ground) {
      if (g.rng.chance(goal.ground)) put(anyRoom());
      if (g.rng.chance(goal.ground / 2)) put(anyRoom());
    }
  }
}

/** A monster died: bosses, drops for collect quests, bounties. */
export function questsOnKill(g, m) {
  for (const id of QUEST_IDS) {
    const q = QUESTS[id];
    if (questState(g, id) !== 'active') continue;
    if (q.goal.type === 'boss' && q.goal.boss === m.type) advance(g, id);
    else if (q.goal.type === 'collect' && q.goal.from && q.goal.from.includes(m.type) && onFloors(q, g.floor) && g.rng.chance(q.goal.drop)) {
      if (!g.itemAt(m.x, m.y)) g.items.push({ x: m.x, y: m.y, item: makeQuestItem(id) });
      else advance(g, id);
    }
  }
  const b = g.bounty;
  if (b && b.state === 'active' && b.type === m.type) {
    b.got++;
    if (b.got >= b.n) {
      b.state = 'ready';
      g.say(`Bounty complete! Collect your pay from Captain Hale.`, '#ffd54f');
      g.emit({ t: 'quest', id: 'bounty', state: 'ready' });
    }
  }
}

/** Picked up a quest item. Returns true if it was one. */
export function questsOnPickup(g, it) {
  if (it.kind !== 'quest') return false;
  const qi = QITEMS[it.q];
  g.say(`You found ${qi.name}!`, '#ffd54f');
  advance(g, it.qid);
  return true;
}

// ---------------------------------------------------------------- rewards
/** Hand a quest in. Returns a list of reward lines, or null if it was not ready. */
export function turnInQuest(g, id) {
  const q = QUESTS[id], s = g.quests[id];
  if (!s || s.state !== 'ready') return null;
  s.state = 'done';
  const lines = giveReward(g, q.reward);
  g.say(`Quest complete: ${q.title}!`, '#ffd54f');
  g.emit({ t: 'questdone', id });
  return lines;
}

export function giveReward(g, r) {
  const lines = [];
  const floor = Math.max(1, g.deepest);
  if (r.gold) {
    g.p.gold += r.gold;
    lines.push(`+${r.gold} gold`);
  }
  if (r.arrows) {
    g.p.arrows += r.arrows;
    lines.push(`+${r.arrows} arrows`);
  }
  for (const spec of r.items || []) {
    const it = spec === 'book' ? g.randomBook() : { ...spec };
    lines.push(g.giveItem(it));
  }
  if (r.gear) {
    const it = g.atFloor(floor + 1, () => rewardGear(g, r.gear));
    lines.push(g.giveItem(it));
  }
  if (r.pet) {
    g.addPet(r.pet);
    lines.push(`New companion: ${PETS[r.pet].name} the ${PETS[r.pet].kind.toLowerCase()}`);
  }
  if (r.flag) g.flags[r.flag] = true;
  if (r.flag === 'stable') lines.push('A fire salamander waits at your kennel');
  if (r.flag === 'freeReforge') lines.push('One free reforge at the forge');
  if (r.flag === 'herbDiscount') lines.push('20% off at Lila\'s shop, forever');
  if (r.flag === 'dawnkeeper') lines.push('Title: Dawnkeeper of Brightwater');
  if (r.xp) {
    lines.push(`+${r.xp} xp`);
    g.gainXp(r.xp);
  }
  return lines;
}

function rewardGear(g, spec) {
  if (spec.rarity === 'legendary') {
    return g.rollUnique() || g.makeGear(g.rng.pick(['weapon', 'armor', 'bow']), { rarity: 'epic', tierBoost: 2 });
  }
  if (spec.affix === 'fortune') {
    return { kind: spec.kind, base: spec.kind === 'ring' ? 'Ring' : 'Amulet', rarity: 'magic', affixes: ['fortune'], mods: { gold: 25 } };
  }
  return g.makeGear(spec.kind, { rarity: spec.rarity, tierBoost: 1 });
}

// ---------------------------------------------------------------- bounties
/** A new kill bounty for Captain Hale's board, scaled to the deepest floor reached. */
export function rollBounty(g) {
  const f = Math.max(1, g.deepest);
  const pool = Object.keys(MONSTERS).filter((k) => MONSTERS[k].from <= f && MONSTERS[k].to >= Math.max(1, f - 3));
  const type = g.rng.pick(pool.length ? pool : ['rat']);
  const m = MONSTERS[type];
  const n = Math.max(3, g.rng.int(5, 9) - Math.floor(m.xp / 10));
  return { type, n, got: 0, gold: Math.round(n * (4 + m.xp * 0.8)), xp: Math.round(n * m.xp * 0.6), state: 'offer' };
}

export function bountyName(b) {
  const def = MONSTERS[b.type] || BOSSES[b.type];
  const name = def ? def.name : b.type;
  return `${b.n} ${name}${b.n > 1 && !name.endsWith('s') ? 's' : ''}`;
}

export function acceptBounty(g) {
  if (!g.bounty || g.bounty.state !== 'offer') return false;
  g.bounty.state = 'active';
  g.say(`Bounty accepted: slay ${bountyName(g.bounty)}.`, '#ffd54f');
  return true;
}

/** Collect a finished bounty; a new one goes up on the board. Returns reward lines or null. */
export function turnInBounty(g) {
  const b = g.bounty;
  if (!b || b.state !== 'ready') return null;
  const lines = giveReward(g, { gold: b.gold, xp: b.xp });
  g.bountiesDone = (g.bountiesDone || 0) + 1;
  g.bounty = rollBounty(g);
  g.emit({ t: 'questdone', id: 'bounty' });
  return lines;
}
