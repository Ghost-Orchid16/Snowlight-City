/**
 * Draws a whole city of separate models in a handful of draw calls (docs/SPEC.md 12). All their parts of
 * one material go into one BatchedMesh, which keeps every model's own space, so textures, bark and
 * knitting stay put on it, and skips the models that the camera does not see.
 *
 * - A copy may bring a light version of itself for seeing from afar, and showCopy() swaps the two.
 * - merge() goes further: everything that stands in a quarter of a block becomes a single shape. That is
 *   how the city is drawn when the whole of it is in view (chunks.ts).
 */
import { BatchedMesh, BufferAttribute, BufferGeometry, Group, Matrix3, Matrix4, type InterleavedBufferAttribute, type Material, type Mesh, type Object3D } from 'three';

/** One copy of a model, standing somewhere. */
export interface Placed {
  readonly model: Object3D;
  readonly matrix: Matrix4;
}

/** The same with its light version, for seeing from afar. */
export interface Standing extends Placed {
  readonly far?: Object3D;
}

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

const tidied = new WeakMap<BufferGeometry, Map<string, BufferGeometry>>();

/** A geometry with exactly the attributes that its material reads. */
function tidy(geometry: BufferGeometry, name: string, moving: boolean): BufferGeometry {
  const known = tidied.get(geometry) ?? new Map<string, BufferGeometry>();
  tidied.set(geometry, known);
  const key = `${name}:${moving}`;
  const had = known.get(key);
  if (had) return had;
  const out = new BufferGeometry();
  const count = geometry.getAttribute('position').count;
  const last = geometry.hasAttribute('uv2') ? 'uv2' : 'uv1'; // a cut-out's place on the mask sheet
  for (const [part, [size, store]] of Object.entries({ ...LAYOUTS[name]!, ...(moving ? PART : {}) })) {
    out.setAttribute(part, STORES[store](numbers(geometry.getAttribute(part === 'uv1' ? last : part) as Attribute | undefined, size, count), size));
  }
  const index = geometry.getIndex();
  out.setIndex(index ? new BufferAttribute(new Uint32Array(index.array), 1) : [...Array(count).keys()]);
  known.set(key, out);
  return out;
}

/** The meshes of a model by the name of their material, and where each stands in it. */
function parts(model: Object3D, name: string): { mesh: Mesh; key: string; own: Matrix4 }[] {
  const out: { mesh: Mesh; key: string; own: Matrix4 }[] = [];
  model.updateMatrixWorld(true);
  model.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    const { name: key } = mesh.material as Material;
    if (!(key in LAYOUTS)) throw new Error(`${name}: ${mesh.name} has an unknown material, ${key}.`);
    out.push({ mesh, key, own: mesh.matrixWorld.clone() });
  });
  return out;
}

/** One mesh of a copy inside a batch: its number there, and its two shapes (-1: it has none of this material). */
interface Slot {
  readonly mesh: BatchedMesh;
  readonly id: number;
  /** Where the mesh stands in its model. */
  readonly own: Matrix4;
  readonly near: number;
  readonly far: number;
}

const slots = new WeakMap<Group, Slot[][]>();
const moved = new Matrix4();

/** Move copy number `index` of a batch somewhere else. */
export function moveCopy(group: Group, index: number, matrix: Matrix4): void {
  for (const { mesh, id, own } of slots.get(group)?.[index] ?? []) mesh.setMatrixAt(id, moved.multiplyMatrices(matrix, own));
}

/** How a copy is drawn: not at all, as it is, or in its light version. */
export const enum Look {
  hidden,
  near,
  far,
}

/** Swap copy number `index` for its light version, back again, or hide it. */
export function showCopy(group: Group, index: number, look: Look): void {
  for (const { mesh, id, near, far } of slots.get(group)?.[index] ?? []) {
    const shape = look === Look.hidden ? -1 : look === Look.far ? far : near;
    if (shape >= 0 && mesh.getGeometryIdAt(id) !== shape) mesh.setGeometryIdAt(id, shape);
    if (mesh.getVisibleAt(id) !== shape >= 0) mesh.setVisibleAt(id, shape >= 0);
  }
}

