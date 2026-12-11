import test from 'node:test';
import assert from 'node:assert/strict';
import { SPRITES, PAL, SIZE, WEAPON_ART, ARMOR_TINTS, itemSprite } from '../js/games/dungeon/sprites.js';
import { MONSTERS, BOSSES, WEAPONS, ARMORS, CONSUMABLES, CLASSES, THEMES } from '../js/games/dungeon/data.js';

const frames = (s) => [s.px, s.alt].filter(Boolean);

test('every sprite is 16×16 and uses only defined palette colours', () => {
  const themeKeys = new Set(['1', '2', '3', '4']);
  for (const [key, s] of Object.entries(SPRITES)) {
    for (const rows of frames(s)) {
      assert.equal(rows.length, SIZE, `${key}: ${rows.length} rows`);
      rows.forEach((r, y) => {
        assert.equal(r.length, SIZE, `${key} row ${y}: ${r.length} chars`);
        for (const ch of r) {
          if (ch === '.') continue;
          const known = ch in PAL || (s.pal && ch in s.pal) || themeKeys.has(ch);
          assert.ok(known, `${key} row ${y}: unknown colour '${ch}'`);
        }
      });
    }
  }
});

test('every monster, boss, class, item and theme has art', () => {
  for (const t of [...Object.keys(MONSTERS), ...Object.keys(BOSSES)]) assert.ok(SPRITES[`m_${t}`], `monster ${t}`);
  for (const c of Object.keys(CLASSES)) assert.ok(SPRITES[`hero_${c}`], `class ${c}`);
  for (const w of WEAPONS) {
    const art = WEAPON_ART[w.name];
    assert.ok(art, `weapon ${w.name} has art`);
    assert.ok(SPRITES[`i_${art}`] && SPRITES[`w_${art}`], `weapon ${w.name} floor + hand sprites`);
  }
  for (const a of ARMORS) assert.ok(a.name in ARMOR_TINTS, `armor ${a.name} tint`);
  for (const k of [...Object.keys(CONSUMABLES), 'gold', 'key']) assert.ok(SPRITES[itemSprite({ kind: k })], `item ${k}`);
  for (const th of THEMES) assert.ok(th.wallPal && th.floorPal, `theme ${th.name} palettes`);
  for (const k of ['wall', 'wallface', 'floor', 'lava', 'door', 'locked', 'open', 'stairs', 'spike', 'alarm', 'tele', 'merchant', 'arrow']) {
    assert.ok(SPRITES[k], `tile ${k}`);
  }
});
