// localStorage wrapper: best scores, run saves and meta progression.
const PREFIX = 'hub.v1.';

function read(key, fallback) {
  try {
    const v = localStorage.getItem(PREFIX + key);
    return v == null ? fallback : JSON.parse(v);
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage full or disabled: ignore */
  }
}

export const store = {
  get: read,
  set: write,
  remove(key) {
    try {
      localStorage.removeItem(PREFIX + key);
    } catch {
      /* ignore */
    }
  },
  best(game) {
    return read('scores', {})[game] || 0;
  },
  /** Records a score; returns true if it is a new best. */
  record(game, score) {
    const scores = read('scores', {});
    const isNew = score > (scores[game] || 0);
    if (isNew) {
      scores[game] = score;
      write('scores', scores);
    }
    return isNew;
  },
};
