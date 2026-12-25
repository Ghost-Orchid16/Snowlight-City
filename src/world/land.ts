/**
 * The ground of the city, and the country round it (Phase 1): snowy yards between the houses, the banks of
 * the pond and the river, and hills on three sides that say where the world ends. The river runs along the
 * fourth, from east to west, and bends away behind the hills at both ends.
 *
 * height() is the one place that knows how high the snow lies. The land is made from it, and everything
 * that stands on snow asks it how high to stand. Models bring their own ground only on streets and quays.
 */
import type { BufferGeometry, Vector4Tuple } from 'three';
import { BUILDINGS, footprint, outside, PATHS, plaza, POND_OUTLINE } from './blocks';
import { chance, EDGE, STREETS_X, STREETS_Z, type Spot } from './layout';
import { bankHeight, layLand, lump, makeLand, Shore, type Pond, type River } from './shore';

/** The rectangle inside the outermost pavements: x and z of two corners. */
export const TOWN = [STREETS_X[0] - EDGE, STREETS_Z[0] - EDGE, STREETS_X[4] + EDGE, STREETS_Z[3] + EDGE] as const;
const [WEST, NORTH, EAST, SOUTH] = TOWN;
/** South of the last street lies a promenade, and then the wall that goes down into the river. */
export const QUAY = SOUTH + 4.4;
/** Where the camera may look (x and z of two corners). */
export const ROAM = [WEST, NORTH, EAST, QUAY] as const;
/** The coping stones on top of that wall are part of its model. */
const COPING = 0.55;

export const POND: Pond = { outline: POND_OUTLINE };
export const RIVER: River = {
  left: [[316, 226], [280, 192], [238, 165], [200, 149.5], [160, 142], [120, 138.5], [84, 141.5], [44, 146], [4, 142.5], [-36, 138], [-78, 140.5], [-120, 145.5], [-160, 143], [-200, 149.5], [-240, 166], [-284, 194], [-322, 228]],
  right: [[330, 186], [290, 156], [248, 132], [210, 117], [182, 110.6], [166, QUAY + 0.25], [160, QUAY], [130, QUAY], [80, QUAY], [30, QUAY], [-30, QUAY], [-80, QUAY], [-130, QUAY], [-160, QUAY], [-166, QUAY + 0.25], [-184, 111], [-212, 118.5], [-250, 134], [-292, 160], [-334, 190]],
  speed: 0.55,
  rocks: [[66, 127, 1.3], [-22.5, 118.6, 1], [-104, 131.5, 1.5], [131, 121.5, 0.9]],
};
/** All the water there is lies in here: x, z, width, depth. */
export const WATER_FIELD: Vector4Tuple = [-318, -14, 636, 238];

const smooth = (t: number): number => {
  const s = Math.min(1, Math.max(0, t));
  return s * s * (3 - 2 * s);
};

/** The houses by the part of the town that they are in, so that only a few have to be looked at for any place. */
const CELL = 28;
const near = new Map<string, (readonly [number, number, number, number])[]>();
for (const spot of BUILDINGS) {
  if (spot.model.startsWith('street/')) continue;
  const rect = footprint(spot);
  for (let i = Math.floor((rect[0] - 4) / CELL); i <= Math.floor((rect[1] + 4) / CELL); i += 1) {
    for (let j = Math.floor((rect[2] - 4) / CELL); j <= Math.floor((rect[3] + 4) / CELL); j += 1) {
      near.set(`${i},${j}`, [...(near.get(`${i},${j}`) ?? []), rect]);
    }
  }
}
/** Metres to the nearest lot of a house; 4 if there is none so near. */
function toHouse(x: number, z: number): number {
  let far = 4;
  for (const rect of near.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) far = Math.min(far, outside(rect, x, z));
  return far;
}

/** Metres to the edge of the nearest trodden path: below 0 on it. */
export function toPath(x: number, z: number): number {
  let far = Math.hypot(x - plaza.x, z - plaza.z) - plaza.ring - 0.9;
  for (const { wide, along } of PATHS) {
    for (let i = 1; i < along.length; i += 1) {
      const [ax, az] = along[i - 1]!;
      const [ex, ez] = [along[i]![0] - ax, along[i]![1] - az];
      const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
      far = Math.min(far, Math.hypot(ax + t * ex - x, az + t * ez - z) - 0.5 * wide);
    }
  }
  return far;
}

