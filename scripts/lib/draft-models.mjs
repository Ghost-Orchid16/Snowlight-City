// Serve the kit's cloud drafts (.cache/draft/models, written by `npm run draft`) in place of
// public/models, for `npm run shoot -- --draft`. Drafts are previews only: never committed or shipped.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { join, normalize } from 'node:path';
import { ROOT } from './vite-server.mjs';

export const DRAFT_MODELS = join(ROOT, '.cache', 'draft', 'models');

const TYPES = { '.glb': 'model/gltf-binary', '.json': 'application/json' };

function middleware(req, res, next) {
  const url = (req.url ?? '').split('?')[0];
  const match = /^\/models\/([^/]+)$/.exec(url);
  if (!match) return next();
  const file = normalize(join(DRAFT_MODELS, decodeURIComponent(match[1])));
  if (!file.startsWith(DRAFT_MODELS) || !existsSync(file) || !statSync(file).isFile()) {
    res.statusCode = 404;
    return res.end('not a draft model');
  }
  const type = TYPES[file.slice(file.lastIndexOf('.'))] ?? 'application/octet-stream';
  res.setHeader('Content-Type', type);
  res.setHeader('Cache-Control', 'no-store');
  return createReadStream(file).pipe(res);
}

/** Vite plugin: /models/* comes from the draft folder (dev and preview servers). */
export function draftModelsPlugin() {
  if (!existsSync(join(DRAFT_MODELS, 'manifest.json'))) {
    throw new Error('No drafts yet: run `npm run draft` first.');
  }
  return {
    name: 'snowlight:draft-models',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
