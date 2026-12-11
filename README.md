# Game Hub

Ten browser games built for the iPad (touch first; keyboard works too). Plain HTML, CSS and
JavaScript modules: no build step, no dependencies.

| # | Game | Notes |
|---|------|-------|
| 1 | Dungeon | Turn-based roguelike: 3 classes, 10 floors, shops, perks, a dragon. Auto-saves. |
| 2 | Ember Rift | Real-time action roguelite: joystick + dash, 3 acts, upgrades, permanent unlocks. |
| 3 | Tiny Factory | Automation sim: miners, belts, smelters, assemblers, 8 goals. Auto-saves. |
| 4–0 | Snake, Tetris, 2048, Minesweeper, Tic-Tac-Toe, Hangman, Tower Defense | Classics. |

## Play
- **GitHub Pages:** Settings → Pages → *Deploy from a branch* → pick the branch and `/ (root)`.
- **Locally:** `python3 -m http.server` in this folder, then open http://localhost:8000.
- On iPad, Safari → Share → **Add to Home Screen** for full-screen play.

## Develop
- Game logic is in pure modules (`js/games/*/logic.js` and friends); tests: `npm test`
  (Node 20+, uses `node --test`).
- Each game exports `{ create(host) }`; see `js/main.js` for the host API.
