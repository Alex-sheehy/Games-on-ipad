// Ember Rift: real-time action roguelite. View, input and panels over sim.js.
import { Rift } from './sim.js';
import {
  ARENA, ACT_COLORS, ACT_NAMES, CHARACTERS, UPGRADES, RARITY, META, ROOM_TYPES, ROOMS_PER_ACT, ACTS, BOSSES,
} from './data.js';
import { Fx, circle, text, bar, fillRound, shade } from '../../core/draw.js';
import { Joystick, keyDir } from '../../core/input.js';
import { el, panel } from '../../core/ui.js';

const META_KEY = 'rift.meta';
const TAU = Math.PI * 2;

export default {
  create(host) {
    return new RiftView(host);
  },
};

class RiftView {
  constructor(host) {
    this.host = host;
    this.fx = new Fx(900);
    this.joy = new Joystick({ radius: 62, zone: (p) => p.x < this.host.w * 0.55 });
    this.keys = new Set();
    this.mouseAim = null;
    this.dashQueued = false;
    this.specialQueued = false;
    this.g = null;
    this.panel = null;
    this.banner = null;
    this.hurtFlash = 0;
    this.time = 0;
    this.scale = 1;
    this.ox = 0;
    this.oy = 0;
    this.buildButtons();
  }

  // ---------------------------------------------------------------- lifecycle
  meta() {
    return this.host.store.get(META_KEY, { shards: 0, unlocked: {}, perks: {} });
  }

  saveMeta(m) {
    this.host.store.set(META_KEY, m);
  }

  start() {
    this.g = null;
    this.fx.clear();
    this.showStart();
  }

  destroy() {
    this.closePanel();
  }

  resize(w, h) {
    const hudTop = 46;
    this.scale = Math.min(w / (ARENA.w + 16), (h - hudTop) / (ARENA.h + 16));
    this.ox = (w - ARENA.w * this.scale) / 2;
    this.oy = hudTop + (h - hudTop - ARENA.h * this.scale) / 2;
  }

  openPanel(opts) {
    this.closePanel();
    this.panel = panel(this.host.overlay, { closable: false, ...opts });
    this.setButtons(false);
    return this.panel;
  }

  closePanel() {
    if (this.panel) this.panel.close();
    this.panel = null;
    this.setButtons(!!this.g && !this.g.over);
  }

  // ---------------------------------------------------------------- start screen & meta shop
  showStart() {
    const body = el('div', { class: 'choices' });
    const render = () => {
      const m = this.meta();
      body.replaceChildren(
        el('div', { style: { textAlign: 'center', color: '#8b949e', fontSize: '14px' } },
          'Move with the left stick, shots fire automatically. Tap the right side (or DASH) to dash through danger. Survive 3 acts.'),
        el('div', { style: { textAlign: 'center', color: '#d29922', fontWeight: '800' } }, `✦ ${m.shards} shards`),
        ...Object.entries(CHARACTERS).map(([id, c]) => {
          const owned = c.cost === 0 || m.unlocked[id];
          return el('button', {
            class: `choice ${owned ? '' : 'epic'}`,
            style: { borderLeft: `6px solid ${c.color}` },
            disabled: !owned && m.shards < c.cost,
            onclick: () => {
              const mm = this.meta();
              if (!owned) {
                mm.shards -= c.cost;
                mm.unlocked[id] = true;
                this.saveMeta(mm);
                this.host.audio.play('level');
                render();
                return;
              }
              this.closePanel();
              this.begin(id);
            },
          }, el('b', { style: { color: c.color } }, owned ? `Play ${c.name}` : `Unlock ${c.name} — ✦${c.cost}`), c.desc);
        }),
        el('div', { style: { fontWeight: '800', marginTop: '6px' } }, 'Permanent upgrades'),
        ...Object.entries(META).map(([id, u]) => {
          const have = !!m.perks[id];
          const locked = u.needs && !m.perks[u.needs];
          return el('button', {
            class: 'choice',
            disabled: have || locked || m.shards < u.cost,
            onclick: () => {
              const mm = this.meta();
              mm.shards -= u.cost;
              mm.perks[id] = true;
              this.saveMeta(mm);
              this.host.audio.play('pickup');
              render();
            },
          }, el('b', {}, `${u.name}`), have ? 'Owned' : locked ? 'Requires the previous tier' : `✦${u.cost}`);
        }),
      );
    };
    render();
    this.openPanel({ title: 'Ember Rift', body });
  }

