/**
 * Gardens and yards: what lies behind the houses, and beside them.
 *
 * - Wooden houses have a driveway with the family's car, something that shines in front of the door, and a fenced
 *   garden behind them, with swings, a shed, a snowman. In a terrace every house has a narrow one of its own.
 * - Blocks of flats share a lane to park in. Shops have a yard for their vans and a court with tables under
 *   strings of bulbs, and so have the old warehouses. Between towers there is just a cleared passage.
 *
 * The rules only say what people would like to have, and where. Everything asks before it is put down (fits()),
 * and what finds no room is left out. Trees come last (blocks.ts), between all this.
 */
import { Cells } from './cells';
import { OUTSIDE } from './districts';
import { heartPeople, heartThings } from './heart';
import { BUILDINGS, toHouse, toStreet } from './houses';
import { GARDENS, LANDMARKS } from './landmarks';
import { BLOCKS, chance, KERB_THINGS, near, PARKED_CARS, pick, type Spot } from './layout';
import { emptyPlot, footprint, LOTS, nameOf, roomOf, Ways, type Ground } from './lots';

export const YARDS = emptyPlot();
const { things, people, yards, drives } = YARDS;

// -- what is free ---------------------------------------------------------------------------------

const ways = new Ways();
for (const path of [...LANDMARKS.paths, ...LANDMARKS.drives]) ways.add(path);
const taken = new Cells<readonly [x: number, z: number, room: number]>(12, 5);
export const take = (x: number, z: number, room: number): void => taken.add([x, z, room], [x - room, x + room, z - room, z + room]);
for (const { model, x, z } of [...heartThings(), ...heartPeople(), ...LANDMARKS.things, ...LANDMARKS.people, ...KERB_THINGS]) take(x, z, roomOf(model));
for (const round of LANDMARKS.rounds) take(...round);

/** Is there nothing else in so much room round a place? `but`: one thing that does not matter. */
export const alone = (x: number, z: number, room: number, but?: Spot): boolean => taken.at(x, z).every(([ox, oz, other]) => (ox === but?.x && oz === but.z) || Math.hypot(ox - x, oz - z) > room + other);
/** Is there so much room round a place, on nobody's way and off the streets? `wall`: how near a house may be. */
const fits = (x: number, z: number, room: number, wall = room): boolean => toHouse(x, z) > Math.min(wall, 3.9) && toStreet(x, z) > 0.8 * wall && ways.to(x, z) > 0.8 * wall && alone(x, z, room);

function put(spot: Spot, room = roomOf(spot.model), wall = room): boolean {
  if (!fits(spot.x, spot.z, room, wall)) return false;
  take(spot.x, spot.z, room);
  things.push(spot);
  return true;
}
/** Cars know where they may stand. They are long, and nothing else should be near them. */
function park(car: Spot): void {
  for (const dz of [-1.7, 0, 1.7]) {
    const { x, z } = near(car.x, car.z, car.turn, '', 0, dz);
    take(x, z, 1.2);
  }
  things.push({ ...car, y: 0.02 });
}
/** Somewhere in a garden. */
function into({ x0, x1, z0, z1 }: Ground, model: string, turn: number, more: Partial<Spot> = {}): Spot | null {
  const room = roomOf(model);
  const edge = 0.8 * room;
  for (let n = 0; n < 16; n += 1) {
    const [x, z] = [x0 + edge + (x1 - x0 - 2 * edge) * chance(x0 + n, z1, 51), z0 + edge + (z1 - z0 - 2 * edge) * chance(x0, z1 + n, 52)];
    const spot: Spot = { model, x, z, turn: turn + 50 * (chance(x, z, 53) - 0.5), ...more };
    if (x > x0 && x < x1 && z > z0 && z < z1 && put(spot)) return spot;
  }
  return null;
}
/** Things by the wall of a house, or beside its driveway. */
const against = (one: Spot, model: string, dx: number, dz: number, own: number, wall: number): boolean => put(near(one.x, one.z, one.turn, model, dx, dz, own, { paint: Math.floor(6 * chance(one.x, one.z, 54)) }), roomOf(model), wall);

