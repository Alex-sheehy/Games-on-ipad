// Tiny Factory: view, building tools, pinch/pan camera and panels over logic.js.
import {
  Factory, GW, GH, TICK, BELT_SPEED, DIRS, ITEMS, BUILDINGS, RECIPES, SMELT, MILESTONES, ORES,
} from './logic.js';
import { Fx, fillRound, circle, text, bar, shade, clamp } from '../../core/draw.js';
import { Camera } from '../../core/canvas.js';
import { el, tapButton, panel } from '../../core/ui.js';

const SAVE_KEY = 'factory.save';
const TS = 48;
const ORE_COLORS = { iron: '#7d8fa3', copper: '#c97a3f', coal: '#4b4f55', stone: '#a89878' };
const ARROWS = ['→', '↓', '←', '↑'];
const TOOLS = [
  { id: 'select', label: 'Look', icon: '👆' },
  { id: 'belt' }, { id: 'miner' }, { id: 'smelter' }, { id: 'assembler' }, { id: 'splitter' },
  { id: 'remove', label: 'Remove', icon: '🧹' },
];

export default {
  create(host) {
    return new FactoryView(host);
  },
};

export function drawItem(ctx, item, x, y, s) {
  const it = ITEMS[item];
  if (!it) return;
  const c = it.color;
  switch (it.shape) {
    case 'rock':
      circle(ctx, x, y, s * 0.5, item === 'coal' ? '#70757c' : shade(c, -0.3));
      circle(ctx, x - s * 0.08, y - s * 0.08, s * 0.38, c);
      break;
    case 'plate':
      fillRound(ctx, x - s * 0.5, y - s * 0.35, s, s * 0.7, s * 0.12, shade(c, -0.25));
      fillRound(ctx, x - s * 0.45, y - s * 0.38, s * 0.9, s * 0.6, s * 0.1, c);
      break;
    case 'wire':
      ctx.strokeStyle = c;
      ctx.lineWidth = Math.max(1.5, s * 0.14);
      ctx.beginPath();
      ctx.arc(x, y, s * 0.36, 0, Math.PI * 2);
      ctx.moveTo(x + s * 0.18, y);
      ctx.arc(x, y, s * 0.18, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 'gear': {
      ctx.fillStyle = c;
      ctx.beginPath();
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2;
        const r = k % 2 ? s * 0.5 : s * 0.36;
        ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      circle(ctx, x, y, s * 0.14, '#263238');
      break;
    }
    case 'chip':
      fillRound(ctx, x - s * 0.45, y - s * 0.45, s * 0.9, s * 0.9, s * 0.1, c);
      ctx.fillStyle = '#1b5e20';
      ctx.fillRect(x - s * 0.22, y - s * 0.22, s * 0.44, s * 0.44);
      ctx.fillStyle = '#ffd54f';
      for (let k = -1; k <= 1; k++) {
        ctx.fillRect(x + k * s * 0.22 - 1, y - s * 0.5, 2, s * 0.12);
        ctx.fillRect(x + k * s * 0.22 - 1, y + s * 0.38, 2, s * 0.12);
      }
      break;
    case 'engine':
      fillRound(ctx, x - s * 0.55, y - s * 0.4, s * 1.1, s * 0.8, s * 0.15, c);
      ctx.fillStyle = '#006064';
      for (let k = -1; k <= 1; k++) ctx.fillRect(x + k * s * 0.28 - s * 0.06, y - s * 0.32, s * 0.12, s * 0.64);
      break;
    default:
      circle(ctx, x, y, s * 0.4, c);
  }
}

class FactoryView {
  constructor(host) {
    this.host = host;
    this.noAutoPause = true;
    this.f = null;
    this.cam = new Camera();
    this.fx = new Fx(300);
    this.tool = 'select';
    this.dir = 0;
    this.speed = 1;
    this.acc = 0;
    this.time = 0;
    this.saveT = 0;
    this.pointers = new Map();
    this.drag = null;
    this.pinch = null;
    this.ghost = null;
    this.panel = null;
    this.hubPulse = 0;
    this.buildControls();
  }

  // ---------------------------------------------------------------- lifecycle
  start() {
    const saved = this.host.store.get(SAVE_KEY, null);
    if (saved) {
      try {
        this.f = Factory.load(saved);
        this.host.toast('Welcome back to your factory');
      } catch (err) {
        console.error(err);
        this.f = null;
      }
    }
    if (!this.f) {
      this.f = Factory.create();
      this.showHelp();
    }
    this.fit();
    this.refreshControls();
  }

  newFactory() {
    this.host.store.remove(SAVE_KEY);
    this.f = Factory.create();
    this.tool = 'select';
    this.fit();
    this.refreshControls();
    this.showHelp();
  }

  save() {
    if (!this.f) return;
    this.host.store.set(SAVE_KEY, this.f.serialize());
    this.host.store.record(this.host.id, this.f.score());
  }

  destroy() {
    this.save();
    this.closePanel();
  }

  onHide() {
    this.save();
  }

  resize() {
    if (this.f && !this.fitted) this.fit();
  }

  fit() {
    const { w, h } = this.host;
    if (w < 10) return;
    this.fitted = true;
    this.cam.zoom = clamp(Math.min(w / (GW * TS + 20), (h - 60) / (GH * TS + 20)), 0.35, 3);
    this.cam.snap((GW * TS) / 2, (GH * TS) / 2 - 24 / this.cam.zoom);
  }

  openPanel(opts) {
    this.closePanel();
    this.panel = panel(this.host.overlay, { ...opts, onClose: () => { this.panel = null; } });
    return this.panel;
  }

  closePanel() {
    if (this.panel) this.panel.close();
    this.panel = null;
  }

  // ---------------------------------------------------------------- panels
  showHelp() {
    const body = el('div', { style: { lineHeight: '1.5', fontSize: '15px' } },
      el('p', {}, 'Build a production line and deliver goods to the ', el('b', {}, 'Hub'), ' (the gold square).'),
      el('ul', { style: { paddingLeft: '20px', margin: '6px 0' } },
        el('li', {}, '⛏️ Miners go on ore patches and push ore out of their arrow side.'),
        el('li', {}, '➡️ Drag with the Belt tool to lay conveyor lines.'),
        el('li', {}, '🔥 Smelters turn ore into plates and burn coal as fuel.'),
        el('li', {}, '⚙️ Assemblers craft parts; tap one with 👆 Look to pick its recipe.'),
        el('li', {}, '↻ sets the facing of the next building. Pinch or two-finger drag to move the view.')),
      el('p', {}, 'Every delivery earns money. Complete goals to unlock new machines.'));
    this.openPanel({ title: '🏭 Tiny Factory', body, buttons: [{ label: "Let's build", cls: 'good' }] });
  }

  showGoals() {
    const f = this.f;
    const unlockName = (u) => (BUILDINGS[u] ? BUILDINGS[u].name : RECIPES[u] ? `${RECIPES[u].name} recipe` : u === 'brick' ? 'Brick smelting' : u);
    const body = el('div', { class: 'choices' },
      ...MILESTONES.map((m, i) => {
        const done = i < f.milestone, cur = i === f.milestone;
        const have = Math.min(m.n, f.delivered[m.item] || 0);
        return el('div', { class: `choice ${cur ? 'rare' : ''}`, style: { opacity: i > f.milestone ? '0.55' : '1', cursor: 'default' } },
          el('b', {}, `${done ? '✅' : cur ? '🎯' : '🔒'} Deliver ${m.n} ${ITEMS[m.item].name}${cur ? ` (${have}/${m.n})` : ''}`),
          cur || done ? m.hint : '',
          m.unlock.length ? el('div', { style: { fontSize: '13px', color: '#ebcb8b' } }, `Unlocks: ${m.unlock.map(unlockName).join(', ')}`) : null);
      }),
      el('div', { style: { color: '#8b949e', fontSize: '13px', textAlign: 'center' } }, `Score ${f.score()} · Best ${this.host.best()}`));
    this.openPanel({
      title: 'Goals',
      body,
      buttons: [
        { label: 'Help', onClick: () => this.showHelp() },
        { label: 'Start over', cls: 'bad', onClick: () => this.confirmReset() },
      ],
    });
  }

  confirmReset() {
    this.openPanel({
      title: 'Start a new factory?',
      body: el('p', { style: { textAlign: 'center' } }, 'Your current factory will be deleted.'),
      buttons: [{ label: 'Cancel' }, { label: 'Delete and restart', cls: 'bad', onClick: () => this.newFactory() }],
    });
  }

  inspect(x, y) {
    const f = this.f, b = f.at(x, y);
    if (!b) {
      const ore = f.oreAt(x, y);
      if (ore) this.host.toast(`${ITEMS[ORES[ore]].name} deposit: place a Miner here`);
      return;
    }
    if (b.type === 'hub') {
      const lines = Object.entries(f.delivered).sort((a, c) => ITEMS[c[0]].value - ITEMS[a[0]].value)
        .map(([k, n]) => el('div', {}, `${ITEMS[k].name}: ${n} delivered · ${f.rate(k)}/min · $${ITEMS[k].value} each`));
      this.openPanel({ title: 'Hub', body: el('div', {}, ...(lines.length ? lines : ['Nothing delivered yet.'])) });
      return;
    }
    const body = el('div');
    const render = () => {
      const kids = [];
      const inv = (obj) => Object.entries(obj).filter(([, n]) => n > 0).map(([k, n]) => `${ITEMS[k].name} ×${n}`).join(', ') || 'empty';
      kids.push(el('div', { style: { color: '#8b949e', marginBottom: '8px' } }, `Facing ${ARROWS[b.dir]}  ·  refund $${BUILDINGS[b.type].cost} on removal`));
      if (b.type === 'miner') kids.push(el('div', {}, `Mining ${ITEMS[ORES[f.oreAt(x, y)]].name}: one every 1.6 s.`), b.out ? el('div', { style: { color: '#ff9e64' } }, 'Blocked: nothing accepts its output.') : null);
      if (b.type === 'smelter') {
        kids.push(el('div', {}, `Input: ${inv(b.inv)}`), el('div', {}, `Coal: ${b.coal} (+${b.fuel} burning)`), el('div', {}, `Output: ${b.out.length ? inv(countOf(b.out)) : 'empty'}`));
        kids.push(el('div', { style: { color: '#8b949e', fontSize: '13px', marginTop: '6px' } },
          Object.entries(SMELT).filter(([, s]) => !s.unlock || f.unlocked.has(s.unlock)).map(([k, s]) => `${ITEMS[k].name} → ${ITEMS[s.out].name}`).join(' · '), ' · 1 coal per 4 smelts'));
        if (!b.coal && !b.fuel) kids.push(el('div', { style: { color: '#ff9e64' } }, 'Needs coal!'));
      }
      if (b.type === 'assembler') {
        const r = RECIPES[b.recipe];
        kids.push(el('div', {}, `Recipe: ${Object.entries(r.in).map(([k, n]) => `${n} ${ITEMS[k].name}`).join(' + ')} → ${r.n} ${ITEMS[r.out].name} (${r.t}s)`));
        kids.push(el('div', {}, `Has: ${inv(b.inv)} · Output: ${b.out.length}`));
        kids.push(el('div', { class: 'choices', style: { marginTop: '8px' } },
          ...Object.entries(RECIPES).map(([id, rr]) => el('button', {
            class: `choice ${b.recipe === id ? 'rare' : ''}`,
            disabled: !f.unlocked.has(id),
            onclick: () => {
              f.setRecipe(x, y, id);
              render();
            },
          }, el('b', {}, `${f.unlocked.has(id) ? '' : '🔒 '}${rr.name}${b.recipe === id ? ' ✓' : ''}`),
          `${Object.entries(rr.in).map(([k, n]) => `${n} ${ITEMS[k].name}`).join(' + ')}`))));
      }
      if (b.type === 'belt' || b.type === 'splitter') kids.push(el('div', {}, b.item ? `Carrying ${ITEMS[b.item].name}` : 'Empty'), b.type === 'splitter' ? el('div', { style: { color: '#8b949e' } }, 'Takes items from behind and deals them left, forward and right in turn.') : null);
      body.replaceChildren(...kids.filter(Boolean));
    };
    render();
    this.openPanel({
      title: BUILDINGS[b.type].name,
      body,
      buttons: [
        { label: '↻ Rotate', keep: true, onClick: () => { f.rotate(x, y); render(); } },
        { label: 'Remove', cls: 'bad', onClick: () => f.remove(x, y) },
      ],
    });
  }

  // ---------------------------------------------------------------- controls
  buildControls() {
    const c = this.host.controls;
    this.toolBtns = {};
    for (const t of TOOLS) {
      const b = BUILDINGS[t.id];
      const btn = tapButton('', () => this.setTool(t.id));
      btn.dataset.label = t.label || b.name;
      btn.dataset.icon = t.icon || b.icon;
      this.toolBtns[t.id] = btn;
    }
    this.btnRotate = tapButton('↻ →', () => this.rotateDir(), 'warn');
    this.btnSpeed = tapButton('▶ 1×', () => this.cycleSpeed());
    this.btnGoals = tapButton('🎯 Goals', () => this.showGoals(), 'blue');
    c.append(
      el('div', { class: 'group', style: { flexWrap: 'wrap', justifyContent: 'center' } }, ...TOOLS.map((t) => this.toolBtns[t.id])),
      el('div', { class: 'group' }, this.btnRotate, this.btnSpeed, this.btnGoals),
    );
  }

  refreshControls() {
    const f = this.f;
    for (const t of TOOLS) {
      const btn = this.toolBtns[t.id];
      const b = BUILDINGS[t.id];
      const locked = b && !f.unlocked.has(t.id);
      btn.replaceChildren(`${locked ? '🔒' : btn.dataset.icon} ${btn.dataset.label}`, b ? el('small', {}, `$${b.cost}`) : el('small', {}, t.id === 'select' ? 'inspect' : 'refund'));
      btn.disabled = !!locked;
      btn.classList.toggle('sel', this.tool === t.id);
    }
    this.btnRotate.textContent = `↻ ${ARROWS[this.dir]}`;
    this.btnSpeed.textContent = this.speed === 0 ? '⏸ Paused' : this.speed === 1 ? '▶ 1×' : '⏩ 3×';
  }

  setTool(id) {
    this.tool = id;
    this.refreshControls();
    this.host.audio.play('click');
  }

  rotateDir() {
    this.dir = (this.dir + 1) % 4;
    this.refreshControls();
  }

  cycleSpeed() {
    this.speed = this.speed === 1 ? 3 : this.speed === 3 ? 0 : 1;
    this.refreshControls();
  }

  // ---------------------------------------------------------------- update
  update(dt) {
    this.time += dt;
    this.fx.update(dt);
    if (this.hubPulse > 0) this.hubPulse -= dt;
    const f = this.f;
    if (!f) return;
    this.acc += dt * this.speed;
    let n = 0;
    while (this.acc >= TICK && n < 40) {
      f.step();
      this.acc -= TICK;
      n++;
    }
    if (n === 40) this.acc = 0;
    if (n) this.handleEvents();
    this.saveT += dt;
    if (this.saveT > 10) {
      this.saveT = 0;
      this.save();
    }
  }

  handleEvents() {
    const f = this.f, A = this.host.audio;
    let moneyChanged = false;
    for (const e of f.drainEvents()) {
      if (e.t === 'milestone') {
        const m = MILESTONES[e.index - 1];
        const names = m.unlock.map((u) => (BUILDINGS[u] ? BUILDINGS[u].name : RECIPES[u] ? RECIPES[u].name + ' recipe' : 'Brick smelting'));
        this.host.toast(e.done ? '🏆 Factory complete! Keep building in sandbox mode.' : `🎯 Goal complete!${names.length ? ' Unlocked: ' + names.join(', ') : ''}`, 3000);
        A.play(e.done ? 'win' : 'level');
        const hx = (f.hub.x + 1.5) * TS, hy = (f.hub.y + 1.5) * TS;
        this.fx.burst(hx, hy, { n: 60, color: '#ffd54f', speed: 260, life: 1 });
        this.save();
        moneyChanged = true;
      } else if (e.t === 'build') {
        A.play('build');
        this.fx.burst((e.x + 0.5) * TS, (e.y + 0.5) * TS, { n: 8, color: '#c9d1d9', speed: 80, life: 0.3 });
        moneyChanged = true;
      } else if (e.t === 'remove') {
        A.play('click');
        moneyChanged = true;
      }
    }
    if (moneyChanged) this.refreshControls();
  }

  // ---------------------------------------------------------------- render
  render(ctx) {
    const { w, h } = this.host;
    ctx.fillStyle = '#0a0d10';
    ctx.fillRect(0, 0, w, h);
    const f = this.f;
    if (!f) return;
    const frac = this.speed ? Math.min(1, this.acc / TICK) : 0;
    ctx.save();
    this.cam.apply(ctx, w, h);

    // ground and ore
    for (let y = 0; y < GH; y++) {
      for (let x = 0; x < GW; x++) {
        ctx.fillStyle = (x + y) % 2 ? '#1a2128' : '#1c242b';
        ctx.fillRect(x * TS, y * TS, TS, TS);
        const ore = f.oreAt(x, y);
        if (ore) {
          const col = ORE_COLORS[ore];
          const hsh = (x * 7919 + y * 104729) >>> 0;
          for (let k = 0; k < 4; k++) {
            const ox = ((hsh >> (k * 3)) % 30) + 9, oy = ((hsh >> (k * 3 + 5)) % 30) + 9;
            circle(ctx, x * TS + ox, y * TS + oy, 5 + (k % 2) * 2, k % 2 ? col : shade(col, 0.2));
          }
        }
      }
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.04)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= GW; x++) {
      ctx.moveTo(x * TS, 0);
      ctx.lineTo(x * TS, GH * TS);
    }
    for (let y = 0; y <= GH; y++) {
      ctx.moveTo(0, y * TS);
      ctx.lineTo(GW * TS, y * TS);
    }
    ctx.stroke();
    ctx.strokeStyle = '#3d444d';
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, GW * TS, GH * TS);

    // buildings first, then items on top so they read clearly
    const all = f.buildings();
    for (const b of all) this.drawBuilding(ctx, b);
    this.drawHub(ctx, f);
    for (const b of all) {
      if ((b.type === 'belt' || b.type === 'splitter') && b.item) {
        const moving = b.p < 1;
        const p = Math.min(1, b.p + (moving ? BELT_SPEED * frac : 0));
        const [dx, dy] = DIRS[b.dir];
        drawItem(ctx, b.item, (b.x + 0.5 + dx * (p - 0.5)) * TS, (b.y + 0.5 + dy * (p - 0.5)) * TS, TS * 0.42);
      }
    }

    // ghost for the building tool under the finger
    if (this.ghost && BUILDINGS[this.tool]) {
      const { x, y } = this.ghost;
      const err = this.f.placeError(this.tool, x, y);
      ctx.globalAlpha = 0.55;
      this.drawBuilding(ctx, { type: this.tool, x, y, dir: this.dir, inv: {}, out: [], recipe: 'gear' });
      ctx.globalAlpha = 1;
      ctx.strokeStyle = err ? '#ff5252' : '#81c784';
      ctx.lineWidth = 3;
      ctx.strokeRect(x * TS + 2, y * TS + 2, TS - 4, TS - 4);
    }
    if (this.ghost && this.tool === 'remove') {
      ctx.strokeStyle = '#ff5252';
      ctx.lineWidth = 3;
      ctx.strokeRect(this.ghost.x * TS + 2, this.ghost.y * TS + 2, TS - 4, TS - 4);
    }
    this.fx.draw(ctx);
    ctx.restore();
    this.drawHud(ctx, f, w);
  }

  arrow(ctx, b, color = 'rgba(255,255,255,0.75)') {
    const [dx, dy] = DIRS[b.dir];
    const cx = (b.x + 0.5 + dx * 0.4) * TS, cy = (b.y + 0.5 + dy * 0.4) * TS;
    const a = Math.atan2(dy, dx);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 7, cy + Math.sin(a) * 7);
    ctx.lineTo(cx + Math.cos(a + 2.3) * 7, cy + Math.sin(a + 2.3) * 7);
    ctx.lineTo(cx + Math.cos(a - 2.3) * 7, cy + Math.sin(a - 2.3) * 7);
    ctx.fill();
  }

  drawBuilding(ctx, b) {
    const x = b.x * TS, y = b.y * TS, t = this.time;
    switch (b.type) {
      case 'belt':
      case 'splitter': {
        fillRound(ctx, x + 3, y + 3, TS - 6, TS - 6, 6, b.type === 'splitter' ? '#3b2d52' : '#2b3138');
        const [dx, dy] = DIRS[b.dir];
        const off = this.speed ? ((t * BELT_SPEED * 10 * this.speed) % 1) : 0;
        ctx.strokeStyle = b.type === 'splitter' ? '#7e57c2' : '#4a525c';
        ctx.lineWidth = 3;
        for (let k = 0; k < 2; k++) {
          const s = ((k * 0.5 + off) % 1) - 0.5;
          const cx = x + TS / 2 + dx * s * TS * 0.8, cy = y + TS / 2 + dy * s * TS * 0.8;
          const a = Math.atan2(dy, dx);
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a + 2.4) * 9, cy + Math.sin(a + 2.4) * 9);
          ctx.lineTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a - 2.4) * 9, cy + Math.sin(a - 2.4) * 9);
          ctx.stroke();
        }
        if (b.type === 'splitter') {
          for (const d of [(b.dir + 3) % 4, b.dir, (b.dir + 1) % 4]) this.arrow(ctx, { ...b, dir: d }, '#b39ddb');
        }
        break;
      }
      case 'miner': {
        const ore = this.f.oreAt(b.x, b.y);
        fillRound(ctx, x + 3, y + 3, TS - 6, TS - 6, 8, '#37474f');
        circle(ctx, x + TS / 2, y + TS / 2, TS * 0.26, ore ? ORE_COLORS[ore] : '#555');
        ctx.save();
        ctx.translate(x + TS / 2, y + TS / 2);
        ctx.rotate(b.out ? 0 : t * 4);
        ctx.strokeStyle = '#eceff1';
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let k = 0; k < 3; k++) {
          const a = (k / 3) * Math.PI * 2;
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * TS * 0.2, Math.sin(a) * TS * 0.2);
        }
        ctx.stroke();
        ctx.restore();
        this.arrow(ctx, b, b.out ? '#ff9e64' : 'rgba(255,255,255,0.8)');
        break;
      }
      case 'smelter': {
        fillRound(ctx, x + 3, y + 3, TS - 6, TS - 6, 8, '#5d3a2e');
        const glow = b.cur ? 0.6 + 0.4 * Math.sin(t * 10 + b.x) : 0.15;
        fillRound(ctx, x + TS * 0.28, y + TS * 0.3, TS * 0.44, TS * 0.36, 4, `rgba(255,${120 + glow * 80 | 0},40,${glow})`);
        if (!b.coal && !b.fuel && Object.values(b.inv || {}).some((n) => n > 0)) text(ctx, '!', x + TS * 0.82, y + TS * 0.2, { size: 16, color: '#ff5252' });
        this.arrow(ctx, b);
        break;
      }
      case 'assembler': {
        fillRound(ctx, x + 3, y + 3, TS - 6, TS - 6, 8, '#24405e');
        ctx.save();
        ctx.translate(x + TS / 2, y + TS / 2);
        ctx.rotate(b.cur ? t * 3 : 0);
        drawItem(ctx, 'gear', 0, 0, TS * 0.55);
        ctx.restore();
        drawItem(ctx, RECIPES[b.recipe].out, x + TS * 0.24, y + TS * 0.24, TS * 0.26);
        this.arrow(ctx, b);
        break;
      }
      default:
        break;
    }
  }

  drawHub(ctx, f) {
    const h = f.hub, x = h.x * TS, y = h.y * TS, s = 3 * TS;
    const pulse = Math.max(0, this.hubPulse);
    fillRound(ctx, x + 4, y + 4, s - 8, s - 8, 14, '#5c4813');
    ctx.strokeStyle = '#ffd54f';
    ctx.lineWidth = 3 + pulse * 6;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x + 4, y + 4, s - 8, s - 8, 14) : ctx.rect(x + 4, y + 4, s - 8, s - 8);
    ctx.stroke();
    text(ctx, 'HUB', x + s / 2, y + s / 2 - 10, { size: 26, color: '#ffd54f', weight: '900' });
    text(ctx, `$${f.money}`, x + s / 2, y + s / 2 + 18, { size: 15, color: '#fff3c4' });
  }

  drawHud(ctx, f, w) {
    const g = f.goal();
    const bw = Math.min(360, w - 24);
    fillRound(ctx, 8, 8, bw + 8, g ? 58 : 34, 10, 'rgba(13,17,23,0.85)');
    text(ctx, `$${f.money}`, 16, 24, { size: 18, color: '#ffd54f', align: 'left', weight: '900' });
    text(ctx, `Goal ${Math.min(f.milestone + 1, MILESTONES.length)}/${MILESTONES.length}`, 16 + bw - 4, 24, { size: 13, color: '#8b949e', align: 'right' });
    if (g) {
      const have = Math.min(g.n, f.delivered[g.item] || 0);
      text(ctx, `Deliver ${g.n} ${ITEMS[g.item].name}  ·  ${f.rate(g.item)}/min`, 16, 42, { size: 13, color: '#e6edf3', align: 'left', weight: '600' });
      bar(ctx, 16, 52, bw - 8, 7, have / g.n, '#66bb6a');
    } else {
      text(ctx, '🏆 Sandbox: all goals complete', 16 + bw / 2, 24, { size: 13, color: '#81c784' });
    }
    if (this.speed === 0) text(ctx, '⏸ PAUSED', w / 2, 90, { size: 22, color: '#ebcb8b', weight: '900' });
  }

  // ---------------------------------------------------------------- input
  tileAt(p) {
    const wp = this.cam.toWorld(p.x, p.y, this.host.w, this.host.h);
    return { x: Math.floor(wp.x / TS), y: Math.floor(wp.y / TS) };
  }

  pointerDown(p) {
    if (this.panel) return;
    this.pointers.set(p.id, p);
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: this.cam.zoom, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
      this.pinch.world = this.cam.toWorld(this.pinch.mx, this.pinch.my, this.host.w, this.host.h);
      this.drag = null;
      this.ghost = null;
      return;
    }
    if (this.pointers.size > 2) return;
    const t = this.tileAt(p);
    const panOnly = p.type === 'mouse' && p.button !== 0;
    this.drag = { x: p.x, y: p.y, lx: p.x, ly: p.y, moved: false, tile: t, last: t, laid: false, pan: panOnly };
    if (!panOnly && this.tool === 'remove') {
      this.f.remove(t.x, t.y);
      this.handleEvents();
    }
    if (!panOnly && (BUILDINGS[this.tool] && this.tool !== 'belt')) this.ghost = t;
  }

  pointerMove(p) {
    if (!this.pointers.has(p.id)) return;
    this.pointers.set(p.id, p);
    if (this.pinch && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      this.cam.zoom = clamp(this.pinch.z * (d / this.pinch.d), 0.35, 3);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      // keep the pinched world point under the fingers
      this.cam.x = this.pinch.world.x - (mx - this.host.w / 2) / this.cam.zoom;
      this.cam.y = this.pinch.world.y - (my - this.host.h / 2) / this.cam.zoom;
      this.clampCam();
      return;
    }
    const d = this.drag;
    if (!d) return;
    if (Math.hypot(p.x - d.x, p.y - d.y) > 10) d.moved = true;
    const t = this.tileAt(p);
    if (!d.pan && this.tool === 'belt' && d.moved) {
      this.layBelt(d, t);
      return;
    }
    if (!d.pan && this.tool === 'remove') {
      if (t.x !== d.last.x || t.y !== d.last.y) {
        this.f.remove(t.x, t.y);
        this.handleEvents();
        d.last = t;
      }
      this.ghost = t;
      return;
    }
    if (d.moved && (d.pan || this.tool === 'select' || BUILDINGS[this.tool])) {
      this.ghost = null;
      this.cam.x -= (p.x - d.lx) / this.cam.zoom;
      this.cam.y -= (p.y - d.ly) / this.cam.zoom;
      this.clampCam();
    }
    d.lx = p.x;
    d.ly = p.y;
  }

  layBelt(d, t) {
    const f = this.f;
    let cur = d.last;
    let guard = 0;
    while ((cur.x !== t.x || cur.y !== t.y) && guard++ < 50) {
      const dx = Math.sign(t.x - cur.x), dy = dx ? 0 : Math.sign(t.y - cur.y);
      const dir = DIRS.findIndex(([a, b]) => a === dx && b === dy);
      this.putBelt(cur.x, cur.y, dir);
      cur = { x: cur.x + dx, y: cur.y + dy };
      this.putBelt(cur.x, cur.y, dir);
      this.dir = dir;
    }
    d.last = t;
    d.laid = true;
    this.handleEvents();
    this.refreshControls();
  }

  putBelt(x, y, dir) {
    const f = this.f, b = f.at(x, y);
    if (!b) {
      const err = f.placeError('belt', x, y);
      if (err === 'Not enough money') this.host.toast(err);
      if (!err) f.place('belt', x, y, dir);
    } else if (b.type === 'belt') f.rotate(x, y, dir);
  }

  pointerUp(p) {
    this.pointers.delete(p.id);
    if (this.pinch) {
      if (this.pointers.size < 2) this.pinch = null;
      this.drag = null;
      return;
    }
    const d = this.drag;
    this.drag = null;
    this.ghost = null;
    if (!d || d.pan || p.cancel || this.panel) return;
    if (d.moved) return;
    const t = d.tile, f = this.f;
    if (this.tool === 'select') {
      this.inspect(t.x, t.y);
      return;
    }
    if (this.tool === 'remove') return;
    const existing = f.at(t.x, t.y);
    if (existing && existing.type === this.tool) {
      f.rotate(t.x, t.y);
      this.dir = existing.dir;
      this.refreshControls();
      this.host.audio.play('click');
      return;
    }
    if (existing && existing.type !== 'hub' && this.tool !== 'belt') {
      this.inspect(t.x, t.y);
      return;
    }
    const err = f.placeError(this.tool, t.x, t.y);
    if (err) {
      if (err !== 'Out of bounds') this.host.toast(err);
      this.host.audio.play('error');
      return;
    }
    f.place(this.tool, t.x, t.y, this.dir);
    this.handleEvents();
  }

  wheel(p) {
    const before = this.cam.toWorld(p.x, p.y, this.host.w, this.host.h);
    this.cam.zoom = clamp(this.cam.zoom * Math.exp(-p.dy * 0.0015), 0.35, 3);
    const after = this.cam.toWorld(p.x, p.y, this.host.w, this.host.h);
    this.cam.x += before.x - after.x;
    this.cam.y += before.y - after.y;
    this.clampCam();
  }

  clampCam() {
    this.cam.x = clamp(this.cam.x, 0, GW * TS);
    this.cam.y = clamp(this.cam.y, 0, GH * TS);
  }

  keyDown(e) {
    if (this.panel) return false;
    const k = e.key;
    if (k === 'r' || k === 'R') {
      this.rotateDir();
      return true;
    }
    if (k === ' ') {
      this.speed = this.speed ? 0 : 1;
      this.refreshControls();
      return true;
    }
    const n = '1234567'.indexOf(k);
    if (n >= 0) {
      const t = TOOLS[n];
      if (!BUILDINGS[t.id] || this.f.unlocked.has(t.id)) this.setTool(t.id);
      return true;
    }
    if (k === 'g') {
      this.showGoals();
      return true;
    }
    if (k === '+' || k === '=') {
      this.cam.zoom = clamp(this.cam.zoom * 1.2, 0.35, 3);
      return true;
    }
    if (k === '-') {
      this.cam.zoom = clamp(this.cam.zoom / 1.2, 0.35, 3);
      return true;
    }
    const pan = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
    if (pan) {
      this.cam.x += (pan[0] * TS * 2) / this.cam.zoom;
      this.cam.y += (pan[1] * TS * 2) / this.cam.zoom;
      this.clampCam();
      return true;
    }
    return false;
  }
}

function countOf(list) {
  const o = {};
  for (const k of list) o[k] = (o[k] || 0) + 1;
  return o;
}
