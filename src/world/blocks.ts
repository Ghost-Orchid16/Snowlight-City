/**
 * All that stands inside the blocks, put together: the heart of the city (heart.ts), the park (park.ts), the
 * other places made by hand (landmarks.ts), and the gardens and yards behind all other houses (yards.ts), with
 * trees and shrubs wherever there is room for them. The houses themselves are in houses.ts.
 */
import { Cells } from './cells';
import { HEART_YARDS, heartPeople, heartThings, plaza, SQUARE_PATHS } from './heart';
import { BUILDINGS, toHouse, toStreet } from './houses';
import { LANDMARKS } from './landmarks';
import { chance, PARKED_SPOTS, type Spot } from './layout';
import { CROWN, roomOf, Ways, type Path, type Yard } from './lots';
import { CLEARINGS, PARK_PATHS, PARK_YARDS, parkPeople, parkThings, ROUNDS } from './park';
import { alone, take, YARDS } from './yards';

/** Trodden paths across the snow, for people. */
export const PATHS: readonly Path[] = [...PARK_PATHS, ...SQUARE_PATHS, ...LANDMARKS.paths];
/** And cleared ways for cars. */
export const DRIVES: readonly Path[] = [...LANDMARKS.drives, ...YARDS.drives];

const ways = new Ways();
for (const path of [...PATHS, ...DRIVES]) ways.add(path);
const rounds = new Cells<readonly [x: number, z: number, radius: number]>(32, Ways.FAR);
/** Round places that are kept clear of snow. */
export const PLACES = [[plaza.x, plaza.z, plaza.ring + 0.9] as const, ...ROUNDS, ...LANDMARKS.rounds];
for (const [x, z, r] of PLACES) rounds.add([x, z, r], [x - r, x + r, z - r, z + r]);
/** Metres to the edge of the nearest path or drive, or of a round place kept clear: below 0 on it, and 4 if there is none so near. */
export const toPath = (x: number, z: number): number => rounds.at(x, z).reduce((far, [cx, cz, r]) => Math.min(far, Math.hypot(x - cx, z - cz) - r), ways.to(x, z));

/** Where a way for cars comes out on a street: its place at the edge of the street, the way out from there, and half its width. */
export const MOUTHS = DRIVES.flatMap(({ wide, along: [[x, z], [bx, bz]] }) => {
  const long = Math.hypot(x - bx, z - bz);
  return toStreet(x, z) > 0.3 ? [] : [[x, z, (x - bx) / long, (z - bz) / long, 0.5 * wide] as const];
});
/** The cars along the kerbs, but none in front of a driveway. */
export const KERB_CARS: readonly Spot[] = PARKED_SPOTS.filter((car) => MOUTHS.every(([x, z, dx, dz, half]) => {
  const [ahead, aside] = [(car.x - x) * dx + (car.z - z) * dz, (car.x - x) * dz - (car.z - z) * dx];
  return ahead < 0 || ahead > 8 || Math.abs(aside) > half + 2.7;
}));

/** People who stand about: at the shop windows, round the tree, on the ice. The others walk (walkers.ts). */
export const standingPeople = (): Spot[] => [...heartPeople(), ...parkPeople(), ...LANDMARKS.people, ...YARDS.people];

const THINGS: readonly Spot[] = [...heartThings(), ...parkThings(), ...LANDMARKS.things, ...YARDS.things];
const YARDS_ALL: readonly Yard[] = [...PARK_YARDS, ...HEART_YARDS, ...LANDMARKS.yards, ...YARDS.yards];

for (const { model, x, z } of [...parkThings(), ...standingPeople()]) take(x, z, roomOf(model)); // yards.ts knows of all the rest
/** Trees and shrubs, wherever there is room for them. */
function yardTrees(): Spot[] {
  const out: Spot[] = [];
  for (const { x0, x1, z0, z1, count, kinds } of YARDS_ALL) {
    for (let tries = 0, grown = 0; grown < count && tries < 60 * count; tries += 1) {
      const kind = kinds[grown % kinds.length]!;
      const x = x0 + (x1 - x0) * chance(x0 + z0, tries, 1);
      const z = z0 + (z1 - z0) * chance(x0 + z0, tries, 2);
      const room = CROWN[kind]!;
      if (toHouse(x, z) < Math.min(3.9, 1.14 * room) || toStreet(x, z) < 0.6 * room || toPath(x, z) < 0.7) continue;
      if (CLEARINGS.some(([cx, cz, dx, dz]) => Math.abs(x - cx) < dx + 0.6 * room && Math.abs(z - cz) < dz + 0.6 * room)) continue;
      if (!alone(x, z, 1.2 * room)) continue;
      take(x, z, room);
      grown += 1;
      out.push({ model: `trees/${kind}`, x, z, turn: 360 * chance(x0 + z0, tries, 3) });
    }
  }
  return out;
}

const TREES = yardTrees();

/** Everything inside the blocks. */
export const blockSpots = (): Spot[] => [...BUILDINGS, ...THINGS, ...TREES];

export { plaza };
