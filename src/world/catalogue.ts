/**
 * The asset catalogue lineup (review only): the objects of each family GLB stood side by side in a
 * row, fronts aligned, with a small name label under each, like a model maker's shelf.
 *
 *   ?view=cat-<family>-<page>   one family, `PAGE_SIZE` objects per page (page 0 first)
 *   ?view=cat-all-0             every building family, one row each, smallest in front
 *   ?view=cat-samples-<page>    one sample of every finish (sampleBoard.ts)
 *
 * Objects keep their own origin (base centre) in the GLB; only their placement here changes.
 */
import { Box3, Group, MathUtils, PerspectiveCamera, Vector3, type Object3D } from 'three';

export const PAGE_SIZE = 6;
const GAP = 2.4;
/** Building families in the overview, front row first. */
export const OVERVIEW_ROWS = ['houses', 'rowhouses', 'shops', 'stores', 'civic', 'landmarks', 'lofts', 'flats', 'apartments', 'towers', 'skyline'];
const ROW_GAP = 7;

export interface CatalogueView {
  readonly family: string;
  readonly page: number;
  /** One item of the page, framed close up. */
  readonly item?: number;
  /** Frame only the lower front of that item (walls, entrance and surfaces up close). */
  readonly detail?: boolean;
}

export interface CatalogueItem {
  readonly name: string;
  readonly object: Object3D;
  readonly box: Box3;
}

export function parseCatalogueView(view: string | null): CatalogueView | null {
  const match = /^cat-([a-z_]+)-(\d+)(?:-(\d+)(-d)?)?$/.exec(view ?? '');
  if (!match) return null;
  if (match[3] === undefined) return { family: match[1], page: Number(match[2]) };
  return { family: match[1], page: Number(match[2]), item: Number(match[3]), detail: match[4] !== undefined };
}

/** Stand a page of a family's objects in a row along x, fronts (+z) on one line. */
export function layoutRow(root: Object3D, page: number, all = false, item?: number): { group: Group; items: CatalogueItem[] } {
  const group = new Group();
  group.name = 'CatalogueRow';
  let objects = all ? [...root.children] : [...root.children].slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  if (item !== undefined) objects = objects.slice(item, item + 1);
  let x = 0;
  let gap = GAP;
  const items: CatalogueItem[] = [];
  for (const object of objects) {
    const local = new Box3().setFromObject(object);
    object.position.set(x - local.min.x, 0, -local.max.z);
    group.add(object);
    object.updateMatrixWorld(true);
    items.push({ name: object.name, object, box: new Box3().setFromObject(object) });
    const wide = local.max.x - local.min.x;
    gap = root.userData.gap ? root.userData.gap * wide : GAP; // the sample board stands closer together
    x += wide + gap;
  }
  const width = x - gap;
  group.position.x = -width / 2;
  group.updateMatrixWorld(true);
  for (const item of items) item.box.setFromObject(item.object);
  return { group, items };
}

/** Rows of whole families, one behind the other (front row first), each centred on x = 0. */
export function layoutRows(roots: Object3D[]): { group: Group; items: CatalogueItem[] } {
  const group = new Group();
  group.name = 'CatalogueRows';
  const items: CatalogueItem[] = [];
  let z = 0;
  for (const root of roots) {
    const row = layoutRow(root, 0, true);
    const depth = Math.max(...row.items.map((item) => item.box.max.z - item.box.min.z));
    row.group.position.z = z;
    group.add(row.group);
    group.updateMatrixWorld(true);
    for (const item of row.items) items.push({ ...item, box: new Box3().setFromObject(item.object) });
    z -= depth + ROW_GAP;
  }
  return { group, items };
}

/**
 * Place the camera at the given yaw and pitch so the boxes fill the frame (margin = share of the
 * frame left free on each side). Returns the look-at target.
 */
export function fitCamera(camera: PerspectiveCamera, boxes: Box3[], yawDeg: number, pitchDeg: number, margin = 0.04): Vector3 {
  const points: Vector3[] = [];
  for (const box of boxes) {
    for (let i = 0; i < 8; i++) {
      points.push(new Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
    }
  }
  const yaw = MathUtils.degToRad(yawDeg);
  const pitch = MathUtils.degToRad(pitchDeg);
  const back = new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  const right = new Vector3().crossVectors(new Vector3(0, 1, 0), back).normalize();
  const up = new Vector3().crossVectors(back, right);
  const tanY = Math.tan(MathUtils.degToRad(camera.fov) / 2);
  const tanX = tanY * camera.aspect;
  const centre = new Box3().setFromPoints(points).getCenter(new Vector3());
  const position = centre.clone().addScaledVector(back, 60);
  for (let iteration = 0; iteration < 40; iteration++) {
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const p of points) {
      const d = p.clone().sub(position);
      const depth = -d.dot(back);
      x0 = Math.min(x0, d.dot(right) / (depth * tanX));
      x1 = Math.max(x1, d.dot(right) / (depth * tanX));
      y0 = Math.min(y0, d.dot(up) / (depth * tanY));
      y1 = Math.max(y1, d.dot(up) / (depth * tanY));
    }
    const depth = -centre.clone().sub(position).dot(back);
    const scale = Math.max((x1 - x0) / (2 - 2 * margin), (y1 - y0) / (2 - 2 * margin));
    position.addScaledVector(right, ((x0 + x1) / 2) * depth * tanX);
    position.addScaledVector(up, ((y0 + y1) / 2) * depth * tanY);
    position.addScaledVector(back, depth * (scale - 1) * 0.7);
  }
  const depth = -centre.clone().sub(position).dot(back);
  const target = position.clone().addScaledVector(back, -depth);
  camera.position.copy(position);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  return target;
}

/** The lower front of a box: the walls and entrance a person sees from the pavement. */
export function detailBox(box: Box3): Box3 {
  const size = box.getSize(new Vector3());
  const height = Math.min(size.y * 0.42, 6.5);
  const width = Math.min(size.x * 0.62, 7.5);
  const cx = (box.min.x + box.max.x) / 2;
  return new Box3(new Vector3(cx - width / 2, box.min.y, box.max.z - 3.0), new Vector3(cx + width / 2, box.min.y + height, box.max.z));
}

/** Small name labels under each object (HTML, placed once: review cameras do not move). */
export function labelItems(container: HTMLElement, camera: PerspectiveCamera, items: CatalogueItem[], width: number, height: number): void {
  for (const old of container.querySelectorAll('.catalogue-label')) old.remove();
  for (const item of items) {
    const anchor = new Vector3((item.box.min.x + item.box.max.x) / 2, item.box.min.y, item.box.max.z).project(camera);
    const label = document.createElement('p');
    label.className = 'catalogue-label';
    label.textContent = item.name.replace(/_/g, ' ');
    label.style.left = `${((anchor.x + 1) / 2) * width}px`;
    label.style.top = `${((1 - anchor.y) / 2) * height + 8}px`;
    container.append(label);
  }
}
