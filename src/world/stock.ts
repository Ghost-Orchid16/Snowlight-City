/**
 * Draws a whole city of separate models in a handful of draw calls (docs/SPEC.md 12). Its size costs next to
 * nothing: a thousand houses of fifty models are fifty shapes in memory, and only what is in view is drawn.
 *
 * - All the shapes of one material lie in one mesh (three to a shelf: palette, snow and cards). Every copy has a
 *   row in a table: where it stands, and its colours and curtains (paints.ts). A picture is made with one
 *   "multi-draw" for each mesh, that says: this shape so many times, for the copies in this list.
 * - Every camera has lists of its own: the player's, the moon's (for the shadows) and the mirror's. They are
 *   made anew when it has moved, from the nearest part of the city to the furthest, so that little is painted over.
 * - A model comes in up to three versions, one for each look: as it is, light, and lightest. look() chooses by the
 *   distance. What has not been loaded yet is drawn in the next one that is there (city.ts).
 * - What the player sees is drawn twice: first only how deep it is, which is cheap, and then its colours, which are
 *   the dearest part of a picture. So nothing gets its colours that something else hides.
 *
 * three.js has no such call, so the meshes pretend to be a BatchedMesh with nothing to draw, which gives them
 * the right shaders, textures and state, and then draw by themselves. three is pinned to one version.
 */
import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  FloatType,
  Frustum,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  RedIntegerFormat,
  RGBAFormat,
  ShaderChunk,
  ShaderLib,
  Sphere,
  UnsignedIntType,
  Vector3,
  type Camera,
  type InterleavedBufferAttribute,
  type Material,
  type Object3D,
  type WebGLRenderer,
} from 'three';
import { LAYER } from '../core/layers';

/** One model, standing somewhere. */
export interface Placed {
  readonly model: Object3D;
  readonly matrix: Matrix4;
}

/** As it is, light, and lightest. */
export type Look = 0 | 1 | 2;
/** Too far away to be seen at all, and not there at all. */
const GONE = 3;
const HIDDEN = -1;

/** A model with all its versions. */
export interface Kind {
  /** null: there is none, or it has not been loaded yet. */
  readonly looks: (Object3D | null)[];
  /** Metres from the camera: beyond the first number the light version does, beyond the second the lightest, and beyond the third nothing. */
  readonly reach: readonly [light: number, lightest: number, gone: number];
  /** It lies flat on the ground: it throws no shadow, and is drawn after what stands on it. */
  readonly flat?: boolean;
}

/** One copy of it. */
export interface Copy {
  readonly kind: Kind;
  readonly matrix: Matrix4;
  /** The row of its colours, and how far its curtains are moved on (paints.ts). */
  readonly paint?: number;
  readonly panes?: number;
}

// -- shaders ------------------------------------------------------------------------------------

{
  const chunks: Record<string, string> = ShaderChunk;
  const swap = (name: string, from: string, to: string): void => {
    if (!chunks[name]?.includes(from)) throw new Error('three.js changed its batching: see src/world/stock.ts');
    chunks[name] = chunks[name].replace(from, to);
  };
  // The bottom row of a copy's matrix is always the same, so its own numbers are kept there.
  swap('batching_pars_vertex', 'return mat4( v1, v2, v3, v4 );', 'batchingOwn = vec4( v1.w, v2.w, v3.w, v4.w );\n\t\treturn mat4( vec4( v1.xyz, 0.0 ), vec4( v2.xyz, 0.0 ), vec4( v3.xyz, 0.0 ), vec4( v4.xyz, 1.0 ) );');
  swap('batching_pars_vertex', 'mat4 getBatchingMatrix', 'vec4 batchingOwn;\n\tmat4 getBatchingMatrix');
  // Which copy this is. The list begins with a number for each draw: where its copies stand in the list.
  const copy = 'float batchingCopy() { return getIndirectIndex( int( getIndirectIndex( gl_DrawID ) ) + gl_InstanceID ); }';
  swap('batching_pars_vertex', '#endif\n#ifdef USE_BATCHING_COLOR', `${copy}\n#endif\n#ifdef USE_BATCHING_COLOR`);
  swap('batching_vertex', 'getIndirectIndex( gl_DrawID )', 'batchingCopy()');
  // How far it has sunk (sink()). Only the moon does not see that: three.js draws the shadows with this shader.
  swap('batching_vertex', '#endif', '\t#ifndef FOR_SHADOW\n\t\tbatchingMatrix[ 3 ].y -= batchingOwn.z;\n\t#endif\n#endif');
  ShaderLib.depth.vertexShader = `#define FOR_SHADOW\n${ShaderLib.depth.vertexShader}`;
}

