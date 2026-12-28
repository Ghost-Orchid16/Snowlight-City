// Put the city's models into the game.
//
//   npm run draft && npm run models
//
// Takes what the kit has built (.cache/draft/export), or the laptop's Blender exports (blender/export) if there
// are any, writes public/models/*.glb with meshopt compression and rewrites public/models/manifest.json, which
// the game reads to know which models exist. No simplification; custom attributes, extras and marker nodes are
// kept (see lib/gltf.mjs).
import { join } from 'node:path';
import { buildModels, modelSource, repoRelative } from './lib/gltf.mjs';
import { PIPELINE_ASSET } from './lib/pipeline-spec.mjs';
import { ROOT } from './lib/vite-server.mjs';

const { dir: srcDir, kit } = modelSource();
const outDir = join(ROOT, 'public', 'models');

console.log(`models: ${repoRelative(srcDir)}/*.glb -> ${repoRelative(outDir)}/`);
const { count, manifestPath } = await buildModels({ srcDir, outDir, skip: kit ? [PIPELINE_ASSET] : [] }); // it is there for tests only
if (count === 0) console.log('models: nothing to take. Run `npm run draft` first.');
console.log(`models: wrote ${repoRelative(manifestPath)} (${count} model${count === 1 ? '' : 's'})`);
