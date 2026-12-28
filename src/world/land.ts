/**
 * The ground of the city, and the country round it (Phase 1): snowy yards between the houses, the banks of the
 * pond, the river and the frozen lake, and hills all round that say where the world ends. The river runs from
 * east to west between two quays, then along open banks past the lake, and bends away behind the hills.
 *
 * height() is the one place that knows how high the snow lies. The land is made from it, and everything
 * that stands on snow asks it how high to stand. Models bring their own ground only on streets and quays.
 */
import { Matrix4, Mesh, type Material, type Vector4Tuple } from 'three';
import { toPath } from './blocks';
import { OUTSIDE } from './districts';
import { toHouse, toStreet } from './houses';
import { ICE } from './landmarks';
import { BLOCKS, blockAt, chance, EDGE, RIVER_ROW, SANTA_HILL, STREETS, STREETS_X, STREETS_Z, type Block, type Spot } from './layout';
import { outside } from './lots';
import { POND_OUTLINE, SLEDGE_HILL } from './park';
import { bankHeight, even, layLand, lump, Shore, WATER_LEVEL, type Pond, type River } from './shore';
import { Stock, type Kind } from './stock';
import { alone } from './yards';

const LAST_X = STREETS_X.length - 1;
const LAST_Z = STREETS_Z.length - 1;
/** The rectangle inside the outermost pavements: x and z of two corners. */
export const TOWN = [STREETS_X[0]! - EDGE, STREETS_Z[0]! - EDGE, STREETS_X[LAST_X]! + EDGE, STREETS_Z[LAST_Z]! + EDGE] as const;
const [WEST, NORTH, EAST, SOUTH] = TOWN;
/** Where the camera may look (x and z of two corners). */
export const ROAM = TOWN;

/** Promenades lie along both sides of the river, and then the walls go down into it: their z, north and south. */
export const QUAYS = [STREETS_Z[RIVER_ROW]! + EDGE + 4.4, STREETS_Z[RIVER_ROW + 1]! - EDGE - 4.4] as const;
const [QUAY, FAR_QUAY] = QUAYS;
/** The southern one begins at the first bridge: west of it the bank is open. */
export const FAR_QUAY_WEST = STREETS_X[3]! - EDGE;
/** The coping stones on top of the walls are part of their model. */
const COPING = 0.55;

export const POND: Pond = { outline: POND_OUTLINE };
export const LAKE: Pond = {
  outline: [[-438, 236], [-430, 214], [-404, 199], [-372, 193], [-338, 196], [-306, 191.5], [-276, 197], [-256, 212], [-250, 234], [-258, 256], [-282, 268], [-308, 272], [-326, 284], [-352, 296], [-384, 295], [-412, 283], [-430, 262]],
  skated: ICE.filter(({ 4: y }) => y === WATER_LEVEL).map(([x, z, wide, deep]) => [x, z, wide, deep]),
};
export const RIVER: River = {
  left: [[760, 330], [690, 262], [610, 208], [540, 180], [496, 168.6], [474, FAR_QUAY + 0.3], [466, FAR_QUAY], [380, FAR_QUAY], [280, FAR_QUAY], [180, FAR_QUAY], [80, FAR_QUAY], [-20, FAR_QUAY], [-120, FAR_QUAY], [-200, FAR_QUAY], [-238, FAR_QUAY], [-246, FAR_QUAY + 0.4], [-272, 166.5], [-306, 163], [-344, 165.5], [-384, 171], [-424, 176], [-462, 186], [-500, 204], [-546, 238], [-600, 292], [-660, 366]],
  right: [[800, 270], [720, 204], [636, 154], [560, 125], [504, 112.4], [476, QUAY + 0.3], [466, QUAY], [380, QUAY], [280, QUAY], [180, QUAY], [80, QUAY], [-20, QUAY], [-120, QUAY], [-220, QUAY], [-320, QUAY], [-420, QUAY], [-466, QUAY], [-478, QUAY + 0.4], [-512, 118], [-560, 140], [-620, 184], [-690, 256], [-760, 344]],
  speed: 0.55,
  rocks: [[42, 136.7, 1.3], [-86, 150, 1], [-300, 122.1, 1.5], [-338, 150.3, 1.1], [232, 136.4, 0.9], [402, 122.2, 1.2]], // in line with the piers of the bridges: the floes drift past between them
};
/** All the water there is lies in here: x, z, width, depth. */
export const WATER_FIELD: Vector4Tuple = [-640, -14, 1280, 324];