// -- shapes -------------------------------------------------------------------------------------

type Attribute = BufferAttribute | InterleavedBufferAttribute;
/** float: as it is. dir: a direction, in bytes. share: 0 to 1, in 16 bits. rough: 0 to 1, in 8 bits. */
type Store = 'float' | 'dir' | 'share' | 'rough';

/** What each material's shader reads: name, numbers per corner and how they are stored. What a model lacks is 0. */
const LAYOUTS: Record<string, Record<string, readonly [size: number, store: Store]>> = {
  M_Palette: { position: [3, 'float'], normal: [3, 'dir'], uv: [2, 'share'], _window: [2, 'float'], _shade: [2, 'rough'] },
  M_Snow: { position: [3, 'float'], normal: [3, 'dir'], _shade: [2, 'rough'] },
  M_Cutout: { position: [3, 'float'], normal: [3, 'dir'], uv: [2, 'share'], uv1: [2, 'share'], _shade: [2, 'rough'] },
};
/** Models whose parts move (movers.ts) bring this too. */
const PART: Record<string, readonly [size: number, store: Store]> = { _part: [4, 'float'] };

const STORES: Record<Store, (values: Float32Array, size: number) => BufferAttribute> = {
  float: (values, size) => new BufferAttribute(values, size),
  dir: (values, size) => packed(values, size, new Int8Array((4 * values.length) / size), 127),
  share: (values, size) => packed(values, size, new Uint16Array(values.length), 65535),
  rough: (values, size) => packed(values, size, new Uint8Array((4 * values.length) / size), 255),
};

/** Small whole numbers, in steps of four bytes to a corner. */
function packed(values: Float32Array, size: number, into: Int8Array | Uint8Array | Uint16Array, whole: number): BufferAttribute {
  const step = (into.length * size) / values.length;
  const low = into instanceof Int8Array ? -1 : 0;
  for (let i = 0, k = 0; k < values.length; i += step, k += size) {
    for (let n = 0; n < size; n += 1) into[i + n] = Math.round(whole * Math.min(1, Math.max(low, values[k + n]!)));
  }
  return new BufferAttribute(into, step, true);
}

/** The numbers of an attribute, one corner after the other, `size` for each. */
function numbers(attribute: Attribute | undefined, size: number, count: number): Float32Array {
  const out = new Float32Array(size * count);
  if (!attribute) return out;
  const loose = 'data' in attribute;
  const array = (loose ? attribute.data.array : attribute.array) as Float32Array;
  const step = loose ? attribute.data.stride : attribute.itemSize;
  const start = loose ? attribute.offset : 0;
  const most = attribute.normalized ? 2 ** (8 * array.BYTES_PER_ELEMENT - (/^Int/.test(array.constructor.name) ? 1 : 0)) - 1 : 1;
  const has = Math.min(size, attribute.itemSize);
  for (let i = 0; i < count; i += 1) for (let k = 0; k < has; k += 1) out[size * i + k] = array[step * i + start + k]! / most;
  return out;
}