const PITCH_X = STREETS_X[1] - STREETS_X[0];
const PITCH_Z = STREETS_Z[1] - STREETS_Z[0];

/** Where the land ends, far out in the haze, and how high the plain is that begins there. */
export const RIM = [-470, -440, 470, 400] as const;
export const PLAIN = -2;

export class Land {
  readonly shore = new Shore({ rivers: [RIVER], ponds: [POND] });

  /** Inside the town: metres to the pavement round the block, 0 or less on a street. */
  private toStreet(x: number, z: number): number {
    const across = (v: number, first: number, pitch: number): number => {
      const at = ((v - first) % pitch + pitch) % pitch;
      return Math.min(at, pitch - at) - EDGE;
    };
    return Math.min(across(x, STREETS_X[0], PITCH_X), across(z, STREETS_Z[0], PITCH_Z));
  }

  /** How high the ground is, anywhere. */
  height(x: number, z: number): number {
    if (x > WEST && x < EAST) {
      if (z > NORTH && z <= SOUTH) return this.yard(x, z);
      if (z > SOUTH && z < QUAY) return 0.012 + 0.075 * smooth(Math.min(z - SOUTH, QUAY - COPING - z) / 0.9) * (1 + 0.7 * lump(x / 2.7, z / 2.7, 4));
    }
    return this.country(x, z);
  }

  /** Between the houses: low along walls and pavements, soft drifts in the open, and paths that people have trodden. */
  private yard(x: number, z: number): number {
    const edge = this.toStreet(x, z);
    if (edge <= 0) return 0;
    const free = Math.min(edge, toHouse(x, z));
    const drift = 0.17 + 0.1 * lump(x / 5.3, z / 5.3, 1) + 0.05 * lump(x / 2.1, z / 2.1, 2);
    let y = 0.012 + drift * smooth((free - 0.1) / 2.6);
    const path = toPath(x, z);
    if (path < 1.2) y = 0.03 + (y - 0.03) * smooth(path / 1.1) + 0.05 * smooth((path + 0.15) / 0.4) * (1 - smooth((path - 0.35) / 0.6)); // what the shovel threw up beside it
    if (free <= 0 && toHouse(x, z) <= 0) y = 0.012;
    if (x < STREETS_X[1] && z > STREETS_Z[1] && z < STREETS_Z[2] && this.shore.at(x, z).out > -5) return bankHeight(this.shore, x, z, y);
    return y;
  }

  /** Outside: fields by the town, then hills to the north, west and east, and lower ones beyond the river. */
  private country(x: number, z: number): number {
    const off = Math.hypot(Math.max(WEST - x, 0, x - EAST), Math.max(NORTH - z, 0, z - SOUTH));
    const field = 0.2 + 0.3 * lump(x / 21, z / 21, 5) + 0.12 * lump(x / 6.5, z / 6.5, 6);
    const north = 34 * smooth((-z - 146) / 190) * (0.75 + 0.45 * lump(x / 88, z / 88, 7));
    const sides = 24 * smooth((Math.abs(x) - 202) / 170) * (0.75 + 0.45 * lump(x / 76, z / 76, 8));
    const south = 17 * smooth((z - 172) / 150) * (0.75 + 0.45 * lump(x / 82, z / 82, 9));
    const rise = Math.max(north, sides * smooth((this.valley(x) - z) / 60), south);
    const open = Math.min(off, z < SOUTH ? toHouse(x, z) : 4);
    const rim = smooth(Math.min(x - RIM[0], RIM[2] - x, z - RIM[1], RIM[3] - z) / 120); // it ends flat, a little under the wide plain that goes on into the haze
    const level = (0.012 + (field + 0.12) * smooth(open / 3.4) + rise + 0.05 * rise * lump(x / 17, z / 17, 10)) * rim + PLAIN * (1 - rim);
    if (z < 96) return level;
    return this.shore.at(x, z).out > -7 ? bankHeight(this.shore, x, z, level) : level;
  }

  /** The hills at the sides stay back from the river: how far south it is there, about. */
  private readonly valley = (x: number): number => 100 + 0.55 * Math.max(0, Math.abs(x) - 190);
}

