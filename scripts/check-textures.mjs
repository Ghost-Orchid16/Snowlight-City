// Check the code-drawn textures (look step 5) without a browser.
//
//   npm run check:textures            the noise sheet runs on without a seam and is even on average; every
//                                     colour has a finish; every finish has sensible amounts and is used;
//                                     road pieces have the sizes that roads.ts draws tracks for
//   npm run check:textures -- --png   also writes shots/textures/noise.png, one quarter per channel
//
// Cloud-only: Node 22.18 or newer runs the TypeScript file as it is.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { drawNoise, NOISE_SIZE as SIZE, NOISE_SPREAD } from '../src/world/noise.ts';
import { encodePng } from './lib/png.mjs';
import { ROOT } from './lib/vite-server.mjs';

const problems = [];
const fail = (name, text) => problems.push(`${name}: ${text}`);

// --- The noise sheet ---------------------------------------------------------------------
const start = performance.now();
const sheet = drawNoise();
const took = performance.now() - start;
if (Buffer.compare(sheet, drawNoise()) !== 0) fail('noise', 'drawing it twice gives two different sheets');

const CHANNELS = ['clouds', 'grain', 'fibres', 'chips'];
CHANNELS.forEach((name, channel) => {
  const at = (x, y) => sheet[4 * ((y % SIZE) * SIZE + (x % SIZE)) + channel] / 255;
  let sum = 0;
  let squares = 0;
  for (let i = channel; i < sheet.length; i += 4) {
    sum += sheet[i] / 255;
    squares += (sheet[i] / 255) ** 2;
  }
  const mean = sum / SIZE ** 2;
  const spread = Math.sqrt(squares / SIZE ** 2 - mean ** 2);
  if (Math.abs(mean - 0.5) > 0.01) fail(`noise ${name}`, `is ${mean.toFixed(3)} on average, not 0.5: surfaces would change colour`);
  if (Math.abs(spread - NOISE_SPREAD) > 0.025) fail(`noise ${name}`, `spreads by ${spread.toFixed(3)}, not ${NOISE_SPREAD}`);
  // How much it changes from one row or column to the next, inside the sheet and from its last to its first.
  for (const [way, change] of [['sideways', (x, y) => Math.abs(at(x + 1, y) - at(x, y))], ['upwards', (x, y) => Math.abs(at(y, x + 1) - at(y, x))]]) {
    const line = (x) => { let total = 0; for (let y = 0; y < SIZE; y += 1) total += change(x, y); return total / SIZE; };
    const inside = Array.from({ length: SIZE - 1 }, (_, x) => line(x));
    if (line(SIZE - 1) > 1.05 * Math.max(...inside)) fail(`noise ${name}`, `has a seam where it repeats ${way}`);
  }
});

// --- Finishes (blender/palette.json) -----------------------------------------------------
const { swatches, surfaces } = JSON.parse(readFileSync(join(ROOT, 'blender', 'palette.json'), 'utf8'));
const { recipes } = surfaces;
const used = new Set();
const within = (name, field, value, low, high) => {
  if (!(value >= low && value <= high)) fail(name, `${field} is ${value}, outside ${low} to ${high}`);
};
for (const { name } of swatches) {
  const surface = surfaces.swatches[name];
  if (!surface) { fail(name, 'has no finish'); continue; }
  if (!recipes[surface.pattern]) fail(name, `has the unknown finish "${surface.pattern}"`);
  used.add(surface.pattern);
  within(name, 'relief', surface.relief ?? 0, 0, 1);
  within(name, 'scale', surface.scale ?? 1, 0.5, 2);
  within(name, 'roughness', surface.roughness, 0.05, 1);
}
for (const name of Object.keys(surfaces.swatches)) if (!swatches.some((swatch) => swatch.name === name)) fail(name, 'has a finish but is not a colour');