/** A geometry with exactly the attributes that its material reads. */
function tidy(geometry: BufferGeometry, name: string, moving: boolean): BufferGeometry {
  const out = new BufferGeometry();
  const count = geometry.getAttribute('position').count;
  const last = geometry.hasAttribute('uv2') ? 'uv2' : 'uv1'; // a cut-out's place on the mask sheet
  for (const [part, [size, store]] of Object.entries({ ...LAYOUTS[name]!, ...(moving ? PART : {}) })) {
    out.setAttribute(part, STORES[store](numbers(geometry.getAttribute(part === 'uv1' ? last : part) as Attribute | undefined, size, count), size));
  }
  const index = geometry.getIndex();
  out.setIndex(index ? new BufferAttribute(new Uint32Array(index.array), 1) : [...Array(count).keys()]);
  return out;
}

/** The meshes of a model, and the names of their materials. They have no place of their own in it (blender/README.md). */
function parts(model: Object3D): { mesh: Mesh; key: string }[] {
  const out: { mesh: Mesh; key: string }[] = [];
  model.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    const { name: key } = mesh.material as Material;
    if (!(key in LAYOUTS)) throw new Error(`${model.name}: ${mesh.name} has an unknown material, ${key}.`);
    out.push({ mesh, key });
  });
  return out;
}

const corners = (shape: BufferGeometry): number => shape.getAttribute('position').count;
const indices = (shape: BufferGeometry): number => shape.getIndex()!.count;

/** Many shapes, one after the other, in a single one. `twice`: with a second set of triangles that run the other way round, for mirrored copies. */
function pack(shapes: readonly { readonly shape: BufferGeometry; readonly twice: boolean }[]): BufferGeometry {
  const out = new BufferGeometry();
  const count = shapes.reduce((sum, { shape }) => sum + corners(shape), 0);
  for (const [name, attribute] of Object.entries(shapes[0]!.shape.attributes)) {
    const { array, itemSize, normalized } = attribute as BufferAttribute;
    const all = new (array.constructor as new (length: number) => typeof array)(itemSize * count);
    let at = 0;
    for (const { shape } of shapes) {
      const { array: own } = shape.getAttribute(name) as BufferAttribute;
      all.set(own, at);
      at += own.length;
    }
    out.setAttribute(name, new BufferAttribute(all, itemSize, normalized));
  }
  const index = new Uint32Array(shapes.reduce((sum, { shape, twice }) => sum + indices(shape) * (twice ? 2 : 1), 0));
  let [at, corner] = [0, 0];
  for (const { shape, twice } of shapes) {
    const { array } = shape.getIndex()!;
    for (let i = 0; i < array.length; i += 1) index[at + i] = array[i]! + corner;
    at += array.length;
    if (twice) {
      for (let i = 0; i < array.length; i += 1) index[at + i] = array[array.length - 1 - i]! + corner;
      at += array.length;
    }
    corner += corners(shape);
  }
  out.setIndex(new BufferAttribute(index, 1));
  out.boundingSphere = new Sphere(); // nobody asks for it, but three would work it out
  return out;
}

// -- drawing ------------------------------------------------------------------------------------

interface MultiDraw {
  multiDrawElementsInstancedWEBGL(mode: number, counts: Int32Array, c: number, type: number, offsets: Int32Array, o: number, copies: Int32Array, n: number, draws: number): void;
}

const NONE = new Int32Array(0);
/** Only how deep things are, a hair further back than they are: rounding must not hide them from themselves. */
const DEPTH = new MeshBasicMaterial({ name: 'M_Depth', colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });

type Remake = (material: Material, flat: boolean) => Material;

/** What one camera sees of a shelf: which shapes, and for each of them which copies. */
interface List {
  readonly texture: DataTexture;
  /** It has its place on the graphics card: from then on only the rows in use are sent. */
  kept: boolean;
  draws: number;
  /** For each mesh of the shelf: where the shapes begin (in bytes), and how many corners they have. */
  readonly offsets: Int32Array[];
  readonly counts: Int32Array[];
  readonly copies: Int32Array;
}

interface View {
  version: number;
  least: number;
  readonly seen: Matrix4;
  readonly lists: Map<Shelf, List>;
}

/** Shapes that were put into memory together. A slot is a kind in one look, mirrored or not. */
interface Shelf {
  readonly meshes: Layer[];
  /** For each mesh and slot: its first index and how many there are. 0 where a shape has none of this material. */
  readonly first: Int32Array[];
  readonly count: Int32Array[];
}

