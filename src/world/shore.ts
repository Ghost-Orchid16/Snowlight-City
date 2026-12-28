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
  /** Where people skate, if not everywhere on it: x, z, and how far to the sides and to the front. */
  readonly skated?: readonly (readonly [x: number, z: number, wide: number, deep: number])[];
}

/** A curve as many short pieces, and an index of them: which are nearest to a square of ground, and which cross a row of it. */
interface Line {
  readonly points: Float32Array; // x, z, x, z...
  /** For each of the SQUARES. */
  readonly near: readonly Map<number, Int32Array>[];
  readonly rows: Map<number, Int32Array>;
  /** x and z of two corners round all of it. */
  readonly box: readonly [number, number, number, number];
}

const STEP = 0.8; // metres between the points of a curve
/** Metres: a large square has looked at the whole line, the small ones in it only at what the large one has found. */
const SQUARES = [64, 8] as const;
const ROW = 2;

function line(points: Float32Array): Line {
  const [xs, zs] = [0, 1].map((axis) => points.filter((_, i) => i % 2 === axis)) as [Float32Array, Float32Array];
  return { points, near: SQUARES.map(() => new Map<number, Int32Array>()), rows: new Map(), box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] };
}

function curve(points: readonly Point[], closed: boolean): Line {
  const smooth = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)), closed, 'centripetal');
  const count = Math.max(8, Math.ceil(smooth.getLength() / STEP));
  return line(new Float32Array(smooth.getSpacedPoints(count).flatMap(({ x, z }) => [x, z])));
}

/** Pieces of a line that can be the nearest one to some place in the same square as (x, z): worked out when first asked for. */
function around(line: Line, x: number, z: number, level = 1): Int32Array {
  const { points } = line;
  const near = line.near[level]!;
  const size = SQUARES[level]!;
  const [i, j] = [Math.floor(x / size), Math.floor(z / size)];
  const key = (i + 32768) * 65536 + j + 32768;
  const known = near.get(key);
  if (known) return known;
  const [mx, mz] = [(i + 0.5) * size, (j + 0.5) * size];
  const some = level > 0 ? around(line, x, z, level - 1) : Int32Array.from({ length: points.length / 2 - 1 }, (_, k) => 2 * k);
  let best = Infinity;
  const far = Float32Array.from(some, (k) => {
    const d = Math.hypot(0.5 * (points[k]! + points[k + 2]!) - mx, 0.5 * (points[k + 1]! + points[k + 3]!) - mz);
    if (d < best) best = d;
    return d;
  });
  const reach = best + 1.5 * size + STEP;
  const found = some.filter((_, n) => far[n]! <= reach);
  near.set(key, found);
  return found;
}