/** Where the fences of a block stand. They meet each other, so their room is only taken when all of them are up. */
const boards: (readonly [x: number, z: number])[] = [];
/** A board fence from one place to another, a little short of the walls at its ends. Where something is in its way, a piece is left out. */
function fence(ax: number, az: number, bx: number, bz: number): void {
  const long = Math.hypot(bx - ax, bz - az) - 0.2;
  const count = Math.round(long / 4);
  const at = (t: number): [number, number] => [ax + ((t + 0.1) * (bx - ax)) / (long + 0.2), az + ((t + 0.1) * (bz - az)) / (long + 0.2)];
  for (let n = 0; n < count; n += 1) {
    const size = long / count;
    const spots = [0, 0.25, 0.5, 0.75, 1].map((share) => at((n + share) * size));
    if (!spots.every(([x, z]) => toHouse(x, z) > 0.06 && toStreet(x, z) > 0.2 && ways.to(x, z) > 0.12 && alone(x, z, 0.12))) continue;
    const [x, z] = spots[2]!;
    things.push({ model: 'yard/fence_board', x, z, turn: Math.abs(bx - ax) > Math.abs(bz - az) ? 0 : 90, stretch: size / 4.1 });
    boards.push(...[0.12, 0.31, 0.5, 0.69, 0.88].map((share) => at((n + share) * size)));
  }
}

// -- houses with gardens --------------------------------------------------------------------------

/** Where there is room in front of a house, between its porch, its path and its picket fence: metres from its middle. */
const FRONTS: Record<string, readonly (readonly [dx: number, dz: number])[]> = {
  house_colonial_white: [[-3.9, 6.5], [3.9, 6.5]],
  house_cape_sky: [[-3.6, 6.5], [3.6, 6.5]],
  house_cottage_mint: [[-3.3, 6.2], [3.3, 6.2]],
  house_cross_navy: [[-5, 6.9], [3.4, 7.5]],
  house_farmhouse_butter: [[-3.7, 7.95], [3.7, 7.95]],
  house_bungalow_sage: [[-3.4, 8.75], [3.4, 8.75]],
  house_folk_barn: [[-3, 8.75], [3, 8.75]],
};
/** Behind a wide porch only a strip is left. */
const NARROW = /farmhouse|bungalow|folk|cross/;
const SHOWN = ['yard/air_snowman', 'yard/deer_standing', 'trees/fir_garden_lights', 'street/snowman', 'yard/air_penguin', 'trees/fir_garden_lights', 'trees/shrub_snowy', 'yard/candy_canes'] as const;
const SHOWN_NARROW = ['yard/candy_canes', 'yard/deer_grazing', 'street/snowman', 'yard/deer_standing', 'yard/candy_canes'] as const;

/** Snowmen, reindeer and blown-up penguins between the porch and the fence. */
function front(one: Spot): void {
  const name = nameOf(one);
  FRONTS[name]!.forEach(([dx, dz], n) => {
    if (chance(one.x, one.z, 61 + n) > 0.62) return;
    const model = pick(NARROW.test(name) ? SHOWN_NARROW : SHOWN, one.x, one.z, 63 + n);
    const s = one.flip ? -1 : 1;
    const own = /deer/.test(model) ? 180 * Math.round(chance(one.x, one.z, 65)) : 0;
    things.push(near(one.x, one.z, one.turn, model, s * dx, dz, own, { y: 0.1, paint: n + 1 }));
    if (model === 'yard/deer_standing' && !NARROW.test(name)) things.push(near(one.x, one.z, one.turn, 'yard/deer_grazing', s * dx + 0.4, dz + 1.2, own, { y: 0.1 }));
  });
}

