/**
 * How near and how far things are drawn (docs/SPEC.md 12). Three steps, by the distance from the camera:
 *
 *   1. near by, every model as it is;
 *   2. further off, its light version (kit/catalogue.py, families `<name>_far`), trees sooner than houses;
 *   3. and from far away the lightest one (`<name>_least`): walls, roof, snow, and all the lit windows.
 *
 * At its usual distance the game shows step 1, and step 2 for trees. With the whole city in view a house is only
 * a few hundred triangles. stock.ts draws them all, city.ts says from where on which step does. The mirror in
 * ice and wet road (core/mirror.ts) gets by with step 3, and without the ground.
 *
 * And a tall house that stands between the camera and the place that it looks at, or right before the lens, sinks
 * into the snow, and comes up again when it is out of the way: some towers are taller than the camera is high.
 */
import { Box3, Group, MathUtils, Ray, Vector3, type Object3D } from 'three';
import type { QualityPreset } from '../config/quality';
import { LOTS } from './lots';
import type { Placed, Stock } from './stock';

/** Metres: houses higher than this sink while they hide a place that is nearer to the camera than CLOSE. */
const HIGH = 17;
const CLOSE = 130;
/** Before the lens: nearer to it than this share of the way to the place that it looks at. */
const LENS = 0.2;
/** So eagerly do they sink: shares of what is left, a second. */
const SINK = 5;
/** Metres: what is lower than this throws no long shadow into the picture. */
const TALL = 6;

const sight = new Ray();
const spot = new Vector3();

export class Chunks {
  readonly group = new Group();
  private readonly tall: readonly Box3[];
  private readonly high: { readonly index: number; readonly box: Box3; sunk: number }[];
  private readonly last = new Vector3(Infinity, Infinity, Infinity);
  private reach: QualityPreset['reach'] = [1, 1];

  /** `things`: all that `placed` lists, in the same order. `ground`: what lies under it. `lower`: hears of every house that sinks, and how far. */
  constructor(private readonly things: Stock, private readonly ground: readonly Stock[], placed: readonly Placed[], private readonly lower: (index: number, by: number) => void) {
    this.group.name = 'City';
    this.group.add(things.group, ...ground.map(({ group }) => group));
    const sizes = new Map<Object3D, Box3>();
    const boxes = placed.map(({ model, matrix }) => {
      const own = sizes.get(model) ?? new Box3().setFromObject(model);
      sizes.set(model, own);
      return own.clone().applyMatrix4(matrix);
    });
    this.tall = boxes.filter(({ max }) => max.y > TALL);
    this.high = placed.flatMap(({ model }, index) => (model.name in LOTS && boxes[index]!.max.y > HIGH ? [{ index, box: boxes[index]!, sunk: 0 }] : []));
  }

  /** From the quality preset and the size of the picture (Renderer). */
  setReach(reach: QualityPreset['reach']): void {
    this.reach = reach;
    this.last.setScalar(Infinity);
  }

  /** Choose for a camera, before drawing. A small way makes no difference, and what is small depends on how high it is. */
  update(eye: Vector3): void {
    if (eye.distanceTo(this.last) < 0.03 * eye.y) return;
    this.last.copy(eye);
    const [full, light] = this.reach;
    this.things.look(eye, full, light);
    for (const stock of this.ground) stock.look(eye, light, light); // wherever nothing stands, the shape of the snow is all there is to see
  }

  /** Let tall houses sink that stand between a camera and the place on the ground that it looks at. `dt`: seconds. */
  clear(eye: Vector3, target: Vector3, dt: number): void {
    const far = eye.distanceTo(target);
    sight.set(target, spot.subVectors(eye, target).normalize());
    for (const high of this.high) {
      const { box, index } = high;
      const inTheWay = box.distanceToPoint(eye) < LENS * far || (far < CLOSE && sight.intersectBox(box, spot) !== null && spot.y < eye.y && !box.containsPoint(target));
      if (high.sunk === Number(inTheWay)) continue;
      high.sunk = MathUtils.damp(high.sunk, Number(inTheWay), SINK, dt);
      if (Math.abs(high.sunk - Number(inTheWay)) < 0.002) high.sunk = Number(inTheWay);
      const by = high.sunk * (box.max.y + 1);
      this.things.sink(index, by, high.sunk === 1);
      this.lower(index, by);
    }
  }

  /** The highest thing in a part of the ground (x and z of two corners), in metres. */
  top(x0: number, z0: number, x1: number, z1: number): number {
    let top = TALL;
    for (const { min, max } of this.tall) if (max.y > top && max.x > x0 && min.x < x1 && max.z > z0 && min.z < z1) top = max.y;
    return top;
  }

  /** Draw everything in a simpler form while `draw` runs (for the mirror). */
  simply(draw: () => void): void {
    this.things.least = 2;
    for (const { group } of this.ground) group.visible = false;
    draw();
    this.things.least = 0;
    for (const { group } of this.ground) group.visible = true;
  }
}
