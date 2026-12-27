// Post-build checks for dist/ (runs as part of `npm run build`):
//  1. Dev-only code (dev panel, lil-gui, stats-gl) must not be in the production build (SPEC §12).
//  2. The models are packed (vite.config.ts).
//  3. Report the download size against the ~15 MB initial-download budget (SPEC §12).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const BUDGET_BYTES = 15 * 1024 * 1024;

/** Strings that only exist in dev-only modules. */
const DEV_ONLY_MARKERS = [
  { marker: 'Snowlight dev', what: 'src/dev/devPanel.ts' },
  { marker: '.lil-gui', what: 'lil-gui' },
  { marker: 'stats-gl', what: 'stats-gl' },
];

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
}

let files;
try {
  files = walk(dist);
} catch {
  console.error('check-dist: dist/ not found. Run `npm run build` first.');
  process.exit(1);
}

const problems = [];
for (const file of files.filter((f) => f.endsWith('.js'))) {
  const text = readFileSync(file, 'utf8');
  for (const { marker, what } of DEV_ONLY_MARKERS) {
    if (text.includes(marker)) problems.push(`${relative(root, file)} contains dev-only code (${what})`);
  }
}

for (const file of files.filter((f) => f.endsWith('.glb'))) {
  if (readFileSync(file).readUInt16BE(0) !== 0x1f8b) problems.push(`${relative(root, file)} is not packed`);
}

const sizes = files.map((file) => ({ file: relative(dist, file).replaceAll('\\', '/'), bytes: statSync(file).size }));
const total = sizes.reduce((sum, f) => sum + f.bytes, 0);
const fmt = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(2)} MB` : `${(bytes / 1024).toFixed(1)} kB`);

console.log('\ncheck-dist: production build');
for (const { file, bytes } of sizes.sort((a, b) => b.bytes - a.bytes).slice(0, 12)) {
  console.log(`  ${fmt(bytes).padStart(10)}  ${file}`);
}
console.log(`  ${'-'.repeat(10)}`);
console.log(`  ${fmt(total).padStart(10)}  total (${files.length} files; budget ${fmt(BUDGET_BYTES)} initial download)`);

if (total > BUDGET_BYTES) problems.push(`dist/ is ${fmt(total)}, over the ${fmt(BUDGET_BYTES)} budget`);

if (problems.length) {
  console.error('\ncheck-dist: FAILED');
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log('check-dist: OK (no dev-only code, within size budget)\n');