const smooth = (t: number): number => {
  const s = Math.min(1, Math.max(0, t));
  return s * s * (3 - 2 * s);
};

/** Where the land ends, far out in the haze, and how high the plain is that begins there. */
export const RIM = [-790, -820, 790, 640] as const;
export const PLAIN = -2;

/** Metres to the nearest of many things, wherever one stands: a coarse map, read smoothly. */
function distances(far: (x: number, z: number) => number): (x: number, z: number) => number {
  const CELL = 20;
  const [w, h] = [Math.ceil((RIM[2] - RIM[0]) / CELL) + 1, Math.ceil((RIM[3] - RIM[1]) / CELL) + 1];
  const map = Float32Array.from({ length: w * h }, (_, n) => far(RIM[0] + (n % w) * CELL, RIM[1] + Math.floor(n / w) * CELL));
  return (x, z) => {
    const u = Math.min(w - 1.001, Math.max(0, (x - RIM[0]) / CELL));
    const v = Math.min(h - 1.001, Math.max(0, (z - RIM[1]) / CELL));
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const n = j * w + i;
    const one = map[n]! + (map[n + 1]! - map[n]!) * (u - i);
    const two = map[n + w]! + (map[n + w + 1]! - map[n + w]!) * (u - i);
    return one + (two - one) * (v - j);
  };
}
const farFromTown = distances((x, z) => STREETS.reduce((least, rect) => Math.min(least, outside(rect, x, z)), Infinity));
const shore = new Shore({ rivers: [RIVER], ponds: [POND, LAKE] });
/** Below 0 in the water. */
const farFromWater = distances((x, z) => -shore.out(x, z));

/** Is there the river between its quays, and no ground of ours? */
const inQuays = (x: number, z: number): boolean => x > WEST && x < EAST && z > QUAY - COPING && z < (x > FAR_QUAY_WEST ? FAR_QUAY + COPING : 0.5 * (QUAY + FAR_QUAY));
const before = (lines: readonly number[], at: number): number => {
  let n = lines.length - 1;
  while (n >= 0 && lines[n]! > at) n -= 1;
  return n;
};
const blockOf = (x: number, z: number): Block | null => blockAt(before(STREETS_X, x), before(STREETS_Z, z));

export class Land {
  readonly shore = shore;

  /** How high the ground is, anywhere. */
  height(x: number, z: number): number {
    if (toStreet(x, z) <= 0) return 0;
    if (x > WEST && x < EAST) {
      if (z > STREETS_Z[RIVER_ROW]! && z < QUAY) return this.promenade(x, z, Math.min(z - STREETS_Z[RIVER_ROW]! - EDGE, QUAY - COPING - z));
      if (z > FAR_QUAY && z < STREETS_Z[RIVER_ROW + 1]! && x > FAR_QUAY_WEST) return this.promenade(x, z, Math.min(STREETS_Z[RIVER_ROW + 1]! - EDGE - z, z - FAR_QUAY - COPING));
    }
    const block = blockOf(x, z);
    return block ? this.yard(x, z, block) : this.country(x, z);
  }

  private promenade(x: number, z: number, edge: number): number {
    return 0.012 + 0.075 * smooth(edge / 0.9) * (1 + 0.7 * lump(x / 2.7, z / 2.7, 4));
  }

