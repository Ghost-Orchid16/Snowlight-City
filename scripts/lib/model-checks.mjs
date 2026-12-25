// Static GLB checks with gltf-transform (no browser): general rules for every model, plus the
// detailed attribute checks for the pipeline test asset. Results go into a Report.
import { decodePng } from './png.mjs';
import { inBox, toGltf } from './pipeline-spec.mjs';

export class Report {
  constructor(title) {
    this.title = title;
    this.items = [];
  }

  add(status, name, detail = '') {
    this.items.push({ status, name, detail });
    return status !== 'fail';
  }

  pass(name, detail) {
    return this.add('pass', name, detail);
  }

  fail(name, detail) {
    return this.add('fail', name, detail);
  }

  warn(name, detail) {
    return this.add('warn', name, detail);
  }

  info(name, detail) {
    return this.add('info', name, detail);
  }

  check(ok, name, passDetail, failDetail = passDetail) {
    return ok ? this.pass(name, passDetail) : this.fail(name, failDetail);
  }

  count(status) {
    return this.items.filter((item) => item.status === status).length;
  }
}

// --- small helpers ---------------------------------------------------------------------------------

const COMPONENT = { 5120: 'i8', 5121: 'u8', 5122: 'i16', 5123: 'u16', 5125: 'u32', 5126: 'f32' };
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const POS_TOLERANCE = 0.005;

function applyMatrix(m, [x, y, z]) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ];
}

function isIdentity(m) {
  return m.every((v, i) => Math.abs(v - IDENTITY[i]) < 1e-6);
}

function near(a, b, eps) {
  return a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= eps);
}

function fmt(v) {
  return `(${v.map((x) => (Math.abs(x) < 5e-4 ? 0 : x).toFixed(3)).join(', ')})`;
}

function unique(values) {
  return [...new Set(values)];
}

function readElements(accessor) {
  const size = accessor.getElementSize();
  return Array.from({ length: accessor.getCount() }, (_, i) => accessor.getElement(i, new Array(size)));
}

export function describeAccessor(accessor) {
  const type = `${accessor.getType()} ${COMPONENT[accessor.getComponentType()] ?? '?'}`;
  return `${type}${accessor.getNormalized() ? ' normalized' : ''} x${accessor.getCount()}`;
}

function findSemantic(primitive, pattern) {
  return primitive.listSemantics().find((semantic) => pattern.test(semantic)) ?? null;
}

function meshNodes(document) {
  return document
    .getRoot()
    .listNodes()
    .filter((node) => node.getMesh());
}

function triangleCount(primitive) {
  if (primitive.getMode() !== 4) return 0;
  const indices = primitive.getIndices();
  return (indices ? indices.getCount() : primitive.getAttribute('POSITION').getCount()) / 3;
}

// --- general checks (every model) -------------------------------------------------------------------

/**
 * @param {Report} report
 * @param {{ document: import('@gltf-transform/core').Document, validation: any, palette: any, optimised: boolean }} options
 */