/** The nearest place on a line: how far it is, and in which direction the line runs there. */
function nearest(line: Line, x: number, z: number): [distance: number, dx: number, dz: number] {
  const { points } = line;
  let best = Infinity;
  let dx = 1;
  let dz = 0;
  for (const i of around(line, x, z)) {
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

function inside({ points, rows }: Line, x: number, z: number): boolean {
  const row = Math.floor(z / ROW);
  let crossing = rows.get(row);
  if (!crossing) {
    const found: number[] = [];
    for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
      const [a, b] = [points[i + 1]!, points[j + 1]!];
      if (a !== b && Math.max(a, b) >= row * ROW && Math.min(a, b) <= (row + 1) * ROW) found.push(i);
    }
    crossing = Int32Array.from(found);
    rows.set(row, crossing);
  }
  let within = false;
  for (const i of crossing) {
    const j = i === 0 ? points.length - 2 : i - 2;
    const zi = points[i + 1]!;
    const zj = points[j + 1]!;
    if (zi > z !== zj > z && x < ((points[j]! - points[i]!) * (z - zi)) / (zj - zi) + points[i]!) within = !within;
  }
  return within;
}

/** Is the whole of a line further away than so many metres? */
const beyond = ({ box }: Line, x: number, z: number, far: number): boolean => Math.max(box[0] - x, x - box[2], box[1] - z, z - box[3]) > Math.max(0, far);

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
  private readonly skated: readonly Pond['skated'][];

  constructor({ rivers = [], ponds = [] }: { rivers?: readonly River[]; ponds?: readonly Pond[] }) {
    this.rivers = rivers.map((river) => {
      const left = curve(river.left, false);
      const right = curve(river.right, false);
      const back: number[] = [];
      for (let i = right.points.length - 2; i >= 0; i -= 2) back.push(right.points[i]!, right.points[i + 1]!);
      return { river, left, right, area: line(new Float32Array([...left.points, ...back])) };
    });
    this.ponds = ponds.map(({ outline }) => curve(outline, true));
    this.skated = ponds.map(({ skated }) => skated);
  }

  /** Only how far it is from the shore: metres, above 0 in the water. */
  out(x: number, z: number): number {
    let out = -Infinity;
    for (const line of [...this.ponds, ...this.rivers.map(({ area }) => area)]) {
      if (beyond(line, x, z, -out)) continue;
      const far = nearest(line, x, z)[0];
      out = Math.max(out, inside(line, x, z) ? far : -far);
    }
    return out;
  }

  /** `room`: metres that something wide keeps from every rock, so the water carries it round in a wider bend. */
  at(x: number, z: number, room = 0): Spot {
    let out = -Infinity;
    let flow: [number, number] = [0, 0];
    let pond = false;
    for (const line of this.ponds) {
      if (beyond(line, x, z, -out)) continue; // another water is nearer
      const far = nearest(line, x, z)[0];
      const here = inside(line, x, z) ? far : -far;
      if (here > out) {
        out = here;
        pond = true;
      }
    }
    for (const { river, left, right, area } of this.rivers) {
      if (beyond(area, x, z, -out)) continue;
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

  /** 1 where people skate on a pond, 0 where the snow lies as the wind has left it. */
  private skaters(x: number, z: number): number {
    const own = this.skated[this.ponds.findIndex((line) => inside(line, x, z))];
    return own ? Math.max(...own.map(([cx, cz, wide, deep]) => smooth((1.12 - Math.hypot((x - cx) / wide, (z - cz) / deep)) / 0.2))) : 1;
  }

  /**
   * The same as a picture for shaders, over a rectangle (x, z, width, depth in metres): red and green the flow
   * in metres a second, blue the metres from the shore, alpha 0 for a river, and for a pond 0.6 to 1: where people skate.
   */
  chart([x0, z0, wide, deep]: Vector4Tuple, texels = 4): DataTexture {
    const w = Math.round(wide * texels);
    const h = Math.round(deep * texels);
    const data = new Uint16Array(w * h * 4);
    /** One tile of texels. All over dry land one look serves for the whole tile; otherwise its quarters are looked at. */
    const fill = (ti: number, tj: number, size: number): void => {
      if (ti >= w || tj >= h) return;
      const [x, z] = [x0 + ((ti + 0.5 * size) / w) * wide, z0 + ((tj + 0.5 * size) / h) * deep];
      const { out, flow, pond } = this.at(x, z);
      if (size > 1 && out > -4 - size / texels) {
        for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) fill(ti + 0.5 * size * a, tj + 0.5 * size * b, 0.5 * size);
        return;
      }
      const all = [flow[0], flow[1], out, pond ? 0.6 + 0.4 * this.skaters(x, z) : 0].map((value) => DataUtils.toHalfFloat(value));
      for (let j = tj; j < Math.min(h, tj + size); j += 1) for (let i = ti; i < Math.min(w, ti + size); i += 1) data.set(all, 4 * (w * j + i));
    };
    for (let tj = 0; tj < h; tj += 64) for (let ti = 0; ti < w; ti += 64) fill(ti, tj, 64);
    const texture = new DataTexture(data, w, h, RGBAFormat, HalfFloatType);
    texture.name = 'ShoreChart';
    texture.magFilter = LinearFilter;
    texture.minFilter = LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }
}

/** Numbers between -1 and 1, 256 to a row. */
const LOTS = Float32Array.from({ length: 65536 }, (_, n) => {
  const v = Math.sin((n & 255) * 127.1 + (n >> 8) * 311.7) * 43758.5453;
  return 2 * (v - Math.floor(v)) - 1;
});

/** Smooth noise between -1 and 1. */
export function lump(x: number, z: number, seed = 0): number {
  const [i, j] = [Math.floor(x), Math.floor(z)];
  const [s, t] = [x - i, z - j];
  const [u, v] = [s * s * (3 - 2 * s), t * t * (3 - 2 * t)];
  const [a, b] = [(i + 37 * seed) & 255, ((j + 91 * seed) & 255) << 8];
  const [c, d] = [(a + 1) & 255, (b + 256) & 65535];
  const one = LOTS[b + a]! + (LOTS[b + c]! - LOTS[b + a]!) * u;
  const two = LOTS[d + a]! + (LOTS[d + c]! - LOTS[d + a]!) * u;
  return one + (two - one) * v;
}

/** How wide a bank is, from the water up to level ground, in metres. */
const BANK = 2.3;

/** The height of snowy ground near water: `level` away from it, then a rounded bank down into it. */
export function bankHeight(shore: Shore, x: number, z: number, level: number): number {
  const inland = -shore.out(x, z) + 0.35 * lump(x / 2.3, z / 2.3, 3); // a ragged shoreline
  if (inland <= 0) return WATER_LEVEL - 0.5 * smooth(-inland / 0.8);
  const rise = 1 - (1 - Math.min(1, inland / BANK)) ** 2.4;
  return WATER_LEVEL + (level - WATER_LEVEL) * rise;
}

/** Lines at even distances. */
export const even = (from: number, long: number, cell: number): number[] => {
  const count = Math.max(1, Math.round(long / cell));
  return Array.from({ length: count + 1 }, (_, i) => from + (long * i) / count);
};

/**
 * Snowy ground, as a grid over some lines. `height` gives metres, or null where there is no ground. `e`: metres
 * to each side (along x and z) that tell how steep it is. `skirt`: so far it hangs down along its rim, and no gap shows beside
 * a piece with a coarser grid.
 */
export function layLand(xs: readonly number[], zs: readonly number[], e: readonly [number, number], height: (x: number, z: number) => number | null, skirt = 0): BufferGeometry {
  const nx = xs.length - 1;
  const nz = zs.length - 1;
  const positions: number[] = [];
  const normals: number[] = [];
  const known = new Uint8Array((nx + 1) * (nz + 1));
  const [ex, ez] = e;
  const slope = (a: number | null, b: number | null, far: number): number => (a === null || b === null ? 0 : (b - a) / (2 * far));
  for (let j = 0; j <= nz; j += 1) {
    for (let i = 0; i <= nx; i += 1) {
      const x = xs[i]!;
      const z = zs[j]!;
      const y = height(x, z);
      if (y === null) {
        positions.push(0, 0, 0);
        normals.push(0, 1, 0);
        continue;
      }
      known[(nx + 1) * j + i] = 1;
      const [a, b] = [-slope(height(x - ex, z), height(x + ex, z), ex), -slope(height(x, z - ez), height(x, z + ez), ez)];
      const long = Math.sqrt(a * a + 1 + b * b);
      positions.push(x, y, z);
      normals.push(a / long, 1 / long, b / long);
    }
  }
  const index: number[] = [];
  const y = (n: number): number => positions[3 * n + 1]!;
  for (let j = 0; j < nz; j += 1) {
    for (let i = 0; i < nx; i += 1) {
      const a = (nx + 1) * j + i;
      const b = a + 1;
      const c = a + nx + 1;
      const d = c + 1;
      if (!known[a] || !known[b] || !known[c] || !known[d]) continue;
      if (Math.max(y(a), y(b), y(c), y(d)) < WATER_LEVEL - 0.1) continue; // under water
      if (Math.abs(y(a) - y(d)) < Math.abs(y(b) - y(c))) index.push(a, c, d, a, d, b);
      else index.push(a, c, b, b, c, d);
    }
  }
  if (skirt && index.length) {
    const rim = [
      ...Array.from({ length: nx }, (_, i) => [i + 1, i]), // north
      ...Array.from({ length: nx }, (_, i) => [(nx + 1) * nz + i, (nx + 1) * nz + i + 1]), // south
      ...Array.from({ length: nz }, (_, j) => [(nx + 1) * j, (nx + 1) * (j + 1)]), // west
      ...Array.from({ length: nz }, (_, j) => [(nx + 1) * (j + 1) + nx, (nx + 1) * j + nx]), // east
    ] as [number, number][];
    for (const [a, b] of rim) {
      if (!known[a] || !known[b] || Math.max(y(a), y(b)) < WATER_LEVEL - 0.1) continue;
      const n = positions.length / 3;
      for (const top of [a, b]) {
        positions.push(positions[3 * top]!, y(top) - skirt, positions[3 * top + 2]!);
        normals.push(normals[3 * top]!, normals[3 * top + 1]!, normals[3 * top + 2]!);
      }
      index.push(a, n, b, b, n, n + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setIndex(index);
  return geometry;
}
