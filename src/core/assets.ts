/**
 * Model loading (docs/SPEC.md §4, §12).
 *
 * `public/models/manifest.json` lists the optimised GLBs that exist (written by `npm run models`).
 * A model that is not in the manifest yet, or fails to load, falls back to its in-code
 * placeholder, so the game always runs while Blender builds are pending.
 */
import { FileLoader, LoadingManager, NearestFilter, type Material, type Mesh, type Object3D } from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { events } from './events';

export interface ManifestEntry {
  file: string;
  bytes: number;
  /** Repo path of the raw Blender export this was optimised from. */
  source?: string;
  sourceSha256?: string;
}

export interface ModelManifest {
  version: number;
  models: Record<string, ManifestEntry>;
}

export interface LoadedModel {
  name: string;
  root: Object3D;
  source: 'glb' | 'placeholder';
  gltf: GLTF | null;
}

export type PlaceholderFactory = () => Object3D;

const BASE = import.meta.env.BASE_URL;

export class Assets {
  readonly manager = new LoadingManager();
  private readonly files: FileLoader;
  private readonly loader: GLTFLoader;
  private manifest: ModelManifest = { version: 1, models: {} };
  private readonly placeholders = new Map<string, PlaceholderFactory>();
  private readonly gltfCache = new Map<string, Promise<GLTF>>();

  constructor() {
    this.files = new FileLoader(this.manager).setResponseType('arraybuffer');
    this.loader = new GLTFLoader(this.manager);
    this.loader.setMeshoptDecoder(MeshoptDecoder);
    this.manager.onProgress = (url, loaded, total) => events.emit('assets:progress', { url, loaded, total });
  }

  /** Read the model manifest. Call once before loading models. */
  async init(): Promise<void> {
    const response = await fetch(`${BASE}models/manifest.json`, { cache: 'no-cache' });
    if (!response.ok) throw new Error(`models/manifest.json: HTTP ${response.status}`);
    this.manifest = (await response.json()) as ModelManifest;
  }

  /** Names of the models that have an optimised GLB. */
  builtModels(): string[] {
    return Object.keys(this.manifest.models);
  }

  isBuilt(name: string): boolean {
    return name in this.manifest.models;
  }

  registerPlaceholder(name: string, factory: PlaceholderFactory): void {
    this.placeholders.set(name, factory);
  }

  /** Load a model by name: its GLB if built, else its placeholder. Each call returns a new clone. */
  async model(name: string): Promise<LoadedModel> {
    const entry = this.manifest.models[name];
    if (!entry) {
      console.info(`[assets] ${name}: no GLB built yet, using the in-code placeholder.`);
      events.emit('assets:fallback', { name, reason: 'not-built' });
      return this.placeholder(name);
    }
    try {
      const gltf = await this.loadGltf(`${BASE}models/${entry.file}`);
      const root = gltf.scene.clone(true);
      preparePaletteTextures(root);
      return { name, root, source: 'glb', gltf };
    } catch (error) {
      console.error(`[assets] ${name}: failed to load ${entry.file}; using the in-code placeholder.`, error);
      events.emit('assets:fallback', { name, reason: 'load-failed' });
      return this.placeholder(name);
    }
  }

  private loadGltf(url: string): Promise<GLTF> {
    let pending = this.gltfCache.get(url);
    if (!pending) {
      pending = this.files.loadAsync(url).then((bytes) => unpack(bytes as ArrayBuffer)).then((glb) => this.loader.parseAsync(glb, `${BASE}models/`));
      this.gltfCache.set(url, pending);
    }
    return pending;
  }

  private placeholder(name: string): LoadedModel {
    const factory = this.placeholders.get(name);
    if (!factory) throw new Error(`[assets] "${name}" has no GLB and no placeholder registered.`);
    const root = factory();
    root.userData.placeholder = true;
    return { name, root, source: 'placeholder', gltf: null };
  }
}

/** The build packs the models with gzip (vite.config.ts); in development they come as they are. */
async function unpack(bytes: ArrayBuffer): Promise<ArrayBuffer> {
  const [first, second] = new Uint8Array(bytes);
  if (first !== 0x1f || second !== 0x8b) return bytes;
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

/**
 * The shared palette atlas has one texel per colour swatch and every face samples a texel centre.
 * Nearest filtering without mipmaps keeps colours exact at every zoom level (mipmaps would blend
 * neighbouring swatches at a distance).
 */
export function preparePaletteTextures(root: Object3D): void {
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    const materials: Material[] = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      const map = (material as Material & { map?: import('three').Texture | null }).map;
      if (!map) continue;
      const isPalette = /palette/i.test(map.name) || /palette/i.test(material.name);
      if (!isPalette) continue;
      map.minFilter = NearestFilter;
      map.magFilter = NearestFilter;
      map.generateMipmaps = false;
      map.needsUpdate = true;
    }
  });
}