  begin(char) {
    const m = this.meta();
    this.g = new Rift({ char, meta: m.perks });
    this.fx.clear();
    this.keys.clear();
    this.rerolls = 0;
    this.showPath();
  }

  // ---------------------------------------------------------------- room flow panels
  showPath() {
    const g = this.g;
    const opts = g.pathOptions();
    if (opts.length === 1) {
      this.enter(opts[0]);
      return;
    }
    const body = el('div', { class: 'choices' },
      ...opts.map((t) => el('button', {
        class: `choice ${t === 'elite' ? 'epic' : t === 'treasure' ? 'legendary' : ''}`,
        onclick: () => {
          this.closePanel();
          this.enter(t);
        },
      }, el('b', {}, `${ROOM_TYPES[t].icon} ${ROOM_TYPES[t].name}`), ROOM_TYPES[t].desc)));
    this.openPanel({ title: `Act ${g.act} · Room ${g.room + 1}/${ROOMS_PER_ACT}: choose a path`, body });
  }

  enter(type) {
    const g = this.g;
    g.enterRoom(type);
    this.fx.clear();
    this.drainEvents();
    if (type === 'boss') this.setBanner(BOSSES[g.act - 1].name, ACT_COLORS[g.act - 1], 2);
    else if (g.room === 1) this.setBanner(`Act ${g.act}: ${ACT_NAMES[g.act - 1]}`, ACT_COLORS[g.act - 1], 2);
    if (type === 'treasure') this.showReward('A treasure chest! Pick one');
    else if (type === 'shop') this.showShop();
    else if (type === 'rest') this.showRest();
    else this.setButtons(true);
  }

  afterReward() {
    const g = this.g;
    this.closePanel();
    if (g.room === ROOMS_PER_ACT) {
      g.nextAct();
      this.host.toast(`Act ${g.act} begins: HP restored`);
    }
    this.showPath();
  }

  upgradeCard(id, onPick, extra = '') {
    const u = UPGRADES[id];
    const n = this.g.ups[id] || 0;
    return el('button', { class: `choice ${u.rarity}`, onclick: onPick },
      el('b', { style: { color: RARITY[u.rarity].color } }, `${u.name}${n ? ` (${n + 1}/${u.max})` : ''}${extra}`),
      `${u.desc}`, el('div', { style: { fontSize: '12px', color: '#8b949e', textTransform: 'uppercase', marginTop: '2px' } }, u.rarity));
  }

  showReward(title = 'Choose an upgrade') {
    const g = this.g;
    const body = el('div', { class: 'choices' });
    const render = (opts) => {
      body.replaceChildren(...opts.map((id) => this.upgradeCard(id, () => {
        g.takeUpgrade(id);
        this.host.audio.play('pickup');
        this.drainEvents();
        this.afterReward();
      })));
      if (!opts.length) body.append(el('button', { class: 'choice', onclick: () => this.afterReward() }, el('b', {}, 'Nothing left to learn'), 'Continue'));
      const freeRerolls = this.meta().perks.reroll ? 1 : 0;
      const price = 15 + 5 * g.act;
      const canFree = this.rerolls < freeRerolls;
      body.append(el('button', {
        class: 'btn',
        disabled: !canFree && g.coins < price,
        onclick: () => {
          if (canFree) this.rerolls++;
          else g.coins -= price;
          render(g.rewardOptions());
        },
      }, canFree ? '🎲 Reroll (free)' : `🎲 Reroll (${price} coins)`));
    };
    this.rerolls = 0;
    render(g.rewardOptions());
    this.openPanel({ title, body });
  }

