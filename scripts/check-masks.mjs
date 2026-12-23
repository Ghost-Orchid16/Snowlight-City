// Check the cut-out shapes (src/world/maskShapes.ts) without a browser, and look at them.
//
//   npm run check:masks              every shape is drawn, stays inside its tile and keeps its
//                                    share of the tile at every mip level
//   npm run check:masks -- --png     also writes shots/masks/sheet.png, in colour, and level-<n>.png
//
// Cloud-only: Node 22.18 or newer runs the TypeScript file as it is.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { drawMasks } from '../src/world/maskShapes.ts';
import { encodePng } from './lib/png.mjs';
import { ROOT } from './lib/vite-server.mjs';

const layout = JSON.parse(readFileSync(join(ROOT, 'blender', 'masks.json'), 'utf8'));
/** Tiles that run on sideways: they reach the sides of their tile on purpose. */
const RUNS_ON = new Set(['fence_iron', 'fence_picket', 'lace', 'swag']);
const problems = [];
const fail = (name, text) => problems.push(`${name}: ${text}`);

const start = performance.now();
const levels = drawMasks(layout);
const took = performance.now() - start;
const again = drawMasks(layout);
if (!levels.every((level, i) => Buffer.compare(level.data, again[i].data) === 0)) fail('sheet', 'drawing it twice gives two different sheets');

const { size, tiles } = layout;
const used = new Uint8Array(size * size);
const share = (level, [x, y, w, h], channel) => {
  const { data, width } = levels[level];
  let passed = 0;
  for (let j = y >> level; j < (y + h) >> level; j += 1) {
    for (let i = x >> level; i < (x + w) >> level; i += 1) if (data[4 * (j * width + i) + channel] > 127) passed += 1;
  }
  return passed / ((w >> level) * (h >> level));
};

/** The browser tells round shapes (twigs) from flat ones by how far down the sheet they are (masks.ts). */
const band = Math.max(0, ...Object.values(tiles).map(({ round, at }) => (round ? at[1] + at[3] : 0)));

for (const [name, { at, kind, round = false }] of Object.entries(tiles)) {
  const [x, y, w, h] = at;
  if (round !== y < band) fail(name, round ? 'is round, so it must sit in the top rows' : 'is flat, so it must sit below all round shapes');
  for (const side of [w, h]) if (Math.log2(side) % 1 !== 0) fail(name, 'its sides must be powers of two');
  if (x % w || y % h || x + w > size || y + h > size) fail(name, 'it must sit on its own grid inside the sheet');
  for (let j = y; j < y + h; j += 1) {
    for (let i = x; i < x + w; i += 1) {
      if (used[j * size + i]) fail(name, 'overlaps another tile');
      used[j * size + i] = 1;
    }
    if (problems.length) break;
  }
  const covered = share(0, at, 1);
  if (covered < 0.06 || covered > 0.96) fail(name, `covers ${(100 * covered).toFixed(0)}% of its tile`);
  const { data } = levels[0];
  const touches = (points) => points.some(([i, j]) => data[4 * (j * size + i) + 1] > 100);
  const column = (i) => Array.from({ length: h }, (_, j) => [i, y + j]);
  const row = (j) => Array.from({ length: w }, (_, i) => [x + i, j]);
  if (!RUNS_ON.has(name) && (touches(column(x)) || touches(column(x + w - 1)))) fail(name, 'runs into the side of its tile');
  if (name !== 'lace' && touches(row(y))) fail(name, 'runs into the top of its tile');
  if (kind === 'cutout') {
    for (let level = 1; level < Math.min(levels.length, 5); level += 1) {
      const there = share(level, at, 1);
      const texels = (w >> level) * (h >> level);
      if (Math.abs(there - covered) > (texels > 100 ? 0.05 : 0.1)) fail(name, `level ${level} shows ${(100 * there).toFixed(0)}% of the tile, not ${(100 * covered).toFixed(0)}%`);
    }
  }
}

if (process.argv.includes('--png')) {
  const out = join(ROOT, 'shots', 'masks');
  mkdirSync(out, { recursive: true });
  const { swatches } = JSON.parse(readFileSync(join(ROOT, 'blender', 'palette.json'), 'utf8'));
  const ink = (name) => {
    const { hex } = swatches.find((swatch) => swatch.name === name);
    return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  };
  const WOOD = { needles: ink('fir_green'), needles_snowy: ink('fir_green'), fence_picket: ink('paint_white') };
  const flat = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  levels.slice(0, 5).forEach(({ width, data }, level) => {
    const rgba = new Uint8Array(width * width * 4);
    for (const [name, { at, kind, colours }] of Object.entries(tiles)) {
      const [x, y, w, h] = at.map((v) => v >> level);
      const [main, second, third] = (colours ?? []).map(ink);
      for (let j = y; j < y + h; j += 1) {
        for (let i = x; i < x + w; i += 1) {
          const o = 4 * (j * width + i);
          const [r, g, b, a] = [data[o] / 255, data[o + 1] / 255, data[o + 2] / 255, data[o + 3] / 255];
          let colour = [96, 108, 128];
          const cover = (v) => Math.min(1, Math.max(0, (v - 0.5) * 4 + 0.5));
          if (kind === 'cutout') {
            const up = (b - 0.5) * 2;
            const lit = 0.75 + 0.35 * up;
            colour = flat(colour, (WOOD[name] ?? [50, 38, 30]).map((v) => v * lit), cover(g));
            const snow = name.startsWith('flake') ? cover(g) : cover(a) * Math.min(1, Math.max(0, (up - 0.05) * 5));
            colour = flat(colour, [236, 242, 250], snow);
          } else {
            const paint = flat(flat(main, second, r), third, b).map((v) => v * Math.min(1.4, a * 1.4));
            colour = flat(colour, paint, cover(g));
          }
          for (let c = 0; c < 3; c += 1) rgba[o + c] = Math.min(255, Math.max(0, colour[c]));
          rgba[o + 3] = 255;
        }
      }
    }
    writeFileSync(join(out, level ? `level-${level}.png` : 'sheet.png'), encodePng(width, width, rgba));
  });
  console.log('check:masks: wrote shots/masks/sheet.png and its mip levels');
}

for (const problem of problems) console.log(`  FAIL ${problem}`);
console.log(`check:masks: ${Object.keys(tiles).length} shapes on a ${size} x ${size} sheet in ${took.toFixed(0)} ms, ${levels.length} levels, ${problems.length} problems`);
process.exit(problems.length ? 1 : 0);
