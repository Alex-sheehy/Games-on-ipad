import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, siteFiles, contentHash, parseSw } from '../scripts/update-sw.mjs';

const FIX = 'sw.js is out of date: run `npm run sw` and commit the result.';

test('service worker precaches exactly the files the site serves', () => {
  const { files } = parseSw(readFileSync(join(ROOT, 'sw.js'), 'utf8'));
  const listed = files.filter((f) => f !== './');
  const expected = siteFiles();
  for (const f of expected) assert.ok(listed.includes(f), `${f} is not precached. ${FIX}`);
  for (const f of listed) assert.ok(existsSync(join(ROOT, f)), `${f} is precached but does not exist. ${FIX}`);
  assert.ok(files.includes('./'), 'the start page ./ must be precached');
  assert.ok(expected.includes('index.html') && expected.includes('js/main.js'));
  assert.ok(expected.some((f) => f.startsWith('js/games/td/')), 'lazily loaded game modules are included');
});

test('service worker version matches the current file contents', () => {
  const { version } = parseSw(readFileSync(join(ROOT, 'sw.js'), 'utf8'));
  assert.equal(version, contentHash(siteFiles()), FIX);
});