  showShop() {
    const g = this.g;
    const body = el('div', { class: 'choices' });
    const render = () => {
      const heal = 20 + g.act * 5;
      body.replaceChildren(
        el('div', { style: { textAlign: 'center', color: '#ffd54f', fontWeight: '800' } }, `● ${g.coins} coins   ♥ ${g.hp}/${g.st.maxHp}`),
        ...g.shop.map((s, i) => {
          const b = this.upgradeCard(s.id, () => {
            if (g.buy(i)) {
              this.host.audio.play('coin');
              this.drainEvents();
              render();
            }
          }, s.sold ? ' — sold' : ` — ● ${s.price}`);
          b.disabled = s.sold || g.coins < s.price;
          return b;
        }),
        el('button', {
          class: 'choice',
          disabled: g.coins < heal || g.hp >= g.st.maxHp,
          onclick: () => {
            if (g.buyHeal()) {
              this.host.audio.play('pickup');
              render();
            }
          },
        }, el('b', { style: { color: '#ff6b6b' } }, `Heal 2 HP — ● ${heal}`), 'Patch yourself up.'),
        el('button', { class: 'btn blue', onclick: () => this.afterReward() }, 'Leave shop'),
      );
    };
    render();
    this.openPanel({ title: '🛒 Wandering Merchant', body });
  }

  showRest() {
    const g = this.g;
    const body = el('div', { class: 'choices' },
      el('button', { class: 'choice', onclick: () => { g.restHeal(); this.host.audio.play('pickup'); this.afterReward(); } },
        el('b', { style: { color: '#81c784' } }, 'Rest'), `Heal to full (${g.hp} → ${g.st.maxHp} HP).`),
      el('button', { class: 'choice', onclick: () => { g.restMaxHp(); this.host.audio.play('level'); this.afterReward(); } },
        el('b', { style: { color: '#ff6b6b' } }, 'Train'), '+1 max HP (and heal 1).'));
    this.openPanel({ title: '🔥 Campfire', body });
  }

  // ---------------------------------------------------------------- events
  setBanner(str, color = '#fff', t = 1.4) {
    this.banner = { str, color, t, max: t };
  }

