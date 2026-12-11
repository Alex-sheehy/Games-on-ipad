// Tiny WebAudio sound effects. iOS needs unlock() from a user gesture.
import { store } from './store.js';

// name: [start freq, duration, wave, freq slide, volume]
const SFX = {
  click: [520, 0.03, 'square', 0, 0.04],
  hit: [240, 0.07, 'square', -140, 0.06],
  hurt: [130, 0.14, 'sawtooth', -70, 0.07],
  pickup: [660, 0.09, 'triangle', 420, 0.08],
  coin: [900, 0.07, 'square', 350, 0.04],
  level: [440, 0.35, 'triangle', 440, 0.08],
  shoot: [700, 0.04, 'square', -350, 0.025],
  explode: [90, 0.3, 'sawtooth', -50, 0.08],
  dash: [260, 0.1, 'sine', 380, 0.07],
  win: [523, 0.6, 'triangle', 523, 0.08],
  lose: [220, 0.6, 'sawtooth', -160, 0.07],
  build: [330, 0.06, 'triangle', 110, 0.05],
  error: [150, 0.1, 'square', 0, 0.04],
  move: [380, 0.03, 'sine', 40, 0.03],
};

let ctx = null;
let muted = store.get('muted', false);
const last = {};

export const audio = {
  get muted() {
    return muted;
  },
  toggle() {
    muted = !muted;
    store.set('muted', muted);
    return muted;
  },
  unlock() {
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) ctx = new AC();
      }
      if (ctx && ctx.state === 'suspended') ctx.resume();
    } catch {
      ctx = null;
    }
  },
  play(name) {
    if (muted || !ctx || ctx.state !== 'running') return;
    const def = SFX[name];
    if (!def) return;
    const now = ctx.currentTime;
    if (last[name] && now - last[name] < 0.04) return;
    last[name] = now;
    const [freq, dur, wave, slide, vol] = def;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.linearRampToValueAtTime(Math.max(20, freq + slide), now + dur);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  },
};
