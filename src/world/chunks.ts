/**
 * How near and how far things are drawn (docs/SPEC.md 12). Three steps, by the distance from the camera:
 *
 *   1. near by, every model as it is;
 *   2. further off, its light version (kit/catalogue.py, families `<name>_far`), trees sooner than houses;
 *   3. beyond that, a quarter of a block with all that stands in it is one single shape.
 *
 * At its usual distance the game shows step 1, and step 2 for trees. With the whole city in view there are only
 * a few dozen shapes left to draw. The mirror in ice and wet road (core/mirror.ts) always gets by with step 3.
 */
import { Box3, Group, Vector3, type Material, type Matrix4 } from 'three';
import { batch, Look, merge, showCopy, type Merged, type Standing } from './batch';
import { STREETS_X, STREETS_Z } from './layout';

/** Metres: beyond this, trees and other fine things, and then all else, are drawn in their light versions. */
const NEAR = { fine: 60, other: 104 };
/** And here whole quarters begin. A little apart, so that nothing flickers between two steps. */
const MERGED = 108;
const SLACK = 4;

/** The lines between the quarters: along the middle of the streets, and through the middle of the blocks. */
const halves = (lines: readonly number[]): number[] => lines.flatMap((line, i) => (i ? [(lines[i - 1]! + line) / 2, line] : [line]));
const LINES_X = halves(STREETS_X);
const LINES_Z = halves(STREETS_Z);
const between = (lines: readonly number[], v: number): number => {
  let n = 0;
  while (n < lines.length && v >= lines[n]!) n += 1;
  return n;
};
export const QUARTERS = (LINES_X.length + 1) * (LINES_Z.length + 1);
/** Which quarter of a block a place is in. */
export const quarterAt = (x: number, z: number): number => between(LINES_Z, z) * (LINES_X.length + 1) + between(LINES_X, x);

export interface Quarter {
  readonly box: Box3;
  /** Is it drawn as a single shape now? */
  merged: boolean;
}

export class Chunks {
  readonly group = new Group();
  readonly quarters: readonly Quarter[];
  private readonly copies: Group;
  private readonly merged: Merged;
  private readonly places: readonly { readonly x: number; readonly y: number; readonly z: number; readonly quarter: number; readonly fine: boolean }[];
  private readonly looks: Uint8Array;
  private readonly last = new Vector3(Infinity, Infinity, Infinity);
  private reach = 1;

  /** `remake` gives the material for things that are far away. */
  constructor(placed: readonly Standing[], remake: (material: Material) => Material) {
    this.group.name = 'City';
    this.copies = batch(placed, 'Near');
    this.places = placed.map(({ matrix, model }) => {
      const at = new Vector3().setFromMatrixPosition(matrix);
      return { x: at.x, y: at.y + 2, z: at.z, quarter: quarterAt(at.x, at.z), fine: /^(tree|fir|shrub)_/.test(model.name) };
    });
    const groups: { model: Standing['model']; matrix: Matrix4 }[][] = Array.from({ length: QUARTERS }, () => []);
    placed.forEach(({ model, far, matrix }, i) => groups[this.places[i]!.quarter]!.push({ model: far ?? model, matrix }));
    this.merged = merge(groups, 'Far', remake);
    const size = new Map<Standing['model'], Box3>();
    this.quarters = groups.map((some) => {
      const box = new Box3();
      for (const { model, matrix } of some) {
        const own = size.get(model) ?? new Box3().setFromObject(model);
        size.set(model, own);
        box.union(own.clone().applyMatrix4(matrix));
      }
      return { box, merged: false };
    });
    this.looks = new Uint8Array(placed.length).fill(Look.near);
    this.quarters.forEach((_, i) => this.merged.show(i, false));
    this.group.add(this.copies, this.merged.group);
  }

  /** From the quality preset: 1 as usual, less to go over to light versions sooner. */
  setReach(reach: number): void {
    this.reach = reach;
    this.last.setScalar(Infinity);
  }

  /** Choose for a camera, before drawing. */
  update(eye: Vector3): void {
    if (eye.distanceToSquared(this.last) < 0.25) return;
    this.last.copy(eye);
    const { reach } = this;
    this.quarters.forEach((quarter, i) => {
      if (quarter.box.isEmpty()) return;
      const far = quarter.box.distanceToPoint(eye);
      const merged = far > MERGED * reach + (quarter.merged ? -SLACK : SLACK);
      if (merged === quarter.merged) return;
      quarter.merged = merged;
      this.merged.show(i, merged);
    });
    this.places.forEach(({ x, y, z, quarter, fine }, i) => {
      let look = Look.hidden;
      if (!this.quarters[quarter]!.merged) {
        const far = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
        const most = (fine ? NEAR.fine : NEAR.other) * reach + (this.looks[i] === Look.far ? -0.5 : 0.5) * SLACK;
        look = far > most ? Look.far : Look.near;
      }
      if (look === this.looks[i]) return;
      this.looks[i] = look;
      showCopy(this.copies, i, look);
    });
  }

  /** The highest thing in a part of the ground (x and z of two corners), in metres. */
  top(x0: number, z0: number, x1: number, z1: number): number {
    let top = 0;
    for (const { box } of this.quarters) {
      if (!box.isEmpty() && box.max.x > x0 && box.min.x < x1 && box.max.z > z0 && box.min.z < z1) top = Math.max(top, box.max.y);
    }
    return top;
  }

  /** Draw everything in its simplest form while `draw` runs (for the mirror). */
  simply(draw: () => void): void {
    this.copies.visible = false;
    this.quarters.forEach((_, i) => this.merged.show(i, true));
    draw();
    this.copies.visible = true;
    this.quarters.forEach(({ merged }, i) => this.merged.show(i, merged));
  }
}