  drainEvents() {
    const g = this.g, A = this.host.audio, fx = this.fx;
    for (const e of g.drainEvents()) {
      switch (e.t) {
        case 'shoot':
          A.play('shoot');
          break;
        case 'hit':
          fx.burst(e.x, e.y, { n: e.crit ? 7 : 3, color: e.crit ? '#ffb74d' : '#fff3b0', speed: 160, life: 0.25, size: 3 });
          if (e.crit) fx.text(e.x, e.y - 14, `${Math.round(e.dmg)}`, '#ffb74d', { size: 15, life: 0.5, vy: -60 });
          if (e.src !== 'burn') A.play('hit');
          break;
        case 'kill':
          fx.burst(e.x, e.y, { n: e.boss ? 120 : e.elite ? 40 : 14, color: e.color, speed: e.boss ? 420 : 240, life: e.boss ? 1.2 : 0.5, size: e.boss ? 6 : 4 });
          if (e.boss) fx.shake(14, 0.7);
          else if (e.elite) fx.shake(5, 0.2);
          A.play('explode');
          break;
        case 'hurt':
          this.hurtFlash = 0.35;
          fx.shake(9, 0.25);
          fx.burst(g.p.x, g.p.y, { n: 20, color: '#ff5252', speed: 260, life: 0.5 });
          A.play('hurt');
          break;
        case 'dash':
          fx.burst(g.p.x, g.p.y, { n: 10, color: CHARACTERS[g.char].color, speed: 120, life: 0.3, size: 4 });
          A.play('dash');
          break;
        case 'nova':
          for (let k = 0; k < 40; k++) {
            const a = (k / 40) * TAU;
            fx.parts.push({ x: g.p.x, y: g.p.y, vx: Math.cos(a) * 520, vy: Math.sin(a) * 520, life: 0.35, max: 0.35, size: 5, color: '#fff59d', gravity: 0, drag: 3 });
          }
          fx.shake(5, 0.2);
          A.play('explode');
          break;
        case 'blast':
          for (let k = 0; k < 18; k++) {
            const a = (k / 18) * TAU;
            fx.parts.push({ x: e.x, y: e.y, vx: Math.cos(a) * e.r * 4, vy: Math.sin(a) * e.r * 4, life: 0.25, max: 0.25, size: 5, color: '#ff9e64', gravity: 0, drag: 4 });
          }
          break;
        case 'slam':
          fx.shake(10, 0.35);
          fx.burst(e.x, e.y, { n: 30, color: '#ff7043', speed: 300, life: 0.5, size: 5 });
          A.play('explode');
          break;
        case 'spawn':
          fx.burst(e.x, e.y, { n: 8, color: '#ff5252', speed: 90, life: 0.3 });
          break;
        case 'coin':
          A.play('coin');
          break;
        case 'heal':
          fx.text(g.p.x, g.p.y - 20, '+1♥', '#81c784', { size: 16 });
          A.play('pickup');
          break;
        case 'wave':
          if (e.n > 1) this.setBanner(`Wave ${e.n}/${e.of}`, '#c9d1d9', 1);
          break;
        case 'clear':
          this.setBanner('ROOM CLEAR', '#81c784', 1.2);
          A.play('level');
          break;
        case 'reward': {
          const t = g.roomType;
          if (t === 'boss') this.showReward('Boss defeated! Choose a relic');
          else this.showReward(t === 'elite' ? 'Elite reward: choose an upgrade' : 'Choose an upgrade');
          break;
        }
        case 'boss':
          this.setBanner(e.name, '#ff5252', 1.8);
          fx.shake(8, 0.5);
          A.play('lose');
          break;
        case 'synergy':
          this.host.toast(`Synergy unlocked: ${e.name}!`, 2200);
          A.play('level');
          break;
        case 'revive':
          this.setBanner('PHOENIX REVIVE', '#ffb74d', 1.6);
          fx.burst(g.p.x, g.p.y, { n: 80, color: '#ffb74d', speed: 380, life: 1 });
          A.play('level');
          break;
        case 'death':
        case 'win':
          this.endRun();
          break;
        default:
          break;
      }
    }
  }

  endRun() {
    const g = this.g;
    const score = g.score();
    const shards = Math.floor(score / 25) + (g.won ? 40 : 0);
    const m = this.meta();
    m.shards += shards;
    this.saveMeta(m);
    this.setButtons(false);
    const msg = g.won
      ? `The Rift is sealed! +${shards} shards`
      : `Fell in Act ${g.act}, room ${g.room}. +${shards} shards`;
    this.host.finish(msg, score, { won: g.won });
  }

  // ---------------------------------------------------------------- update
  input() {
    let mx = this.joy.x, my = this.joy.y;
    let kx = 0, ky = 0;
    for (const k of this.keys) {
      const d = keyDir(k);
      if (d === 'left') kx -= 1;
      if (d === 'right') kx += 1;
      if (d === 'up') ky -= 1;
      if (d === 'down') ky += 1;
    }
    if (kx || ky) {
      const l = Math.hypot(kx, ky);
      mx = kx / l;
      my = ky / l;
    }
    const inp = { mx, my, dash: this.dashQueued, special: this.specialQueued, aim: this.mouseAim };
    this.dashQueued = false;
    this.specialQueued = false;
    return inp;
  }

  update(dt) {
    this.time += dt;
    this.fx.update(dt);
    if (this.banner) {
      this.banner.t -= dt;
      if (this.banner.t <= 0) this.banner = null;
    }
    if (this.hurtFlash > 0) this.hurtFlash -= dt;
    const g = this.g;
    if (!g || g.over || this.panel) return;
    g.update(dt, this.input());
    this.drainEvents();
    this.updateButtons();
  }

