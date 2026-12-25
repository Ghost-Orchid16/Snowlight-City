/**
 * Rivers and ponds: where their water lies, how far any place is from the shore, and which way a river
 * runs there. The water, the snowy banks round it and everything that drifts on it are made from this,
 * so they always fit each other.
 *
 * Outlines are smooth curves through a few points, in metres (three.js x and z).
 */
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, DataTexture, HalfFloatType, LinearFilter, RGBAFormat, DataUtils, Vector3, type Vector4Tuple } from 'three';

/** All water in the city lies at the same height, so that one mirrored picture serves all of it. */
export const WATER_LEVEL = -0.9;

export type Point = readonly [x: number, z: number];

export interface River {
  /** Its banks, both listed the way the water runs. `straight` ones (a quay) keep their corners. */
  readonly left: readonly Point[];
  readonly right: readonly Point[];
  /** Metres a second in the middle. */
  readonly speed: number;
  /** Rocks that part the water: x, z, radius. */
  readonly rocks?: readonly (readonly [number, number, number])[];
}

export interface Pond {
  readonly outline: readonly Point[];
}

interface Line {
  readonly points: Float32Array; // x, z, x, z...
}

const STEP = 0.35; // metres between the points of a curve

function curve(points: readonly Point[], closed: boolean): Line {
  const smooth = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)), closed, 'centripetal');
  const count = Math.max(8, Math.ceil(smooth.getLength() / STEP));
  return { points: new Float32Array(smooth.getSpacedPoints(count).flatMap(({ x, z }) => [x, z])) };
}

/** The nearest place on a line: how far it is, and in which direction the line runs there. */
function nearest({ points }: Line, x: number, z: number): [distance: number, dx: number, dz: number] {
  let best = Infinity;
  let dx = 1;
  let dz = 0;
  for (let i = 0; i + 3 < points.length; i += 2) {
    const ax = points[i]!;
    const az = points[i + 1]!;
    const ex = points[i + 2]! - ax;
    const ez = points[i + 3]! - az;
    const long = ex * ex + ez * ez;
    const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (long || 1)));
    const px = ax + t * ex - x;
    const pz = az + t * ez - z;
    const d = px * px + pz * pz;
    if (d < best) {
      best = d;
      dx = ex;
      dz = ez;
    }
  }
  const length = Math.hypot(dx, dz) || 1;
  return [Math.sqrt(best), dx / length, dz / length];
}

function inside({ points }: Line, x: number, z: number): boolean {
  let within = false;
  for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
    const zi = points[i + 1]!;
    const zj = points[j + 1]!;
    if (zi > z !== zj > z && x < ((points[j]! - points[i]!) * (z - zi)) / (zj - zi) + points[i]!) within = !within;
  }
  return within;
}

export interface Spot {
  /** Metres from the shore: above 0 in the water, below 0 on land. */
  readonly out: number;
  /** Which way the water runs, and how fast (metres a second). */
  readonly flow: readonly [number, number];
  /** Still water (a pond) is frozen all over. */
  readonly pond: boolean;
}

const smooth = (t: number): number => {
  const s = Math.min(1, Math.max(0, t));
  return s * s * (3 - 2 * s);
};

export class Shore {
  private readonly rivers: { river: River; left: Line; right: Line; area: Line }[];
  private readonly ponds: Line[];

  constructor({ rivers = [], ponds = [] }: { rivers?: readonly River[]; ponds?: readonly Pond[] }) {
    this.rivers = rivers.map((river) => {
      const left = curve(river.left, false);
      const right = curve(river.right, false);
      const back: number[] = [];
      for (let i = right.points.length - 2; i >= 0; i -= 2) back.push(right.points[i]!, right.points[i + 1]!);
      return { river, left, right, area: { points: new Float32Array([...left.points, ...back]) } };
    });
    this.ponds = ponds.map(({ outline }) => curve(outline, true));
  }

  /** `room`: metres that something wide keeps from every rock, so the water carries it round in a wider bend. */
  at(x: number, z: number, room = 0): Spot {
    let out = -Infinity;
    let flow: [number, number] = [0, 0];
    let pond = false;
    for (const line of this.ponds) {
      const far = nearest(line, x, z)[0];
      const here = inside(line, x, z) ? far : -far;
      if (here > out) {
        out = here;
        pond = true;
      }
    }
    for (const { river, left, right, area } of this.rivers) {
      const [toLeft, lx, lz] = nearest(left, x, z);
      const [toRight, rx, rz] = nearest(right, x, z);
      const far = Math.min(toLeft, toRight);
      const here = inside(area, x, z) ? far : -far;
      if (here <= out) continue;
      out = here;
      pond = false;
      // Between the banks the water turns from the way of the one to the way of the other, and runs slower beside them.
      const across = toLeft / (toLeft + toRight || 1);
      let fx = lx + (rx - lx) * across;
      let fz = lz + (rz - lz) * across;
      const pace = (river.speed * (0.25 + 0.75 * (1 - (2 * across - 1) ** 2))) / (Math.hypot(fx, fz) || 1);
      fx *= pace;
      fz *= pace;
      for (const [cx, cz, stone] of river.rocks ?? []) {
        const radius = stone + room;
        // As round a pillar in a stream: it parts in front, runs along the sides, and closes behind.
        const ox = x - cx;
        const oz = z - cz;
        const d = Math.hypot(ox, oz) || 1e-3;
        const share = Math.min(1, radius / d) ** 2;
        const toward = (fx * ox + fz * oz) / d;
        fx += share * (fx - (2 * toward * ox) / d);
        fz += share * (fz - (2 * toward * oz) / d);
        const slow = smooth((d - radius) / radius);
        fx *= slow;
        fz *= slow;
      }
      flow = here > 0 ? [fx, fz] : [0.3 * fx, 0.3 * fz];
    }
    return { out, flow, pond };
  }

