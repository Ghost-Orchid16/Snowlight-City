// Start a Vite dev server or a production preview server programmatically (cloud tooling).
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * @param {{ mode?: 'dev' | 'preview', plugins?: import('vite').PluginOption[] }} [options]
 * @returns {Promise<{ url: string, close: () => Promise<void> }>}
 */
export async function startServer({ mode = 'dev', plugins = [] } = {}) {
  const vite = await import('vite');
  const common = {
    root: ROOT,
    configFile: join(ROOT, 'vite.config.ts'),
    logLevel: 'warn',
    // One per tool: two tools that start together would otherwise rebuild the same cache under each other.
    cacheDir: join(ROOT, '.cache', 'vite', basename(process.argv[1] ?? 'tool', '.mjs')),
    plugins,
  };
  if (mode === 'preview') {
    const server = await vite.preview({ ...common, preview: { host: '127.0.0.1', port: 4174, strictPort: false } });
    const url = server.resolvedUrls?.local?.[0];
    if (!url) throw new Error('vite preview did not report a URL');
    return { url, close: () => new Promise((resolve) => server.httpServer.close(() => resolve())) };
  }
  const server = await vite.createServer({ ...common, server: { host: '127.0.0.1', port: 5174, strictPort: false } });
  await server.listen();
  const url = server.resolvedUrls?.local?.[0];
  if (!url) throw new Error('vite dev server did not report a URL');
  return { url, close: () => server.close() };
}
