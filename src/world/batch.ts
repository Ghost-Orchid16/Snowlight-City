/**
 * Draws a whole street of separate models in a handful of draw calls (docs/SPEC.md 12). All their
 * parts of one material go into one BatchedMesh, which keeps every model's own space, so textures,
 * bark and knitting stay put on it, and skips the models that the camera does not see.
 */
import { BatchedMesh, BufferAttribute, BufferGeometry, Group, Matrix4, type InterleavedBufferAttribute, type Material, type Mesh, type Object3D } from 'three';

/** One copy of a model, standing somewhere. */
export interface Placed {
  readonly model: Object3D;
  readonly matrix: Matrix4;
}

type Attribute = BufferAttribute | InterleavedBufferAttribute;

/** What each material's shader reads: name and numbers per corner. What a model lacks is 0. */
const LAYOUTS: Record<string, Record<string, number>> = {
  M_Palette: { position: 3, normal: 3, uv: 2, _window: 2, _shade: 2 },
  M_Snow: { position: 3, normal: 3, _shade: 2 },
  M_Cutout: { position: 3, normal: 3, uv: 2, uv1: 2, _shade: 2 },
};

/** A geometry with exactly the attributes that its material reads, as plain floats (normals as bytes). */
function tidy(geometry: BufferGeometry, layout: Record<string, number>): BufferGeometry {
  const out = new BufferGeometry();
  const count = geometry.getAttribute('position').count;
  const last = geometry.hasAttribute('uv2') ? 'uv2' : 'uv1'; // a cut-out's place on the mask sheet
  for (const [name, size] of Object.entries(layout)) {
    const source = geometry.getAttribute(name === 'uv1' ? last : name) as Attribute | undefined;
    const bytes = name === 'normal';
    const values = bytes ? new Int8Array(4 * count) : new Float32Array(size * count);
    const attribute = new BufferAttribute(values, bytes ? 4 : size, bytes);
    if (source) for (let i = 0; i < count; i += 1) for (let k = 0; k < size; k += 1) attribute.setComponent(i, k, source.getComponent(i, k));
    out.setAttribute(name, attribute);
  }
  const index = geometry.getIndex();
  out.setIndex(index ? new BufferAttribute(new Uint32Array(index.array), 1) : [...Array(count).keys()]);
  return out;
}

/** One mesh of a copy inside a batch, to move it about. */
interface Handle {
  readonly mesh: BatchedMesh;
  readonly id: number;
  /** Where the mesh stands in its model. */
  readonly own: Matrix4;
}

const handles = new WeakMap<Group, Handle[][]>();
const moved = new Matrix4();

/** Move copy number `index` of a batch somewhere else. */
export function moveCopy(group: Group, index: number, matrix: Matrix4): void {
  for (const { mesh, id, own } of handles.get(group)?.[index] ?? []) mesh.setMatrixAt(id, moved.multiplyMatrices(matrix, own));
}

/** All the models in one group: one mesh for each material, named after it. */
export function batch(placed: readonly Placed[], name = 'Batch'): Group {
  const parts = new Map<string, { material: Material; copies: Map<BufferGeometry, { index: number; own: Matrix4; matrix: Matrix4 }[]> }>();
  placed.forEach(({ model, matrix }, index) => {
    model.updateMatrixWorld(true);
    model.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      const material = mesh.material as Material;
      if (!(material.name in LAYOUTS)) throw new Error(`${name}: ${mesh.name} has an unknown material, ${material.name}.`);
      const part = parts.get(material.name) ?? { material, copies: new Map() };
      parts.set(material.name, part);
      const places = part.copies.get(mesh.geometry) ?? [];
      places.push({ index, own: mesh.matrixWorld.clone(), matrix: new Matrix4().multiplyMatrices(matrix, mesh.matrixWorld) });
      part.copies.set(mesh.geometry, places);
    });
  });
  const group = new Group();
  group.name = name;
  const own: Handle[][] = placed.map(() => []);
  handles.set(group, own);
  for (const [key, { material, copies }] of parts) {
    const shapes = [...copies.keys()].map((geometry) => tidy(geometry, LAYOUTS[key]!));
    const total = (count: (geometry: BufferGeometry) => number): number => shapes.reduce((sum, geometry) => sum + count(geometry), 0);
    const mesh = new BatchedMesh(
      [...copies.values()].reduce((sum, places) => sum + places.length, 0),
      total((geometry) => geometry.getAttribute('position').count),
      total((geometry) => geometry.getIndex()!.count),
      material,
    );
    mesh.name = `${name}:${key}`;
    [...copies.values()].forEach((places, i) => {
      const id = mesh.addGeometry(shapes[i]!);
      for (const place of places) {
        const copy = mesh.addInstance(id);
        mesh.setMatrixAt(copy, place.matrix);
        own[place.index]!.push({ mesh, id: copy, own: place.own });
      }
    });
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  return group;
}
