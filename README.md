# Game Hub

Ten browser games built for the iPad (touch first; keyboard works too). Plain HTML, CSS and
JavaScript modules: no build step, no dependencies.

| # | Game | Notes |
|---|------|-------|
| 1 | Dungeon | Turn-based pixel-art RPG: a persistent hero, the town of Brightwater (shops, selling, stash, training, bounty board), a 6-chapter main story ("The Sunken Flame") with lore pages on every floor, 8 side quests, pet companions (dog, hawk, cat, salamander), 10 torch-lit floors with waystones and town portals, elite monsters, bosses with two phases, fountains, shrines and mimics, bows & spells, rarity loot with legendary uniques, perks, a dragon, four difficulty levels you can change at any time. Auto-saves. |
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

## Offline play
A service worker (`sw.js`) stores every file on the device. Open the hub (or the Home Screen app)
online once and wait for **✓ Ready to play offline** under the menu; after that it works in
airplane mode. When a new version is merged into `main`, it downloads on the next online launch.

After changing any file the site serves, run `npm run sw` to refresh the file list and version
in `sw.js` (the tests fail until you do).