/** Cars stand beside their houses, on a cleared way from the street. */
const DRIVE = 2.7;
function driveway(one: Spot, b: Ground): void {
  const [wide, ahead, back] = LOTS[nameOf(one)]!;
  const at = (dx: number, dz: number): Spot => near(one.x, one.z, one.turn, '', dx, dz);
  const dice = (n: number): number => chance(one.x, one.z, n);
  for (const s of [1, -1]) {
    const dx = s * (0.5 * wide + 0.2 + 0.5 * DRIVE);
    const end = -back - 0.9;
    const free = [-3, -1.2, 0.8, 2.5, 5, 7.5, 10, 12.5, ahead - end].every((t) => {
      const { x, z } = at(dx, ahead - t);
      const [side, deep] = [0.5 * DRIVE, t > 0.7];
      return alone(x, z, t < 0 ? side - 0.7 : side) && ways.to(x, z) > side && (!deep || (toHouse(x, z) > side && toStreet(x, z) > Math.min(side, t - 0.1) && x > b.x0 + side && x < b.x1 - side && z > b.z0 && z < b.z1));
    });
    if (!free) continue;
    const [from, to] = [at(dx, ahead + 0.1), at(dx, end)];
    const drive = { wide: DRIVE, along: [[from.x, from.z], [to.x, to.z]] } as const;
    drives.push(drive);
    ways.add(drive);
    if (dice(71) < 0.72) {
      const car = at(dx, ahead - 3.1 - 3.6 * dice(72));
      park({ ...car, model: `vehicles/${pick(PARKED_CARS, one.x, one.z, 73)}`, turn: one.turn + (dice(74) < 0.3 ? 0 : 180) });
    }
    if (dice(75) < 0.36) against(one, 'yard/shed', dx, end - 1.7, 0, 1.5);
    else if (dice(75) < 0.62) against(one, 'yard/hoop', dx, end - 0.7, 0, 0.6);
    return;
  }
}

/** What people want in the garden behind a house: each of them has one or two of these. */
const WIDE = ['park/swings', 'street/snowman', 'park/slide', 'trees/fir_garden_lights', 'park/picnic_table', 'park/snow_fort', 'park/seesaw', 'trees/fir_garden_lights', 'park/climber'] as const;
const THIN = ['park/picnic_table', 'street/snowman', 'trees/fir_garden_lights', 'street/bench', 'trees/fir_garden_lights', 'yard/shed', 'trees/shrub_snowy'] as const;
/** So many metres of garden belong to the houses at the two ends of a block. */
const OWN = 6.6;

/** All the gardens of a block, behind those of its houses that have some. */
function gardens(b: Ground, own: readonly Spot[]): void {
  const inner = inside(b, own);
  const middle = 0.5 * (b.z0 + b.z1);
  const has = (turn: number): boolean => own.some((one) => one.turn === turn);
  const [left, right] = [inner.x0 + (has(-90) ? OWN : 0.3), inner.x1 - (has(90) ? OWN : 0.3)];
  const homes = own.filter((one) => /^(house|row|painted)_/.test(nameOf(one)));
  const isHouse = (one: Spot): boolean => nameOf(one).startsWith('house_');
  for (const one of homes) if (isHouse(one) && chance(one.x, one.z, 70) < 0.9) driveway(one, b);
  fence(left, middle, right, middle);
  if (has(-90)) fence(left, inner.z0, left, inner.z1);
  if (has(90)) fence(right, inner.z0, right, inner.z1);
  const behind = homes.map((one): Ground => {
    const [x0, x1, z0, z1] = footprint(one);
    const { turn } = one;
    const garden: Ground = turn === 0 ? { x0: Math.max(x0, left), x1: Math.min(x1, right), z0: middle, z1: z0 } : turn === 180 ? { x0: Math.max(x0, left), x1: Math.min(x1, right), z0: z1, z1: middle } : turn === 90 ? { x0: right, x1: x0, z0, z1 } : { x0: x1, x1: left, z0, z1 };
    // The fence to the next garden, on the side away from the driveway.
    const off = isHouse(one) ? 0.15 : 0;
    const line = turn === 0 ? x0 - off : turn === 180 ? x1 + off : turn === 90 ? z1 + off : z0 - off;
    if (turn % 180 === 0 ? line > left + 2 && line < right - 2 : line > inner.z0 + 2 && line < inner.z1 - 2) {
      if (turn % 180 === 0) fence(line, garden.z0, line, garden.z1);
      else fence(garden.x0, line, garden.x1, line);
    }
    return garden;
  });
  for (const [x, z] of boards.splice(0)) take(x, z, 0.42);
  for (const [i, one] of homes.entries()) {
    const garden = behind[i]!;
    if (isHouse(one)) front(one);
    if (garden.x1 - garden.x0 < 3.6 || garden.z1 - garden.z0 < 3.6) continue;
    const [wide, , back] = LOTS[nameOf(one)]!;
    const dice = (n: number): number => chance(one.x, one.z, n);
    if (dice(81) < 0.34) against(one, 'yard/woodpile', (dice(82) - 0.5) * (wide - 3.4), -back - 0.62, 180, 0.55);
    for (const n of [0, 1]) {
      if (n && dice(83) < 0.35) continue;
      const model = pick(isHouse(one) ? WIDE : THIN, one.x, one.z, 84 + n);
      const spot = into(garden, model, one.turn, { paint: Math.floor(6 * dice(86)) });
      if (!spot || !/snowman|snow_fort/.test(model) || dice(87) > 0.4) continue;
      const kid = near(spot.x, spot.z, spot.turn, `people/${pick(KIDS, one.x, one.z, 88)}`, 0.5, 1.7, 180);
      if (toHouse(kid.x, kid.z) < 0.5 || ways.to(kid.x, kid.z) < 0.4 || !alone(kid.x, kid.z, 0.4, spot)) continue;
      take(kid.x, kid.z, 0.4);
      people.push(kid);
    }
  }
  yards.push({ ...inner, count: Math.round(((inner.x1 - inner.x0) * (inner.z1 - inner.z0)) / 48), kinds: ['tree_birch', 'fir_medium', 'tree_maple', 'shrub_snowy', 'tree_oak', 'fir_small', 'fir_tall', 'shrub_snowy'] });
}
const KIDS = ['kid_yellow', 'kid_teal', 'kid_coral'] as const;

