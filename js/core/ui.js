// Small DOM helpers for HUD buttons, panels (inventory, shop, choices) and toasts.

/** el('div', {class:'x', onclick: fn}, child, 'text', ...) */
export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') {
      for (const [sk, sv] of Object.entries(v)) {
        if (sk.startsWith('--')) e.style.setProperty(sk, sv);
        else e.style[sk] = sv;
      }
    } else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'text') e.textContent = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) {
    if (c == null || c === false) continue;
    e.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return e;
}

/** A button that reacts on pointerdown (snappier on touch screens). */
export function tapButton(label, onPress, cls = '') {
  const b = el('button', { class: `btn ${cls}` }, label);
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (!b.disabled) onPress(e);
  });
  // keep keyboard activation working
  b.addEventListener('click', (e) => {
    if (e.detail === 0 && !b.disabled) onPress(e);
  });
  return b;
}

/**
 * Modal panel over `parent`. buttons: [{label, cls, onClick, keep}]
 * A button closes the panel unless `keep` is true. Returns {root, body, close}.
 */
export function panel(parent, { title = '', body = null, buttons = [], onClose = null, closable = true, cls = '' } = {}) {
  const box = el('div', { class: `panel ${cls}` });
  const back = el('div', { class: 'panel-back' }, box);
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    back.remove();
    onClose && onClose();
  };
  if (title) box.append(el('h2', {}, title));
  const bodyEl = el('div', { class: 'panel-body' });
  if (body) bodyEl.append(body);
  box.append(bodyEl);
  if (buttons.length) {
    const row = el('div', { class: 'panel-buttons' });
    for (const b of buttons) {
      row.append(
        el('button', {
          class: `btn ${b.cls || ''}`,
          onclick: () => {
            if (!b.keep) close();
            b.onClick && b.onClick();
          },
        }, b.label),
      );
    }
    box.append(row);
  }
  if (closable) {
    box.prepend(el('button', { class: 'panel-x', 'aria-label': 'Close', onclick: close }, '✕'));
    back.addEventListener('pointerdown', (e) => {
      if (e.target === back) close();
    });
  }
  parent.append(back);
  return { root: back, body: bodyEl, close, get closed() { return closed; } };
}

export function toast(parent, msg, ms = 1600) {
  const t = el('div', { class: 'toast' }, msg);
  parent.append(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => {
    t.classList.remove('show');
    setTimeout(() => t.remove(), 300);
  }, ms);
}
