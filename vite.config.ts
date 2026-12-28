import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { defineConfig, type Plugin } from 'vite';
import { GAME_NAME } from './src/config/game';

/**
 * The game's name lives in one constant (src/config/game.ts).
 * This fills every {{GAME_NAME}} placeholder in the HTML entry pages from it.
 */
function gameNamePlugin(): Plugin {
  return {
    name: 'snowlight:game-name',
    transformIndexHtml(html) {
      return html.replaceAll('{{GAME_NAME}}', GAME_NAME);
    },
  };
}

/** Packs the models in the finished build: less than half as much to download, and not every server would do it. src/core/assets.ts unpacks them. */
function packModelsPlugin(): Plugin {
  let models = '';
  return {
    name: 'snowlight:pack-models',
    apply: 'build',
    configResolved: ({ root, build }) => {
      models = join(root, build.outDir, 'models');
    },
    closeBundle() {
      for (const file of readdirSync(models)) {
        if (file.endsWith('.glb')) writeFileSync(join(models, file), gzipSync(readFileSync(join(models, file)), { level: 9 }));
      }
    },
  };
}

export default defineConfig({
  plugins: [gameNamePlugin(), packModelsPlugin()],
  build: {
    target: 'es2022',
    sourcemap: false,
    // three.js alone is ~700 kB minified; real budget checks live in scripts/check-dist.mjs.
    chunkSizeWarningLimit: 1500,
  },
  server: {
    port: 5173,
  },
});