/** The ground in the middle of a block, behind all of its houses. */
function inside(b: Ground, own: readonly Spot[]): Ground {
  let { x0, x1, z0, z1 } = b;
  for (const one of own) {
    const [a0, a1, c0, c1] = footprint(one);
    if (one.turn === 0) z1 = Math.min(z1, c0);
    else if (one.turn === 180) z0 = Math.max(z0, c1);
    else if (one.turn === 90) x1 = Math.min(x1, a0);
    else x0 = Math.max(x0, a1);
  }
  return { x0, x1, z0, z1 };
}

/** Houses that stand alone, outside the town. */
function outskirts(b: Ground, own: readonly Spot[]): void {
  for (const one of own) {
    driveway(one, { x0: -Infinity, x1: Infinity, z0: -Infinity, z1: Infinity });
    front(one);
    const [x0, x1, z0, z1] = footprint(one);
    const garden: Ground = { 0: { x0, x1, z0: z0 - 12, z1: z0 }, 180: { x0, x1, z0: z1, z1: z1 + 12 }, 90: { x0: x0 - 12, x1: x0, z0, z1 }, [-90]: { x0: x1, x1: x1 + 12, z0, z1 } }[one.turn]!;
    into(garden, pick(WIDE, one.x, one.z, 84), one.turn);
    against(one, 'yard/woodpile', 1.5, -LOTS[nameOf(one)]![2] - 0.62, 180, 0.55);
    if (chance(one.x, one.z, 85) < 0.6) into(garden, 'yard/shed', one.turn, { paint: Math.floor(6 * chance(one.x, one.z, 86)) });
  }
  yards.push({ x0: b.x0 - 4, x1: b.x1 + 4, z0: b.z0 - 4, z1: b.z1 + 4, count: 11, kinds: ['tree_oak', 'fir_tall', 'fir_medium', 'tree_maple', 'fir_tall', 'tree_birch', 'shrub_snowy'] });
}

// -- yards ------------------------------------------------------------------------------------------

const VANS = ['car_van_red', 'car_pickup_teal', 'car_van_green', 'car_pickup_red'] as const;
const lamp = (x: number, z: number): boolean => put({ model: 'street/streetlight_classic', x, z, turn: 0 }, 0.7, 0.4);

/** Bins, side by side. */
function bins(x: number, z: number, turn: number): void {
  for (const s of [-0.45, 0.45]) put(near(x, z, turn, 'street/trash_can', s, 0), 0.4);
}

