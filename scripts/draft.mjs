// Cloud drafts of the geometry kit's models, without Blender.
//
//   npm run draft
//   npm run draft -- --only trees,street   rebuild only these families (the other drafts stay)
//
// Runs blender/draft.py with Python 3 (the same kit code Blender runs on the laptop), which writes
// .cache/draft/export/*.glb, then optimises them exactly like `npm run models` into
// .cache/draft/models/. `npm run shoot -- --draft` screenshots them. Drafts are for previews and
// checks only: never committed, never shipped. The laptop build stays the real asset.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { buildModels, repoRelative } from './lib/gltf.mjs';
import { findPython } from './lib/python.mjs';
import { ROOT } from './lib/vite-server.mjs';

const exportDir = join(ROOT, '.cache', 'draft', 'export');
const modelsDir = join(ROOT, '.cache', 'draft', 'models');

const python = findPython();
if (!python) {
  console.error('draft: Python 3 was not found.');
  process.exit(1);
}
const result = spawnSync(python, [join(ROOT, 'blender', 'draft.py'), '--out', exportDir, ...process.argv.slice(2)], { stdio: 'inherit' });
if (result.status !== 0) process.exit(result.status ?? 1);

console.log(`draft: ${repoRelative(exportDir)}/*.glb -> ${repoRelative(modelsDir)}/`);
await buildModels({ srcDir: exportDir, outDir: modelsDir });