export function checkGeneral(report, { document, validation, palette, optimised, kit = false }) {
  const root = document.getRoot();

  if (validation === false) {
    // The validator could not run on this file; the caller has already reported why.
  } else if (!validation) {
    report.warn('glTF validator', 'not installed (it comes with @gltf-transform/cli); skipped');
  } else {
    const where = validation.decoded ? ' (on a decoded copy: the validator cannot read meshopt)' : '';
    const errors = validation.messages.filter((m) => m.severity === 0);
    report.check(
      validation.errors === 0,
      'glTF validator',
      `0 errors, ${validation.warnings} warnings, ${validation.infos} infos${where}`,
      `${validation.errors} errors${where}: ${errors
        .slice(0, 5)
        .map((m) => `${m.code} ${m.pointer ?? ''} ${m.message}`)
        .join(' | ')}`,
    );
    const warnings = validation.messages.filter((m) => m.severity === 1);
    if (warnings.length) {
      report.warn('glTF validator warnings', warnings.slice(0, 6).map((m) => `${m.code} ${m.pointer ?? ''}`).join(' | '));
    }
  }

  const meshes = root.listMeshes();
  const triangles = meshes.flatMap((mesh) => mesh.listPrimitives()).reduce((sum, p) => sum + triangleCount(p), 0);
  const materials = root.listMaterials().map((m) => m.getName() || '(unnamed)');
  report.info('contents', `${meshes.length} meshes, ${triangles} triangles, materials: ${materials.join(', ') || 'none'}`);

  const moved = meshNodes(document).filter((node) => !isIdentity(node.getWorldMatrix()));
  const movedDetail = `${moved.map((n) => n.getName()).join(', ')} carry a transform (convention: identity, geometry in mesh space)`;
  if (moved.length === 0) report.pass('mesh node transforms', `all ${meshNodes(document).length} mesh nodes are identity`);
  else if (optimised) report.fail('mesh node transforms', `${movedDetail}; was POSITION quantized?`);
  else report.warn('mesh node transforms', movedDetail);

  checkMarkerNaming(report, document);
  checkAttributeShapes(report, document);
  checkShade(report, document, kit);
  checkPalette(report, document, palette);

  if (optimised) {
    const used = root.listExtensionsUsed().map((e) => e.extensionName);
    report.check(used.includes('EXT_meshopt_compression'), 'meshopt compression', `extensions: ${used.join(', ')}`);
    const quantized = meshes
      .flatMap((mesh) => mesh.listPrimitives())
      .filter((p) => p.getAttribute('POSITION')?.getComponentType() !== 5126);
    report.check(
      quantized.length === 0,
      'positions kept as float',
      'POSITION stays f32, so mesh space and attribute pivots still match',
      `${quantized.length} primitives have quantized POSITION`,
    );
  }
}

function checkMarkerNaming(report, document) {
  const markers = document
    .getRoot()
    .listNodes()
    .filter((node) => node.getName().startsWith('MK_') || node.getExtras()?.marker !== undefined);
  if (!markers.length) {
    report.info('markers', 'none in this model');
    return;
  }
  const bad = [];
  const types = {};
  for (const node of markers) {
    const match = /^MK_([a-z0-9]+)_(\d{3})$/.exec(node.getName());
    const type = node.getExtras()?.marker;
    if (!match || type !== match[1] || node.getMesh()) bad.push(`${node.getName()} (extras.marker=${JSON.stringify(type)})`);
    else types[type] = (types[type] ?? 0) + 1;
  }
  const summary = Object.entries(types)
    .map(([type, n]) => `${n} ${type}`)
    .join(', ');
  report.check(bad.length === 0, 'marker nodes', `${markers.length} named MK_<type>_<nnn> with matching extras (${summary})`, `bad markers: ${bad.join(', ')}`);
}

function checkAttributeShapes(report, document) {
  const custom = new Map();
  const wrong = [];
  for (const mesh of document.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      for (const semantic of primitive.listSemantics()) {
        if (!semantic.startsWith('_')) continue;
        const accessor = primitive.getAttribute(semantic);
        custom.set(`${mesh.getName()}.${semantic}`, describeAccessor(accessor));
        if (/^_+window$/i.test(semantic) && accessor.getType() !== 'VEC2') wrong.push(`${mesh.getName()}.${semantic} is ${accessor.getType()}`);
        if (/^_+part$/i.test(semantic) && accessor.getType() !== 'VEC4') wrong.push(`${mesh.getName()}.${semantic} is ${accessor.getType()}`);
        if (/^_+shade$/i.test(semantic) && accessor.getType() !== 'VEC2') wrong.push(`${mesh.getName()}.${semantic} is ${accessor.getType()}`);
      }
    }
  }
  report.info('custom attributes', custom.size ? [...custom].map(([k, v]) => `${k}: ${v}`).join(' | ') : 'none');
  if (wrong.length) report.fail('custom attribute types', `${wrong.join(', ')} (_WINDOW and _SHADE must be VEC2, _PART VEC4)`);
}

