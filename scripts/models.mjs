// Optimise the laptop's Blender exports for the web.
//
//   npm run models
//
// Reads blender/export/*.glb (committed by the laptop), writes public/models/*.glb with meshopt
// compression and rewrites public/models/manifest.json, which the game reads to know which models
// exist. No simplification; custom attributes, extras and marker nodes are kept (see lib/gltf.mjs).
// Runs anywhere with Node (cloud or laptop); it does not need Blender.
import { join } from 'node:path';
import { buildModels, repoRelative } from './lib/gltf.mjs';
import { ROOT } from './lib/vite-server.mjs';

const srcDir = join(ROOT, 'blender', 'export');
const outDir = join(ROOT, 'public', 'models');

console.log(`models: ${repoRelative(srcDir)}/*.glb -> ${repoRelative(outDir)}/`);
const { count, manifestPath } = await buildModels({ srcDir, outDir });
if (count === 0) {
  console.log('models: no Blender exports yet. The game uses its in-code placeholders until the laptop build is pushed.');
}
console.log(`models: wrote ${repoRelative(manifestPath)} (${count} model${count === 1 ? '' : 's'})`);