const total = (shapes: Iterable<BufferGeometry>, count: (geometry: BufferGeometry) => number): number => {
  let sum = 0;
  for (const shape of shapes) sum += count(shape);
  return sum;
};
const corners = (geometry: BufferGeometry): number => geometry.getAttribute('position').count;
const indices = (geometry: BufferGeometry): number => geometry.getIndex()!.count;

/**
 * All the models in one group: one mesh for each material, named after it. `moving` is for models whose parts
 * can move (movers.ts): it gives their materials, and a copy has the same number in every mesh as in `placed`.
 */
export function batch(placed: readonly Standing[], name = 'Batch', moving?: (material: Material) => Material): Group {
  interface Copy {
    readonly index: number;
    readonly own: Matrix4;
    readonly matrix: Matrix4;
    near: BufferGeometry | null;
    far: BufferGeometry | null;
  }
  const kinds = new Map<string, { material: Material; shapes: Set<BufferGeometry>; copies: Copy[] }>();
  placed.forEach(({ model, far, matrix }, index) => {
    const mine = new Map<string, Copy[]>();
    const add = (look: 'near' | 'far', { mesh, key, own }: ReturnType<typeof parts>[number]): void => {
      const kind = kinds.get(key) ?? { material: mesh.material as Material, shapes: new Set(), copies: [] };
      kinds.set(key, kind);
      const shape = tidy(mesh.geometry, key, moving !== undefined);
      kind.shapes.add(shape);
      const free = mine.get(key)?.find((copy) => copy[look] === null && copy.own.equals(own));
      if (free) {
        free[look] = shape;
        return;
      }
      const copy: Copy = { index, own, matrix: new Matrix4().multiplyMatrices(matrix, own), near: null, far: null, [look]: shape };
      kind.copies.push(copy);
      mine.set(key, [...(mine.get(key) ?? []), copy]);
    };
    for (const part of parts(model, name)) add('near', part);
    if (far) for (const part of parts(far, name)) add('far', part);
  });
  const group = new Group();
  group.name = name;
  const own: Slot[][] = placed.map(() => []);
  slots.set(group, own);
  for (const [key, { material, shapes, copies }] of kinds) {
    if (moving) {
      const [any] = shapes;
      placed.forEach((_, index) => {
        if (copies[index]?.index !== index) copies.splice(index, 0, { index, own: new Matrix4(), matrix: new Matrix4(), near: null, far: null });
      });
      if (copies.length !== placed.length || !any) throw new Error(`${name}: a model that moves has more than one mesh of ${key}.`);
    }
    const mesh = new BatchedMesh(copies.length, total(shapes, corners), total(shapes, indices), moving ? moving(material) : material);
    mesh.name = `${name}:${key}`;
    const ids = new Map([...shapes].map((shape) => [shape, mesh.addGeometry(shape)]));
    for (const copy of copies) {
      const near = copy.near ? ids.get(copy.near)! : -1;
      const far = copy.far ? ids.get(copy.far)! : -1;
      const id = mesh.addInstance(Math.max(near, far, 0));
      if (near >= 0) mesh.setGeometryIdAt(id, near);
      else mesh.setVisibleAt(id, false);
      mesh.setMatrixAt(id, copy.matrix);
      own[copy.index]!.push({ mesh, id, own: copy.own, near, far });
    }
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  return group;
}

/** Everything of one material in one place, moved to where it stands in the city. */
function weld(pieces: readonly { shape: BufferGeometry; matrix: Matrix4 }[]): BufferGeometry {
  const count = pieces.reduce((sum, { shape }) => sum + corners(shape), 0);
  const index = new Uint32Array(pieces.reduce((sum, { shape }) => sum + indices(shape), 0));
  const out = new BufferGeometry();
  const first = pieces[0]!.shape;
  const arrays = Object.entries(first.attributes).map(([name, attribute]) => {
    const { array, itemSize, normalized } = attribute as BufferAttribute;
    const own = new (array.constructor as new (length: number) => typeof array)(itemSize * count);
    out.setAttribute(name, new BufferAttribute(own, itemSize, normalized));
    return { name, own, itemSize };
  });
  const turn = new Matrix3();
  let corner = 0;
  let at = 0;
  for (const { shape, matrix } of pieces) {
    const many = corners(shape);
    for (const { name, own, itemSize } of arrays) {
      const from = (shape.getAttribute(name) as BufferAttribute).array;
      const start = itemSize * corner;
      if (name === 'position') {
        const e = matrix.elements;
        for (let i = 0; i < 3 * many; i += 3) {
          const [x, y, z] = [from[i]!, from[i + 1]!, from[i + 2]!];
          own[start + i] = e[0]! * x + e[4]! * y + e[8]! * z + e[12]!;
          own[start + i + 1] = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!;
          own[start + i + 2] = e[2]! * x + e[6]! * y + e[10]! * z + e[14]!;
        }
      } else if (name === 'normal') {
        const e = turn.getNormalMatrix(matrix).elements;
        for (let i = 0; i < 4 * many; i += 4) {
          const [x, y, z] = [from[i]!, from[i + 1]!, from[i + 2]!];
          const [a, b, c] = [e[0]! * x + e[3]! * y + e[6]! * z, e[1]! * x + e[4]! * y + e[7]! * z, e[2]! * x + e[5]! * y + e[8]! * z];
          const long = 127 / (Math.sqrt(a * a + b * b + c * c) || 1);
          own[start + i] = Math.round(a * long);
          own[start + i + 1] = Math.round(b * long);
          own[start + i + 2] = Math.round(c * long);
        }
      } else own.set(from, start);
    }
    const order = shape.getIndex()!.array;
    for (let i = 0; i < order.length; i += 1) index[at + i] = order[i]! + corner;
    corner += many;
    at += order.length;
  }
  out.setIndex(new BufferAttribute(index, 1));
  return out;
}

/** What stands still, as a single shape for every material and every place. */
export interface Merged {
  readonly group: Group;
  /** Draw place number `index`, or not. */
  show(index: number, on: boolean): void;
}

/** Weld together all that stands in each place. `remake` gives the material that they are drawn with. */
export function merge(places: readonly (readonly Placed[])[], name: string, remake: (material: Material) => Material = (material) => material): Merged {
  const kinds = new Map<string, { material: Material; pieces: { shape: BufferGeometry; matrix: Matrix4 }[][] }>();
  places.forEach((placed, place) => {
    for (const { model, matrix } of placed) {
      for (const { mesh, key, own } of parts(model, name)) {
        const kind = kinds.get(key) ?? { material: mesh.material as Material, pieces: places.map(() => []) };
        kinds.set(key, kind);
        kind.pieces[place]!.push({ shape: tidy(mesh.geometry, key, false), matrix: new Matrix4().multiplyMatrices(matrix, own) });
      }
    }
  });
  const group = new Group();
  group.name = name;
  const seen: { mesh: BatchedMesh; id: number }[][] = places.map(() => []);
  for (const [key, { material, pieces }] of kinds) {
    const welded = pieces.map((some) => (some.length ? weld(some) : null));
    const shapes = welded.filter((shape) => shape !== null);
    const mesh = new BatchedMesh(shapes.length, total(shapes, corners), total(shapes, indices), remake(material));
    mesh.name = `${name}:${key}`;
    welded.forEach((shape, place) => {
      if (!shape) return;
      const id = mesh.addInstance(mesh.addGeometry(shape));
      mesh.setMatrixAt(id, moved.identity());
      seen[place]!.push({ mesh, id });
    });
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  return {
    group,
    show: (place, on) => {
      for (const { mesh, id } of seen[place]!) if (mesh.getVisibleAt(id) !== on) mesh.setVisibleAt(id, on);
    },
  };
}