/** The soft shade that the kit stores in its models: on every corner of all of them (`required`), or of none. */
function checkShade(report, document, required) {
  const without = [];
  const beyond = [];
  let corners = 0;
  let pictures = 0;
  for (const mesh of document.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      const semantic = primitive.listSemantics().find((name) => /^_+shade$/i.test(name));
      const accessor = semantic && primitive.getAttribute(semantic);
      if (!accessor) {
        without.push(mesh.getName());
        continue;
      }
      corners += accessor.getCount();
      const values = accessor.getArray();
      if (accessor.getCount() !== primitive.getAttribute('POSITION').getCount() || values.some((v) => !(v >= 0 && v <= 1))) beyond.push(mesh.getName());
    }
  }
  const broken = [];
  for (const node of document.getRoot().listNodes()) {
    const ground = node.getExtras()?.ground;
    if (!ground) continue;
    pictures += 1;
    const picture = Buffer.from(ground.shade ?? '', 'base64');
    if (picture.length !== ground.wide * ground.deep || !(ground.cell > 0) || picture.some((v) => v > ground.steps)) broken.push(node.getName());
  }
  if (!corners && !pictures && !required) {
    report.info('soft shade', 'none in this model');
    return;
  }
  report.check(without.length === 0, '_SHADE present', 'on every mesh', `missing on ${unique(without).join(', ')}`);
  report.check(beyond.length === 0, '_SHADE values', `${corners} corners, all between 0 and 1`, `wrong on ${unique(beyond).join(', ')}`);
  report.check(broken.length === 0, 'shade on the ground', `${pictures} pictures, each the size it says`, `wrong on ${broken.join(', ')}`);
}

function checkPalette(report, document, palette) {
  const root = document.getRoot();
  const materials = root
    .listMaterials()
    .filter((m) => /palette/i.test(m.getName()) || /palette/i.test(m.getBaseColorTexture()?.getName() ?? ''));
  if (!materials.length) {
    report.info('palette', 'no palette material in this model');
    return;
  }
  for (const material of materials) {
    const texture = material.getBaseColorTexture();
    if (!texture) {
      report.fail(`palette material ${material.getName()}`, 'has no base colour texture');
      continue;
    }
    let image;
    try {
      image = decodePng(texture.getImage());
    } catch (error) {
      report.fail('palette texture', `${texture.getMimeType()} could not be decoded: ${error.message}`);
      continue;
    }
    if (image.width !== palette.size || image.height !== palette.size) {
      report.fail('palette texture', `is ${image.width}x${image.height}, expected ${palette.size}x${palette.size}`);
      continue;
    }
    const wrong = [];
    palette.swatches.forEach((swatch, i) => {
      const expected = palette.rgb(swatch.name);
      const actual = Array.from(image.rgba.subarray(i * 4, i * 4 + 3));
      if (!near(actual, expected, 2)) wrong.push(`${swatch.name} is rgb(${actual}) not rgb(${expected})`);
    });
    report.check(
      wrong.length === 0,
      'palette texture',
      `${image.width}x${image.height} ${texture.getMimeType()}, all ${palette.swatches.length} swatches match palette.json`,
      wrong.slice(0, 4).join('; '),
    );
    let notMagenta = 0;
    for (let i = palette.swatches.length; i < palette.size * palette.size; i += 1) {
      if (!near(Array.from(image.rgba.subarray(i * 4, i * 4 + 3)), [255, 0, 255], 2)) notMagenta += 1;
    }
    if (notMagenta) report.warn('palette unused texels', `${notMagenta} unused texels are not magenta`);
    const info = material.getBaseColorTextureInfo();
    report.info('palette sampler', `mag ${info.getMagFilter() ?? 'unset'}, min ${info.getMinFilter() ?? 'unset'} (the game forces nearest anyway)`);
  }

  let vertices = 0;
  let unused = 0;
  let offCentre = 0;
  for (const mesh of root.listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      const material = primitive.getMaterial();
      if (!material || !materials.includes(material)) continue;
      const uv = primitive.getAttribute(`TEXCOORD_${material.getBaseColorTextureInfo()?.getTexCoord() ?? 0}`);
      if (!uv) continue;
      for (const [u, v] of readElements(uv)) {
        vertices += 1;
        if (!palette.swatchAt(u, v)) unused += 1;
        const du = Math.abs(((u * palette.size) % 1) - 0.5);
        const dv = Math.abs(((v * palette.size) % 1) - 0.5);
        if (du > 0.1 || dv > 0.1) offCentre += 1;
      }
    }
  }
  report.check(unused === 0, 'palette UVs', `${vertices} vertices sample used swatch texels`, `${unused} of ${vertices} vertices sample an unused (magenta) texel`);
  if (offCentre) report.warn('palette UVs off-centre', `${offCentre} vertices are not near a texel centre`);
}

// --- pipeline test asset ---------------------------------------------------------------------------