/** The most that each amount may be; `sheet` is in metres. */
const MOST = { joint: 0.05, bevel: 0.05, depth: 0.05, tones: 1, warm: 0.3, clouds: 1, grain: 1, fibres: 1, chips: 1, sheet: 4, worn: 1, gloss: 0.5, bump: 0.02, sheen: 1, mirror: 2 };
for (const [name, recipe] of Object.entries(recipes)) {
  if (!used.has(name)) fail(name, 'is a finish that no colour has');
  for (const [field, value] of Object.entries(recipe)) {
    if (field === 'along') { if (typeof value !== 'boolean') fail(name, 'along must be true or false'); }
    else if (field === 'unit') { for (const side of [0, 1]) within(name, 'unit', value[side], 0.05, 5); }
    else if (field in MOST) within(name, field, value, field === 'sheet' ? 0.05 : 0, MOST[field]);
    else fail(name, `has the unknown field "${field}"`);
  }
  if (recipe.sheen && recipe.mirror) fail(name, 'has both sheen and mirror, which share one number');
  if (Boolean(recipe.unit) !== recipe.depth > 0) fail(name, 'needs both a unit and a depth, or neither');
}
if (Object.keys(recipes).length > 255) fail('finishes', 'there is room for 255');

// --- Shaders: a name that does not exist would only show up in the browser ------------------
const KNOWN = new Set(['BUMP', 'STEPS', 'WIND', ...Object.keys(recipes).map((name) => name.toUpperCase())]);
const world = join(ROOT, 'src', 'world');
for (const file of readdirSync(world).filter((name) => name.endsWith('.ts'))) {
  for (const [, name] of readFileSync(join(world, file), 'utf8').matchAll(/\bSURF_([A-Z0-9_]+)\b/g)) {
    if (!KNOWN.has(name)) fail(file, `uses SURF_${name}, which is no finish in palette.json`);
  }
}

// --- Road pieces: wheel tracks run on from one to the next only at these sizes (src/world/roads.ts) ---
const half = Number(/ROAD_HALF = ([\d.]+)/.exec(readFileSync(join(world, 'roads.ts'), 'utf8'))?.[1]);
const { assets } = JSON.parse(readFileSync(join(ROOT, 'blender', 'assets', 'catalogue.json'), 'utf8'));
const roads = assets.filter((asset) => asset.archetype === 'road');
if (!half || !roads.length) fail('roads', 'could not read ROAD_HALF or find a road in the catalogue');
for (const { id, kind, length, width } of roads) {
  if (width !== 2 * half) fail(id, `is ${width} m wide, not ${2 * half} m`);
  if (kind === 'intersection' ? length !== width : length % 4 !== 0) fail(id, `is ${length} m long; it has to be ${kind === 'intersection' ? 'square' : 'a multiple of 4 m'}`);
}

if (process.argv.includes('--png')) {
  const out = join(ROOT, 'shots', 'textures');
  mkdirSync(out, { recursive: true });
  const rgba = new Uint8Array(4 * (2 * SIZE) ** 2).fill(255);
  for (let y = 0; y < SIZE; y += 1) for (let x = 0; x < SIZE; x += 1) for (let c = 0; c < 4; c += 1) {
    const o = 4 * ((y + (c >> 1) * SIZE) * 2 * SIZE + x + (c & 1) * SIZE);
    rgba.fill(sheet[4 * (y * SIZE + x) + c], o, o + 3);
  }
  writeFileSync(join(out, 'noise.png'), encodePng(2 * SIZE, 2 * SIZE, rgba));
  console.log('check:textures: wrote shots/textures/noise.png');
}

for (const problem of [...new Set(problems)]) console.log(`  FAIL ${problem}`);
console.log(`check:textures: ${SIZE} x ${SIZE} noise sheet in ${took.toFixed(0)} ms, ${swatches.length} colours, ${Object.keys(recipes).length} finishes, ${roads.length} road pieces, ${problems.length} problems`);
process.exit(problems.length ? 1 : 0);
