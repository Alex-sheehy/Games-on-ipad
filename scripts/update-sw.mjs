// Regenerates the precache list and version in sw.js from the site's files.
// Run with `npm run sw` after changing any file the site serves.
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TOP_FILES = ['index.html', 'manifest.json', 'icon.svg', 'icon-180.png'];
const DIRS = ['css', 'js'];

function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    if (name.startsWith('.')) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
}

/** Every file the site serves, as sorted paths relative to the repo root. */
export function siteFiles(root = ROOT) {
  const out = TOP_FILES.map((f) => join(root, f));
  for (const d of DIRS) walk(join(root, d), out);
  return out.map((p) => relative(root, p).split(sep).join('/')).sort();
}

/** Short hash of the names and contents of all site files. */
export function contentHash(files, root = ROOT) {
  const h = createHash('sha256');
  for (const f of files) {
    h.update(f);
    h.update('\0');
    h.update(readFileSync(join(root, f)));
    h.update('\0');
  }
  return h.digest('hex').slice(0, 12);
}

/** Reads VERSION and FILES from sw.js source. */
export function parseSw(src) {
  const version = (src.match(/const VERSION = '([^']*)';/) || [])[1];
  const block = (src.match(/const FILES = \[([\s\S]*?)\];/) || [])[1] || '';
  const files = [...block.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  return { version, files };
}

export function render(src, version, files) {
  const list = ['./', ...files].map((f) => `  '${f}',`).join('\n');
  return src
    .replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`)
    .replace(/const FILES = \[[\s\S]*?\];/, `const FILES = [\n${list}\n];`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const swPath = join(ROOT, 'sw.js');
  const files = siteFiles();
  const version = contentHash(files);
  const src = readFileSync(swPath, 'utf8');
  const next = render(src, version, files);
  if (next !== src) writeFileSync(swPath, next);
  console.log(`sw.js: version ${version}, ${files.length + 1} files`);
}