  /** Between the houses: low along walls and pavements, soft drifts in the open, and paths that people have trodden. */
  private yard(x: number, z: number, block: Block): number {
    const house = toHouse(x, z);
    const free = Math.min(toStreet(x, z), house);
    const drift = 0.17 + 0.1 * lump(x / 5.3, z / 5.3, 1) + 0.05 * lump(x / 2.1, z / 2.1, 2);
    let y = 0.012 + drift * smooth((free - 0.1) / 2.6);
    const path = toPath(x, z);
    if (path < 1.2) y = 0.03 + (y - 0.03) * smooth(path / 1.1) + 0.05 * smooth((path + 0.15) / 0.4) * (1 - smooth((path - 0.35) / 0.6)); // what the shovel threw up beside it
    if (house <= 0) y = 0.012;
    if (block.kind !== 'PK') return y;
    const [hx, hz, high, wide] = SLEDGE_HILL;
    y += high * smooth(1 - Math.hypot(x - hx, z - hz) / wide);
    return x > -145 && z > -25 ? bankHeight(this.shore, x, z, y) : y;
  }

  /** Outside: fields by the town, then hills, lower ones to the south, that stay back from the water. */
  private country(x: number, z: number): number {
    const far = farFromTown(x, z);
    const field = 0.2 + 0.3 * lump(x / 21, z / 21, 5) + 0.12 * lump(x / 6.5, z / 6.5, 6);
    const high = 17 + 9 * smooth((250 - z) / 200) + 10 * smooth((-300 - z) / 200);
    const water = farFromWater(x, z);
    const rise = high * smooth((water - 20) / 110) * smooth((far - 34) / 190) * (0.75 + 0.45 * lump(x / 88, z / 88, 7));
    const rim = smooth(Math.min(x - RIM[0], RIM[2] - x, z - RIM[1], RIM[3] - z) / 150); // it ends flat, a little under the wide plain that goes on into the haze
    let level = (0.012 + (field + 0.12) * smooth(Math.min(toStreet(x, z), toHouse(x, z)) / 3.4) + rise + 0.05 * rise * lump(x / 17, z / 17, 10)) * rim + PLAIN * (1 - rim);
    const path = toPath(x, z);
    if (path < 1.1) level *= 0.3 + 0.7 * smooth(path / 1.1);
    const [hx, hz, top, flat, foot] = SANTA_HILL;
    const hill = Math.hypot(x - hx, z - hz);
    if (hill < foot) level += (top + 0.35 * lump(x / 11, z / 11, 13) - level) * smooth((foot - hill) / (foot - flat));
    return water < 26 ? bankHeight(this.shore, x, z, level) : level; // the coarse map is up to 14 m wrong
  }
}

/** Fir woods round the town: thick patches with a ragged edge, some of them right behind the last gardens, and open fields between them. */
export function woods(): Spot[] {
  const CELL = 6.4;
  const [OPEN, END] = [12, 240]; // metres from the nearest street
  const out: Spot[] = [];
  for (let i = Math.floor((WEST - END) / CELL); i * CELL < EAST + END; i += 1) {
    for (let j = Math.floor((NORTH - END) / CELL); j * CELL < SOUTH + END; j += 1) {
      const x = CELL * (i + 0.2 + 0.6 * chance(i, j, 1));
      const z = CELL * (j + 0.2 + 0.6 * chance(i, j, 2));
      const off = farFromTown(x, z);
      const [u, v] = [0.88 * x + 0.47 * z, 0.88 * z - 0.47 * x]; // askew, or their edges would run along the streets
      const deep = lump(u / 44, v / 44, 11) + 0.3 * lump(u / 13, v / 13, 12) - 0.1 - 0.12 * smooth((60 - off) / 50) - 0.5 * smooth((off - 150) / 90); // in the wood: above 0
      if (off < OPEN || off > END || deep < 0.25 * chance(i, j, 6)) continue;
      if (blockOf(x, z) || Math.hypot(x - SANTA_HILL[0], z - SANTA_HILL[1]) < SANTA_HILL[3] + 14) continue;
      if (farFromWater(x, z) < 16 || toHouse(x, z) < 3.9 || toPath(x, z) < 2.4 || !alone(x, z, 2.4) || OUTSIDE.some(({ x0, x1, z0, z1 }) => x > x0 && x < x1 && z > z0 && z < z1)) continue;
      const tall = chance(i, j, 3) < 3 * deep;
      out.push({ model: tall ? 'trees/fir_tall' : 'trees/fir_medium', x, z, turn: 360 * chance(i, j, 4), size: (tall ? 0.8 : 0.9) + 0.5 * chance(i, j, 5) });
    }
  }
  return out;
}

