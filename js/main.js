// Game Hub: menu, routing (#game-id), game host, loop, end screen.
import { store } from './core/store.js';
import { audio } from './core/audio.js';
import { el, panel, toast } from './core/ui.js';
import { Loop } from './core/loop.js';
import { fitCanvas } from './core/canvas.js';

const GAMES = [
  { id: 'dungeon', name: 'Dungeon', icon: '🗡️', color: '#e06c75', desc: 'Turn-based roguelike: 10 floors, a dragon', load: () => import('./games/dungeon/index.js') },
  { id: 'rift', name: 'Ember Rift', icon: '⚡', color: '#4dd0e1', desc: 'Real-time action roguelite: 3 acts, 3 bosses', load: () => import('./games/rift/index.js') },
  { id: 'factory', name: 'Tiny Factory', icon: '🏭', color: '#ebcb8b', desc: 'Automation puzzle: mine, smelt, assemble, deliver', load: () => import('./games/factory/index.js') },
  { id: 'snake', name: 'Snake', icon: '🐍', color: '#b6ff4a', desc: 'Swipe to steer, eat, grow', load: () => import('./games/snake/index.js') },
  { id: 'tetris', name: 'Tetris', icon: '🧱', color: '#ba68c8', desc: 'Tap to rotate, drag to move, flick to drop', load: () => import('./games/tetris/index.js') },
  { id: '2048', name: '2048', icon: '🔢', color: '#edc22e', desc: 'Swipe to merge tiles', load: () => import('./games/g2048/index.js') },
  { id: 'mines', name: 'Minesweeper', icon: '💣', color: '#ebcb8b', desc: 'Tap to dig, long-press to flag', load: () => import('./games/mines/index.js') },
  { id: 'ttt', name: 'Tic-Tac-Toe', icon: '❌', color: '#5ea1ff', desc: 'Beat the computer, build a streak', load: () => import('./games/ttt/index.js') },
  { id: 'hangman', name: 'Hangman', icon: '🪢', color: '#d08770', desc: 'Guess the word before the drop', load: () => import('./games/hangman/index.js') },
  { id: 'td', name: 'Tower Defense', icon: '🏰', color: '#ffd54f', desc: '15 waves, 3 towers, keep the keep', load: () => import('./games/td/index.js') },
];

const $ = (s) => document.querySelector(s);
const menuEl = $('#menu');
const gridEl = $('#grid');
const gameEl = $('#game');
const titleEl = $('#title');
const wrap = $('#canvas-wrap');
const canvas = $('#cv');
const overlay = $('#overlay');
const controls = $('#controls');
const modalRoot = $('#modal-root');
const ctx = canvas.getContext('2d');

let session = null;
let openToken = 0;
let endPanel = null;
let pausePanel = null;

// ------------------------------------------------------------------ menu
function renderMenu() {
  gridEl.replaceChildren(
    ...GAMES.map((g, i) =>
      el('button', { class: 'card', style: { '--c': g.color }, onclick: () => go(g.id) },
        el('div', { class: 'card-icon' }, g.icon),
        el('div', { class: 'card-text' },
          el('div', { class: 'card-name' }, `${g.name}`),
          el('div', { class: 'card-desc' }, g.desc),
          el('div', { class: 'card-best' }, `Best ${store.best(g.id)}`)),
        el('div', { class: 'card-key' }, String((i + 1) % 10))),
    ),
  );
  $('#menu-mute').textContent = audio.muted ? '🔇' : '🔊';
}

function go(id) {
  audio.unlock();
  audio.play('click');
  location.hash = id ? `#${id}` : '';
}

async function route() {
  const id = location.hash.slice(1);
  const meta = GAMES.find((g) => g.id === id) || null;
  if (session && session.meta === meta) return;
  closeGame();
  if (meta) await openGame(meta);
  else showMenu();
}

function showMenu() {
  gameEl.hidden = true;
  menuEl.hidden = false;
  renderMenu();
}

// ------------------------------------------------------------------ game
function makeHost(meta) {
  const host = {
    id: meta.id,
    name: meta.name,
    canvas, ctx, overlay, controls, store, audio,
    w: 1, h: 1, dpr: 1,
    best: () => store.best(meta.id),
    /** End the game and show the end screen. */
    finish(message, score, { won = false } = {}) {
      if (!session || session.host !== host || session.ended) return;
      session.ended = true;
      const isNew = store.record(meta.id, score);
      audio.play(won ? 'win' : 'lose');
      // short delay so the final moment is visible
      setTimeout(() => {
        if (session && session.host === host && session.ended) showEnd(message, score, isNew);
      }, 450);
    },
    toast: (msg, ms) => toast(overlay, msg, ms),
    get paused() {
      return !!(session && session.paused);
    },
    setTitle(t) {
      titleEl.textContent = t;
    },
    leave: () => go(null),
  };
  return host;
}

async function openGame(meta) {
  const token = ++openToken;
  menuEl.hidden = true;
  gameEl.hidden = false;
  titleEl.textContent = meta.name;
  overlay.replaceChildren();
  controls.replaceChildren();
  let mod;
  try {
    mod = await meta.load();
  } catch (err) {
    console.error(err);
    toast(document.body, `Could not load ${meta.name}`);
    go(null);
    return;
  }
  if (token !== openToken) return;
  const host = makeHost(meta);
  const game = mod.default.create(host);
  session = { meta, host, game, paused: false, ended: false };
  resize();
  loop.start();
  game.start();
}

function closeGame() {
  openToken++;
  closeEnd();
  closePause();
  if (session) {
    try {
      session.game.destroy && session.game.destroy();
    } catch (err) {
      console.error(err);
    }
  }
  session = null;
  loop.stop();
  overlay.replaceChildren();
  controls.replaceChildren();
}