/** Detailed checks for pipeline_test: _WINDOW, _PART, marker, colours and the probe attributes. */
export function checkPipeline(report, document, exp, palette) {
  const nodes = document.getRoot().listNodes();
  const byName = new Map(nodes.map((node) => [node.getName(), node]));
  const block = byName.get(exp.objects.block);
  const figure = byName.get(exp.objects.figure);
  const found = Boolean(block?.getMesh() && figure?.getMesh());
  report.check(
    found,
    'objects',
    `${exp.objects.block} and ${exp.objects.figure} are mesh nodes`,
    `expected mesh nodes ${exp.objects.block} and ${exp.objects.figure}; nodes: ${nodes.map((n) => n.getName()).join(', ')}`,
  );
  if (block?.getMesh()) {
    checkWindows(report, block, exp, palette);
    probeWindowUv(report, block, exp);
  }
  if (figure?.getMesh()) {
    checkParts(report, figure, exp, palette);
    probeParts(report, figure, exp);
  }
  for (const marker of exp.markers) {
    const node = byName.get(marker.name);
    if (!node) {
      report.fail(`marker ${marker.name}`, `missing; nodes: ${nodes.map((n) => n.getName()).join(', ')}`);
      continue;
    }
    const extras = node.getExtras() ?? {};
    const position = node.getWorldTranslation();
    report.check(
      extras.marker === marker.type && near(position, marker.translation, 1e-3) && !node.getMesh(),
      `marker ${marker.name}`,
      `extras.marker = "${marker.type}" at ${fmt(position)}`,
      `extras ${JSON.stringify(extras)} at ${fmt(position)}; expected "${marker.type}" at ${fmt(marker.translation)}`,
    );
  }
}

function vertexData(node, primitive, semantic) {
  const matrix = node.getWorldMatrix();
  const positions = readElements(primitive.getAttribute('POSITION')).map((p) => applyMatrix(matrix, p));
  const values = semantic ? readElements(primitive.getAttribute(semantic)) : [];
  const uvAccessor = primitive.getAttribute('TEXCOORD_0');
  const uvs = uvAccessor ? readElements(uvAccessor) : [];
  const onPalette = /palette/i.test(primitive.getMaterial()?.getName() ?? '');
  return { positions, values, uvs, onPalette };
}

function checkWindows(report, node, exp, palette) {
  const primitives = node.getMesh().listPrimitives();
  const semantics = new Set();
  const types = new Set();
  const glass = [];
  const otherSwatches = new Set();
  let total = 0;
  let badMask = 0;
  let strayingSeeds = 0;
  for (const primitive of primitives) {
    const semantic = findSemantic(primitive, /^_+window$/i);
    if (!semantic) continue;
    semantics.add(semantic);
    types.add(describeAccessor(primitive.getAttribute(semantic)).replace(/ x\d+$/, ''));
    const { positions, values, uvs, onPalette } = vertexData(node, primitive, semantic);
    values.forEach(([mask, seed], i) => {
      total += 1;
      const swatch = onPalette && uvs[i] ? palette.swatchAt(uvs[i][0], uvs[i][1]) : null;
      if (Math.abs(mask - 1) < 1e-3) glass.push({ position: positions[i], seed, swatch });
      else if (Math.abs(mask) < 1e-3) {
        if (Math.abs(seed) > 1e-3) strayingSeeds += 1;
        if (swatch) otherSwatches.add(swatch);
      } else badMask += 1;
    });
  }
  if (!semantics.size) {
    const all = unique(primitives.flatMap((p) => p.listSemantics()));
    report.fail('_WINDOW present', `not exported on ${node.getName()}; attributes: ${all.join(', ')}`);
    return;
  }
  const names = [...semantics];
  if (names.length === 1 && names[0] === '_WINDOW') report.pass('_WINDOW present', `as "_WINDOW" (${types.size === 1 ? [...types][0] : [...types].join(', ')})`);
  else report.warn('_WINDOW present', `exported as "${names.join('", "')}" (three.js lowercases it either way)`);
  report.check([...types].every((t) => t.startsWith('VEC2')), '_WINDOW type', [...types].join(', '));
  report.check(
    badMask === 0 && glass.length > 0,
    '_WINDOW mask',
    `${glass.length} glass vertices are 1, the other ${total - glass.length} are 0`,
    `${badMask} vertices have a mask that is neither 0 nor 1 (${glass.length} glass vertices)`,
  );

  const expected = exp.windows.map((w) => w.seed);
  const seeds = unique(glass.map((g) => Number(g.seed.toFixed(3))));
  const seedsMatch = seeds.length === expected.length && expected.every((s) => seeds.some((x) => Math.abs(x - s) < 1e-3));
  report.check(seedsMatch, '_WINDOW seeds', `all ${expected.length} match the spec (${expected.join(', ')})`, `found ${seeds.join(', ')}; expected ${expected.join(', ')}`);
  if (strayingSeeds) report.warn('_WINDOW seeds off glass', `${strayingSeeds} non-glass vertices have a non-zero seed`);

  const perWindow = exp.windows.map((w) => glass.filter((g) => Math.abs(g.seed - w.seed) < 1e-3).length);
  const misplaced = glass.filter((g) => {
    const window = exp.windows.find((w) => Math.abs(w.seed - g.seed) < 1e-3);
    return !window || !inBox(g.position, window.box, POS_TOLERANCE);
  });
  report.check(
    misplaced.length === 0 && perWindow.every((n) => n > 0),
    '_WINDOW on the right geometry',
    `every glass vertex sits on the pane with its seed (${perWindow.join('/')} vertices per window)`,
    `${misplaced.length} glass vertices lie outside their pane; vertices per window ${perWindow.join('/')}`,
  );

  const glassSwatches = unique(glass.map((g) => g.swatch).filter(Boolean));
  report.check(
    glassSwatches.length === 1 && glassSwatches[0] === exp.blockSwatches.glass,
    'window glass colour',
    `glass samples "${exp.blockSwatches.glass}"`,
    `glass samples ${glassSwatches.join(', ') || 'nothing'}`,
  );
  const others = [...otherSwatches];
  report.check(
    others.length > 0 && others.every((s) => exp.blockSwatches.other.includes(s)),
    'wall and sill colours',
    `sample ${others.join(', ')}`,
    `sample ${others.join(', ') || 'nothing'}; expected ${exp.blockSwatches.other.join(', ')}`,
  );
}