const HERE = new Matrix4();
/** Metres from the camera at which the ground is laid out in coarser steps. */
const REACH = [150, 330, Infinity] as const;

/** All the ground that is not street, in pieces that are drawn as fine as they are near. */
export function layCountry(land: Land, snow: Material): Stock {
  const kinds: Kind[] = [];
  /** One piece, in steps of about `cell` metres where it is near, and of two and four times that further off. */
  const piece = (x0: number, x1: number, z0: number, z1: number, cell: number): void => {
    // All three are made from the heights at the same places: to ask for one takes time.
    const known = new Map<number, number>();
    const height = (x: number, z: number): number => {
      const key = 65536 * Math.round(64 * (x - x0) + 999) + Math.round(64 * (z - z0) + 999);
      const had = known.get(key);
      if (had !== undefined) return had;
      const y = land.height(x, z);
      known.set(key, y);
      return y;
    };
    const steps = [x1 - x0, z1 - z0].map((long) => 4 * Math.max(1, Math.round(long / (4 * cell)))) as [number, number];
    const [xs, zs] = [even(x0, x1 - x0, (x1 - x0) / steps[0]), even(z0, z1 - z0, (z1 - z0) / steps[1])];
    const looks = [1, 2, 4].map((times) => {
      const some = (all: readonly number[]): number[] => all.filter((_, n) => n % times === 0);
      const geometry = layLand(some(xs), some(zs), [xs[1]! - xs[0]!, zs[1]! - zs[0]!], height, Math.min(1.5, 0.3 * times * cell));
      return geometry.getIndex()!.count ? new Mesh(geometry, snow) : null;
    });
    if (looks[0]) kinds.push({ looks, reach: REACH, flat: true });
  };
  /** The ground between two lines, in parts of about so many metres. */
  const parts = (from: number, to: number, size: number): (readonly [number, number])[] => {
    const lines = even(from, to - from, size);
    return lines.slice(1).map((line, i) => [lines[i]!, line] as const);
  };
  for (const { x0, x1, z0, z1, kind } of BLOCKS) {
    for (const [a, b] of parts(x0, x1, 56)) for (const [c, d] of parts(z0, z1, 48)) piece(a, b, c, d, kind === 'PK' && b > -145 && d > -20 ? 0.5 : 1);
  }
  // The rest of the town and the country: streets, blocks and gaps between them alternate, both ways.
  const bands = (lines: readonly number[], from: number, to: number, more: readonly number[]): number[] => [from, ...lines.flatMap((line) => [line - EDGE, line + EDGE]), ...more, to].sort((a, b) => a - b);
  const out = (edge: number, rim: number): number[] => [0.16, 0.42].map((share) => edge + share * (rim - edge)); // smaller pieces near the town
  const xs = bands(STREETS_X, RIM[0], RIM[2], [...out(WEST, RIM[0]), ...out(EAST, RIM[2])]);
  const zs = bands(STREETS_Z, RIM[1], RIM[3], [...out(NORTH, RIM[1]), ...out(SOUTH, RIM[3]), QUAY - COPING, QUAY, 0.5 * (QUAY + FAR_QUAY), FAR_QUAY, FAR_QUAY + COPING]);
  for (let i = 1; i < xs.length; i += 1) {
    for (let j = 1; j < zs.length; j += 1) {
      const [x0, x1, z0, z1] = [xs[i - 1]!, xs[i]!, zs[j - 1]!, zs[j]!];
      const [x, z] = [0.5 * (x0 + x1), 0.5 * (z0 + z1)];
      if (toStreet(x, z) <= 0 || blockOf(x, z) || inQuays(x, z)) continue;
      const wide = 0.5 * Math.hypot(x1 - x0, z1 - z0);
      piece(x0, x1, z0, z1, farFromWater(x, z) < wide + 16 ? 1 : Math.min(12, Math.max(2, 0.05 * farFromTown(x, z))));
    }
  }
  const stock = new Stock('Land', kinds.map((kind) => ({ kind, matrix: HERE })));
  stock.shelve([0, 1, 2]);
  return stock;
}