function showEnd(message, score, isNew) {
  closeEnd();
  const best = store.best(session.meta.id);
  const body = el('div', { class: 'end' },
    el('div', { class: 'end-msg' }, message),
    el('div', { class: 'end-score' }, `Score ${score}`),
    el('div', { class: 'end-best' }, isNew ? '★ NEW BEST! ★' : `Best ${best}`));
  endPanel = panel(modalRoot, {
    body,
    closable: false,
    cls: 'end-panel',
    buttons: [
      { label: 'Retry (R)', cls: 'good', onClick: retry },
      { label: 'Menu (M)', cls: 'blue', onClick: () => go(null) },
    ],
  });
}

function closeEnd() {
  if (endPanel) endPanel.close();
  endPanel = null;
}

function retry() {
  closeEnd();
  if (!session) return;
  session.ended = false;
  session.game.start();
}

function setPaused(p) {
  if (!session || session.ended) return;
  if (session.paused === p) return;
  session.paused = p;
  if (p) {
    pausePanel = panel(modalRoot, {
      title: 'Paused',
      closable: false,
      buttons: [
        { label: 'Resume', cls: 'good', onClick: () => setPaused(false) },
        { label: 'Menu', cls: 'blue', onClick: () => go(null) },
      ],
    });
  } else {
    closePause();
  }
}

function closePause() {
  if (pausePanel) pausePanel.close();
  pausePanel = null;
  if (session) session.paused = false;
}

// ------------------------------------------------------------------ loop
const loop = new Loop(
  (dt) => {
    if (session && !session.paused && session.game.update) session.game.update(dt);
  },
  (dt) => {
    if (!session) return;
    const { host, game } = session;
    ctx.setTransform(host.dpr, 0, 0, host.dpr, 0, 0);
    ctx.clearRect(0, 0, host.w, host.h);
    game.render(ctx, dt);
  },
);

function resize() {
  if (!session) return;
  const { w, h, dpr } = fitCanvas(canvas, wrap);
  Object.assign(session.host, { w, h, dpr });
  session.game.resize && session.game.resize(w, h);
}

new ResizeObserver(resize).observe(wrap);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));

// ------------------------------------------------------------------ input
function pointer(e) {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top, id: e.pointerId, type: e.pointerType, button: e.button, shift: e.shiftKey, e };
}

function send(name, arg) {
  if (!session || session.paused) return false;
  const fn = session.game[name];
  return fn ? fn.call(session.game, arg) : false;
}

canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  e.preventDefault();
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    /* ignore */
  }
  send('pointerDown', pointer(e));
});
canvas.addEventListener('pointermove', (e) => send('pointerMove', pointer(e)));
canvas.addEventListener('pointerup', (e) => send('pointerUp', pointer(e)));
canvas.addEventListener('pointercancel', (e) => send('pointerUp', { ...pointer(e), cancel: true }));
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  send('wheel', { ...pointer(e), dy: e.deltaY });
}, { passive: false });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  audio.unlock();
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (!session) {
    const n = '1234567890'.indexOf(e.key);
    if (n >= 0 && GAMES[n]) go(GAMES[n].id);
    return;
  }
  if (endPanel) {
    if (e.key === 'r' || e.key === 'R' || e.key === 'Enter') retry();
    else if (e.key === 'm' || e.key === 'M' || e.key === 'Escape') go(null);
    e.preventDefault();
    return;
  }
  if (e.key === 'Escape') {
    setPaused(!session.paused);
    e.preventDefault();
    return;
  }
  if (session.paused) return;
  // ignore typing into inputs inside panels
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  if (send('keyDown', e)) e.preventDefault();
});
window.addEventListener('keyup', (e) => send('keyUp', e));

document.addEventListener('visibilitychange', () => {
  if (document.hidden && session) {
    session.game.onHide && session.game.onHide();
    if (session.game.update && !session.ended && !session.game.noAutoPause) setPaused(true);
  }
});
window.addEventListener('pagehide', () => {
  if (session && session.game.onHide) session.game.onHide();
});

// stop iOS double-tap zoom and pinch-zoom of the page itself
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });

$('#back').addEventListener('click', () => go(null));
$('#pause').addEventListener('click', () => setPaused(!(session && session.paused)));
$('#mute').addEventListener('click', () => {
  $('#mute').textContent = audio.toggle() ? '🔇' : '🔊';
});
$('#menu-mute').addEventListener('click', () => {
  audio.unlock();
  $('#menu-mute').textContent = audio.toggle() ? '🔇' : '🔊';
});
$('#mute').textContent = audio.muted ? '🔇' : '🔊';

window.addEventListener('hashchange', route);
route();

// ------------------------------------------------------------------ offline
// The service worker keeps every file on the device. Its install only finishes
// once all files are cached, so an active worker means the hub works offline.
function setupOffline() {
  const status = $('#offline');
  if (!('serviceWorker' in navigator)) return;
  const show = (msg, ok) => {
    status.hidden = false;
    status.textContent = msg;
    status.classList.toggle('ok', ok);
  };
  if (!navigator.serviceWorker.controller) show('Saving games for offline play…', false);
  navigator.serviceWorker.register('./sw.js').catch((err) => {
    console.warn('Offline mode unavailable:', err);
    status.hidden = true;
  });
  navigator.serviceWorker.ready.then(() => show('✓ Ready to play offline', true));
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // first install: nothing to swap, the page already runs these files
    if (!hadController) {
      hadController = true;
      return;
    }
    if (!session) window.location.reload();
    else toast(overlay, 'Update downloaded: it loads next time you open the hub.', 3500);
  });
}
setupOffline();
