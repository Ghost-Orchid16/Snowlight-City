// Check the river of the night table (look step 9) and that of the city (Phase 1) without a browser.
//
//   npm run check:water    every lane of ice floes leads out of the city; no floe ever touches another one,
//                          a rock or a bank; and the floes are as wide as their models
//
// Cloud-only: it runs the game's own TypeScript through Vite.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createServer } from 'vite';
import { ROOT } from './lib/vite-server.mjs';

const problems = [];
const vite = await createServer({ root: ROOT, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } });
const load = (file) => vite.ssrLoadModule(`/src/world/${file}.ts`);

/** `field`: where the floes come up and sink. `slowest`: seconds that one may take on its way. */
async function check({ FLOES, LANES, RIVER, POND, field, slowest }) {
  const { floeSpot, layFloes } = await load('floes');
  const { Shore } = await load('shore');
  const shore = new Shore({ rivers: [RIVER], ponds: [POND] });
  const floes = layFloes(shore, LANES, field);
  const wide = floes.map(({ model }) => FLOES[model][1]);

  // The drafts say how wide the models really are (`npm run draft`).
  const drafts = join(ROOT, '.cache/draft/export/water.glb');
  if (existsSync(drafts)) {
    const glb = readFileSync(drafts);
    const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
    for (const [name, half] of FLOES) {
      const node = json.nodes.find((n) => n.name === name);
      if (!node) { problems.push(`${name}: there is no such model`); continue; }
      let most = 0;
      for (const { attributes } of json.meshes[node.mesh].primitives) {
        const { bufferView, byteOffset = 0, count } = json.accessors[attributes.POSITION];
        const view = json.bufferViews[bufferView];
        const start = 28 + glb.readUInt32LE(12) + (view.byteOffset ?? 0) + byteOffset;
        for (let i = 0; i < count; i += 1) {
          const at = start + i * (view.byteStride ?? 12);
          most = Math.max(most, Math.hypot(glb.readFloatLE(at), glb.readFloatLE(at + 8)));
        }
      }
      if (most > half + 0.06) problems.push(`${name}: reaches ${most.toFixed(2)} m from its middle, not ${half}`);
    }
  } else console.log('(no draft models: their widths are not checked)');

  LANES.forEach((plan, n) => {
    const own = floes.findIndex((_, i) => i === LANES.slice(0, n).reduce((sum, { floes: f }) => sum + f.length, 0));
    const { points, seconds } = floes[own].lane;
    if (seconds > slowest) problems.push(`lane ${n}: a floe gets stuck in it`);
    const widest = Math.max(...plan.floes.map(([model]) => FLOES[model][1]));
    let bank = Infinity;
    let rock = Infinity;
    for (let k = 0; k < points.length; k += 2) {
      bank = Math.min(bank, shore.at(points[k], points[k + 1]).out);
      for (const [x, z, r] of RIVER.rocks ?? []) rock = Math.min(rock, Math.hypot(points[k] - x, points[k + 1] - z) - r);
    }
    if (bank < widest) problems.push(`lane ${n}: comes within ${bank.toFixed(2)} m of a bank, but its widest floe needs ${widest}`);
    if (rock < widest) problems.push(`lane ${n}: comes within ${rock.toFixed(2)} m of a rock, but its widest floe needs ${widest}`);
    console.log(`lane ${n}: ${plan.floes.length} floes, ${seconds} s, ${bank.toFixed(2)} m from the banks, ${rock.toFixed(2)} m from the rocks`);
  });

  let least = Infinity;
  let when = '';
  const order = [...floes.keys()];
  const widest = Math.max(...wide);
  const longest = Math.max(...floes.map(({ lane }) => lane.seconds));
  for (let time = 0; time < 4 * longest; time += 0.5) {
    const spots = floes.map((floe) => floeSpot(floe, time));
    order.sort((a, b) => spots[a][0] - spots[b][0]); // down the river: only floes at about the same place can touch
    for (let n = 1; n < order.length; n += 1) {
      const i = order[n];
      for (let m = n - 1; m >= 0 && spots[i][0] - spots[order[m]][0] < 2 * widest + least; m -= 1) {
        const j = order[m];
        const gap = Math.hypot(spots[i][0] - spots[j][0], spots[i][1] - spots[j][1]) - wide[i] - wide[j];
        if (gap < least) { least = gap; when = `floes ${j} and ${i} after ${time} s`; }
      }
    }
  }
  console.log(`closest: ${(100 * least).toFixed(0)} cm between ${when}`);
  if (least < 0) problems.push(`${when} touch`);
}

try {
  const table = await load('table');
  console.log('the night table');
  await check({ ...table, field: table.TABLE, slowest: 600 });
  const [city, land] = [await load('city'), await load('land')];
  console.log('the city');
  await check({ ...land, FLOES: city.FLOES, LANES: city.FLOE_LANES, field: city.FLOE_FIELD, slowest: 4500 });
} finally {
  await vite.close();
}

for (const problem of problems) console.error(`  ! ${problem}`);
console.log(problems.length ? `check:water: FAILED (${problems.length} problems)` : 'check:water: OK');
process.exit(problems.length ? 1 : 0);
