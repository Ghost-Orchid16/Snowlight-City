/**
 * Browser half of `npm run verify-models` (plan step 8 c and d). It loads a pipeline_test GLB the way
 * the game does (GLTFLoader + MeshoptDecoder + the game's palette preparation) and checks that the
 * custom vertex attributes reach three.js. GLTFLoader lowercases custom names: _WINDOW arrives as
 * geometry.attributes._window and _PART as _part. It then renders them with a test shader: window
 * glass glows from _window, and the part named by spec.animatedPart rotates about its _part pivot.
 *
 * Results go to window.__verify for Playwright. By hand (dev server):
 *   /tests/pipeline/index.html?model=/models/pipeline_test.glb
 */
import {
  Color,
  Mesh,
  NearestFilter,
  NoToneMapping,
  PerspectiveCamera,
  REVISION,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderer,
  type BufferAttribute,
  type InterleavedBufferAttribute,
  type Material,
  type Object3D,
  type Texture,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import spec from '../../blender/assets/pipeline_test.json';
import paletteJson from '../../blender/palette.json';
import { preparePaletteTextures } from '../../src/core/assets';
import { swatch, swatchColor } from '../../src/world/palette';

interface Check {
  name: string;
  ok: boolean;
  detail: string;
}

interface VerifyState {
  done: boolean;
  ok: boolean;
  checks: Check[];
  info: Record<string, unknown>;
  error?: string;
  show(angle: number): void;
}

declare global {
  interface Window {
    __verify?: VerifyState;
  }
}

type Vec3 = [number, number, number];
type Attribute = BufferAttribute | InterleavedBufferAttribute;
interface Box {
  min: Vec3;
  max: Vec3;
}

const WIDTH = 960;
const HEIGHT = 720;
const MOVED_ANGLE = 1.2; // radians: the animated part swings out sideways
const TOLERANCE = 0.005;

// --- expectations from the shared spec (Blender space -> glTF space) ---------------------------------

const toGltf = (v: readonly number[]): Vec3 => [v[0], v[2], -v[1]];
const add = (a: readonly number[], b: readonly number[]): number[] => a.map((x, i) => x + b[i]);

function gltfBox(center: readonly number[], size: readonly number[]): Box {
  const c = toGltf(center);
  const s: Vec3 = [size[0], size[2], size[1]];
  return {
    min: [c[0] - s[0] / 2, c[1] - s[1] / 2, c[2] - s[2] / 2],
    max: [c[0] + s[0] / 2, c[1] + s[1] / 2, c[2] + s[2] / 2],
  };
}

const inBox = (p: Vec3, box: Box): boolean => p.every((v, i) => v >= box.min[i] - TOLERANCE && v <= box.max[i] + TOLERANCE);
const near = (a: readonly number[], b: readonly number[], eps: number): boolean => a.every((v, i) => Math.abs(v - b[i]) <= eps);
const fmt = (v: readonly number[]): string => `(${v.map((x) => x.toFixed(3)).join(', ')})`;

const front = -spec.block.size[1] / 2;
const paneY = front - spec.block.window.proud + spec.block.window.depth / 2;
const [paneW, paneH] = spec.block.window.size;
const windows = spec.block.windows.map((w) => ({
  seed: w.seed,
  box: gltfBox([w.x, paneY, w.z], [paneW, spec.block.window.depth, paneH]),
  frontCenter: toGltf([w.x, front - spec.block.window.proud, w.z]),
}));
const parts = new Map(
  spec.figure.parts.map((p) => [
    p.id,
    {
      name: p.name,
      pivot: toGltf(add(p.pivot, spec.figure.offset)),
      boxes: spec.figure.boxes.filter((b) => b.part === p.id).map((b) => gltfBox(add(b.center, spec.figure.offset), b.size)),
    },
  ]),
);
const rows = [...new Set(spec.block.windows.map((w) => w.z))].sort((a, b) => a - b);
const wallPoint = toGltf([0, front, (rows[0] + rows[1]) / 2]);

function swatchAt(u: number, v: number): string | null {
  const size = paletteJson.size;
  const clamp = (x: number): number => Math.min(size - 1, Math.max(0, Math.floor(x * size)));
  return paletteJson.swatches[clamp(v) * size + clamp(u)]?.name ?? null;
}

// --- page state ------------------------------------------------------------------------------------

const checks: Check[] = [];
const info: Record<string, unknown> = { three: REVISION };
const logElement = document.getElementById('log');

function check(name: string, ok: boolean, detail: string): boolean {
  checks.push({ name, ok, detail });
  if (logElement) logElement.textContent += `${ok ? 'PASS' : 'FAIL'}  ${name}: ${detail}\n`;
  return ok;
}

function arrayName(attribute: Attribute): string {
  const array = 'isInterleavedBufferAttribute' in attribute ? attribute.data.array : attribute.array;
  return array.constructor.name;
}

function worldPositions(mesh: Mesh): Vec3[] {
  const position = mesh.geometry.getAttribute('position');
  const v = new Vector3();
  return Array.from({ length: position.count }, (_, i) => {
    v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    return [v.x, v.y, v.z] as Vec3;
  });
}

function materialOf(mesh: Mesh): Material & { map?: Texture | null; color?: Color } {
  return (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as Material & { map?: Texture | null; color?: Color };
}

// --- attribute checks --------------------------------------------------------------------------------

function checkWindowAttribute(meshes: Mesh[]): void {
  const carriers = meshes.filter((m) => m.geometry.hasAttribute('_window'));
  if (!check('_window in three.js', carriers.length > 0, carriers.length ? `on ${carriers.map((m) => m.name).join(', ')}` : 'no mesh has geometry.attributes._window')) return;
  const glass: { position: Vec3; seed: number; swatch: string | null }[] = [];
  let other = 0;
  let badMask = 0;
  const shapes = new Set<string>();
  for (const mesh of carriers) {
    const attribute = mesh.geometry.getAttribute('_window');
    const uv = mesh.geometry.getAttribute('uv');
    shapes.add(`itemSize ${attribute.itemSize} ${arrayName(attribute)}${attribute.normalized ? ' normalized' : ''}`);
    const positions = worldPositions(mesh);
    const palette = /palette/i.test(materialOf(mesh).name);
    for (let i = 0; i < attribute.count; i += 1) {
      const mask = attribute.getX(i);
      if (Math.abs(mask - 1) < 1e-3) {
        glass.push({ position: positions[i], seed: attribute.getY(i), swatch: palette && uv ? swatchAt(uv.getX(i), uv.getY(i)) : null });
      } else if (Math.abs(mask) < 1e-3) other += 1;
      else badMask += 1;
    }
  }
  check('_window shape', [...shapes].every((s) => s.startsWith('itemSize 2')), [...shapes].join(', '));
  check('_window mask', badMask === 0 && glass.length > 0, `${glass.length} glass vertices are 1, ${other} others are 0${badMask ? `, ${badMask} neither` : ''}`);
  const expected = windows.map((w) => w.seed);
  const seeds = [...new Set(glass.map((g) => Number(g.seed.toFixed(3))))];
  check(
    '_window seeds',
    seeds.length === expected.length && expected.every((s) => seeds.some((x) => Math.abs(x - s) < 1e-3)),
    `found ${seeds.sort((a, b) => a - b).join(', ')}; spec ${expected.join(', ')}`,
  );
  const misplaced = glass.filter((g) => {
    const window = windows.find((w) => Math.abs(w.seed - g.seed) < 1e-3);
    return !window || !inBox(g.position, window.box);
  });
  check('_window on the panes', misplaced.length === 0, misplaced.length ? `${misplaced.length} glass vertices lie outside their pane` : 'every glass vertex lies on the pane with its seed');
  const glassSwatches = [...new Set(glass.map((g) => g.swatch))];
  check('glass palette UVs', glassSwatches.length === 1 && glassSwatches[0] === spec.block.window.swatch, `glass samples ${glassSwatches.join(', ')}`);
}

function checkPartAttribute(meshes: Mesh[]): void {
  const carriers = meshes.filter((m) => m.geometry.hasAttribute('_part'));
  if (!check('_part in three.js', carriers.length > 0, carriers.length ? `on ${carriers.map((m) => m.name).join(', ')}` : 'no mesh has geometry.attributes._part')) return;
  const pivots = new Map<number, Vec3[]>();
  const outside: string[] = [];
  const shapes = new Set<string>();
  for (const mesh of carriers) {
    const attribute = mesh.geometry.getAttribute('_part');
    shapes.add(`itemSize ${attribute.itemSize} ${arrayName(attribute)}${attribute.normalized ? ' normalized' : ''}`);
    const positions = worldPositions(mesh);
    const pivot = new Vector3();
    for (let i = 0; i < attribute.count; i += 1) {
      const id = Math.round(attribute.getX(i));
      pivot.set(attribute.getY(i), attribute.getZ(i), attribute.getW(i)).applyMatrix4(mesh.matrixWorld);
      if (!pivots.has(id)) pivots.set(id, []);
      pivots.get(id)?.push([pivot.x, pivot.y, pivot.z]);
      const part = parts.get(id);
      if (!part || !part.boxes.some((box) => inBox(positions[i], box))) outside.push(`vertex ${i} (part ${id})`);
    }
  }
  check('_part shape', [...shapes].every((s) => s.startsWith('itemSize 4')), [...shapes].join(', '));
  const ids = [...pivots.keys()].sort((a, b) => a - b);
  const expectedIds = [...parts.keys()].sort((a, b) => a - b);
  check('_part ids', ids.join() === expectedIds.join(), `found ${ids.join(', ')}; spec ${expectedIds.join(', ')}`);
  const wrong: string[] = [];
  for (const [id, list] of pivots) {
    const part = parts.get(id);
    if (part && !list.every((p) => near(p, part.pivot, 1e-3))) wrong.push(`part ${id} pivot ${fmt(list[0])}, spec ${fmt(part.pivot)}`);
  }
  check('_part pivots', wrong.length === 0, wrong.length ? wrong.join('; ') : 'every part carries its spec pivot');
  check('_part on the parts', outside.length === 0, outside.length ? `${outside.length} vertices outside their part, e.g. ${outside[0]}` : 'every vertex lies in its part');
}

function checkMarker(root: Object3D): void {
  for (const marker of spec.markers) {
    const object = root.getObjectByName(marker.name);
    if (!object) {
      check(`marker ${marker.name}`, false, 'not found in the loaded scene');
      continue;
    }
    const position = object.getWorldPosition(new Vector3());
    const expected = toGltf(marker.location);
    check(
      `marker ${marker.name}`,
      object.userData.marker === marker.type && near([position.x, position.y, position.z], expected, 1e-3),
      `userData.marker = ${JSON.stringify(object.userData.marker)} at ${fmt([position.x, position.y, position.z])} (spec "${marker.type}" at ${fmt(expected)})`,
    );
  }
}

function checkPaletteTexture(meshes: Mesh[]): void {
  const mesh = meshes.find((m) => materialOf(m).map && /palette/i.test(materialOf(m).name));
  const map = mesh ? materialOf(mesh).map : null;
  // GLTFLoader decodes images to ImageBitmap in Chrome (HTMLImageElement elsewhere).
  const image = map?.image as (ImageBitmap | HTMLImageElement) | undefined;
  if (!check('palette texture loaded', Boolean(image), image ? `${image.width}x${image.height}` : 'no palette map')) return;
  if (!map || !image) return;
  check(
    'palette filtering',
    map.magFilter === NearestFilter && map.minFilter === NearestFilter && !map.generateMipmaps,
    'nearest, no mipmaps (set by the game\'s preparePaletteTextures)',
  );
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return;
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  const wrong: string[] = [];
  paletteJson.swatches.forEach((s, i) => {
    const hex = s.hex.replace('#', '');
    const want = [0, 2, 4].map((k) => parseInt(hex.slice(k, k + 2), 16));
    const got = [pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]];
    if (!near(got, want, 3)) wrong.push(`${s.name} rgb(${got.join(',')}) not rgb(${want.join(',')})`);
  });
  check('palette texels in the browser', wrong.length === 0, wrong.length ? wrong.slice(0, 3).join('; ') : `all ${paletteJson.swatches.length} swatches match palette.json`);
}

// --- rendering --------------------------------------------------------------------------------------

const VERTEX = /* glsl */ `
  uniform float uAngle;
  uniform float uAnimatedPart;
  varying vec2 vUv;
  varying vec2 vWindow;
  varying vec3 vNormal;
  #ifdef HAS_WINDOW
  attribute vec2 _window;
  #endif
  #ifdef HAS_PART
  attribute vec4 _part;
  #endif
  void main() {
    vec3 p = position;
    vec3 n = normal;
    vWindow = vec2(0.0);
    #ifdef HAS_WINDOW
    vWindow = _window;
    #endif
    #ifdef HAS_PART
    if (abs(_part.x - uAnimatedPart) < 0.5) {
      // Rotate about the part's pivot (mesh space) around the Z axis: the arm swings out sideways.
      float c = cos(uAngle);
      float s = sin(uAngle);
      vec3 d = p - _part.yzw;
      p = _part.yzw + vec3(c * d.x - s * d.y, s * d.x + c * d.y, d.z);
      n = vec3(c * n.x - s * n.y, s * n.x + c * n.y, n.z);
    }
    #endif
    vUv = uv;
    vNormal = normalize(mat3(modelMatrix) * n);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uColor;
  uniform vec3 uAmber;
  uniform vec3 uGold;
  varying vec2 vUv;
  varying vec2 vWindow;
  varying vec3 vNormal;
  void main() {
    vec3 base = uColor;
    #ifdef HAS_MAP
    base = texture2D(uMap, vUv).rgb;
    #endif
    float light = 0.4 + 0.6 * max(dot(normalize(vNormal), normalize(vec3(0.35, 0.8, 0.5))), 0.0);
    vec3 color = base * light;
    color = mix(color, mix(uAmber, uGold, vWindow.y) * 1.6, step(0.5, vWindow.x));
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

function testMaterial(mesh: Mesh): ShaderMaterial {
  const source = materialOf(mesh);
  const defines: Record<string, string> = {};
  if (mesh.geometry.hasAttribute('_window')) defines.HAS_WINDOW = '';
  if (mesh.geometry.hasAttribute('_part')) defines.HAS_PART = '';
  if (source.map) defines.HAS_MAP = '';
  return new ShaderMaterial({
    defines,
    uniforms: {
      uAngle: { value: 0 },
      uAnimatedPart: { value: spec.animatedPart },
      uMap: { value: source.map ?? null },
      uColor: { value: source.color?.clone() ?? new Color(1, 1, 1) },
      uAmber: { value: swatchColor('window_amber') },
      uGold: { value: swatchColor('lamp_gold') },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
  });
}

class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(35, WIDTH / HEIGHT, 0.1, 200);
  readonly materials: ShaderMaterial[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(WIDTH, HEIGHT, false);
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = NoToneMapping;
    this.scene.background = swatchColor('midnight_navy');
    this.camera.position.set(4.5, 3.6, 12.5);
    this.camera.lookAt(0.9, 2.4, 0);
    this.camera.updateMatrixWorld();
  }

  render(angle: number): Uint8Array {
    for (const material of this.materials) material.uniforms.uAngle.value = angle;
    this.renderer.render(this.scene, this.camera);
    const gl = this.renderer.getContext();
    const pixels = new Uint8Array(WIDTH * HEIGHT * 4);
    gl.readPixels(0, 0, WIDTH, HEIGHT, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return pixels;
  }

  /** Average colour of a 3x3 block around the screen position of a world point. */
  colourAt(pixels: Uint8Array, point: Vec3): { rgb: number[]; x: number; y: number } {
    const ndc = new Vector3(...point).project(this.camera);
    const x = Math.round(((ndc.x + 1) / 2) * WIDTH);
    const y = Math.round(((ndc.y + 1) / 2) * HEIGHT); // from the bottom, like readPixels
    const sum = [0, 0, 0];
    let n = 0;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const px = Math.min(WIDTH - 1, Math.max(0, x + dx));
        const py = Math.min(HEIGHT - 1, Math.max(0, y + dy));
        const i = (py * WIDTH + px) * 4;
        sum[0] += pixels[i];
        sum[1] += pixels[i + 1];
        sum[2] += pixels[i + 2];
        n += 1;
      }
    }
    return { rgb: sum.map((s) => Math.round(s / n)), x, y: HEIGHT - y };
  }
}

function checkRendering(stage: Stage): void {
  const rest = stage.render(0);
  const moved = stage.render(MOVED_ANGLE);

  const warm = windows.map((w) => stage.colourAt(rest, w.frontCenter));
  const cold = warm.filter(({ rgb: [r, , b] }) => !(r >= 200 && r - b >= 60));
  check(
    'windows glow from _window',
    cold.length === 0,
    `pane colours ${warm.map((w) => `rgb(${w.rgb.join(',')})`).join(' ')}${cold.length ? ` (${cold.length} not warm)` : ''}`,
  );

  const wall = stage.colourAt(rest, wallPoint);
  const [r, g, b] = wall.rgb;
  const brick = swatch(spec.block.swatch).hex;
  check('wall samples the palette', r > g + 15 && r > b + 15, `rgb(${wall.rgb.join(',')}) between the windows (palette ${brick})`);

  let changed = 0;
  let minX = WIDTH;
  let maxX = 0;
  let minY = HEIGHT;
  let maxY = 0;
  for (let i = 0; i < rest.length; i += 4) {
    const delta = Math.abs(rest[i] - moved[i]) + Math.abs(rest[i + 1] - moved[i + 1]) + Math.abs(rest[i + 2] - moved[i + 2]);
    if (delta <= 40) continue;
    changed += 1;
    const p = i / 4;
    const x = p % WIDTH;
    const y = HEIGHT - 1 - Math.floor(p / WIDTH);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const pivot = parts.get(spec.animatedPart)?.pivot ?? ([0, 0, 0] as Vec3);
  const at = stage.colourAt(rest, pivot);
  const nearPivot = at.x >= minX - 40 && at.x <= maxX + 40 && at.y >= minY - 40 && at.y <= maxY + 40;
  check(
    '_part animates one part',
    changed > 150 && nearPivot,
    `${changed} pixels changed in x ${minX}-${maxX}, y ${minY}-${maxY}; pivot of part ${spec.animatedPart} on screen at ${at.x},${at.y}`,
  );
}

// --- main -------------------------------------------------------------------------------------------

async function run(): Promise<VerifyState> {
  const url = new URLSearchParams(location.search).get('model');
  if (!url) throw new Error('add ?model=<url of a pipeline_test GLB>');
  info.model = url;

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(url);
  const root = gltf.scene;
  preparePaletteTextures(root);
  root.updateMatrixWorld(true);

  const meshes: Mesh[] = [];
  root.traverse((object) => {
    if ((object as Mesh).isMesh) meshes.push(object as Mesh);
  });
  info.meshes = meshes.map((mesh) => ({
    name: mesh.name,
    material: materialOf(mesh).name,
    attributes: Object.fromEntries(
      Object.entries(mesh.geometry.attributes).map(([name, a]) => [
        name,
        `itemSize ${a.itemSize} ${arrayName(a)}${a.normalized ? ' normalized' : ''} x${a.count}`,
      ]),
    ),
  }));
  info.probes = {
    uv1: meshes.some((m) => m.geometry.hasAttribute('uv1')),
    _partid: meshes.some((m) => m.geometry.hasAttribute('_partid')),
    _partpivot: meshes.some((m) => m.geometry.hasAttribute('_partpivot')),
  };

  checkWindowAttribute(meshes);
  checkPartAttribute(meshes);
  checkMarker(root);
  checkPaletteTexture(meshes);

  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const stage = new Stage(canvas);
  for (const mesh of meshes) {
    const material = testMaterial(mesh);
    stage.materials.push(material);
    mesh.material = material;
  }
  stage.scene.add(root);
  const gl = stage.renderer.getContext();
  info.webgl = String(gl.getParameter(gl.VERSION));
  checkRendering(stage);

  return {
    done: true,
    ok: checks.every((c) => c.ok),
    checks,
    info,
    show: (angle: number) => {
      if (logElement) logElement.hidden = true; // keep screenshots clear of the text
      stage.render(angle);
    },
  };
}

run()
  .then((state) => {
    window.__verify = state;
  })
  .catch((error: unknown) => {
    const message = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error);
    if (logElement) logElement.textContent += `ERROR ${message}\n`;
    window.__verify = { done: true, ok: false, checks, info, error: message, show: () => {} };
  });