/** A mesh that three.js takes for a BatchedMesh without anything to draw. The stock draws it instead. */
class Layer extends Mesh {
  readonly isBatchedMesh = true;
  readonly _multiDrawStarts = NONE;
  readonly _multiDrawCounts = NONE;
  readonly _multiDrawCount = 0;
  readonly _colorsTexture = null;
  _indirectTexture: DataTexture | null = null;

  constructor(readonly _matricesTexture: DataTexture, geometry: BufferGeometry, material: Material) {
    super(geometry, material);
    this.frustumCulled = false;
  }
}

/** Metres: parts of the city that are looked at as one. */
const CELL = 40;
/** Metres by which the borders between two looks are apart, so that nothing flickers between them. */
const SLACK = 4;
/**
 * Shadows are soft: lighter versions throw them already from this share of the distance on. Not for what is seen as it
 * is: the snow of a lighter version lies a finger higher here and there, and its shadow would fall on it in stripes.
 * And not for what is so small that it is gone from afar: hardly anything is left of that in its lightest version.
 */
const SHADOW_SHARE = 0.35;

const seen = new Matrix4();
const frustum = new Frustum();
const ball = new Sphere();
const eyeAt = new Vector3();

export class Stock {
  readonly group = new Group();
  /** Draw nothing in a finer look than this, and nothing that lies flat unless it is 0: for the mirror, and for the shadows of what moves. */
  least: Look = 0;
  private readonly table: DataTexture;
  private readonly data: Float32Array;
  private readonly kinds: readonly Kind[];
  private readonly kindOf: Uint16Array;
  private readonly mirrored: Uint8Array;
  private readonly looks: Int8Array;
  /** The looks in which their shadows are drawn. */
  private readonly shades: Int8Array;
  /** x, y, z and radius of a ball round each copy. */
  private readonly balls: Float32Array;
  private readonly around: readonly Sphere[];
  private readonly order: Uint32Array;
  private readonly cells: { readonly ball: Sphere; readonly from: number; readonly to: number }[] = [];
  /** Which shelf has a slot (-1: none). */
  private readonly shelfOf: Int8Array;
  private readonly shelves: Shelf[] = [];
  private readonly views = new Map<Camera, View>();
  private readonly changed: number[] = [];
  private version = 0;
  private sent = false;
  // Used while a list is made.
  private readonly chosen: Uint32Array;
  private readonly slots: Uint16Array;
  private readonly tally: Uint32Array;
  private readonly cursor: Uint32Array;

  /** `moving`: the copies do not stay where they are now, and their parts may move too (movers.ts). */
  constructor(readonly name: string, copies: readonly Copy[], private readonly moving = false) {
    this.group.name = name;
    this.kinds = [...new Set(copies.map(({ kind }) => kind))];
    const numberOf = new Map(this.kinds.map((kind, n) => [kind, n]));
    this.kindOf = Uint16Array.from(copies, ({ kind }) => numberOf.get(kind)!);
    this.mirrored = Uint8Array.from(copies, ({ matrix }) => Number(matrix.determinant() < 0));
    this.looks = new Int8Array(copies.length).fill(0);
    this.shades = new Int8Array(copies.length).fill(0);
    this.around = this.kinds.map(({ looks }) => {
      const own = new Sphere(new Vector3(), 0);
      let first = true;
      for (const { mesh } of looks.flatMap((model) => (model ? parts(model) : []))) {
        mesh.geometry.computeBoundingSphere();
        if (first) own.copy(mesh.geometry.boundingSphere!);
        else own.union(mesh.geometry.boundingSphere!);
        first = false;
      }
      return own;
    });
    const wide = 4 * Math.max(1, Math.ceil(Math.sqrt(copies.length / 4)) * 2);
    const high = Math.max(1, Math.ceil((4 * copies.length) / wide));
    this.data = new Float32Array(4 * wide * high);
    this.table = new DataTexture(this.data, wide, high, RGBAFormat, FloatType);
    this.table.name = `${name}:Table`;
    this.table.needsUpdate = true;
    this.balls = new Float32Array(4 * copies.length);
    copies.forEach(({ matrix, paint = 0, panes = 0 }, i) => {
      this.write(i, matrix);
      this.data[16 * i + 3] = paint;
      this.data[16 * i + 7] = panes;
    });
    const slots = 6 * this.kinds.length;
    this.shelfOf = new Int8Array(slots).fill(-1);
    this.chosen = new Uint32Array(copies.length);
    this.slots = new Uint16Array(copies.length);
    this.tally = new Uint32Array(slots);
    this.cursor = new Uint32Array(slots);
    this.order = Uint32Array.from(copies.keys());
    if (moving) this.cells.push({ ball: new Sphere(new Vector3(), Infinity), from: 0, to: copies.length });
    else this.sort();
  }

