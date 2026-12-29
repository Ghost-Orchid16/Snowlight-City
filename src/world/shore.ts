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

/** A curve as many short pieces, and which of them cross a row of the ground. */
interface Line {
  readonly points: Float32Array; // x, z, x, z...
  /** How long its longest piece is (metres). */
  readonly step: number;
  readonly rows: Map<number, Int32Array>;
  /** The piece that was the nearest one last time: a good guess for the next place, which is mostly beside the last one. */
  last: number;
  /** x and z of two corners round all of it. */
  readonly box: readonly [number, number, number, number];
}

const STEP = 0.8; // metres between the points of a curve
const ROW = 2;
/** How wide a bank is, from the water up to level ground, in metres. */
const BANK = 2.3;
/** Metres: a square of the ground, wider than a bank with its ragged edge. */
const SQUARE = 4;
const square = (x: number, z: number): number => 65536 * (Math.floor(z / SQUARE) + 4096) + Math.floor(x / SQUARE) + 4096;

function line(points: Float32Array): Line {
  const [xs, zs] = [0, 1].map((axis) => points.filter((_, i) => i % 2 === axis)) as [Float32Array, Float32Array];
  let step = 0;
  for (let i = 1; i < xs.length; i += 1) step = Math.max(step, Math.hypot(xs[i]! - xs[i - 1]!, zs[i]! - zs[i - 1]!));
  return { points, step, rows: new Map(), last: 0, box: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] };
}

function curve(points: readonly Point[], closed: boolean): Line {
  const smooth = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)), closed, 'centripetal');
  const count = Math.max(8, Math.ceil(smooth.getLength() / STEP));
  return line(new Float32Array(smooth.getSpacedPoints(count).flatMap(({ x, z }) => [x, z])));
}