/** Fir woods on the hills round the town: thick patches with a ragged edge, and open fields between them. */
export function woods(land: Land): Spot[] {
  const CELL = 6.4;
  const [OPEN, END] = [26, 165]; // metres from the outermost pavements
  const houses = BUILDINGS.filter(({ model }) => !model.startsWith('street/')).map((spot) => footprint(spot));
  const out: Spot[] = [];
  for (let i = Math.floor((WEST - END) / CELL); i * CELL < EAST + END; i += 1) {
    for (let j = Math.floor((NORTH - END) / CELL); j * CELL < SOUTH + END; j += 1) {
      const x = CELL * (i + chance(i, j, 1));
      const z = CELL * (j + chance(i, j, 2));
      const off = outside([WEST, EAST, NORTH, SOUTH], x, z);
      const deep = lump(x / 44, z / 44, 11) + 0.3 * lump(x / 13, z / 13, 12) - 0.3; // in the wood: above 0
      if (off < OPEN || off > END || deep < 0.25 * chance(i, j, 6)) continue;
      if (land.shore.at(x, z).out > -10 || houses.some((rect) => outside(rect, x, z) < 10)) continue;
      const tall = chance(i, j, 3) < 3 * deep;
      out.push({ model: tall ? 'trees/fir_tall' : 'trees/fir_medium', x, z, turn: 360 * chance(i, j, 4), size: (tall ? 0.8 : 0.9) + 0.5 * chance(i, j, 5) });
    }
  }
  return out;
}

/** Lines that are near to each other at one end and get further apart towards the other. */
function widening(from: number, to: number, first: number, most: number, more = 1.12): number[] {
  const way = Math.sign(to - from);
  const out = [from];
  let step = first;
  for (let at = from; Math.abs(to - at) > 1.4 * step; step = Math.min(most, step * more)) out.push((at += way * step));
  return [...out, to];
}
const steps = (from: number, to: number, cell: number): number[] => {
  const count = Math.round((to - from) / cell);
  return Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);
};
/** Several runs of lines, one after the other. */
const lines = (...runs: number[][]): number[] => [...new Set(runs.flat().map((v) => Math.round(v * 1000) / 1000))].sort((a, b) => a - b);


/** All the ground that is not street, in pieces, so that those out of sight are not drawn. */
export function layCountry(land: Land): BufferGeometry[] {
  const out: BufferGeometry[] = [];
  const height = (x: number, z: number): number => land.height(x, z);
  // The blocks.
  for (let c = 0; c < STREETS_X.length - 1; c += 1) {
    for (let r = 0; r < STREETS_Z.length - 1; r += 1) {
      const rect: Vector4Tuple = [STREETS_X[c]! + EDGE, STREETS_Z[r]! + EDGE, PITCH_X - 2 * EDGE, PITCH_Z - 2 * EDGE];
      out.push(makeLand(rect, c === 0 && r === 1 ? 0.5 : 1, height));
    }
  }
  // The promenade.
  for (let i = 0; i < 4; i += 1) out.push(makeLand([WEST + (i * (EAST - WEST)) / 4, SOUTH, (EAST - WEST) / 4, QUAY - COPING - SOUTH], 0.96, height));
  // The country in two halves, north and south of the last street; along the line between them they share every corner.
  const sides = lines(steps(EAST, 236, 2), widening(236, RIM[2], 2.6, 16)).filter((x) => x > EAST + 0.01);
  const beside = (inner: number[]): number[] => lines(sides.map((x) => -x), inner, sides);
  const inTown = (x: number, z: number): boolean => x > WEST + 0.01 && x < EAST - 0.01 && z > NORTH + 0.01 && z < QUAY - 0.01;
  const halves: [number[], number[]][] = [
    [beside(steps(WEST, EAST, 5)), lines(widening(NORTH, RIM[1], 2.6, 16), steps(NORTH, SOUTH, 5.8))],
    [beside(steps(WEST, EAST, 1.6)), lines(steps(SOUTH, QUAY, 1.1), steps(QUAY, 158, 1.02), widening(158, RIM[3], 1.6, 14))],
  ];
  for (const [xs, zs] of halves) {
    const TILE = 60;
    for (let i = 0; i < xs.length - 1; i += TILE) {
      for (let j = 0; j < zs.length - 1; j += TILE) {
        out.push(layLand(xs.slice(i, i + TILE + 1), zs.slice(j, j + TILE + 1), 0.7, (x, z) => (inTown(x, z) ? null : height(x, z))));
      }
    }
  }
  return out.filter((geometry) => geometry.getIndex()!.count > 0);
}