function checkParts(report, node, exp, palette) {
  const primitives = node.getMesh().listPrimitives();
  const byId = new Map();
  const semantics = new Set();
  const types = new Set();
  let notInteger = 0;
  for (const primitive of primitives) {
    const semantic = findSemantic(primitive, /^_+part$/i);
    if (!semantic) continue;
    semantics.add(semantic);
    types.add(describeAccessor(primitive.getAttribute(semantic)).replace(/ x\d+$/, ''));
    const { positions, values, uvs, onPalette } = vertexData(node, primitive, semantic);
    values.forEach((value, i) => {
      const id = Math.round(value[0]);
      if (Math.abs(value[0] - id) > 1e-3) notInteger += 1;
      if (!byId.has(id)) byId.set(id, { pivots: [], positions: [], swatches: new Set() });
      const entry = byId.get(id);
      entry.pivots.push(value.slice(1, 4));
      entry.positions.push(positions[i]);
      if (onPalette && uvs[i]) entry.swatches.add(palette.swatchAt(uvs[i][0], uvs[i][1]));
    });
  }
  if (!semantics.size) {
    const all = unique(primitives.flatMap((p) => p.listSemantics()));
    report.fail('_PART present', `not exported on ${node.getName()}; attributes: ${all.join(', ')}`);
    return;
  }
  const names = [...semantics];
  if (names.length === 1 && names[0] === '_PART') report.pass('_PART present', `as "_PART" (${[...types].join(', ')})`);
  else report.warn('_PART present', `exported as "${names.join('", "')}" (three.js lowercases it either way)`);
  report.check([...types].every((t) => t.startsWith('VEC4')), '_PART type', [...types].join(', '));

  const expectedIds = [...exp.parts.keys()].sort((a, b) => a - b);
  const ids = [...byId.keys()].sort((a, b) => a - b);
  report.check(
    notInteger === 0 && near(ids, expectedIds, 0),
    '_PART ids',
    `${ids.length} parts: ${ids.map((id) => `${id} ${exp.parts.get(id)?.name}`).join(', ')}`,
    `ids ${ids.join(', ')} (${notInteger} not whole numbers); expected ${expectedIds.join(', ')}`,
  );

  const matrix = node.getWorldMatrix();
  const problems = [];
  const placement = [];
  for (const [id, entry] of byId) {
    const part = exp.parts.get(id);
    if (!part) continue;
    const first = entry.pivots[0];
    if (!entry.pivots.every((p) => near(p, first, 1e-4))) problems.push(`part ${id} has more than one pivot`);
    const pivot = applyMatrix(matrix, first);
    if (!near(pivot, part.pivot, 1e-3)) {
      let hint = '';
      if (near(pivot, part.blenderPivot, 1e-3)) hint = ' (looks like Blender space: not converted to glTF)';
      else if (near(pivot, toGltf(part.pivot), 1e-3)) hint = ' (looks converted twice)';
      problems.push(`part ${id} pivot ${fmt(pivot)}, expected ${fmt(part.pivot)}${hint}`);
    }
    const outside = entry.positions.filter((p) => !part.boxes.some((box) => inBox(p, box, POS_TOLERANCE))).length;
    if (outside) placement.push(`${outside} vertices of part ${id} lie outside its boxes`);
    const want = unique(part.boxes.map((b) => b.swatch)).sort();
    const got = [...entry.swatches].sort();
    if (got.join() !== want.join()) placement.push(`part ${id} samples ${got.join(', ')}, expected ${want.join(', ')}`);
  }
  report.check(problems.length === 0, '_PART pivots', 'every part carries its spec pivot in glTF space', problems.join('; '));
  report.check(placement.length === 0, '_PART on the right geometry', 'every vertex lies in its part, with the part\'s colours', placement.join('; '));
}

