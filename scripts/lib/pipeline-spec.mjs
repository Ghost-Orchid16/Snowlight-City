// What the pipeline test asset must contain, computed from blender/assets/pipeline_test.json (the
// same file the Blender script builds from), plus a synthetic stand-in GLB for --self-test.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Document, Logger, TextureInfo } from '@gltf-transform/core';
import { encodePng } from './png.mjs';
import { ROOT } from './vite-server.mjs';

export const SPEC_PATH = join(ROOT, 'blender', 'assets', 'pipeline_test.json');
export const PALETTE_PATH = join(ROOT, 'blender', 'palette.json');
export const PIPELINE_ASSET = 'pipeline_test';

export function loadJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

/** Blender (x, y, z), Z up -> glTF (x, z, -y), Y up. The same conversion the Blender exporter applies. */
export function toGltf([x, y, z]) {
  return [x, z, -y];
}

export function addVec(a, b) {
  return a.map((v, i) => v + b[i]);
}

/** An axis-aligned Blender box (centre, size) as min/max in glTF space. */
export function gltfBox(center, size) {
  const c = toGltf(center);
  const s = [size[0], size[2], size[1]];
  return { min: c.map((v, i) => v - s[i] / 2), max: c.map((v, i) => v + s[i] / 2) };
}

export function inBox(point, box, tolerance) {
  return point.every((v, i) => v >= box.min[i] - tolerance && v <= box.max[i] + tolerance);
}

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** The shared palette atlas (blender/palette.json): swatch i sits at column i % size, row i / size from the top. */
export class PaletteInfo {
  constructor(data) {
    this.size = data.size;
    this.swatches = data.swatches;
    this.index = new Map(data.swatches.map((swatch, i) => [swatch.name, i]));
  }

  rgb(name) {
    const hex = this.swatches[this.indexOf(name)].hex.replace('#', '');
    return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  }

  linear(name) {
    return this.rgb(name).map((c) => srgbToLinear(c / 255));
  }

  indexOf(name) {
    const i = this.index.get(name);
    if (i === undefined) throw new Error(`unknown palette swatch "${name}"`);
    return i;
  }

  /** glTF UV (v measured down from the top of the image) of the centre of a swatch's texel. */
  uv(name) {
    const i = this.indexOf(name);
    return [((i % this.size) + 0.5) / this.size, (Math.floor(i / this.size) + 0.5) / this.size];
  }

  /** Swatch name under a glTF UV, or null for an unused texel. */
  swatchAt(u, v) {
    const clamp = (x) => Math.min(this.size - 1, Math.max(0, Math.floor(x * this.size)));
    return this.swatches[clamp(v) * this.size + clamp(u)]?.name ?? null;
  }
}

/** Everything the checks compare against, in glTF space. */
export function expectations(spec) {
  const block = spec.block;
  const sy = block.size[1];
  const front = -sy / 2;
  const [paneW, paneH] = block.window.size;
  const paneY = front - block.window.proud + block.window.depth / 2;
  const windows = block.windows.map((w) => ({
    seed: w.seed,
    box: gltfBox([w.x, paneY, w.z], [paneW, block.window.depth, paneH]),
    frontCenter: toGltf([w.x, front - block.window.proud, w.z]),
  }));

  const figure = spec.figure;
  const parts = new Map();
  for (const part of figure.parts) {
    const blenderPivot = addVec(part.pivot, figure.offset);
    parts.set(part.id, { id: part.id, name: part.name, pivot: toGltf(blenderPivot), blenderPivot, boxes: [] });
  }
  for (const piece of figure.boxes) {
    parts.get(piece.part).boxes.push({ swatch: piece.swatch, ...gltfBox(addVec(piece.center, figure.offset), piece.size) });
  }

  // A point on the front wall between the window columns and rows (for the browser colour check).
  const rows = [...new Set(block.windows.map((w) => w.z))].sort((a, b) => a - b);
  const wallPoint = toGltf([0, front, (rows[0] + rows[1]) / 2]);

  return {
    objects: { block: block.object, figure: figure.object },
    windows,
    parts,
    animatedPart: spec.animatedPart,
    markers: spec.markers.map((m) => ({ name: m.name, type: m.type, translation: toGltf(m.location) })),
    blockSwatches: { glass: block.window.swatch, other: [block.swatch, block.sill.swatch] },
    snowSwatch: 'snow',
    wallPoint,
    probes: spec.probes,
  };
}