/** Tables under strings of bulbs, with something hot to drink. */
function court({ x0, x1, z0, z1 }: Ground): void {
  const [x, z] = [0.5 * (x0 + x1), 0.5 * (z0 + z1)];
  const rows = z1 - z0 > 11 ? [z - 3.4, z + 3.4] : [z];
  for (const line of rows) {
    if (![-5, 0, 5].every((dx) => fits(x + dx, line, 0.5))) continue;
    for (const s of [-5, 5]) put({ model: 'street/festoon_post', x: x + s, z: line, turn: 0 }, 0.4);
    things.push({ model: 'street/string_lights_span', x, z: line, turn: 0, y: 0.1 });
  }
  const kiosk: Spot = { model: `park/kiosk_${chance(x, z, 91) < 0.5 ? 'cocoa' : 'chestnuts'}`, x: x - 1, z: z0 + 2.4, turn: 0 };
  const open = put(kiosk, 2.3);
  for (const [dx, dz] of [[-3.4, 1.6], [0.2, 2], [3.4, 1.2], [2.6, -2]] as const) put({ model: 'park/picnic_table', x: x + dx, z: z + dz, turn: 30 * (chance(x + dx, z, 92) - 0.5) });
  for (const s of [-1, 1]) put({ model: 'trees/fir_garden_lights', x: x + 6.2 * s, z: z0 + 1.6, turn: 0 });
  if (open) for (const [dx, turn, who] of [[-0.7, 175, 'person_mustard'], [0.5, 190, 'person_red_coat']] as const) people.push({ model: `people/${who}`, x: kiosk.x + dx, z: kiosk.z + 3.1, turn });
}

/** The lane behind blocks of flats, shops or towers: from the open end of the block inwards. `share`: how much of its length is for cars. */
function lane(b: Ground, own: readonly Spot[], wide: number, share: number): { inner: Ground; from: number; to: number; z: number; wide: number } | null {
  const inner = inside(b, own);
  const deep = inner.z1 - inner.z0;
  if (deep < 3) return null;
  const east = inner.x1 > b.x1 - 0.5;
  const [from, end] = east ? [b.x1 + 0.1, inner.x0 + 1.6] : [b.x0 - 0.1, inner.x1 - 1.6];
  const to = from + share * (end - from);
  const z = 0.5 * (inner.z0 + inner.z1);
  const half = 0.5 * Math.min(wide, deep - 0.9);
  const drive = { wide: 2 * half, along: [[from, z], [to, z]] } as const;
  drives.push(drive);
  ways.add(drive);
  return { inner, from, to, z, wide: 2 * half };
}
/** Cars in a row along a lane, some places empty. */
function parked(from: number, to: number, z: number, step: number, busy: number, turns: readonly [number, number], models: readonly string[]): void {
  const way = Math.sign(to - from);
  for (let n = 0; 4.4 + n * step < Math.abs(to - from) - 1.6; n += 1) {
    const x = from + way * (4.4 + n * step);
    if (chance(x, z, 93) < busy && alone(x, z, 1.2)) park({ model: `vehicles/${pick(models, x, z, 94)}`, x, z, turn: turns[chance(x, z, 95) < 0.7 ? 0 : 1] + 2 * (chance(x, z, 96) - 0.5) });
  }
}

/** Behind blocks of flats: their cars, and a bit of green. */
function flats(b: Ground, own: readonly Spot[]): void {
  const at = lane(b, own, 6, 1);
  if (!at) return;
  const { inner, from, to, z, wide } = at;
  if (wide > 5) parked(from, to, z + 0.5 * wide - 1.25, 6.1, 0.55, [90, -90], PARKED_CARS);
  for (const share of [0.22, 0.62]) lamp(from + share * (to - from), z - 0.5 * wide - 0.42);
  bins(from + 0.4 * (to - from), z - 0.5 * wide - 0.42, 0);
  for (const strip of [{ ...inner, z1: z - 0.5 * wide }, { ...inner, z0: z + 0.5 * wide }]) {
    if (strip.z1 - strip.z0 < 2) continue;
    for (const model of ['street/bench', 'street/snowman', 'trees/fir_garden_lights', 'park/picnic_table']) into(strip, model, strip.z0 === inner.z0 ? 0 : 180);
  }
  yards.push({ ...inner, count: 12, kinds: ['tree_birch', 'shrub_snowy', 'fir_small', 'tree_maple', 'fir_garden_lights'] });
}

