/**
 * Ice floes that drift down a river (look step 9). Each keeps to its lane, a line that the water itself
 * would take from one end of the river to the other, round every rock. Where a floe is follows from the
 * time alone, so nothing has to be worked out step by step, and floes in one lane never catch up.
 * `npm run check:water` makes sure that no floe ever touches another, a rock or a bank.
 */
import { Euler, Matrix4, Quaternion, Vector3, type Group, type Vector4Tuple } from 'three';
import type { QualityPreset } from '../config/quality';
import { WATER_LEVEL, type Shore } from './shore';
import { Stock, type Kind } from './stock';

const STEP = 1; // seconds between the points of a lane
const MOST = 6000; // points: something that is on its way for longer is stuck

interface Lane {
  /** x and z, every second. */
  readonly points: Float32Array;
  readonly seconds: number;
}

interface Floe {
  /** Which model it is. */
  readonly model: number;
  readonly lane: Lane;
  /** Seconds that it is ahead of the clock. */
  readonly ahead: number;
  readonly turn: number;
  readonly spin: number;
  readonly wobble: number;
}

/** The way that something `room` metres wide to each side takes when the river carries it from a place, until it leaves the rectangle. */
export function drift(shore: Shore, from: readonly [number, number], room: number, [x0, z0, wide, deep]: Vector4Tuple): Lane {
  const points: number[] = [];
  let [x, z] = from;
  while (points.length < 2 * MOST && x >= x0 && x <= x0 + wide && z >= z0 && z <= z0 + deep) {
    points.push(x, z);
    const [vx, vz] = shore.at(x, z, room).flow;
    const [wx, wz] = shore.at(x + 0.5 * STEP * vx, z + 0.5 * STEP * vz, room).flow; // look half a step ahead: bends stay true
    x += STEP * wx;
    z += STEP * wz;
  }
  return { points: new Float32Array(points), seconds: (points.length / 2 - 1) * STEP };
}

const lot = (n: number): number => {
  const v = Math.sin(n * 91.7 + 13.1) * 43758.5453;
  return v - Math.floor(v);
};
const ease = (t: number): number => {
  const s = Math.min(1, Math.max(0, t));
  return s * s * (3 - 2 * s);
};

export interface LanePlan {
  /** Where it begins, up the river. */
  readonly from: readonly [number, number];
  /** Half the width of its largest floe, in metres. */
  readonly room: number;
  /** The floes in it, one behind the other: which model, and about how many metres to the next. */
  readonly floes: readonly (readonly [model: number, gap: number])[];
}

/** Deal the floes out over their lanes. */
export function layFloes(shore: Shore, lanes: readonly LanePlan[], rect: Vector4Tuple): Floe[] {
  const all: Floe[] = [];
  for (const { from, room, floes } of lanes) {
    const lane = drift(shore, from, room, rect);
    const whole = floes.reduce((sum, [, gap]) => sum + gap, 0);
    let along = 0;
    for (const [model, gap] of floes) {
      const n = all.length;
      all.push({
        model,
        lane,
        ahead: ((along + 0.25 * gap * lot(n)) / whole) * lane.seconds,
        turn: 6.283 * lot(n + 0.3),
        spin: (0.02 + 0.03 * lot(n + 0.6)) * (lot(n + 0.8) < 0.5 ? -1 : 1),
        wobble: 6.283 * lot(n + 0.9),
      });
      along += gap;
    }
  }
  return all;
}

/** Where a floe is at a time: x and z, and for how many seconds it has been on its way. */
export function floeSpot({ lane, ahead }: Floe, time: number): [x: number, z: number, seconds: number] {
  const { points } = lane;
  const seconds = (time + ahead) % lane.seconds;
  const k = 2 * Math.min(Math.floor(seconds / STEP), points.length / 2 - 2);
  const t = seconds / STEP - k / 2;
  return [points[k]! + (points[k + 2]! - points[k]!) * t, points[k + 1]! + (points[k + 3]! - points[k + 1]!) * t, seconds];
}

export class Floes {
  private readonly stock: Stock;
  private readonly floes: readonly Floe[];

  constructor(kinds: readonly Kind[], shore: Shore, lanes: readonly LanePlan[], rect: Vector4Tuple) {
    this.floes = layFloes(shore, lanes, rect);
    this.stock = new Stock('Floes', this.floes.map(({ model }) => ({ kind: kinds[model]!, matrix: new Matrix4() })), true);
    this.stock.shelve([0, 1, 2]);
    this.update(0, new Vector3(), [1, 1]); // the river may not come into view for a while
  }

  get group(): Group {
    return this.stock.group;
  }

  /** `time`: seconds, `eye`: from where they are seen, `reach`: see Renderer. */
  update(time: number, eye: Vector3, reach: QualityPreset['reach']): void {
    this.floes.forEach((floe, i) => {
      const { lane, turn, spin, wobble } = floe;
      const [x, z, seconds] = floeSpot(floe, time);
      // At either end of the river it comes up out of the water, and goes down again.
      const up = ease(seconds / 4) * ease((lane.seconds - seconds) / 4);
      const lean = 0.012;
      tilt.set(lean * Math.sin(0.8 * time + wobble), turn + spin * seconds, lean * Math.cos(0.63 * time + 2 * wobble));
      place.set(x, WATER_LEVEL + 0.01 * Math.sin(0.9 * time + 3 * wobble) - 0.3 * (1 - up), z);
      size.setScalar(0.4 + 0.6 * up);
      this.stock.put(i, matrix.compose(place, way.setFromEuler(tilt), size));
    });
    this.stock.look(eye, ...reach);
  }
}

const matrix = new Matrix4();
const place = new Vector3();
const size = new Vector3();
const way = new Quaternion();
const tilt = new Euler();
