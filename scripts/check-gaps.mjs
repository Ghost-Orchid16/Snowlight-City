// Find see-through gaps in the models: places where the player would look into, and out through, the
// back of a wall, a window or a roof because a face is missing.
//
//   npm run check:gaps                          every cloud draft (`npm run draft` first)
//   npm run check:gaps -- --only towers,street  some families
//   npm run check:gaps -- --show diner_holly@13,32      also save that view to shots/gaps/, gaps in red:
//                              name@azimuth,elevation,zoom,right,up (the last three are optional;
//                              right and up move the picture, in fractions of the asset's radius)
//
// Each asset is drawn from 8 sides at 3 heights in Chromium (tests/gaps/). The game draws front faces
// only, so any pixel where a back face comes first is a hole. Exits 1 if an asset shows more than
// LIMIT such pixels in a view, or more than ALLOWED gives it, with the reason. Cloud-only (Playwright).
import { mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { collectProblems, launchChromium } from './lib/browser.mjs';
import { DRAFT_MODELS, draftModelsPlugin } from './lib/draft-models.mjs';
import { listGlbs } from './lib/gltf.mjs';
import { ROOT, startServer } from './lib/vite-server.mjs';

const LIMIT = 16; // of 400 x 400 pixels: slivers where two rounded pieces meet are fine
/** Open on purpose: [family/ or family/asset or a pattern, most pixels in a view, why]. The first that fits counts. */
const ALLOWED = [
  ['street/wall_lantern', 4000, 'hangs on a wall, which covers its open back'],
  ['street_far/wall_lantern_far', 4000, 'hangs on a wall, which covers its open back'],
  [/^street(_far)?\/wall_windows_/, 24000, 'windows that are put on a bare wall, which covers their open backs'],
  ['pipeline_test/DisplayBase', 800, 'the building stands on its opening'],
  ['vehicles/', 140, 'glass and wheel arches lie a centimetre proud of the body'],
  ['trees/', 260, 'snow lying along a branch has no underside'],
  ['trees_far/', 120, 'snow lying along a branch has no underside'],
  ['bridges/', 500, 'its ends lie against the streets'],
  ['landmarks/landmark_market', 60, 'its low roofs have no edges at their ends, which only shows from lower than the camera ever is'],
  ['yard/', 40, 'slivers under the brim of a hat, and between logs'],
  ['street_far/', 2400, 'thin boards and rails have no edges when they are seen from afar'],
  [/^park_far\/kiosk_/, 1100, 'the board over the counter has no back when it is seen from afar'],
  [/^\w+_far\//, 700, 'small parts have no edges and no undersides when they are seen from afar'],
  // From more than 260 m away, and then these 400 pixels are 90 at the most.
  [/^street_least\/wall_windows_/, 16000, 'windows that are put on a bare wall, which covers their open backs'],
  [/^(street|yard|vehicles)_least\//, 4000, 'thin boards have no edges, and trucks no floor, when they are seen from very far'],
  [/^\w+_least\//, 1300, 'eaves and parapets have no edges when they are seen from very far'],
];
/** Light versions, for seeing from afar, have no undersides (kit/catalogue.py): the camera looks down on them. */
const FROM_ABOVE = /^(?!trees).*_far$|_least$/;
const PAGES = 4;
// Not square-on: there, the rounding of two edges that meet can open a whole row of pixels at once.
const VIEWS = [10, 32, 58].flatMap((elevation) => [13, 58, 103, 148, 193, 238, 283, 328].map((azimuth) => ({ azimuth, elevation })));

const args = { only: null, show: [], all: false, zoom: 1 };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 1) {
  if (argv[i] === '--only') args.only = argv[++i].split(',');
  else if (argv[i] === '--show') args.show.push(argv[++i]);
  else if (argv[i] === '--zoom') args.zoom = Number(argv[++i]);
  else if (argv[i] === '--all') args.all = true;
  else throw new Error(`Unknown option ${argv[i]}`);
}

const families = listGlbs(DRAFT_MODELS)
  .map((path) => basename(path))
  .filter((file) => !args.only || args.only.includes(basename(file, '.glb')));
const server = await startServer({ plugins: [draftModelsPlugin()] });
const browser = await launchChromium();
const problems = [];

async function open() {
  const page = await browser.newPage({ viewport: { width: 1000, height: 1000 } });
  problems.push(collectProblems(page));
  await page.goto(`${server.url}tests/gaps/index.html`);
  await page.waitForFunction(() => window.__gaps?.ready === true, null, { timeout: 60_000 });
  return page;
}

const results = [];
try {
  const pages = [await open()]; // the first page load compiles the modules
  pages.push(...(await Promise.all(Array.from({ length: PAGES - 1 }, open))));
  const tasks = [];
  for (const file of families) {
    const names = await pages[0].evaluate((f) => window.__gaps.assets(f), file);
    for (let i = 0; i < names.length; i += 4) tasks.push({ file, names: names.slice(i, i + 4) });
  }
  let next = 0;
  await Promise.all(
    pages.map(async (page) => {
      while (next < tasks.length) {
        const task = tasks[next++];
        const family = basename(task.file, '.glb');
        const views = VIEWS.filter(({ elevation }) => !FROM_ABOVE.test(family) || elevation > 30);
        const found = await page.evaluate(([f, n, v]) => window.__gaps.check(f, n, v), [task.file, task.names, views]);
        for (const r of found) results.push({ ...r, family, views });
      }
    }),
  );
  if (args.show.length) mkdirSync(join(ROOT, 'shots', 'gaps'), { recursive: true });
  for (const request of args.show) {
    const [name, at = '0,10'] = request.split('@');
    const [azimuth, elevation, zoom = args.zoom, dx = 0, dy = 0] = at.split(',').map(Number);
    const family = results.find((r) => r.name === name)?.family;
    if (!family) throw new Error(`--show: no asset called ${name}`);
    await pages[0].evaluate(([f, n, v, z]) => window.__gaps.show(f, n, v, z), [`${family}.glb`, name, { azimuth, elevation, dx, dy }, zoom]);
    const path = join(ROOT, 'shots', 'gaps', `${name}-${azimuth}-${elevation}.png`);
    await pages[0].locator('#view').screenshot({ path });
    console.log(`  saved shots/gaps/${basename(path)}`);
  }
} finally {
  await browser.close();
  await server.close();
}

let bad = 0;
let onPurpose = 0;
results.sort((a, b) => Math.max(...b.red) - Math.max(...a.red));
for (const r of results) {
  const id = `${r.family}/${r.name}`;
  const worst = Math.max(...r.red);
  const [, most, why] = ALLOWED.find(([key]) => (key instanceof RegExp ? key.test(id) : key.endsWith('/') ? id.startsWith(key) : id === key)) ?? ['', LIMIT, ''];
  if (worst > most) bad += 1;
  else if (worst > LIMIT) onPurpose += 1;
  if (worst > most || args.all) {
    const at = r.red.map((red, i) => ({ red, ...r.views[i] })).filter((v) => v.red > LIMIT).sort((a, b) => b.red - a.red);
    const where = at.slice(0, 5).map((v) => `${v.red} px at ${v.azimuth},${v.elevation}`).join('; ') || `${worst} px`;
    console.log(`  ${worst > most ? 'GAP ' : 'ok  '} ${id}: ${where}${why && worst <= most ? ` (${why})` : ''}`);
  }
}
const noise = problems.flat();
for (const p of noise) console.log(`  ! ${p.kind}: ${p.text}`);
console.log(`check:gaps: ${results.length} assets from up to ${VIEWS.length} sides, ${bad} with see-through gaps, ${onPurpose} open on purpose${noise.length ? `, ${noise.length} console problems` : ''}`);
process.exit(bad || noise.length ? 1 : 0);