// ---------------------------------------------------------------------------------------------
// Synthetic stand-in for the laptop's export (--self-test): built to the same conventions the
// Blender script follows (no bevels), so the tooling can be proven before the first round trip.

// Box faces (corner indices, counter-clockwise from outside) and normals, in Blender space.
const BOX_QUADS = [
  [0, 3, 2, 1],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [1, 2, 6, 5],
  [2, 3, 7, 6],
  [3, 0, 4, 7],
];
const BOX_NORMALS = [
  [0, 0, -1],
  [0, 0, 1],
  [0, -1, 0],
  [1, 0, 0],
  [0, 1, 0],
  [-1, 0, 0],
];

class PrimitiveData {
  constructor(extraTypes) {
    this.extraTypes = extraTypes; // { name: accessorType }
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.extras = Object.fromEntries(Object.keys(extraTypes).map((name) => [name, []]));
    this.indices = [];
    this.count = 0;
  }

  /** Add a Blender-space box with a glTF UV and constant extra-attribute values. */
  box(center, size, uv, values) {
    const [cx, cy, cz] = center;
    const [hx, hy, hz] = size.map((s) => s / 2);
    const corners = [
      [cx - hx, cy - hy, cz - hz],
      [cx + hx, cy - hy, cz - hz],
      [cx + hx, cy + hy, cz - hz],
      [cx - hx, cy + hy, cz - hz],
      [cx - hx, cy - hy, cz + hz],
      [cx + hx, cy - hy, cz + hz],
      [cx + hx, cy + hy, cz + hz],
      [cx - hx, cy + hy, cz + hz],
    ];
    BOX_QUADS.forEach((quad, face) => {
      const base = this.count;
      for (const corner of quad) {
        this.positions.push(...toGltf(corners[corner]));
        this.normals.push(...toGltf(BOX_NORMALS[face]));
        this.uvs.push(...uv);
        for (const name of Object.keys(this.extraTypes)) this.extras[name].push(...values[name]);
        this.count += 1;
      }
      this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    });
  }

  toPrimitive(document, buffer, material) {
    const accessor = (type, array) => document.createAccessor().setType(type).setArray(array).setBuffer(buffer);
    const primitive = document
      .createPrimitive()
      .setMaterial(material)
      .setIndices(accessor('SCALAR', new Uint16Array(this.indices)))
      .setAttribute('POSITION', accessor('VEC3', new Float32Array(this.positions)))
      .setAttribute('NORMAL', accessor('VEC3', new Float32Array(this.normals)))
      .setAttribute('TEXCOORD_0', accessor('VEC2', new Float32Array(this.uvs)));
    for (const [name, type] of Object.entries(this.extraTypes)) {
      primitive.setAttribute(name, accessor(type, new Float32Array(this.extras[name])));
    }
    return primitive;
  }
}