/** The nearest place on a line: how far it is, and in which direction the line runs there. */
function nearest(line: Line, x: number, z: number): [distance: number, dx: number, dz: number] {
  const { points, step } = line;
  const end = points.length - 2;
  let best = Infinity;
  let dx = 1;
  let dz = 0;
  // The guess first, then along the whole line.
  for (let i = line.last, guess = true; i < end; ) {
    const ax = points[i]! - x;
    const az = points[i + 1]! - z;
    // From here on, so many pieces are all too short to get any nearer than the best one.
    const idle = Math.floor((Math.sqrt(ax * ax + az * az) - best) / step);
    if (idle > 0) {
      i += 2 * idle;
      continue;
    }
    const ex = points[i + 2]! - x - ax;
    const ez = points[i + 3]! - z - az;
    const t = Math.min(1, Math.max(0, -(ax * ex + az * ez) / (ex * ex + ez * ez || 1)));
    const px = ax + t * ex;
    const pz = az + t * ez;
    const d = Math.sqrt(px * px + pz * pz);
    if (d < best) {
      best = d;
      dx = ex;
      dz = ez;
      line.last = i;
    }
    i = guess ? 0 : i + 2;
    guess = false;
  }
  const length = Math.sqrt(dx * dx + dz * dz) || 1;
  return [best, dx / length, dz / length];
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
  /** Both: all round them, and their banks. */
  private readonly waters: readonly { readonly area: Line; readonly banks: readonly Line[] }[];
  private readonly skated: readonly Pond['skated'][];
  /** The squares of the ground that have a shore in them or right beside them. */
  private readonly shores = new Set<number>();

  constructor({ rivers = [], ponds = [] }: { rivers?: readonly River[]; ponds?: readonly Pond[] }) {
    this.rivers = rivers.map((river) => {
      const left = curve(river.left, false);
      const right = curve(river.right, false);
      const back: number[] = [];
      for (let i = right.points.length - 2; i >= 0; i -= 2) back.push(right.points[i]!, right.points[i + 1]!);
      return { river, left, right, area: line(new Float32Array([...left.points, ...back])) };
    });
    this.ponds = ponds.map(({ outline }) => curve(outline, true));
    this.waters = [...this.ponds.map((area) => ({ area, banks: [area] })), ...this.rivers.map(({ area, left, right }) => ({ area, banks: [left, right] }))];
    this.skated = ponds.map(({ skated }) => skated);
    for (const { points } of this.waters.flatMap(({ banks }) => banks)) {
      for (let i = 0; i < points.length; i += 2) for (let dx = -SQUARE; dx <= SQUARE; dx += SQUARE) for (let dz = -SQUARE; dz <= SQUARE; dz += SQUARE) this.shores.add(square(points[i]! + dx, points[i + 1]! + dz));
    }
  }

  /** Only how far it is from the shore: metres, above 0 in the water. `near`: it need not be right further away than BANK metres. */
  out(x: number, z: number, near = false): number {
    if (near && !this.shores.has(square(x, z))) return this.waters.some(({ area }) => !beyond(area, x, z, 0) && inside(area, x, z)) ? SQUARE : -SQUARE;
    let out = -Infinity;
    for (const { area, banks } of this.waters) {
      if (beyond(area, x, z, -out)) continue;
      let far = Infinity;
      for (const bank of banks) far = Math.min(far, nearest(bank, x, z)[0]);
      out = Math.max(out, inside(area, x, z) ? far : -far);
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
    const rocks = this.rivers.flatMap(({ river }) => river.rocks ?? []);
    const w = Math.round(wide * texels);
    const h = Math.round(deep * texels);
    const data = new Uint16Array(w * h * 4);
    const look = (i: number, j: number): number[] => {
      const [x, z] = [x0 + ((i + 0.5) / w) * wide, z0 + ((j + 0.5) / h) * deep];
      const { out, flow, pond } = this.at(x, z);
      return [flow[0], flow[1], out, pond ? 0.6 + 0.4 * this.skaters(x, z) : 0];
    };
    const write = (i: number, j: number, all: readonly number[]): void => {
      if (i < w && j < h) for (let k = 0; k < 4; k += 1) data[4 * (w * j + i) + k] = DataUtils.toHalfFloat(all[k]!);
    };
    /** One tile of texels. All over dry land one look serves for the whole tile, and out on the open water its four corners do; otherwise its quarters are looked at. */
    const fill = (ti: number, tj: number, size: number): void => {
      if (ti >= w || tj >= h) return;
      const middle = look(ti + 0.5 * size - 0.5, tj + 0.5 * size - 0.5);
      const out = middle[2]!;
      const far = size / texels;
      if (size === 1 || out < -4 - far) {
        for (let j = 0; j < size; j += 1) for (let i = 0; i < size; i += 1) write(ti + i, tj + j, middle);
        return;
      }
      const [x, z] = [x0 + ((ti + 0.5 * size) / w) * wide, z0 + ((tj + 0.5 * size) / h) * deep];
      if (size === 8 && out > 2 + far && rocks.every(([rx, rz, r]) => Math.hypot(rx - x, rz - z) > 4 * r + far)) {
        const [a, b, c, d] = [look(ti, tj), look(ti + 7, tj), look(ti, tj + 7), look(ti + 7, tj + 7)];
        for (let j = 0; j < 8; j += 1) {
          for (let i = 0; i < 8; i += 1) {
            const [u, v] = [i / 7, j / 7];
            write(ti + i, tj + j, a.map((one, k) => (one * (1 - u) + b[k]! * u) * (1 - v) + (c[k]! * (1 - u) + d[k]! * u) * v));
          }
        }
        return;
      }
      for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) fill(ti + 0.5 * size * a, tj + 0.5 * size * b, 0.5 * size);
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


/** The height of snowy ground near water: `level` away from it, then a rounded bank down into it. */
export function bankHeight(shore: Shore, x: number, z: number, level: number): number {
  const inland = -shore.out(x, z, true) + 0.35 * lump(x / 2.3, z / 2.3, 3); // a ragged shoreline
  if (inland <= 0) return WATER_LEVEL - 0.5 * smooth(-inland / 0.8);
  const rise = 1 - (1 - Math.min(1, inland / BANK)) ** 2.4;
  return WATER_LEVEL + (level - WATER_LEVEL) * rise;
}

/** Heights of the ground at the crossings of evenly spaced lines, and one more line all round, to tell how steep it is at the rim. */
export interface Heights {
  readonly xs: readonly number[];
  readonly zs: readonly number[];
  /** Metres, row by row; NaN where there is no ground. */
  readonly y: Float32Array;
}

/** Lines at even distances, from the one before `from` to the one after the end. */
const lines = (from: number, long: number, count: number): number[] => Array.from({ length: count + 3 }, (_, i) => from + (long * (i - 1)) / count);

/** Measure a rectangle of ground, in so many steps each way. */
export function measure(x0: number, x1: number, z0: number, z1: number, [nx, nz]: readonly [number, number], height: (x: number, z: number) => number): Heights {
  const [xs, zs] = [lines(x0, x1 - x0, nx), lines(z0, z1 - z0, nz)];
  const y = new Float32Array(xs.length * zs.length);
  let n = 0;
  for (const z of zs) for (const x of xs) y[n++] = height(x, z);
  return { xs, zs, y };
}

/**
 * Snowy ground from its heights, or only from every so manieth of them. `skirt`: so far it hangs down along its
 * rim, and no gap shows beside a piece with a coarser grid.
 */
export function layLand({ xs, zs, y }: Heights, every = 1, skirt = 0): BufferGeometry {
  const row = xs.length;
  const nx = (row - 3) / every;
  const nz = (zs.length - 3) / every;
  const inner = (nx + 1) * (nz + 1);
  const rim = skirt ? 2 * (nx + nz) : 0;
  const positions = new Float32Array(3 * (inner + 2 * rim));
  const normals = new Float32Array(3 * (inner + 2 * rim));
  const [ex, ez] = [0.5 / (xs[1]! - xs[0]!), 0.5 / (zs[1]! - zs[0]!)];
  let n = 0;
  for (let j = 0; j <= nz; j += 1) {
    for (let i = 0; i <= nx; i += 1, n += 3) {
      const at = row * (every * j + 1) + every * i + 1;
      const a = (y[at - 1]! - y[at + 1]!) * ex || 0;
      const b = (y[at - row]! - y[at + row]!) * ez || 0;
      const long = Math.sqrt(a * a + 1 + b * b);
      positions[n] = xs[every * i + 1]!;
      positions[n + 1] = y[at]!;
      positions[n + 2] = zs[every * j + 1]!;
      normals[n] = a / long;
      normals[n + 1] = 1 / long;
      normals[n + 2] = b / long;
    }
  }
  const index = new Uint32Array(6 * (nx * nz + rim));
  const high = (v: number): number => positions[3 * v + 1]!;
  let k = 0;
  for (let j = 0; j < nz; j += 1) {
    for (let i = 0; i < nx; i += 1) {
      const a = (nx + 1) * j + i;
      const b = a + 1;
      const c = a + nx + 1;
      const d = c + 1;
      if (!(Math.max(high(a), high(b), high(c), high(d)) >= WATER_LEVEL - 0.1)) continue; // under water, or no ground at all
      const askew = Math.abs(high(a) - high(d)) >= Math.abs(high(b) - high(c));
      index[k] = a;
      index[k + 1] = c;
      index[k + 2] = askew ? b : d;
      index[k + 3] = askew ? b : a;
      index[k + 4] = askew ? c : d;
      index[k + 5] = askew ? d : b;
      k += 6;
    }
  }
  if (skirt && k) {
    n = inner;
    const hang = (a: number, b: number): void => {
      if (Math.max(high(a), high(b)) < WATER_LEVEL - 0.1) return;
      for (const [top, v] of [[a, n], [b, n + 1]] as const) {
        positions.set([positions[3 * top]!, high(top) - skirt, positions[3 * top + 2]!], 3 * v);
        normals.set([normals[3 * top]!, normals[3 * top + 1]!, normals[3 * top + 2]!], 3 * v);
      }
      index.set([a, n, b, b, n, n + 1], k);
      n += 2;
      k += 6;
    };
    for (let i = 0; i < nx; i += 1) {
      hang(i + 1, i); // north
      hang((nx + 1) * nz + i, (nx + 1) * nz + i + 1); // south
    }
    for (let j = 0; j < nz; j += 1) {
      hang((nx + 1) * j, (nx + 1) * (j + 1)); // west
      hang((nx + 1) * (j + 1) + nx, (nx + 1) * j + nx); // east
    }
  } else n = inner;
  for (let v = 1; v < 3 * inner; v += 3) positions[v] ||= 0; // points without any ground are not drawn, but three.js wants numbers
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions.subarray(0, 3 * n), 3));
  geometry.setAttribute('normal', new BufferAttribute(normals.subarray(0, 3 * n), 3));
  geometry.setIndex(new BufferAttribute(index.subarray(0, k), 1));
  return geometry;
}