  /** Copies that stand near each other get neighbouring places in the order. */
  private sort(): void {
    const { balls, order, cells } = this;
    const cell = (i: number): number => 65536 * (Math.floor(balls[4 * i + 2]! / CELL) + 512) + Math.floor(balls[4 * i]! / CELL) + 512;
    const keys = Float64Array.from(order, cell);
    order.sort((a, b) => keys[a]! - keys[b]!);
    for (let from = 0, to = 0; from < order.length; from = to) {
      const own = new Sphere(new Vector3(), -1);
      const next = new Sphere();
      for (; to < order.length && keys[order[to]!] === keys[order[from]!]; to += 1) {
        const at = 4 * order[to]!;
        next.set(eyeAt.set(balls[at]!, balls[at + 1]!, balls[at + 2]!), balls[at + 3]!);
        if (own.isEmpty()) own.copy(next);
        else own.union(next);
      }
      cells.push({ ball: own, from, to });
    }
  }

  /** Put the shapes of some looks into memory, in meshes of their own. `remake` gives the materials that they are drawn with. What lies flat has a palette mesh to itself: only there are roads. */
  shelve(looks: readonly Look[], remake?: Remake): Group {
    const work = this.shelving(looks, remake);
    for (;;) {
      const { done, value } = work.next();
      if (done) return value;
    }
  }

