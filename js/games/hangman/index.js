// Hangman with an on-screen keyboard. Score = solved-word streak.
import { Fx, text, fillRound } from '../../core/draw.js';
import { el } from '../../core/ui.js';

export const WORDS = `python keyboard terminal compile network browser kitten rocket planet garden window
bridge castle dragon forest island jungle lantern meadow mirror ocean pencil puzzle ribbon
shadow thunder valley wizard yellow zebra anchor basket candle desert engine guitar harbor
magnet orange pirate rabbit saddle tunnel velvet whistle jacket silver market summer
quartz squirrel quiver bouquet acorn falcon glacier horizon igloo jigsaw kayak lobster
mosaic nectar oyster parrot quilt raccoon sapphire tornado unicorn volcano walrus pyramid
compass blanket chimney dolphin eclipse feather goblin hammock iceberg juggler kettle
lighthouse marble noodle orchard pepper quest riddle scarecrow teapot umbrella violin
waffle xylophone yogurt zeppelin backpack cactus diamond emerald fountain gravity`.split(/\s+/).filter(Boolean);

const MAX_MISSES = 6;
const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

export default {
  create(host) {
    return new HangmanView(host);
  },
};

class HangmanView {
  constructor(host) {
    this.host = host;
    this.fx = new Fx(200);
    this.streak = 0;
    this.lost = false;
    this.keys = {};
    const kb = el('div', { class: 'keyboard' });
    for (const row of ROWS) {
      const r = el('div', { class: 'kb-row' });
      for (const ch of row) {
        const b = el('button', { class: 'btn kb-key' }, ch.toUpperCase());
        b.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          this.guess(ch);
        });
        this.keys[ch] = b;
        r.append(b);
      }
      kb.append(r);
    }
    host.controls.append(kb);
  }

  start() {
    if (this.lost) this.streak = 0;
    this.lost = false;
    this.over = false;
    let word;
    do word = WORDS[Math.floor(Math.random() * WORDS.length)];
    while (word === this.word && WORDS.length > 1);
    this.word = word;
    this.guessed = new Set();
    this.wrong = 0;
    this.time = 0;
    this.stageT = [];
    this.revealT = {};
    for (const b of Object.values(this.keys)) {
      b.disabled = false;
      b.classList.remove('good', 'bad');
    }
  }

  guess(ch) {
    if (this.over || this.guessed.has(ch) || this.host.paused) return;
    this.guessed.add(ch);
    const b = this.keys[ch];
    b.disabled = true;
    if (this.word.includes(ch)) {
      b.classList.add('good');
      this.revealT[ch] = this.time;
      this.host.audio.play('pickup');
    } else {
      b.classList.add('bad');
      this.wrong++;
      this.stageT[this.wrong] = this.time;
      this.fx.shake(5, 0.2);
      this.host.audio.play('hurt');
    }
    if ([...this.word].every((c) => this.guessed.has(c))) {
      this.over = true;
      this.streak++;
      this.host.finish(`Solved! The word was ${this.word.toUpperCase()}.`, this.streak, { won: true });
    } else if (this.wrong >= MAX_MISSES) {
      this.over = true;
      this.lost = true;
      this.host.finish(`Out of guesses. The word was ${this.word.toUpperCase()}.`, this.streak);
    }
  }

  update(dt) {
    this.time += dt;
    this.fx.update(dt);
  }

  render(ctx) {
    const { w, h } = this.host;
    ctx.save();
    ctx.translate(this.fx.sx, this.fx.sy);
    text(ctx, `Misses ${this.wrong}/${MAX_MISSES}   ·   Streak ${this.streak}   ·   Best ${this.host.best()}`, w / 2, 22, { size: 16, color: '#d08770' });

    // gallows, drawn progressively
    const gh = Math.min(h * 0.55, 300), gw = gh * 0.75;
    const gx = w / 2 - gw / 2, gy = 50;
    const seg = (x1, y1, x2, y2, k = 1) => {
      ctx.beginPath();
      ctx.moveTo(gx + x1 * gw, gy + y1 * gh);
      ctx.lineTo(gx + (x1 + (x2 - x1) * k) * gw, gy + (y1 + (y2 - y1) * k) * gh);
      ctx.stroke();
    };
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#8b6b4a';
    ctx.lineWidth = 7;
    seg(0.05, 0.98, 0.75, 0.98);
    seg(0.62, 0.98, 0.62, 0.04);
    seg(0.62, 0.04, 0.25, 0.04);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#c9b18f';
    seg(0.25, 0.04, 0.25, 0.16);
    const k = (i) => (this.wrong >= i ? Math.min(1, (this.time - (this.stageT[i] || 0)) / 0.25) : 0);
    const dead = this.over && this.lost;
    ctx.strokeStyle = dead ? '#ff6b6b' : '#e6edf3';
    ctx.lineWidth = 5;
    if (k(1) > 0) {
      ctx.beginPath();
      ctx.arc(gx + 0.25 * gw, gy + 0.24 * gh, 0.08 * gh, -Math.PI / 2, -Math.PI / 2 + k(1) * Math.PI * 2);
      ctx.stroke();
    }
    if (k(2) > 0) seg(0.25, 0.32, 0.25, 0.6, k(2));
    if (k(3) > 0) seg(0.25, 0.38, 0.1, 0.5, k(3));
    if (k(4) > 0) seg(0.25, 0.38, 0.4, 0.5, k(4));
    if (k(5) > 0) seg(0.25, 0.6, 0.13, 0.8, k(5));
    if (k(6) > 0) seg(0.25, 0.6, 0.37, 0.8, k(6));

    // word
    const n = this.word.length;
    const slot = Math.min(56, (w - 40) / n);
    const wx = w / 2 - (slot * n) / 2, wy = gy + gh + 50;
    for (let i = 0; i < n; i++) {
      const ch = this.word[i];
      const x = wx + i * slot;
      fillRound(ctx, x + 4, wy + slot * 0.55, slot - 8, 4, 2, '#4b5563');
      const shown = this.guessed.has(ch);
      if (shown || this.over) {
        const t = shown ? Math.min(1, (this.time - (this.revealT[ch] || 0)) / 0.2) : 1;
        text(ctx, ch.toUpperCase(), x + slot / 2, wy + slot * 0.2 - (1 - t) * 12, {
          size: slot * 0.62, color: shown ? '#ebcb8b' : '#ff6b6b', weight: '900',
        });
      }
    }
    this.fx.draw(ctx);
    ctx.restore();
  }

  keyDown(e) {
    const k = e.key.toLowerCase();
    if (k.length === 1 && k >= 'a' && k <= 'z' && !e.metaKey && !e.ctrlKey) {
      this.guess(k);
      return true;
    }
    return false;
  }
}
