// glTF helpers for the cloud tooling: one configured reader/writer, the optimise step used by
// `npm run models`, and the Khronos glTF validator.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join, relative } from 'node:path';
import { Logger, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { dedup, prune, quantize, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { ROOT } from './vite-server.mjs';

export const MANIFEST_VERSION = 1;

/** Where the kit writes its models (`npm run draft`). */
export const KIT_EXPORT = join(ROOT, '.cache', 'draft', 'export');

/** What the game ships: the laptop's Blender exports if there are any, or else what the kit has built. */
export function modelSource() {
  const laptop = join(ROOT, 'blender', 'export');
  return listGlbs(laptop).length ? { dir: laptop, kit: false } : { dir: KIT_EXPORT, kit: true };
}

/** Steps to a metre that positions are rounded to: finer than a pixel at the closest zoom, and a fifth less to download. */
const POSITION_STEPS = 1024;

/** Only UVs are quantized (12-bit). See optimizeDocument for why positions and custom attributes are not. */
const QUANTIZE_PATTERN = /^TEXCOORD_\d+$/;

/** A NodeIO that reads and writes everything three.js understands, including meshopt. */
export async function createIO() {
  await MeshoptDecoder.ready;
  await MeshoptEncoder.ready;
  return new NodeIO()
    .setLogger(new Logger(Logger.Verbosity.WARN))
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
}

/**
 * Web optimisation, in place. Equivalent to gltf-transform's meshopt() ("high" level, the CLI
 * default) with one deliberate difference: vertex POSITIONS ARE NOT QUANTIZED.
 *
 * Quantizing positions moves an offset and scale onto each mesh's node, so mesh-local space no
 * longer matches the Blender mesh space that _PART pivots are written in: shader animation would
 * rotate parts about the wrong point, and baking meshes for instancing would get harder. Custom
 * attributes stay float too (exact window seeds and pivots); meshopt still compresses them all.
 * Positions are only rounded to a millimetre, as floats: digits beyond that are noise that does not compress.
 *
 * Safe for our conventions: no simplify, no join/flatten/instance (object names and transforms
 * stay), and prune keeps empty marker nodes (keepLeaves), custom attributes and extras.
 */
export async function optimizeDocument(document) {
  const primitives = document.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives());
  for (const accessor of new Set(primitives.map((primitive) => primitive.getAttribute('POSITION')))) {
    accessor.setArray(accessor.getArray().map((v) => Math.round(v * POSITION_STEPS) / POSITION_STEPS));
  }
  await document.transform(
    dedup({ keepUniqueNames: true }),
    prune({ keepLeaves: true, keepAttributes: true, keepIndices: true, keepSolidTextures: true, keepExtras: true }),
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    quantize({ pattern: QUANTIZE_PATTERN, patternTargets: QUANTIZE_PATTERN, quantizeTexcoord: 12 }),
  );
  // The FILTER method stores normals octahedral-encoded as 8-bit, which needs KHR_mesh_quantization.
  document.createExtension(KHRMeshQuantization).setRequired(true);
  document
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
}

export function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function listGlbs(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith('.glb'))
    .sort()
    .map((name) => join(dir, name));
}

export function readManifest(path) {
  if (!existsSync(path)) return { version: MANIFEST_VERSION, models: {} };
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function repoRelative(path) {
  return relative(ROOT, path).split('\\').join('/');
}

/**
 * Optimise every GLB in srcDir (but those named in `skip`) into outDir and rewrite outDir/manifest.json.
 * Removes outputs that the previous manifest listed but whose source GLB is gone (never other files).
 */
export async function buildModels({ srcDir, outDir, skip = [], log = console.log }) {
  const io = await createIO();
  const manifestPath = join(outDir, 'manifest.json');
  const previous = readManifest(manifestPath);
  const manifest = { version: MANIFEST_VERSION, models: {} };
  mkdirSync(outDir, { recursive: true });

  /** What models say about themselves (lamps, smoke, the shade on the ground). The lightest version says it too: the city begins with that one. */
  const said = new Map();
  const sources = listGlbs(srcDir).filter((path) => !skip.includes(basename(path, '.glb')));
  for (const source of sources) {
    const name = basename(source, '.glb');
    const sourceBytes = readFileSync(source);
    const document = await io.readBinary(new Uint8Array(sourceBytes));
    for (const node of document.getRoot().listNodes()) {
      if (!name.endsWith('_least')) said.set(node.getName(), node.getExtras());
      else node.setExtras({ ...said.get(node.getName().replace(/_least$/, '')), ...node.getExtras() });
    }
    await optimizeDocument(document);
    const output = await io.writeBinary(document);
    const file = `${name}.glb`;
    writeFileSync(join(outDir, file), output);
    manifest.models[name] = {
      file,
      bytes: output.byteLength,
      source: repoRelative(source),
      sourceBytes: sourceBytes.byteLength,
      sourceSha256: sha256(sourceBytes),
    };
    const saved = 100 - (100 * output.byteLength) / sourceBytes.byteLength;
    log(
      `  ${name.padEnd(28)} ${(sourceBytes.byteLength / 1024).toFixed(1).padStart(8)} kB -> ` +
        `${(output.byteLength / 1024).toFixed(1).padStart(8)} kB (${saved.toFixed(0)}% smaller)`,
    );
  }

  for (const [name, entry] of Object.entries(previous.models ?? {})) {
    if (manifest.models[name]) continue;
    const stale = join(outDir, basename(entry.file));
    if (existsSync(stale) && statSync(stale).isFile()) {
      unlinkSync(stale);
      log(`  removed ${repoRelative(stale)} (its source is gone)`);
    }
  }

  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return { manifest, manifestPath, count: sources.length };
}

/** Load the Khronos validator that @gltf-transform/cli depends on, or null if it is missing. */
function loadValidator() {
  try {
    return createRequire(join(ROOT, 'node_modules', '@gltf-transform', 'cli', 'package.json'))('gltf-validator');
  } catch {
    return null;
  }
}

/**
 * Run the Khronos glTF validator. It does not understand EXT_meshopt_compression, so compressed
 * files are validated as a decoded copy (same content, uncompressed buffers).
 * Returns null if the validator is not installed.
 */
export async function validateGlb(io, bytes, uri) {
  const validator = loadValidator();
  if (!validator) return null;
  let data = new Uint8Array(bytes);
  let decoded = false;
  const document = await io.readBinary(data);
  const meshopt = document
    .getRoot()
    .listExtensionsUsed()
    .find((extension) => extension.extensionName === 'EXT_meshopt_compression');
  if (meshopt) {
    meshopt.dispose();
    data = await io.writeBinary(document);
    decoded = true;
  }
  const report = await validator.validateBytes(data, { uri, maxIssues: 100, writeTimestamp: false });
  const messages = report.issues.messages ?? [];
  return {
    decoded,
    errors: report.issues.numErrors,
    warnings: report.issues.numWarnings,
    infos: report.issues.numInfos,
    hints: report.issues.numHints,
    messages: messages.map((m) => ({ code: m.code, severity: m.severity, message: m.message, pointer: m.pointer })),
  };
}
