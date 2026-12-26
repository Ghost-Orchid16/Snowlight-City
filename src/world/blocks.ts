/**
 * All that stands inside the blocks: the heart that is made by hand (heart.ts), the park (park.ts) and the
 * rest of the city (districts.ts), with trees and shrubs wherever a yard has room for them.
 */
import { Cells, type Rect } from './cells';
import { DISTRICT_BUILDINGS, DISTRICT_PATHS, DISTRICT_YARDS, districtPeople, districtThings } from './districts';
import { HEART, HEART_YARDS, heartPeople, heartThings, plaza, SQUARE_PATHS } from './heart';
import { chance, CROSSINGS, crossing, EDGE, type Spot } from './layout';
import { CROWN, footprint, outside, type Path, type Yard } from './lots';
import { CLEARINGS, PARK_PATHS, PARK_YARDS, parkPeople, parkThings, ROUNDS } from './park';

/** The houses and other buildings of the city, with the windows on the end walls of their rows. */
export const BUILDINGS: readonly Spot[] = [...HEART, ...DISTRICT_BUILDINGS];
/** Trodden paths across the snow: from place to place, and how wide. */
export const PATHS: readonly Path[] = [...PARK_PATHS, ...SQUARE_PATHS, ...DISTRICT_PATHS];

const FAR = 4;
/** The ground that every street takes, from the middle of one crossing to the next, pavements and corners included. */
export const STREETS: readonly Rect[] = CROSSINGS.flatMap(({ i, j, x, z, arms }): Rect[] => [
  ...(arms.includes(0) ? [[x - EDGE, crossing(i + 1, j).x + EDGE, z - EDGE, z + EDGE] as const] : []),
  ...(arms.includes(270) ? [[x - EDGE, x + EDGE, z - EDGE, crossing(i, j + 1).z + EDGE] as const] : []),
]);
const streets = new Cells<Rect>(32, FAR);
for (const rect of STREETS) streets.add(rect, rect);
/** Metres to the nearest street: 0 on it, and 4 if there is none so near. */
export function toStreet(x: number, z: number): number {
  let far = FAR;
  for (const rect of streets.at(x, z)) far = Math.min(far, outside(rect, x, z));
  return far;
}

const houses = new Cells<Rect>(28, FAR);
for (const spot of BUILDINGS) {
  if (spot.model.startsWith('street/')) continue;
  const rect = footprint(spot);
  houses.add(rect, rect);
}
/** Metres to the nearest lot of a house; 4 if there is none so near. */
export function toHouse(x: number, z: number): number {
  let far = FAR;
  for (const rect of houses.at(x, z)) far = Math.min(far, outside(rect, x, z));
  return far;
}

const ways = new Cells<readonly [ax: number, az: number, ex: number, ez: number, half: number]>(16, FAR);
for (const { wide, along } of PATHS) {
  for (let i = 1; i < along.length; i += 1) {
    const [[ax, az], [bx, bz]] = [along[i - 1]!, along[i]!];
    const half = 0.5 * wide;
    ways.add([ax, az, bx - ax, bz - az, half], [Math.min(ax, bx) - half, Math.max(ax, bx) + half, Math.min(az, bz) - half, Math.max(az, bz) + half]);
  }
}
const rounds = [[plaza.x, plaza.z, plaza.ring + 0.9] as const, ...ROUNDS.filter(([, , r]) => r)];
/** Metres to the edge of the nearest trodden path, or of a round place kept clear: below 0 on it, and 4 if there is none so near. */
export function toPath(x: number, z: number): number {
  let far = FAR;
  for (const [cx, cz, r] of rounds) far = Math.min(far, Math.hypot(x - cx, z - cz) - r);
  for (const [ax, az, ex, ez, half] of ways.at(x, z)) {
    const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    far = Math.min(far, Math.hypot(ax + t * ex - x, az + t * ez - z) - half);
  }
  return far;
}

const YARDS: readonly Yard[] = [...PARK_YARDS, ...HEART_YARDS, ...DISTRICT_YARDS];
const THINGS: readonly Spot[] = [...heartThings(), ...parkThings(), ...districtThings()];

/** Trees and shrubs, wherever there is room for them. */
function yardTrees(): Spot[] {
  const taken = new Cells<readonly [x: number, z: number, room: number]>(12, 5);
  const take = (x: number, z: number, room: number): void => taken.add([x, z, room], [x, x, z, z]);
  for (const { model, x, z } of THINGS) take(x, z, model.startsWith('trees/') ? CROWN[model.slice(6)]! : 1.2);
  const out: Spot[] = [];
  for (const { x0, x1, z0, z1, count, kinds } of YARDS) {
    for (let tries = 0, grown = 0; grown < count && tries < 60 * count; tries += 1) {
      const kind = kinds[grown % kinds.length]!;
      const x = x0 + (x1 - x0) * chance(x0 + z0, tries, 1);
      const z = z0 + (z1 - z0) * chance(x0 + z0, tries, 2);
      const room = CROWN[kind]!;
      if (toHouse(x, z) < 1.14 * room || toPath(x, z) < 0.7) continue;
      if (CLEARINGS.some(([cx, cz, dx, dz]) => Math.abs(x - cx) < dx + 0.6 * room && Math.abs(z - cz) < dz + 0.6 * room)) continue;
      if (taken.at(x, z).some(([ox, oz, other]) => Math.hypot(ox - x, oz - z) < room + other)) continue;
      take(x, z, room);
      grown += 1;
      out.push({ model: `trees/${kind}`, x, z, turn: 360 * chance(x0 + z0, tries, 3) });
    }
  }
  return out;
}

/** Everything inside the blocks. */
export const blockSpots = (): Spot[] => [...BUILDINGS, ...THINGS, ...yardTrees()];

/** People who stand about: at the shop windows, round the tree, on the ice. The others walk (walkers.ts). */
export const standingPeople = (): Spot[] => [...heartPeople(), ...parkPeople(), ...districtPeople()];

export { plaza };
