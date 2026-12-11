// Town panels for the Dungeon view: talking to people, quests, shops, the chest,
// the kennel, training, the well, waystones and the quest journal.
// Installed onto DungeonView's prototype by index.js.
import { itemName, itemDesc, isGear, rarityOf } from './logic.js';
import { TOWN_NAME, TRAINING, STASH_SIZE, MAX_FLOOR, THEMES, themeFor, MONSTERS } from './data.js';
import { NPCS, SHOPS, RUMORS } from './town.js';
import { PETS, PET_IDS, petStats, petXpNeeded } from './pets.js';
import {
  QUESTS, STORY_EPILOGUE, questsOffered, questsOpen, questProgress, acceptQuest, turnInQuest,
  mainQuest, questState, bountyName, acceptBounty, turnInBounty, LORE, CHAPTER_CARDS, MAIN_IDS,
} from './quests.js';
import { baked } from './sprites.js';
import { el } from '../../core/ui.js';

export function installTownPanels(View, { spriteIcon, itemIcon }) {
  const later = (fn) => setTimeout(fn, 0);
  const portrait = (id, size = 64) => spriteIcon(baked(NPCS[id].sprite), size);

  Object.assign(View.prototype, {
    /** Somebody (or something) in town was bumped. */
    showNpc(id) {
      const g = this.g, n = NPCS[id];
      if (!g || g.over) return;
      if (id === 'chest') return this.showStash();
      if (id === 'kennel') return this.showKennel();
      const rows = [];
      const said = this.npcLine(id);
      rows.push(el('div', { class: 'npc-head' }, portrait(id), el('div', {},
        el('div', { class: 'npc-name', style: { color: n.color } }, n.name), el('div', { class: 'sub' }, n.title),
        el('div', { class: 'npc-say' }, `“${said}”`))));
      const btn = (label, sub, onclick, cls = '') => el('button', { class: `choice row ${cls}`, onclick }, el('div', {}, el('b', {}, label), sub ? el('div', { class: 'sub' }, sub) : null));
      for (const qid of questsOpen(g, id)) {
        const q = QUESTS[qid], st = g.quests[qid];
        if (st.state === 'ready') rows.push(btn(`✔ ${q.title}`, 'Hand it in', () => later(() => this.showTurnIn(qid)), 'legendary'));
        else rows.push(el('div', { class: 'choice row quest-active' }, el('div', {}, el('b', {}, `… ${q.title}`), el('div', { class: 'sub' }, questProgress(g, qid)))));
      }
      for (const qid of questsOffered(g, id)) {
        const q = QUESTS[qid];
        rows.push(btn(`❗ ${q.title}`, q.chapter ? `Main story · chapter ${q.chapter}` : 'Side quest', () => later(() => this.showOffer(qid)), 'rare'));
      }
      if (n.shop) rows.push(btn(`🛒 ${SHOPS[n.shop]}`, 'Buy and sell', () => later(() => this.showTownShop(id, 'buy'))));
      if (n.services) {
        for (const sv of n.services) {
          if (sv === 'bounty') {
            const b = g.bounty;
            const sub = !b ? 'Nothing posted' : b.state === 'ready' ? 'Collect your pay!' : b.state === 'active' ? `${b.got}/${b.n} ${bountyName(b).replace(/^\d+ /, '')}` : `Slay ${bountyName(b)}: $${b.gold}`;
            rows.push(btn('📋 Bounty board', sub, () => later(() => this.showBounty()), b && b.state === 'ready' ? 'legendary' : ''));
          }
          if (sv === 'train') rows.push(btn('🏋 Training', 'Permanent stat boosts for gold', () => later(() => this.showTraining())));
          if (sv === 'reforge') rows.push(btn('🔨 Reforge', g.flags.freeReforge ? 'One free reforge!' : 'Make a weapon or armour rarer', () => later(() => this.showReforge())));
          if (sv === 'rumor') rows.push(btn('🍺 Any news?', 'Hear a rumour', () => later(() => this.showRumor())));
        }
      }
      if (!n.shop && !questsOffered(g, id).length && !questsOpen(g, id).length && !n.services) {
        rows.push(el('div', { class: 'note' }, 'They nod at you and go back to what they were doing.'));
      }
      this.openPanel({ title: '', body: el('div', { class: 'choices' }, ...rows), cls: 'npc-panel' });
    },

    /** What a person says: story-aware for Maren, otherwise a random line. */
    npcLine(id) {
      const g = this.g, n = NPCS[id];
      if (id === 'maren') {
        const cur = mainQuest(g);
        if (!cur) return 'Dawnkeeper! Brightwater owes you everything.';
        if (cur === 'tremors' && !g.quests.tremors) return 'You must be the one the road-warden spoke of. Please, we need help.';
      }
      if (id === 'wren' && questState(g, 'biscuit') === 'done' && g.activePet === 'dog') return 'Hi Biscuit! Good boy! Are you being brave?';
      return n.lines[(this.g.turn + id.length) % n.lines.length];
    },

    showOffer(qid) {
      const g = this.g, q = QUESTS[qid];
      this.openPanel({
        title: q.title,
        body: el('div', { class: 'choices' },
          el('div', { class: 'npc-head' }, portrait(q.giver, 56), el('div', { class: 'npc-say' }, q.offer)),
          el('div', { class: 'sub' }, `Goal: ${q.progress}`),
          el('div', { class: 'reward' }, 'Reward: ', rewardText(q.reward))),
        buttons: [
          { label: 'Accept', cls: 'good', onClick: () => { acceptQuest(g, qid); this.afterTown(); later(() => this.showNpc(q.giver)); } },
          { label: 'Not now', onClick: () => later(() => this.showNpc(q.giver)) },
        ],
      });
    },

    showTurnIn(qid) {
      const g = this.g, q = QUESTS[qid];
      const lines = turnInQuest(g, qid);
      if (!lines) return;
      this.afterTown();
      const body = el('div', { class: 'choices' },
        el('div', { class: 'npc-head' }, portrait(q.giver, 56), el('div', { class: 'npc-say' }, q.done)),
        el('div', { class: 'reward-list' }, el('b', {}, 'Quest complete!'), ...lines.map((l) => el('div', {}, `✦ ${l}`))));
      this.openPanel({
        title: q.title,
        body,
        closable: false,
        buttons: [{
          label: q.epilogue ? 'And then…' : 'Thanks!',
          cls: 'good',
          onClick: () => later(() => (q.epilogue ? this.showEpilogue() : q.chapter ? this.showChapterCard(qid) : this.showNpc(q.giver))),
        }],
      });
    },

    /** Between chapters of the main story: what just happened and what comes next. */
    showChapterCard(qid) {
      const q = QUESTS[qid];
      const next = MAIN_IDS.find((id) => QUESTS[id].chapter === q.chapter + 1);
      const body = el('div', { class: 'chapter-card' },
        el('div', { class: 'chapter-done' }, `Chapter ${q.chapter} complete`),
        el('div', { class: 'chapter-title' }, q.title),
        el('p', {}, CHAPTER_CARDS[qid] || ''),
        next ? el('div', { class: 'chapter-next' }, `Next · Chapter ${QUESTS[next].chapter}: ${QUESTS[next].title}`) : null,
        next ? el('div', { class: 'sub' }, `Talk to ${NPCS[QUESTS[next].giver].name}.`) : null);
      this.host.audio.play('level');
      this.openPanel({
        title: 'The Sunken Flame',
        body,
        closable: false,
        buttons: [{ label: 'Continue', cls: 'good', onClick: () => later(() => this.showNpc(next ? QUESTS[next].giver : q.giver)) }],
      });
    },

    /** Read a page found in the dungeon. */
    showLore(id, back = null) {
      const L = LORE[id];
      if (!L) return;
      this.openPanel({
        title: L.title,
        body: el('div', { class: 'lore-page' }, el('p', {}, L.text), el('div', { class: 'lore-from' }, `— ${L.from} · found on floor ${id}`)),
        buttons: [{ label: back ? 'Back' : 'Close', cls: 'good', onClick: back ? () => later(back) : undefined }],
      });
    },

    showEpilogue() {
      const g = this.g;
      this.host.store.record(this.host.id, g.score());
      this.openPanel({
        title: 'The Sunken Flame',
        body: el('div', { class: 'story' }, el('div', { class: 'win' }, 'Victory!'), ...STORY_EPILOGUE.map((t) => el('p', {}, t))),
        closable: false,
        buttons: [{ label: 'Keep adventuring', cls: 'good' }],
      });
    },

    showRumor() {
      const r = RUMORS[Math.floor(Math.random() * RUMORS.length)];
      this.openPanel({
        title: 'The Sleeping Dragon',
        body: el('div', { class: 'npc-head' }, portrait('gus', 56), el('div', { class: 'npc-say' }, `“${r}”`)),
        buttons: [{ label: 'Another!', keep: true, onClick: () => later(() => this.showRumor()) }, { label: '◀ Back', onClick: () => later(() => this.showNpc('gus')) }],
      });
    },

    /** Refresh after something changed in town. */
    afterTown() {
      this.drainEvents();
      this.refreshControls();
      this.save();
    },

    // ------------------------------------------------------------ shops
    showTownShop(npc, tab = 'buy') {
      const g = this.g, n = NPCS[npc], shop = n.shop;
      const tabs = el('div', { class: 'tabs' },
        el('button', { class: `btn ${tab === 'buy' ? 'sel' : ''}`, onclick: () => later(() => this.showTownShop(npc, 'buy')) }, 'Buy'),
        el('button', { class: `btn ${tab === 'sell' ? 'sel' : ''}`, onclick: () => later(() => this.showTownShop(npc, 'sell')) }, 'Sell'));
      const rows = [tabs, el('div', { class: 'gold-line' }, `Your gold: $${g.p.gold}   ·   Bag ${g.p.bag.length}/${g.bagSize()}`)];
      const back = () => later(() => this.showTownShop(npc, tab));
      if (tab === 'buy') {
        if (shop === 'herbs' && g.flags.herbDiscount) rows.push(el('div', { class: 'sub', style: { textAlign: 'center' } }, 'Glowcap discount: 20% off!'));
        g.shops[shop].forEach((s, i) => {
          const r = rarityOf(s.item);
          rows.push(el('button', {
            class: `choice row ${isGear(s.item) ? s.item.rarity : ''}`,
            disabled: s.sold,
            onclick: () => this.showItemCard(s.item, [
              {
                label: `Buy $${s.price}`,
                cls: 'good',
                onClick: () => {
                  if (!g.buyFrom(shop, i)) this.host.toast(g.log[g.log.length - 1].text);
                  this.afterTown();
                  back();
                },
              },
              { label: '◀ Back', onClick: back },
            ]),
          }, itemIcon(s.item), el('div', {},
            el('b', { style: { color: isGear(s.item) ? r.color : '' } }, itemName(s.item)),
            el('div', { class: 'sub' }, s.sold ? 'sold' : `$${s.price}${g.p.gold < s.price ? ' · not enough gold' : ''}`))));
        });
        rows.push(el('div', { class: 'note' }, 'New stock arrives every time you come back from the dungeon.'));
      } else {
        if (!g.p.bag.length) rows.push(el('div', { class: 'note' }, 'Your bag is empty.'));
        g.p.bag.forEach((it, i) => {
          const v = g.sellValue(it);
          rows.push(el('button', {
            class: `choice row ${isGear(it) ? it.rarity : ''}`,
            onclick: () => this.showItemCard(it, [
              { label: `Sell $${v}`, cls: 'warn', onClick: () => { g.sell(i); this.afterTown(); back(); } },
              { label: '◀ Back', onClick: back },
            ]),
          }, itemIcon(it, 36), el('div', {},
            el('b', { style: { color: isGear(it) || it.kind === 'wand' ? rarityOf(it).color : '' } }, itemName(it)),
            el('div', { class: 'sub' }, `Sells for $${v}`))));
        });
        rows.push(el('div', { class: 'note' }, 'Equipped gear is not for sale: take it off in your bag first (equip something else).'));
      }
      this.openPanel({ title: `${n.name}: ${SHOPS[shop]}`, body: el('div', { class: 'choices' }, ...rows), buttons: [{ label: '◀ Back', onClick: () => later(() => this.showNpc(npc)) }] });
    },

    showReforge() {
      const g = this.g;
      const rows = [el('div', { class: 'gold-line' }, `Your gold: $${g.p.gold}`),
        el('div', { class: 'note' }, 'Bram raises a worn weapon or armour one rarity: +1 to its main stat and one more magic property. Legendary and epic items are already as good as steel gets.')];
      for (const slot of ['weapon', 'armor']) {
        const it = g.p[slot];
        const cost = g.reforgeCost(slot);
        rows.push(el('div', { class: `choice row ${it ? it.rarity : ''}` }, it ? itemIcon(it, 40) : el('div', { class: 'slot-empty' }),
          el('div', {}, el('b', { style: { color: it ? rarityOf(it).color : '' } }, it ? itemName(it) : `No ${slot}`), el('div', { class: 'sub' }, it ? itemDesc(it) : '')),
          cost === null ? el('span', { class: 'owned' }, '—') : el('button', {
            class: 'btn good',
            disabled: g.p.gold < cost,
            onclick: () => { g.reforge(slot); this.afterTown(); later(() => this.showReforge()); },
          }, cost ? `$${cost}` : 'Free')));
      }
      this.openPanel({ title: 'Reforge', body: el('div', { class: 'choices' }, ...rows), buttons: [{ label: '◀ Back', onClick: () => later(() => this.showNpc('bram')) }] });
    },

    // ------------------------------------------------------------ Captain Hale
    showTraining() {
      const g = this.g;
      const rows = [el('div', { class: 'gold-line' }, `Your gold: $${g.p.gold}`)];
      for (const [id, t] of Object.entries(TRAINING)) {
        const lvl = g.trained[id] || 0, cost = g.trainCost(id);
        rows.push(el('div', { class: 'choice row' },
          el('div', {}, el('b', {}, t.name, ' ', el('span', { class: 'pips' }, '●'.repeat(lvl) + '○'.repeat(t.cost.length - lvl))), `${t.desc} per level`),
          cost === null ? el('span', { class: 'owned' }, 'MAX') : el('button', {
            class: 'btn good',
            disabled: g.p.gold < cost,
            onclick: () => { g.train(id); this.afterTown(); later(() => this.showTraining()); },
          }, `$${cost}`)));
      }
      this.openPanel({ title: 'Training', body: el('div', { class: 'choices' }, ...rows), buttons: [{ label: '◀ Back', onClick: () => later(() => this.showNpc('hale')) }] });
    },

    showBounty() {
      const g = this.g, b = g.bounty;
      const back = { label: '◀ Back', onClick: () => later(() => this.showNpc('hale')) };
      if (!b) return this.showNpc('hale');
      const icon = spriteIcon(baked(`m_${b.type}`), 56);
      if (b.state === 'ready') {
        const lines = turnInBounty(g);
        this.afterTown();
        this.openPanel({
          title: 'Bounty paid',
          body: el('div', { class: 'choices' }, el('div', { class: 'npc-say' }, '“Good work. Here\'s your pay, and there\'s a new notice on the board.”'),
            el('div', { class: 'reward-list' }, ...lines.map((l) => el('div', {}, `✦ ${l}`)))),
          buttons: [{ label: 'Next bounty', cls: 'good', onClick: () => later(() => this.showBounty()) }, back],
        });
        return;
      }
      const body = el('div', { class: 'choices' }, el('div', { class: 'npc-head' }, icon, el('div', {},
        el('b', {}, `WANTED: ${bountyName(b)}`),
        el('div', { class: 'sub' }, `Found on floors ${MONSTERS[b.type].from}–${MONSTERS[b.type].to}`),
        el('div', { class: 'reward' }, `Reward: $${b.gold} and ${b.xp} xp`),
        b.state === 'active' ? el('div', { class: 'sub' }, `Progress: ${b.got}/${b.n}`) : null)));
      this.openPanel({
        title: 'Bounty board',
        body,
        buttons: b.state === 'offer'
          ? [{ label: 'Take it', cls: 'good', onClick: () => { acceptBounty(g); this.afterTown(); later(() => this.showNpc('hale')); } }, back]
          : [back],
      });
    },

    // ------------------------------------------------------------ home: chest and kennel
    showStash() {
      const g = this.g;
      const rows = [el('h3', {}, `Chest ${g.stash.length}/${STASH_SIZE}`)];
      if (!g.stash.length) rows.push(el('div', { class: 'note' }, 'Empty. Store things here so they are safe at home.'));
      g.stash.forEach((it, i) => {
        rows.push(el('button', {
          class: `choice row ${isGear(it) ? it.rarity : ''}`,
          onclick: () => { if (!g.stashTake(i)) this.host.toast(g.log[g.log.length - 1].text); this.afterTown(); later(() => this.showStash()); },
        }, itemIcon(it, 36), el('div', {}, el('b', { style: { color: isGear(it) ? rarityOf(it).color : '' } }, itemName(it)), el('div', { class: 'sub' }, 'Tap to take')), el('span', {}, '⬆')));
      });
      rows.push(el('h3', {}, `Bag ${g.p.bag.length}/${g.bagSize()}`));
      g.p.bag.forEach((it, i) => {
        rows.push(el('button', {
          class: `choice row ${isGear(it) ? it.rarity : ''}`,
          onclick: () => { if (!g.stashPut(i)) this.host.toast(g.log[g.log.length - 1].text); this.afterTown(); later(() => this.showStash()); },
        }, itemIcon(it, 36), el('div', {}, el('b', { style: { color: isGear(it) ? rarityOf(it).color : '' } }, itemName(it)), el('div', { class: 'sub' }, 'Tap to store')), el('span', {}, '⬇')));
      });
      this.openPanel({ title: 'Your chest', body: el('div', { class: 'choices' }, ...rows) });
    },

    showKennel() {
      const g = this.g;
      const rows = [];
      const owned = PET_IDS.filter((id) => g.petData[id]);
      if (!owned.length) rows.push(el('div', { class: 'note' }, 'No companions yet. Maybe someone in town has lost a pet…'));
      for (const id of owned) {
        const st = petStats(g, id), d = g.petData[id];
        const active = g.activePet === id;
        rows.push(el('button', {
          class: `choice row ${active ? 'legendary' : ''}`,
          onclick: () => { g.setPet(active ? null : id); this.snapVisuals(); this.afterTown(); later(() => this.showKennel()); },
        }, spriteIcon(baked(`pet_${id}`), 48), el('div', {},
          el('b', { style: { color: st.color } }, `${st.name} the ${st.kind.toLowerCase()} · level ${st.lvl}`),
          st.desc,
          el('div', { class: 'sub' }, `HP ${st.maxhp} · bite ${st.lo}–${st.hi}${st.range ? ` · range ${st.range}` : ''} · xp ${d.xp}/${petXpNeeded(d.lvl)}`)),
        el('span', { class: active ? 'owned' : 'sub' }, active ? 'With you' : 'Take')));
      }
      for (const id of PET_IDS) {
        const b = PETS[id];
        if (!b.cost || g.petData[id]) continue;
        rows.push(el('div', { class: 'choice row' }, spriteIcon(baked(`pet_${id}`), 48),
          el('div', {}, el('b', {}, `${b.name} the ${b.kind.toLowerCase()}`), b.desc,
            el('div', { class: 'sub' }, g.flags.stable ? 'Left here by a travelling beast trader.' : 'A beast trader may pass through once the goblins are dealt with.')),
          g.flags.stable ? el('button', {
            class: 'btn good',
            disabled: g.p.gold < b.cost,
            onclick: () => { g.buyPet(id); this.afterTown(); later(() => this.showKennel()); },
          }, `$${b.cost}`) : el('span', { class: 'owned' }, '🔒')));
      }
      rows.push(el('div', { class: 'note' }, 'One companion goes with you at a time. Knocked-out pets rest here until you return.'));
      this.openPanel({ title: 'Pet kennel', body: el('div', { class: 'choices' }, ...rows) });
    },

    // ------------------------------------------------------------ travel
    showWell() {
      const g = this.g;
      if (!g.inTown) return;
      const rows = [el('div', { class: 'note' }, 'The old well drops into the fortress below. Waystones you have touched let you climb straight down to them.')];
      for (const f of g.wellFloors()) {
        const th = THEMES[themeFor(f)];
        rows.push(el('button', {
          class: 'choice row',
          onclick: () => { this.closePanel(); this.act(() => g.enterDungeon(f), { force: true }); },
        }, el('div', {}, el('b', {}, f === 1 ? 'Floor 1: the Crypt entrance' : `Floor ${f}: ${th.name} waystone`),
          el('div', { class: 'sub' }, f === 1 ? 'Start from the top.' : `Deepest floor reached: ${g.deepest}`))));
      }
      if (!g.p.bag.some((it) => it.kind === 'portal')) rows.push(el('div', { class: 'sub warn-text' }, 'You have no Town Portal scroll. Mira sells them.'));
      if (!g.p.bag.some((it) => it.kind === 'potion')) rows.push(el('div', { class: 'sub warn-text' }, 'You have no healing potions. Lila sells them.'));
      this.openPanel({ title: 'Into the dungeon', body: el('div', { class: 'choices' }, ...rows) });
    },

    showWaystone() {
      const g = this.g;
      if (!g || g.inTown || g.over) return;
      this.openPanel({
        title: 'Waystone',
        body: el('div', { class: 'note' }, `The stone hums with warm light. Return to ${TOWN_NAME}? You can come back to floor ${g.floor === MAX_FLOOR ? 1 : g.floor} from the well.`),
        buttons: [
          { label: `Go to ${TOWN_NAME}`, cls: 'good', onClick: () => this.act(() => g.returnToTown('waystone'), { force: true }) },
          { label: 'Stay', onClick: () => {} },
        ],
      });
    },

    // ------------------------------------------------------------ journal
    showJournal() {
      const g = this.g;
      if (!g || this.busy) return;
      const rows = [];
      const cur = mainQuest(g);
      rows.push(el('h3', {}, 'The Sunken Flame'));
      if (!cur) rows.push(el('div', { class: 'choice row legendary' }, el('div', {}, el('b', {}, '✔ Story complete'), 'You are a Dawnkeeper of Brightwater.')));
      else {
        const q = QUESTS[cur], st = g.quests[cur];
        const text = !st ? `Talk to ${NPCS[q.giver].name} in ${TOWN_NAME}.` : questProgress(g, cur);
        rows.push(el('div', { class: `choice row ${st && st.state === 'ready' ? 'legendary' : 'rare'}` }, portrait(q.giver, 40),
          el('div', {}, el('b', {}, `Chapter ${q.chapter}: ${q.title}`), text)));
      }
      const side = Object.keys(g.quests).filter((id) => !QUESTS[id].chapter && g.quests[id].state !== 'done');
      rows.push(el('h3', {}, 'Side quests'));
      if (!side.length) rows.push(el('div', { class: 'note' }, 'None right now. Look for people in town with a ! over their head.'));
      for (const id of side) {
        const q = QUESTS[id], st = g.quests[id];
        rows.push(el('div', { class: `choice row ${st.state === 'ready' ? 'legendary' : ''}` }, itemIcon({ kind: 'quest', q: q.goal.item || 'tablet' }, 36),
          el('div', {}, el('b', {}, q.title), st.state === 'ready' ? `Return to ${NPCS[q.giver].name}.` : questProgress(g, id),
            el('div', { class: 'sub' }, `From ${NPCS[q.giver].name}`))));
      }
      const b = g.bounty;
      if (b && b.state !== 'offer') {
        rows.push(el('h3', {}, 'Bounty'));
        rows.push(el('div', { class: `choice row ${b.state === 'ready' ? 'legendary' : ''}` }, spriteIcon(baked(`m_${b.type}`), 36),
          el('div', {}, el('b', {}, `Slay ${bountyName(b)}`), b.state === 'ready' ? 'Collect your pay from Captain Hale.' : `${b.got}/${b.n}`)));
      }
      const pages = (g.lore || []).slice().sort((a, c) => a - c);
      rows.push(el('h3', {}, `Pages found (${pages.length}/${Object.keys(LORE).length})`));
      if (!pages.length) rows.push(el('div', { class: 'note' }, 'Torn pages and carvings lie on every floor of the dungeon.'));
      for (const id of pages) {
        rows.push(el('button', { class: 'choice row', onclick: () => later(() => this.showLore(id, () => this.showJournal())) }, itemIcon({ kind: 'lore', id }, 32),
          el('div', {}, el('b', {}, LORE[id].title), el('div', { class: 'sub' }, `Floor ${id} · ${LORE[id].from}`))));
      }
      const done = Object.keys(g.quests).filter((id) => g.quests[id].state === 'done');
      if (done.length) rows.push(el('div', { class: 'sub', style: { textAlign: 'center' } }, `Completed: ${done.map((id) => QUESTS[id].title).join(', ')}`));
      const d = g.diff();
      rows.push(el('button', { class: 'choice row', onclick: () => later(() => this.showDifficulty(() => this.showJournal())) },
        el('div', {}, el('b', {}, 'Difficulty: ', el('span', { style: { color: d.color } }, d.name)), el('div', { class: 'sub' }, 'Tap to change'))));
      rows.push(el('div', { class: 'sub', style: { textAlign: 'center' } }, `Deepest floor ${g.deepest} · waystones ${g.waystones.length ? g.waystones.sort((a, c) => a - c).join(', ') : 'none'} · bounties ${g.bountiesDone || 0}`));
      this.openPanel({ title: 'Quest journal', body: el('div', { class: 'choices' }, ...rows) });
    },
  });
}

/** "+50 gold, a rare weapon, a pet…" for quest offers. */
function rewardText(r) {
  const parts = [];
  if (r.gold) parts.push(`$${r.gold}`);
  if (r.xp) parts.push(`${r.xp} xp`);
  if (r.gear) parts.push(r.gear.rarity === 'legendary' ? 'a legendary item' : `${/^[aeiou]/.test(r.gear.rarity) ? 'an' : 'a'} ${r.gear.rarity} ${r.gear.kind || 'item'}`);
  if (r.pet) parts.push(`a companion: ${PETS[r.pet].name} the ${PETS[r.pet].kind.toLowerCase()}`);
  if (r.arrows) parts.push(`${r.arrows} arrows`);
  for (const it of r.items || []) parts.push(it === 'book' ? 'a spellbook' : itemName(it));
  if (r.flag === 'stable') parts.push('a new pet for sale');
  if (r.flag === 'freeReforge') parts.push('a free reforge');
  if (r.flag === 'herbDiscount') parts.push('a lifelong discount');
  if (r.flag === 'dawnkeeper') parts.push('a title');
  return parts.join(', ');
}