  // ---------------------------------------------------------------- render
  render(ctx) {
    const { w, h } = this.host;
    ctx.fillStyle = '#05070a';
    ctx.fillRect(0, 0, w, h);
    const g = this.g;
    const act = g ? g.act : 1;
    const col = ACT_COLORS[act - 1];
    const s = this.scale;

    ctx.save();
    ctx.translate(this.ox + this.fx.sx, this.oy + this.fx.sy);
    ctx.scale(s, s);
    // arena
    ctx.fillStyle = '#0b1016';
    ctx.fillRect(0, 0, ARENA.w, ARENA.h);
    ctx.strokeStyle = shade(col, -0.75);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 48; x < ARENA.w; x += 48) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, ARENA.h);
    }
    for (let y = 48; y < ARENA.h; y += 48) {
      ctx.moveTo(0, y);
      ctx.lineTo(ARENA.w, y);
    }
    ctx.stroke();
    ctx.strokeStyle = col;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.6 + 0.2 * Math.sin(this.time * 2);
    ctx.strokeRect(-2, -2, ARENA.w + 4, ARENA.h + 4);
    ctx.globalAlpha = 1;

    if (g) this.drawWorld(ctx, g);
    this.fx.draw(ctx);
    ctx.restore();

    if (this.hurtFlash > 0) {
      ctx.fillStyle = `rgba(255,40,40,${this.hurtFlash * 0.6})`;
      ctx.fillRect(0, 0, w, h);
    }
    this.joy.draw(ctx);
    if (g) this.drawHud(ctx, g, w, h);
    if (this.banner) {
      const b = this.banner;
      const a = Math.min(1, b.t * 2.5, (b.max - b.t) * 6);
      ctx.globalAlpha = a;
      text(ctx, b.str, w / 2, h * 0.38, { size: Math.min(48, w / 14), color: b.color, weight: '900' });
      ctx.globalAlpha = 1;
    }
  }

  drawWorld(ctx, g) {
    const t = this.time;
    // spawn markers
    for (const m of g.marks) {
      const k = 1 - m.t / m.max;
      ctx.strokeStyle = m.elite ? '#ffd54f' : '#ff5252';
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.4 + 0.5 * k;
      ctx.beginPath();
      ctx.arc(m.x, m.y, 26 * (1 - k) + 8, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(m.x - 7, m.y - 7);
      ctx.lineTo(m.x + 7, m.y + 7);
      ctx.moveTo(m.x + 7, m.y - 7);
      ctx.lineTo(m.x - 7, m.y + 7);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // coins
    for (const c of g.drops) {
      const tw = 0.7 + 0.3 * Math.sin(t * 8 + c.x);
      circle(ctx, c.x, c.y, 5, '#b8860b');
      circle(ctx, c.x, c.y - 1, 4 * tw, '#ffd54f');
    }
    // enemies
    for (const e of g.enemies) this.drawEnemy(ctx, e, g);
    // player
    const p = g.p, ch = CHARACTERS[g.char];
    if (p.dash > 0) this.fx.burst(p.x, p.y, { n: 2, color: ch.color, speed: 30, life: 0.25, size: 6 });
    const blink = p.inv > 0 && Math.floor(t * 20) % 2 === 0;
    if (!blink) {
      ctx.globalAlpha = 0.3;
      circle(ctx, p.x, p.y + 6, p.r, '#000');
      ctx.globalAlpha = 1;
      circle(ctx, p.x, p.y, p.r + 2.5, '#ffffff');
      circle(ctx, p.x, p.y, p.r, ch.color);
      const a = p.aimA;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(p.x + Math.cos(a) * (p.r + 9), p.y + Math.sin(a) * (p.r + 9));
      ctx.lineTo(p.x + Math.cos(a + 2.5) * (p.r - 2), p.y + Math.sin(a + 2.5) * (p.r - 2));
      ctx.lineTo(p.x + Math.cos(a - 2.5) * (p.r - 2), p.y + Math.sin(a - 2.5) * (p.r - 2));
      ctx.fill();
    }
    // orbitals
    for (const o of g.orbitalPositions()) {
      ctx.save();
      ctx.translate(o.x, o.y);
      ctx.rotate(o.a * 2);
      ctx.fillStyle = g.synergy('orbital', 'frost') ? '#80deea' : '#e0e0e0';
      ctx.fillRect(-9, -3, 18, 6);
      ctx.fillRect(-3, -9, 6, 18);
      ctx.restore();
    }
    // player bullets
    for (const b of g.bullets) {
      ctx.globalAlpha = 0.35;
      circle(ctx, b.x, b.y, b.r * 1.9, b.crit ? '#ff9800' : ch.color);
      ctx.globalAlpha = 1;
      circle(ctx, b.x, b.y, b.r, b.crit ? '#ffcc80' : '#fffde7');
    }
    // enemy bullets: bright and readable
    for (const b of g.ebullets) {
      circle(ctx, b.x, b.y, b.r + 2, '#ff1744');
      circle(ctx, b.x, b.y, b.r * 0.55, '#ffffff');
    }
  }

  drawEnemy(ctx, e, g) {
    const t = this.time;
    ctx.globalAlpha = e.alpha === undefined ? 1 : Math.max(0.05, e.alpha);
    let col = e.flash > 0 ? '#ffffff' : e.color;
    if (e.slowT > 0 && e.flash <= 0) col = shade(col, 0.35);
    const r = e.r;
    if (e.elite) {
      ctx.strokeStyle = '#ffd54f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(e.x, e.y, r + 5 + Math.sin(t * 6) * 1.5, 0, TAU);
      ctx.stroke();
    }
    ctx.fillStyle = col;
    switch (e.type) {
      case 'grunt':
      case 'mini':
        circle(ctx, e.x, e.y, r, col);
        circle(ctx, e.x - r * 0.3, e.y - r * 0.2, r * 0.18, '#1a1a1a');
        circle(ctx, e.x + r * 0.3, e.y - r * 0.2, r * 0.18, '#1a1a1a');
        break;
      case 'bat':
        ctx.beginPath();
        ctx.moveTo(e.x, e.y - r);
        ctx.lineTo(e.x + r * 1.4, e.y - r * 0.2 + Math.sin(t * 20 + e.id) * 4);
        ctx.lineTo(e.x, e.y + r * 0.7);
        ctx.lineTo(e.x - r * 1.4, e.y - r * 0.2 + Math.sin(t * 20 + e.id) * 4);
        ctx.closePath();
        ctx.fill();
        break;
      case 'shooter':
        fillRound(ctx, e.x - r, e.y - r, r * 2, r * 2, 4, col);
        circle(ctx, e.x, e.y, r * 0.4, '#1a1a1a');
        break;
      case 'dasher': {
        const a = e.mode === 'walk' ? Math.atan2(g.p.y - e.y, g.p.x - e.x) : e.ang;
        if (e.mode === 'aim') {
          ctx.strokeStyle = 'rgba(255,82,82,0.6)';
          ctx.lineWidth = 3;
          ctx.setLineDash([8, 6]);
          ctx.beginPath();
          ctx.moveTo(e.x, e.y);
          ctx.lineTo(e.x + Math.cos(a) * 260, e.y + Math.sin(a) * 260);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.beginPath();
        ctx.moveTo(e.x + Math.cos(a) * r * 1.3, e.y + Math.sin(a) * r * 1.3);
        ctx.lineTo(e.x + Math.cos(a + 2.4) * r, e.y + Math.sin(a + 2.4) * r);
        ctx.lineTo(e.x + Math.cos(a - 2.4) * r, e.y + Math.sin(a - 2.4) * r);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'splitter':
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * TAU + t * 0.5;
          ctx.lineTo(e.x + Math.cos(a) * r, e.y + Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        circle(ctx, e.x, e.y, r * 0.35, shade(e.color, -0.4));
        break;
      case 'turret':
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * TAU + Math.PI / 8;
          ctx.lineTo(e.x + Math.cos(a) * r, e.y + Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        circle(ctx, e.x, e.y, r * 0.45, e.t < 0.4 ? '#ff5252' : '#37474f');
        break;
      case 'boss':
        this.drawBoss(ctx, e, g, col);
        break;
      default:
        circle(ctx, e.x, e.y, r, col);
    }
    if (e.burnT > 0) {
      ctx.globalAlpha = 0.7;
      circle(ctx, e.x + Math.sin(t * 13 + e.id) * r * 0.5, e.y - r * 0.6, 3, '#ff9800');
    }
    ctx.globalAlpha = 1;
    if (!e.boss && e.hp < e.maxhp && (e.elite || e.maxhp > 40)) bar(ctx, e.x - r, e.y - r - 9, r * 2, 4, e.hp / e.maxhp, '#ff5252');
  }

  drawBoss(ctx, e, g, col) {
    const t = this.time, r = e.r;
    if (e.mode === 'slamTele') {
      ctx.strokeStyle = '#ff5252';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(e.x, e.y, r + 60 * (1 - e.mt / 0.6), 0, TAU);
      ctx.stroke();
    }
    if (e.mode === 'chargeTele') {
      ctx.strokeStyle = 'rgba(255,82,82,0.7)';
      ctx.lineWidth = r;
      ctx.globalAlpha = 0.25;
      ctx.beginPath();
      ctx.moveTo(e.x, e.y);
      ctx.lineTo(e.x + Math.cos(e.ang) * 380, e.y + Math.sin(e.ang) * 380);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (e.bossIdx === 0) {
      circle(ctx, e.x, e.y, r, shade(col, -0.3));
      circle(ctx, e.x, e.y - 4, r * 0.88, col);
      ctx.fillStyle = '#2b1300';
      ctx.fillRect(e.x - r * 0.5, e.y - r * 0.3, r * 0.35, r * 0.18);
      ctx.fillRect(e.x + r * 0.15, e.y - r * 0.3, r * 0.35, r * 0.18);
      ctx.fillRect(e.x - r * 0.45, e.y + r * 0.25, r * 0.9, r * 0.14);
    } else if (e.bossIdx === 1) {
      ctx.fillStyle = col;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU + Math.PI / 6;
        ctx.lineTo(e.x + Math.cos(a) * r, e.y + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU + t;
        circle(ctx, e.x + Math.cos(a) * r * 0.62, e.y + Math.sin(a) * r * 0.62, r * 0.14, '#ffd54f');
      }
      circle(ctx, e.x, e.y, r * 0.3, '#311b92');
    } else {
      circle(ctx, e.x, e.y, r + 6 + Math.sin(t * 4) * 3, shade(col, -0.5));
      circle(ctx, e.x, e.y, r, '#fafafa');
      const a = Math.atan2(g.p.y - e.y, g.p.x - e.x);
      circle(ctx, e.x + Math.cos(a) * r * 0.35, e.y + Math.sin(a) * r * 0.35, r * 0.5, col);
      circle(ctx, e.x + Math.cos(a) * r * 0.45, e.y + Math.sin(a) * r * 0.45, r * 0.22, '#000');
    }
  }

  drawHud(ctx, g, w) {
    const pad = 12;
    // hearts
    for (let i = 0; i < g.st.maxHp; i++) {
      const x = pad + 10 + i * 24, y = pad + 12;
      this.heart(ctx, x, y, 9, i < g.hp ? '#ff5252' : '#3a3f47');
    }
    text(ctx, `● ${g.coins}`, pad + 14 + g.st.maxHp * 24, pad + 12, { size: 16, color: '#ffd54f', align: 'left' });
    const rt = g.roomType ? ROOM_TYPES[g.roomType] : null;
    text(ctx, `Act ${g.act}/${ACTS} · Room ${g.room}/${ROOMS_PER_ACT}${rt ? ' · ' + rt.name : ''}`, w - pad, pad + 12, { size: 14, color: '#c9d1d9', align: 'right' });
    text(ctx, `Kills ${g.kills}`, w - pad - 250, pad + 12, { size: 13, color: '#8b949e', align: 'right' });
    if (g.boss) {
      const bw = Math.min(460, w * 0.5);
      text(ctx, g.boss.name, w / 2, pad + 6, { size: 14, color: '#ff8a80' });
      bar(ctx, w / 2 - bw / 2, pad + 16, bw, 10, g.boss.hp / g.boss.maxhp, '#ff5252');
    }
  }

  heart(ctx, x, y, s, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y + s * 0.9);
    ctx.bezierCurveTo(x - s * 1.4, y - s * 0.1, x - s * 0.6, y - s * 1.2, x, y - s * 0.35);
    ctx.bezierCurveTo(x + s * 0.6, y - s * 1.2, x + s * 1.4, y - s * 0.1, x, y + s * 0.9);
    ctx.fill();
  }

  // ---------------------------------------------------------------- input
  toArena(p) {
    return { x: (p.x - this.ox) / this.scale, y: (p.y - this.oy) / this.scale };
  }

  pointerDown(p) {
    if (!this.g || this.panel) return;
    if (p.type === 'mouse') {
      if (p.button === 2) this.dashQueued = true;
      else this.mouseAim = this.toArena(p);
      return;
    }
    if (this.joy.down(p)) return;
    this.dashQueued = true;
  }

  pointerMove(p) {
    if (p.type === 'mouse') {
      if (this.mouseAim) this.mouseAim = this.toArena(p);
      return;
    }
    this.joy.move(p);
  }

  pointerUp(p) {
    if (p.type === 'mouse') {
      this.mouseAim = null;
      return;
    }
    this.joy.up(p);
  }

  keyDown(e) {
    if (keyDir(e.key)) {
      this.keys.add(e.key);
      return true;
    }
    if (e.key === ' ' || e.key === 'Shift') {
      this.dashQueued = true;
      return true;
    }
    if (e.key === 'e' || e.key === 'q' || e.key === 'f') {
      this.specialQueued = true;
      return true;
    }
    return false;
  }

  keyUp(e) {
    this.keys.delete(e.key);
    // also clear the other case so a Shift change can't leave a key stuck
    this.keys.delete(e.key.toLowerCase());
    this.keys.delete(e.key.toUpperCase());
  }

  onHide() {
    this.keys.clear();
    this.joy.id = null;
    this.joy.x = this.joy.y = 0;
  }

  // ---------------------------------------------------------------- overlay buttons
  buildButtons() {
    const mk = (label, cls, fn) => {
      const b = el('button', { class: `rift-btn ${cls}` }, label);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.host.audio.unlock();
        fn();
      });
      return b;
    };
    this.btnDash = mk('DASH', 'dash', () => { this.dashQueued = true; });
    this.btnNova = mk('NOVA', 'nova', () => { this.specialQueued = true; });
    this.btnWrap = el('div', { class: 'rift-btns' }, this.btnNova, this.btnDash);
    this.host.overlay.append(this.btnWrap);
    this.setButtons(false);
  }

  setButtons(on) {
    if (this.btnWrap) this.btnWrap.style.display = on ? '' : 'none';
  }

  updateButtons() {
    const g = this.g;
    const p = g.p;
    const dashTxt = `DASH ${'●'.repeat(p.dashCharges)}${'○'.repeat(Math.max(0, g.st.dashCharges - p.dashCharges))}`;
    if (this.btnDash.textContent !== dashTxt) this.btnDash.textContent = dashTxt;
    const cd = Math.max(0, p.specialT);
    const novaTxt = cd > 0 ? `NOVA ${Math.ceil(cd)}s` : 'NOVA ✦';
    if (this.btnNova.textContent !== novaTxt) this.btnNova.textContent = novaTxt;
    this.btnNova.classList.toggle('ready', cd <= 0);
  }
}