  /** The same bit by bit, so that the game can go on in between. Until it is done, nothing changes. */
  *shelving(looks: readonly Look[], remake: Remake = (material) => material): Generator<void, Group> {
    const { kinds, shelfOf, mirrored, kindOf } = this;
    const taken: number[] = [];
    const flips = new Set([...kindOf.keys()].filter((i) => mirrored[i]).map((i) => kindOf[i]!));
    const by = new Map<string, { material: Material; flat: boolean; shapes: { shape: BufferGeometry; twice: boolean; slot: number }[] }>();
    for (const [k, kind] of kinds.entries()) {
      for (const look of looks) {
        const model = kind.looks[look];
        const slot = 6 * k + 2 * look;
        if (!model || shelfOf[slot]! >= 0) continue;
        for (const { mesh, key } of parts(model)) {
          const flat = kind.flat === true && key === 'M_Palette';
          const all = by.get(flat ? `${key}:flat` : key) ?? { material: mesh.material as Material, flat, shapes: [] };
          by.set(flat ? `${key}:flat` : key, all);
          all.shapes.push({ shape: tidy(mesh.geometry, key, this.moving), twice: flips.has(k), slot });
          yield;
        }
        taken.push(slot);
      }
    }
    const group = new Group();
    this.group.add(group);
    if (!by.size) return group;
    const shelf: Shelf = { meshes: [], first: [], count: [] };
    for (const slot of taken) shelfOf[slot] = shelfOf[slot + 1] = this.shelves.length;
    this.shelves.push(shelf);
    for (const [key, { material, flat, shapes }] of by) {
      const layer = new Layer(this.table, pack(shapes), remake(material, flat));
      layer.name = `${this.name}:${key}`;
      // What comes first hides what lies under it: what moves, land and banks, the streets, what is near, what is further off.
      const ground = shapes.every(({ slot }) => kinds[Math.floor(slot / 6)]!.flat);
      layer.renderOrder = this.moving ? 0 : flat ? 2 : ground ? 1 : looks.includes(0) ? 3 : 4;
      const [first, count] = [new Int32Array(shelfOf.length), new Int32Array(shelfOf.length)];
      let at = 0;
      for (const { shape, twice, slot } of shapes) {
        const many = indices(shape);
        if (count[slot]) throw new Error(`${this.name}: a model has more than one mesh of ${key}.`);
        for (const side of twice ? [0, 1] : [0]) {
          first[slot + side] = 4 * at;
          count[slot + side] = many;
          at += many;
        }
      }
      const m = shelf.meshes.length;
      shelf.meshes.push(layer);
      shelf.first.push(first);
      shelf.count.push(count);
      layer.onBeforeRender = (_renderer, _scene, camera) => this.before(shelf, layer, camera, false);
      layer.onAfterRender = (renderer, _scene, camera, _geometry, drawn) => this.draw(renderer, shelf, m, camera, drawn);
      layer.onBeforeShadow = (_renderer, _object, _camera, light) => this.before(shelf, layer, light, true);
      layer.onAfterShadow = (renderer, _object, _camera, light, _geometry, drawn) => this.draw(renderer, shelf, m, light, drawn);
      group.add(layer);
      // Cards are mostly holes, and what moves or lies flat hides next to nothing.
      if (key === 'M_Cutout' || this.moving || ground) continue;
      const depth = new Layer(this.table, layer.geometry, DEPTH);
      depth.name = `${layer.name}:Depth`;
      depth.renderOrder = layer.renderOrder - 5; // before all colours
      depth.layers.set(LAYER.water); // the small picture in the mirror does without
      depth.onBeforeRender = (_renderer, _scene, camera) => this.before(shelf, depth, camera, false);
      depth.onAfterRender = layer.onAfterRender;
      group.add(depth);
    }
    for (const { lists } of this.views.values()) for (const { texture } of lists.values()) texture.dispose();
    this.views.clear(); // their lists were for the shelves of before
    this.version += 1;
    return group;
  }

  // -- the copies --------------------------------------------------------------------------------

  private write(index: number, matrix: Matrix4): void {
    const { data, balls } = this;
    const e = matrix.elements;
    for (let c = 0; c < 4; c += 1) for (let r = 0; r < 3; r += 1) data[16 * index + 4 * c + r] = e[4 * c + r]!;
    ball.copy(this.around[this.kindOf[index]!]!).applyMatrix4(matrix);
    balls.set([ball.center.x, ball.center.y, ball.center.z, ball.radius], 4 * index);
  }

  /** Put copy number `index` somewhere else. */
  put(index: number, matrix: Matrix4): void {
    this.write(index, matrix);
    this.changed.push(index);
    this.version += 1;
  }

  /** Let a copy sink into the ground by so many metres, until it is out of sight. Its shadow stays as it is: that would be dear to draw anew (moon.ts). */
  sink(index: number, by: number, gone: boolean): void {
    this.data[16 * index + 11] = by;
    this.changed.push(index);
    if (gone !== this.looks[index]! >= 0) return;
    this.looks[index] = gone ? HIDDEN : 0;
    this.version += 1;
  }

  /** Show a copy or not. */
  show(index: number, on: boolean): void {
    if (on === this.looks[index]! >= 0) return;
    this.looks[index] = this.shades[index] = on ? 0 : HIDDEN;
    this.version += 1;
  }

