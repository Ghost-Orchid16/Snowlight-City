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

export default defineConfig({
  plugins: [gameNamePlugin()],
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