/** Behind shops: vans with their backs to the doors, crates, and a court with tables at the far end. */
function deliveries(b: Ground, own: readonly Spot[]): void {
  const at = lane(b, own, 14.4, 0.52);
  if (!at) return;
  const { inner, from, to, z, wide } = at;
  if (wide > 11) {
    parked(from, to, z - 0.5 * wide + 2.9, 3.3, 0.55, [0, 180], VANS);
    parked(from, to, z + 0.5 * wide - 2.9, 3.3, 0.3, [180, 0], PARKED_CARS);
  }
  for (const s of [-1, 1]) {
    const wall = (share: number): [number, number] => [from + share * (to - from), z + s * (0.5 * (inner.z1 - inner.z0) - 0.6)];
    bins(...wall(0.3), 90 - 90 * s);
    put({ model: 'yard/woodpile', x: wall(0.72)[0], z: wall(0.72)[1], turn: 90 + 90 * s }, 0.55);
    lamp(wall(0.5)[0], wall(0.5)[1]);
  }
  const [x0, x1] = from < to ? [to + 1, inner.x1] : [inner.x0, to - 1];
  court({ ...inner, x0, x1 });
  yards.push({ ...inner, x0, x1, count: 7, kinds: ['tree_birch', 'fir_small', 'tree_maple', 'shrub_snowy'] });
}

/** Between towers. */
function passage(b: Ground, own: readonly Spot[]): void {
  const at = lane(b, own, 7, 1);
  if (!at) return;
  const { from, to, z, wide } = at;
  if (wide > 5.4) parked(from, to, z + 0.5 * wide - 1.25, 9, 0.4, [90, -90], VANS);
  for (const share of [0.2, 0.7]) lamp(from + share * (to - from), z - 0.5 * wide - 0.42);
}

/** Beside the old warehouses: where they load, and where those who live there now have their supper. */
function loading(b: Ground, own: readonly Spot[]): void {
  const north = own.filter(({ turn }) => turn === 180).map((spot) => footprint(spot));
  const west = Math.min(...north.map(([x0]) => x0)) - b.x0;
  const east = b.x1 - Math.max(...north.map(([, x1]) => x1));
  const { z1 } = inside(b, own);
  const yard: Ground = west > east ? { ...b, x1: b.x0 + west, z1 } : { ...b, x0: b.x1 - east, z1 };
  const x = 0.5 * (yard.x0 + yard.x1) + (west > east ? 3.6 : -3.6);
  const drive = { wide: 9, along: [[x, b.z0 - 0.1], [x, b.z0 + 9.4]] } as const;
  drives.push(drive);
  ways.add(drive);
  for (const [n, s] of [-1, 1].entries()) if (chance(x, b.z0, 97 + n) < 0.75) park({ model: `vehicles/${pick(VANS, x, b.z0, 98 + n)}`, x: x + 2.9 * s, z: b.z0 + 5.2 + n, turn: n ? 180 : 0 });
  const away = west > east ? -1 : 1;
  lamp(x + 5.2 * away, b.z0 + 4);
  bins(x + 5.4 * away, b.z0 + 7, 0);
  court({ ...yard, x0: yard.x0 + 1, x1: yard.x1 - 1, z0: b.z0 + 11 });
  yards.push({ ...yard, count: 9, kinds: ['tree_birch', 'fir_small', 'tree_maple', 'shrub_snowy', 'tree_plane'] });
  // And a lane behind the two rows, if they leave one.
  const rest: Ground = west > east ? { ...b, x0: yard.x1 } : { ...b, x1: yard.x0 };
  const behind = inside(rest, own.filter((spot) => spot.x > rest.x0 && spot.x < rest.x1));
  if (behind.z1 - behind.z0 < 2.4) return;
  yards.push({ ...behind, count: 5, kinds: ['tree_birch', 'shrub_snowy', 'fir_small'] });
}

// -- which has which ----------------------------------------------------------------------------------

/** By the letters of the plan (layout.ts). */
const BEHIND: Partial<Record<string, (b: Ground, own: readonly Spot[]) => void>> = {
  ho: gardens, ro: gardens, pa: gardens, CA: gardens, GA: gardens, BR: gardens, PA: gardens, fl: flats, HO: flats, sh: deliveries, of: passage, DO: passage, TR: passage, lo: loading,
  BA: (b) => court({ x0: b.x0 + 9.4, x1: b.x0 + 32, z0: b.z0 + 12.4, z1: b.z1 - 12.4 }), // behind Bakery Street
};
const standing = BUILDINGS.filter(({ model }) => !model.startsWith('street/'));
const within = ({ x0, x1, z0, z1 }: Ground): Spot[] => standing.filter(({ x, z }) => x > x0 && x < x1 && z > z0 && z < z1);

for (const b of BLOCKS) BEHIND[b.kind]?.(b, within(b));
for (const b of GARDENS) gardens(b, within(b));
for (const b of OUTSIDE) outskirts(b, within(b));