  /** Choose how fine everything is drawn for an eye at a place. `full`, `light`: less than 1 to leave the version as it is, and the light one, sooner. */
  look(eye: Vector3, full = 1, light = 1): void {
    const { kinds, kindOf, looks, shades, balls } = this;
    let news = false;
    const choose = (into: Int8Array, i: number, far: number, reach: Kind['reach'], most: number): void => {
      const had = into[i]!;
      let next = 0;
      while (next < most && far > reach[next]! * (next ? light : full) + (had > next ? -0.5 : 0.5) * SLACK) next += 1;
      if (next === had) return;
      into[i] = next;
      news = true;
    };
    for (let i = 0; i < looks.length; i += 1) {
      if (looks[i] === HIDDEN) continue;
      const { reach } = kinds[kindOf[i]!]!;
      const [x, y, z] = [balls[4 * i]! - eye.x, balls[4 * i + 1]! - eye.y, balls[4 * i + 2]! - eye.z];
      const far = Math.sqrt(x * x + y * y + z * z);
      choose(looks, i, far, reach, GONE);
      const shown = looks[i]!;
      choose(shades, i, reach[2] < Infinity ? far : far / SHADOW_SHARE, reach, shown === 0 || shown === GONE ? shown : 2); // whatever can be seen throws a shadow
    }
    if (news) this.version += 1;
  }

  /** The slot in which a copy is drawn, or -1. What is not in memory (yet) is drawn in the next lighter version, or else the next finer one. */
  private slot(index: number, least: number, shadow: boolean): number {
    const k = this.kindOf[index]!;
    const look = Math.max((shadow ? this.shades : this.looks)[index]!, least);
    if (look === GONE) return -1;
    const base = 6 * k + this.mirrored[index]!;
    for (let n = look; n < 3; n += 1) if (this.shelfOf[base + 2 * n]! >= 0) return base + 2 * n;
    for (let n = look - 1; n >= 0; n -= 1) if (this.shelfOf[base + 2 * n]! >= 0) return base + 2 * n;
    return -1;
  }

  // -- the pictures ------------------------------------------------------------------------------

  /** Before three.js sets up a mesh for a camera: its lists must be right, and lie in the right place. */
  private before(shelf: Shelf, layer: Layer, camera: Camera, shadow: boolean): void {
    if (this.changed.length) {
      // A few new places are sent by themselves, many of them all at once.
      if (this.sent && this.changed.length < 40) for (const index of this.changed) this.table.addUpdateRange(16 * index, 16);
      else this.table.clearUpdateRanges();
      this.table.needsUpdate = true;
      this.changed.length = 0;
    }
    let view = this.views.get(camera);
    if (!view) {
      view = { version: -1, least: 0, seen: new Matrix4(), lists: new Map(this.shelves.map((one) => [one, this.empty(one)])) };
      this.views.set(camera, view);
    }
    seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const least = shadow ? 0 : this.least; // three draws the shadows during the first picture that needs them, and that may be the mirror's
    if (view.version !== this.version || view.least !== least || !view.seen.equals(seen)) {
      view.version = this.version;
      view.least = least;
      view.seen.copy(seen);
      this.pick(view, camera, shadow);
    }
    layer._indirectTexture = view.lists.get(shelf)!.texture;
  }

  private empty({ meshes }: Shelf): List {
    const slots = this.shelfOf.length;
    const wide = Math.ceil(Math.sqrt(slots + this.looks.length));
    const texture = new DataTexture(new Uint32Array(wide * wide), wide, wide, RedIntegerFormat, UnsignedIntType);
    texture.name = `${this.name}:List`;
    const list: List = { texture, kept: false, draws: 0, offsets: meshes.map(() => new Int32Array(slots)), counts: meshes.map(() => new Int32Array(slots)), copies: new Int32Array(slots) };
    texture.onUpdate = () => (list.kept = true);
    return list;
  }