  /**
   * The same as a picture for shaders, over a rectangle (x, z, width, depth in metres): red and green the
   * flow in metres a second, blue the metres from the shore, alpha 1 where the water is a pond.
   */
  chart([x0, z0, wide, deep]: Vector4Tuple, texels = 4): DataTexture {
    const w = Math.round(wide * texels);
    const h = Math.round(deep * texels);
    const data = new Uint16Array(w * h * 4);
    for (let j = 0; j < h; j += 1) {
      for (let i = 0; i < w; i += 1) {
        const { out, flow, pond } = this.at(x0 + ((i + 0.5) / w) * wide, z0 + ((j + 0.5) / h) * deep);
        [flow[0], flow[1], out, pond ? 1 : 0].forEach((value, k) => {
          data[4 * (w * j + i) + k] = DataUtils.toHalfFloat(value);
        });
      }
    }
    const texture = new DataTexture(data, w, h, RGBAFormat, HalfFloatType);
    texture.name = 'ShoreChart';
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }
}

/** Smooth noise between -1 and 1. */
export function lump(x: number, z: number, seed = 0): number {
  const hash = (i: number, j: number): number => {
    const v = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453;
    return 2 * (v - Math.floor(v)) - 1;
  };
  const i = Math.floor(x);
  const j = Math.floor(z);
  const u = smooth(x - i);
  const v = smooth(z - j);
  const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}

/** How wide a bank is, from the water up to level ground, in metres. */
const BANK = 2.3;

/** The height of snowy ground near water: `level` away from it, then a rounded bank down into it. */
export function bankHeight(shore: Shore, x: number, z: number, level: number): number {
  const inland = -shore.at(x, z).out + 0.35 * lump(x / 2.3, z / 2.3, 3); // a ragged shoreline
  if (inland <= 0) return WATER_LEVEL - 0.5 * smooth(-inland / 0.8);
  const rise = 1 - (1 - Math.min(1, inland / BANK)) ** 2.4;
  return WATER_LEVEL + (level - WATER_LEVEL) * rise;
}

/** Snowy ground as a grid over a rectangle. `height` gives metres, or null where there is no ground. */
export function makeLand([x0, z0, wide, deep]: Vector4Tuple, cell: number, height: (x: number, z: number) => number | null): BufferGeometry {
  const nx = Math.round(wide / cell);
  const nz = Math.round(deep / cell);
  const positions = new Float32Array((nx + 1) * (nz + 1) * 3);
  const normals = new Float32Array(positions.length);
  const known = new Uint8Array((nx + 1) * (nz + 1));
  const e = 0.5 * cell;
  for (let j = 0; j <= nz; j += 1) {
    for (let i = 0; i <= nx; i += 1) {
      const n = (nx + 1) * j + i;
      const x = x0 + (wide * i) / nx;
      const z = z0 + (deep * j) / nz;
      const y = height(x, z);
      if (y === null) continue;
      known[n] = 1;
      const slope = (a: number | null, b: number | null): number => (a === null || b === null ? 0 : (b - a) / (2 * e));
      const normal = new Vector3(-slope(height(x - e, z), height(x + e, z)), 1, -slope(height(x, z - e), height(x, z + e))).normalize();
      positions.set([x, y, z], 3 * n);
      normals.set([normal.x, normal.y, normal.z], 3 * n);
    }
  }
  const index: number[] = [];
  for (let j = 0; j < nz; j += 1) {
    for (let i = 0; i < nx; i += 1) {
      const a = (nx + 1) * j + i;
      const b = a + 1;
      const c = a + nx + 1;
      const d = c + 1;
      if (!known[a] || !known[b] || !known[c] || !known[d]) continue;
      const y = (n: number): number => positions[3 * n + 1]!;
      if (Math.max(y(a), y(b), y(c), y(d)) < WATER_LEVEL - 0.1) continue; // under water
      if (Math.abs(y(a) - y(d)) < Math.abs(y(b) - y(c))) index.push(a, c, d, a, d, b);
      else index.push(a, c, b, b, c, d);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  geometry.setIndex(index);
  return geometry;
}