/** Build the synthetic pipeline_test.glb bytes. */
export async function buildSyntheticPipelineGlb(io, spec, paletteData) {
  const palette = new PaletteInfo(paletteData);
  const document = new Document().setLogger(new Logger(Logger.Verbosity.WARN));
  const buffer = document.createBuffer();

  // Palette atlas, as palette.py builds it: swatches row-major from the top-left, unused texels magenta.
  const size = palette.size;
  const rgba = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i += 1) {
    const rgb = i < palette.swatches.length ? palette.rgb(palette.swatches[i].name) : [255, 0, 255];
    rgba.set([...rgb, 255], i * 4);
  }
  const texture = document.createTexture('palette').setImage(encodePng(size, size, rgba)).setMimeType('image/png');
  const paletteMaterial = document
    .createMaterial('M_Palette')
    .setBaseColorTexture(texture)
    .setRoughnessFactor(0.82)
    .setMetallicFactor(0);
  paletteMaterial
    .getBaseColorTextureInfo()
    .setMagFilter(TextureInfo.MagFilter.NEAREST)
    .setMinFilter(TextureInfo.MinFilter.NEAREST);
  const snowMaterial = document
    .createMaterial('M_Snow')
    .setBaseColorFactor([...palette.linear('snow'), 1])
    .setRoughnessFactor(0.75)
    .setMetallicFactor(0);

  // Block: walls, panes and sills on the palette; the snow cap on M_Snow (a second primitive).
  const block = spec.block;
  const probes = spec.probes;
  const blockTypes = { _WINDOW: 'VEC2', TEXCOORD_1: 'VEC2' };
  const plain = { _WINDOW: [0, 0], TEXCOORD_1: [0, 1] }; // Blender UVWindow (0, 0), V flipped on export
  const walls = new PrimitiveData(blockTypes);
  const snow = new PrimitiveData(blockTypes);
  const [sx, sy, sz] = block.size;
  walls.box([0, 0, sz / 2], [sx, sy, sz], palette.uv(block.swatch), plain);
  const front = -sy / 2;
  const [paneW, paneH] = block.window.size;
  for (const w of block.windows) {
    const glass = { _WINDOW: [1, w.seed], TEXCOORD_1: [1, 1 - w.seed] };
    const paneY = front - block.window.proud + block.window.depth / 2;
    walls.box([w.x, paneY, w.z], [paneW, block.window.depth, paneH], palette.uv(block.window.swatch), glass);
    const sillDepth = block.sill.proud + 0.04;
    walls.box(
      [w.x, front - block.sill.proud + sillDepth / 2, w.z - paneH / 2 - block.sill.height / 2],
      [block.sill.width, sillDepth, block.sill.height],
      palette.uv(block.sill.swatch),
      plain,
    );
  }
  const cap = block.snowCap;
  snow.box(
    [0, 0, sz + cap.thickness / 2],
    [sx + 2 * cap.overhang, sy + 2 * cap.overhang, cap.thickness],
    palette.uv('snow'),
    plain,
  );
  const blockMesh = document
    .createMesh(block.object)
    .addPrimitive(walls.toPrimitive(document, buffer, paletteMaterial))
    .addPrimitive(snow.toPrimitive(document, buffer, snowMaterial));

  // Figure: six parts carrying _PART = (id, pivot in glTF space) and the probe attributes.
  const figure = spec.figure;
  const pivots = new Map(figure.parts.map((p) => [p.id, toGltf(addVec(p.pivot, figure.offset))]));
  const figureData = new PrimitiveData({ _PART: 'VEC4', [probes.figurePartId]: 'SCALAR', [probes.figurePivot]: 'VEC3' });
  for (const piece of figure.boxes) {
    const pivot = pivots.get(piece.part);
    figureData.box(addVec(piece.center, figure.offset), piece.size, palette.uv(piece.swatch), {
      _PART: [piece.part, ...pivot],
      [probes.figurePartId]: [piece.part],
      [probes.figurePivot]: pivot,
    });
  }
  const figureMesh = document.createMesh(figure.object).addPrimitive(figureData.toPrimitive(document, buffer, paletteMaterial));

  const scene = document.createScene('Scene');
  scene.addChild(document.createNode(block.object).setMesh(blockMesh));
  scene.addChild(document.createNode(figure.object).setMesh(figureMesh));
  for (const marker of spec.markers) {
    scene.addChild(document.createNode(marker.name).setTranslation(toGltf(marker.location)).setExtras({ marker: marker.type }));
  }
  document.getRoot().setDefaultScene(scene);
  return io.writeBinary(document);
}