  /** Look for everything that a camera sees, and put it into lists. */
  private pick({ lists, least }: View, camera: Camera, shadow: boolean): void {
    const { balls, order, chosen, slots, tally, cursor, kinds, shelfOf } = this;
    frustum.setFromProjectionMatrix(seen);
    const { planes } = frustum;
    eyeAt.setFromMatrixPosition(camera.matrixWorld);
    const near = this.cells.flatMap((cell) => (frustum.intersectsSphere(cell.ball) ? [{ cell, far: cell.ball.center.distanceToSquared(eyeAt) }] : []));
    if (!shadow) near.sort((a, b) => a.far - b.far);
    tally.fill(0);
    const found: number[] = [];
    let many = 0;
    for (const { cell } of near) {
      copies: for (let n = cell.from; n < cell.to; n += 1) {
        const i = order[n]!;
        if ((shadow ? this.shades : this.looks)[i] === HIDDEN) continue;
        const [x, y, z, r] = [balls[4 * i]!, balls[4 * i + 1]!, balls[4 * i + 2]!, balls[4 * i + 3]!];
        for (const { normal, constant } of planes) if (normal.x * x + normal.y * y + normal.z * z + constant < -r) continue copies;
        const slot = this.slot(i, least, shadow);
        if (slot < 0 || ((shadow || least > 0) && kinds[this.kindOf[i]!]!.flat)) continue;
        if (tally[slot]! === 0) found.push(slot);
        tally[slot]! += 1;
        chosen[many] = i;
        slots[many] = slot;
        many += 1;
      }
    }
    // What lies flat comes last here too.
    const flat = (slot: number): boolean => kinds[Math.floor(slot / 6)]!.flat === true;
    const sorted = [...found.filter((slot) => !flat(slot)), ...found.filter(flat)];
    this.shelves.forEach((shelf, s) => {
      const list = lists.get(shelf)!;
      const mine = sorted.filter((slot) => shelfOf[slot] === s);
      const into = list.texture.image.data as Uint32Array;
      let at = mine.length;
      mine.forEach((slot, d) => {
        into[d] = at;
        cursor[slot] = at;
        at += tally[slot]!;
        list.copies[d] = tally[slot]!;
        shelf.meshes.forEach((_, m) => {
          list.offsets[m]![d] = shelf.first[m]![slot]!;
          list.counts[m]![d] = shelf.count[m]![slot]!;
        });
      });
      list.draws = mine.length;
      for (let n = 0; n < many; n += 1) {
        const slot = slots[n]!;
        if (shelfOf[slot] !== s) continue;
        into[cursor[slot]!] = chosen[n]!;
        cursor[slot]! += 1;
      }
      const { image } = list.texture;
      image.height = list.kept ? Math.ceil(at / image.width) : image.width;
      list.texture.needsUpdate = true;
    });
  }

  /** three.js has set up everything for a mesh: draw it. */
  private draw(renderer: WebGLRenderer, shelf: Shelf, m: number, camera: Camera, material: Material): void {
    this.sent = true;
    const { draws, offsets, counts, copies } = this.views.get(camera)!.lists.get(shelf)!;
    if (!draws) return;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const multi = renderer.extensions.get('WEBGL_multi_draw') as MultiDraw | null;
    if (multi) multi.multiDrawElementsInstancedWEBGL(gl.TRIANGLES, counts[m]!, 0, gl.UNSIGNED_INT, offsets[m]!, 0, copies, 0, draws);
    else {
      const { currentProgram } = renderer.properties.get(material) as { currentProgram: { getUniforms(): { setValue(gl: WebGL2RenderingContext, name: string, value: number): void } } };
      for (let d = 0; d < draws; d += 1) {
        if (!counts[m]![d]) continue;
        currentProgram.getUniforms().setValue(gl, '_gl_DrawID', d);
        gl.drawElementsInstanced(gl.TRIANGLES, counts[m]![d]!, gl.UNSIGNED_INT, offsets[m]![d]!, copies[d]!);
      }
    }
    let all = 0;
    for (let d = 0; d < draws; d += 1) all += counts[m]![d]! * copies[d]!;
    renderer.info.update(all, gl.TRIANGLES, 1);
  }
}

/** Every model by itself, as it is: for review pictures. */
export function stockOf(placed: readonly Placed[], name: string): Stock {
  const kinds = new Map<Object3D, Kind>();
  const stock = new Stock(name, placed.map(({ model, matrix }) => {
    const kind = kinds.get(model) ?? { looks: [model, null, null], reach: [Infinity, Infinity, Infinity] };
    kinds.set(model, kind);
    return { kind, matrix };
  }));
  stock.shelve([0]);
  return stock;
}