function probeWindowUv(report, node, exp) {
  let total = 0;
  let flipped = 0;
  let unflipped = 0;
  let present = false;
  for (const primitive of node.getMesh().listPrimitives()) {
    const accessor = primitive.getAttribute('TEXCOORD_1');
    if (!accessor) continue;
    present = true;
    const { positions } = vertexData(node, primitive, null);
    readElements(accessor).forEach(([u, v], i) => {
      total += 1;
      const window = exp.windows.find((w) => inBox(positions[i], w.box, POS_TOLERANCE));
      const glassU = Math.abs(u - 1) < 1e-3;
      if (window && glassU) {
        if (Math.abs(v - (1 - window.seed)) < 2e-3) flipped += 1;
        if (Math.abs(v - window.seed) < 2e-3) unflipped += 1;
      } else if (!glassU && Math.abs(u) < 1e-3) {
        if (Math.abs(v - 1) < 2e-3) flipped += 1;
        if (Math.abs(v) < 2e-3) unflipped += 1;
      }
    });
  }
  const name = `probe ${exp.probes.blockUvMap} -> TEXCOORD_1`;
  if (!present) report.info(name, 'not exported');
  else if (flipped === total) report.info(name, `present and correct (mask, 1 - seed): usable as a _WINDOW fallback`);
  else if (unflipped === total) report.info(name, 'present, values (mask, seed) without the V flip');
  else report.info(name, `present but only ${flipped}/${total} vertices match`);
}

function probeParts(report, node, exp) {
  const idName = exp.probes.figurePartId;
  const pivotName = exp.probes.figurePivot;
  for (const [label, pattern] of [
    [idName, new RegExp(`^${idName}$`, 'i')],
    [pivotName, new RegExp(`^${pivotName}$`, 'i')],
  ]) {
    let present = false;
    let total = 0;
    let good = 0;
    let type = '';
    for (const primitive of node.getMesh().listPrimitives()) {
      const semantic = findSemantic(primitive, pattern);
      if (!semantic) continue;
      present = true;
      type = describeAccessor(primitive.getAttribute(semantic)).replace(/ x\d+$/, '');
      const { positions, values } = vertexData(node, primitive, semantic);
      values.forEach((value, i) => {
        total += 1;
        // The part this value claims (by id, or by pivot) must contain the vertex. Boxes of
        // neighbouring parts touch, so "the first part containing the vertex" would be ambiguous.
        const part =
          label === idName
            ? exp.parts.get(Math.round(value[0]))
            : [...exp.parts.values()].find((p) => near(value, p.pivot, 1e-3));
        if (part && part.boxes.some((box) => inBox(positions[i], box, POS_TOLERANCE))) good += 1;
      });
    }
    const name = `probe ${label}`;
    if (!present) report.info(name, 'not exported');
    else report.info(name, `${type}: ${good}/${total} vertices match${good === total ? ' (usable as a fallback)' : ''}`);
  }
}
