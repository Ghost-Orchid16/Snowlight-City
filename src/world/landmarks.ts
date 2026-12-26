/**
 * The places that there is only one of, or two, made by hand: the greens, the school, the white chapel, city hall,
 * the playhouse, the plaza with its rink under the tallest towers, the market south of the river, and the shore
 * of the frozen lake. The heart of the city is in heart.ts, the park in park.ts.
 *
 * Places inside a block are written as one sees them from the street south of it: `t` metres from its left end,
 * and `inn` metres in from its edge.
 */
import { fill, FILLINGS } from './districts';
import { festoon } from './heart';
import { BLOCKS, turned, type Block, type Spot } from './layout';
import { emptyPlot, family, long, ring, row, steps, thing, type Ground, type Plot, type Side } from './lots';
import { WATER_LEVEL } from './shore';

export const LANDMARKS = emptyPlot();
const { buildings, things, people, yards, paths, drives, rounds } = LANDMARKS;
/** Parts of these blocks where houses with gardens stand, as anywhere (yards.ts). */
export const GARDENS: Ground[] = [];
/** Where people skate (skaters.ts): x, z, how far it is to the sides and to the front, and how high the ice is. The rink first. */
export const ICE: (readonly [x: number, z: number, wide: number, deep: number, y: number])[] = [];

type Place = readonly [t: number, inn: number];
const ADULTS = ['person_red_coat', 'person_blue_cocoa', 'person_mustard', 'person_green_earmuffs', 'person_camel_bag', 'person_grey', 'person_burgundy_cocoa'] as const;
const KIDS = ['kid_yellow', 'kid_teal', 'kid_coral'] as const;

/** To write down what is on a block. */
function on(b: Ground) {
  const at = ([t, inn]: Place): [x: number, z: number] => [b.x0 + t, b.z1 - inn];
  const spot = (model: string, place: Place, turn: number, more: Partial<Spot> = {}): Spot => {
    const [x, z] = at(place);
    return { model, x, z, turn, ...more };
  };
  return {
    at,
    put: (model: string, t: number, inn: number, turn = 0, more: Partial<Spot> = {}) => things.push(spot(model, [t, inn], turn, more)),
    build: (id: string, t: number, inn: number, turn = 0, paint = 0) => buildings.push(spot(family(id), [t, inn], turn, { y: 0, paint })),
    way: (wide: number, ...points: Place[]) => paths.push({ wide, along: points.map(at) }),
    /** People, each with where they stand and which way they look. */
    crowd: (...all: (readonly [t: number, inn: number, turn: number])[]) => all.forEach(([t, inn, turn], n) => people.push(spot(`people/${ADULTS[(n * 3 + people.length) % ADULTS.length]!}`, [t, inn], turn))),
    children: (...all: (readonly [t: number, inn: number, turn: number])[]) => all.forEach(([t, inn, turn], n) => people.push(spot(`people/${KIDS[(n + people.length) % KIDS.length]!}`, [t, inn], turn))),
  };
}

/** Cleared ground round something, with a way round it. */
function circle(x: number, z: number, radius: number, wide: number, cuts: readonly number[]): void {
  rounds.push([x, z, radius + 0.5 * wide]);
  paths.push(...ring(x, z, radius, wide, cuts));
}
/** A thing beside a round place, that looks at its middle. */
function facing(model: string, x: number, z: number, far: number, angle: number): void {
  const [dx, dz] = turned(0, far, angle);
  things.push({ model, x: x + dx, z: z + dz, turn: angle + 180 });
}
/** Railings along a side of a block, from one place on it to another. */
function rail(b: Ground, side: Side, from: number, to: number, model = 'street/fence_iron'): void {
  const count = Math.round((to - from) / 4);
  for (let i = 0; i < count; i += 1) things.push(thing(b, side, model, from + ((i + 0.5) * (to - from)) / count, 0.35, 0, { stretch: (to - from) / count / 4 }));
}

/** A small green: from its corners ways lead to the middle, where something stands to look at. */
function green(b: Block, middle: string, radius: number, kiosk: string): void {
  const [x, z] = [0.5 * (b.x0 + b.x1), 0.5 * (b.z0 + b.z1)];
  const cuts = [52, 128, 232, 308] as const;
  things.push({ model: middle, x, z, turn: 0, y: 0 });
  circle(x, z, radius, 2.4, cuts);
  for (const [n, cut] of cuts.entries()) {
    const [dx, dz] = turned(0, radius, cut);
    const corner = [dx > 0 ? b.x1 - 2.6 : b.x0 + 2.6, dz > 0 ? b.z1 + 0.1 : b.z0 - 0.1] as const; // beside the post with the street names
    paths.push({ wide: 2.6, along: [corner, [x + dx, z + dz]] });
    const [ex, ez] = [corner[0] - x - dx, corner[1] - z - dz];
    const way = Math.hypot(ex, ez);
    for (const [share, s] of [[0.32, 1], [0.8, -1]] as const) {
      const off = 2.05 * (n % 2 ? s : -s);
      things.push({ model: 'street/streetlight_classic', x: x + dx + share * ex - (off * ez) / way, z: z + dz + share * ez + (off * ex) / way, turn: 0 });
    }
  }
  for (const angle of [0, 90, 270]) {
    facing('street/streetlight_twin', x, z, radius + 2.2, angle);
    for (const s of [-16, 16]) facing('street/bench', x, z, radius + 2.1, angle + s);
  }
  facing(kiosk, x, z, radius + 5, 180);
  for (const side of ['south', 'north', 'east', 'west'] as const) rail(b, side, 5, long(b, side) - 5);
  const s = on(b);
  s.put('street/snowman', 11, 25, 60);
  s.put('street/trash_can', 28 + 2.9, 22 + radius + 2.2);
  s.crowd([26.9, 22 + radius + 1.8, 175], [28.6, 22 + radius + 1.7, 190], [28 - radius - 3.2, 26.4, 110]);
  s.children([12.4, 24.6, -80], [12, 26.3, -120]);
  yards.push({ x0: b.x0 + 2, x1: b.x1 - 2, z0: b.z0 + 2, z1: b.z1 - 2, count: 24, kinds: ['tree_oak', 'fir_tall', 'tree_maple', 'fir_garden_lights', 'tree_plane', 'fir_medium', 'tree_birch', 'shrub_snowy', 'fir_small'] });
}

/** City hall behind its forecourt, with a frozen fountain between two lit firs. */
function cityHall(b: Block): void {
  const s = on(b);
  s.build('landmark_city_hall', 28, 26.8);
  const [x, z] = s.at([28, 7.4]);
  things.push({ model: 'park/fountain_frozen', x, z, turn: 0, y: 0 });
  circle(x, z, 4.8, 2.2, [0, 180]);
  s.way(3.2, [28, -0.1], [28, 2.6]);
  s.way(3.2, [28, 12.2], [28, 14.5]);
  s.way(2.2, [-0.1, 12.8], [14, 12.8], [28, 12.2]);
  s.way(2.2, [28, 12.2], [47, 12.6], [51.5, 13], [56.1, 16.4]);
  for (const angle of [42, 78, 282, 318]) facing('street/bench', x, z, 6.9, angle);
  for (const m of [-1, 1]) {
    s.put('trees/fir_town', 28 + 18.4 * m, 6.4);
    s.put('street/streetlight_twin', 28 + 3 * m, 1.3);
    s.put('street/streetlight_twin', 28 + 11.4 * m, 10.6);
    s.put('street/streetlight_twin', 28 + 24.6 * m, 10.8);
    s.put('trees/fir_garden_lights', 28 + 12.4 * m, 2.6);
    s.put('trees/fir_garden_lights', 28 + 24.8 * m, 2.6);
    yards.push({ x0: 0.5 * (b.x0 + b.x1) + 25 * m - 1.4, x1: 0.5 * (b.x0 + b.x1) + 25 * m + 1.4, z0: b.z0 + 2, z1: b.z1 - 15, count: 4, kinds: ['fir_medium', 'fir_small', 'shrub_snowy'] });
  }
  s.put('park/street_clock', 37.6, 3.4);
  rail(b, 'south', 0.4, 23.4);
  rail(b, 'south', 32.6, 55.6);
  s.crowd([21.8, 8.9, 100], [34.2, 9.3, -105], [35.8, 8, -90], [25.4, 14.2, 0], [30.7, 14.3, 10]);
  s.children([22.3, 10.3, 120], [33.7, 4.1, -60]);
}

/** The white chapel with carol singers, and the houses round it. */
function chapel(b: Block): void {
  const s = on(b);
  s.build('landmark_chapel', 15.4, 17.3);
  s.way(2.6, [15.4, -0.1], [15.4, 6.5]);
  const east: Ground = { ...b, x0: b.x0 + 30 };
  fill(east, 'south', 0.1, 25.9, FILLINGS.homes);
  fill(b, 'north', 0.1, 55.9, FILLINGS.homes);
  GARDENS.push(b);
  for (const m of [-1, 1]) {
    s.put('street/streetlight_twin', 15.4 + 2.6 * m, 1.3);
    s.put('trees/fir_garden_lights', 15.4 + 5.2 * m, 3.4);
    s.put('trees/fir_tall', 15.4 + 9.4 * m, 8.6 + m);
  }
  rail(b, 'south', 0.4, 12.6, 'street/fence_picket');
  rail(b, 'south', 18.2, 29.6, 'street/fence_picket');
  s.put('street/bench', 9.3, 2.1);
  s.crowd([22.4, 6.6, -30], [23.6, 6.1, -40], [24.6, 5.2, -60], [25, 4, -75], [18.3, 5.2, 85], [18.1, 2.4, 60]);
  s.children([22.9, 5.2, -40], [23.6, 4.2, -55], [18.4, 3.8, 75]);
}

/** A playground: swings, a slide, a climbing frame, a see-saw and a roundabout, and children on all of them. `s`: -1 mirrors it. */
export function playground(x: number, z: number, s: 1 | -1 = 1): Pick<Plot, 'things' | 'people'> {
  const at = (model: string, dx: number, dz: number, turn = 0): Spot => ({ model, x: x + s * dx, z: z + dz, turn: s * turn });
  return {
    things: [at('park/swings', 0, -7), at('park/slide', -6.8, -1.6, 90), at('park/climber', 6, -0.6), at('park/seesaw', -0.6, 0.8, 24), at('park/roundabout', -5.2, 5), at('street/bench', 5.8, 5.2, -60)],
    people: [at('people/kid_yellow', 0.3, -5.4, 160), at('people/kid_teal', -3.4, 5.6, -80), at('people/kid_coral', 3.6, 0.4, 80), at('people/kid_teal', -7.4, -4.9, 180), at('people/person_mustard', 4.2, 4.6, -40), at('people/person_grey', -2, -4.8, 40)],
  };
}

/** The school: a playground, a field for snowball fights, buses that sleep, and a few houses. */
function school(b: Block): void {
  const s = on(b);
  s.build('landmark_school', 47, 10.1);
  const [x, z] = s.at([12.6, 12]);
  rounds.push([x, z, 9.4]);
  s.way(2.4, [12.6, -0.1], [12.6, 4.6]);
  const play = playground(x, z);
  things.push(...play.things);
  people.push(...play.people);
  s.put('street/streetlight_classic', 9.4, 2.4);
  s.put('street/streetlight_classic', 21.4, 16.4);
  rail(b, 'south', 0.4, 10.6);
  rail(b, 'south', 14.6, 25.4);
  // Behind the school two forts face each other.
  s.put('park/snow_fort', 37, 25.4, 90);
  s.put('park/snow_fort', 57, 25.4, -90);
  s.children([35.4, 24.4, 100], [35.2, 26.4, 80], [58.6, 24.6, -80], [58.8, 26.2, -100], [46.4, 25.8, 60]);
  s.put('street/snowman', 47, 28, 0);
  s.put('street/streetlight_classic', 29, 22.4);
  s.put('street/streetlight_classic', 65.4, 22.4);
  // The court, and the bay where the buses stand.
  drives.push({ wide: 9, along: [s.at([75.4, 8.6]), s.at([85.6, 8.6])] }, { wide: 9, along: [s.at([80, 44.1]), s.at([80, 27.6])] });
  s.put('yard/hoop', 71.8, 8.6, 90);
  s.put('yard/hoop', 89.2, 8.6, -90);
  s.children([76, 9.6, -80], [78.8, 7.4, -100], [82.4, 9.8, 100]);
  for (const m of [-1, 1]) s.put('vehicles/school_bus', 80 + 2.1 * m, 34.6, 90 + 90 * m, { y: 0.02 });
  s.put('street/streetlight_classic', 74.2, 24);
  const [west, east]: [Ground, Ground] = [{ ...b, x1: b.x0 + 71 }, { ...b, x0: b.x0 + 91 }];
  fill(west, 'north', 0.1, 70.9, FILLINGS.homes);
  for (const side of ['south', 'north'] as const) fill(east, side, 0.1, 40.1, FILLINGS.homes);
  fill(east, 'east', 13.6, 30.4, FILLINGS.homes);
  GARDENS.push(west, east);
  yards.push({ x0: b.x0 + 24, x1: b.x0 + 70, z0: b.z0 + 14, z1: b.z0 + 22, count: 6, kinds: ['tree_birch', 'fir_medium', 'tree_maple', 'shrub_snowy'] });
}

/** Theatreland: the playhouse, a cinema and places to eat, with the stage door behind them. */
function theatre(b: Block): void {
  const s = on(b);
  buildings.push(...row(b, 'south', 0.4, ['landmark_playhouse', 0.7, 'cinema_starlight', 0.7, 'store_bistro']).map((spot, n) => ({ ...spot, paint: n + 1 })));
  fill(b, 'north', 0.1, 29, FILLINGS.shops);
  fill(b, 'east', 12.8, 31, FILLINGS.shops);
  drives.push({ wide: 5, along: [s.at([20.6, 44.1]), s.at([20.6, 35.4])] });
  s.put('vehicles/car_van_red', 20.8, 38, 176, { y: 0.02 });
  s.put('yard/woodpile', 14.6, 33.3, 180);
  s.put('street/trash_can', 11.4, 33.2);
  s.put('street/trash_can', 10.4, 33.3);
  s.put('street/streetlight_classic', 16.4, 36.2);
  s.crowd([5.4, -0.9, 175], [6.6, -0.8, 190], [18.8, -0.9, 170], [30.4, -0.7, 180], [31.6, -0.8, 90], [32.8, -0.7, 95], [34.2, -0.8, 85], [44.6, -0.8, 160]);
  s.children([7.4, -0.9, 200], [35.1, -0.7, 95]);
  yards.push({ x0: b.x0 + 0.5, x1: b.x0 + 16, z0: b.z0 + 1, z1: b.z0 + 9, count: 4, kinds: ['tree_birch', 'fir_medium', 'shrub_snowy'] });
}

/** The plaza under the tallest towers: a rink, a lit fir, and strings of bulbs over all of it. */
function plaza(b: Block): void {
  const s = on(b);
  const back = b.z1 - b.z0;
  s.build('skyline_meridian', 14.6, back - 10);
  s.build('skyline_summit', 41.4, back - 11);
  s.build('skyline_glacier', 10.3, 71.6, 90);
  s.build('skyline_chimes', 46.2, 73.4, 90, 2);
  const [tx, tz] = s.at([28, 51.4]);
  for (const inn of [27, 44]) rounds.push([tx, b.z1 - inn, 26.5]);
  // Where people walk: up from the street, round the rink, and round the tree.
  s.way(3.4, [28, -0.1], [28, 18.6]);
  s.way(2.6, [28, 18.6], [44.4, 18.6], [44.4, 37.4], [28, 37.4]);
  s.way(2.6, [28, 37.4], [11.6, 37.4], [11.6, 18.6], [28, 18.6]);
  s.way(3, [44.4, 37.4], [56.1, 37.4]);
  s.way(3, [11.6, 37.4], [-0.1, 37.4]);
  s.way(3, [28, 37.4], [28, 44.8]);
  circle(tx, tz, 6.6, 2.4, [0, 180]);
  things.push(...festoon(tx, tz, 9.4), { model: 'trees/fir_town', x: tx, z: tz, turn: 0, y: 0 });
  s.put('park/rink', 28, 28, 0, { y: 0.03 });
  ICE.push([...s.at([28, 28]), 11.6, 5.1, 0.1]);
  for (const inn of [20.7, 35.3]) {
    for (const t of [13, 23, 33, 43]) s.put('street/festoon_post', t, inn);
    for (const t of [18, 28, 38]) s.put('street/string_lights_span', t, inn, 0, { y: 0.1 });
  }
  for (const t of [19.6, 23.4, 32.6, 36.4]) {
    s.put('street/bench', t, 16.4, 180);
    s.put('street/bench', t, 39.6);
  }
  for (const [t, inn, turn, kiosk] of [[7, 12.4, 135, 'cocoa'], [49, 12.4, -135, 'chestnuts'], [6.4, 45.4, 60, 'chestnuts'], [49.6, 45.4, -60, 'cocoa']] as const) s.put(`park/kiosk_${kiosk}`, t, inn, turn);
  for (const inn of [5, 21, 29, 52, 59]) for (const t of [3, 53]) s.put('trees/tree_street_lights', t, inn);
  for (const t of [12, 21, 35, 44]) s.put('street/streetlight_banner', t, 3.2);
  for (const t of [9.2, 46.8]) s.put('street/streetlight_twin', t, 28, 90);
  s.put('park/street_clock', 33, 8.4);
  for (const t of [22.6, 41]) s.put('street/trash_can', t, 40.2);
  s.crowd([20.4, 20.7, 180], [25.4, 20.7, 175], [31.4, 20.7, 185], [38.4, 20.7, 170], [21.6, 35.3, 0], [35.2, 35.3, 5], [9.2, 14.8, -45], [9.9, 13.6, -40], [46.6, 14.8, 45], [9.6, 43.8, -120], [46.4, 43.6, 120], [21.4, 46.2, 150], [35.4, 47.3, -120]);
  s.children([19.4, 20.8, 175], [32.2, 20.7, 180], [36.3, 35.3, -5], [22.4, 45.2, 155]);
}

/** The market hall south of the river, and stalls in the court beside it. */
function market(b: Block): void {
  const s = on(b);
  s.build('landmark_market', 45.3, 22, 90);
  fill(b, 'south', 0.1, 35.2, FILLINGS.shops);
  fill(b, 'north', 20.9, 55.9, FILLINGS.shops);
  s.way(3.6, [-0.1, 22], [28.4, 22]);
  for (const [n, t] of [8, 17, 26].entries()) {
    s.put(`park/kiosk_${n % 2 ? 'chestnuts' : 'cocoa'}`, t, 27.2);
    s.put(`park/kiosk_${n % 2 ? 'cocoa' : 'chestnuts'}`, t, 16.8, 180);
  }
  for (const t of [3.4, 12.5, 21.5, 30.6]) {
    for (const inn of [17.2, 26.8]) s.put('street/festoon_post', t, inn);
    s.put('street/string_lights_span', t, 22, 90, { y: 0.1 });
  }
  s.put('trees/fir_garden_lights', 32.8, 25.4);
  s.put('trees/fir_garden_lights', 32.8, 18.6);
  s.put('street/trash_can', 30.2, 28.6);
  s.crowd([7.2, 24.2, 180], [8.6, 24.1, 170], [16.4, 24.2, 185], [25.4, 24.1, 180], [8.4, 19.8, 0], [17.6, 19.8, 5], [26.6, 19.9, -5], [27.6, 19.8, 10]);
  s.children([9.4, 24.2, 175], [17.6, 24.1, 170], [25.2, 19.9, 0]);
}

/** Round the frozen lake: a path with lanterns, cabins, a pier, boats that wait for the spring, and huts on the ice. */
function lakeside(): void {
  const lantern: readonly (readonly [number, number])[] = [[-235.1, 232], [-243.2, 230.6], [-243.6, 216], [-250.6, 206.2], [-272.6, 190.6], [-306, 185], [-338.6, 189.2], [-371.6, 186.4], [-408, 193.2], [-436.6, 210.4], [-444.8, 233]];
  const south: readonly (readonly [number, number])[] = [[-243.2, 230.6], [-251.8, 259.8], [-279.6, 274.6], [-304.4, 279], [-322, 290.4]];
  const round = [{ wide: 2.4, along: lantern }, { wide: 2, along: south }];
  paths.push(...round, { wide: 2, along: [[-338.6, 189.2], [-338.4, 194.8]] });
  // Lanterns beside it, now on this side and now on the other.
  for (const path of round) for (const [n, [px, pz, ux, uz]] of steps(path, 5, 9.5).entries()) {
    const s = n % 2 ? -1.75 : 1.75;
    const [x, z] = [px - s * uz, pz + s * ux];
    if (Math.hypot(x + 338.6, z - 190) > 3) things.push({ model: 'lake/lantern_post', x, z, turn: (Math.atan2(-s * uz, s * ux) * 180) / Math.PI + 180 });
  }
  things.push(
    { model: 'lake/pier_wood', x: -338.4, z: 202.6, turn: 0, y: 0.02 },
    { model: 'lake/cabin_skates', x: -322.4, z: 178.6, turn: 6 },
    { model: 'park/kiosk_cocoa', x: -309.6, z: 178, turn: -4 },
    { model: 'street/bench', x: -352, z: 184.4, turn: 0 },
    { model: 'street/bench', x: -296, z: 183.4, turn: 4 },
    { model: 'street/bench', x: -315.6, z: 182.2, turn: 0 },
    { model: 'park/sledge', x: -328.4, z: 183.2, turn: 30 },
    { model: 'yard/woodpile', x: -316.6, z: 178.4, turn: 0 },
    { model: 'park/picnic_table', x: -302.4, z: 178.6, turn: 20 },
    { model: 'street/snowman', x: -346.4, z: 183.2, turn: 20 },
    ...([[-265.6, 281, 200], [-291, 287, 185], [-448.6, 247, 88], [-428.8, 197, 40], [-338, 305, 176], [-402, 300.6, 168]] as const).flatMap(([x, z, turn], n): Spot[] => {
      const [wx, wz] = turned(-5.2, -0.6, turn);
      const [bx, bz] = turned(4.4, 4.4, turn);
      return [
        { model: 'lake/cabin_lakeside', x, z, turn, paint: n % 6, flip: n % 2 === 1 },
        { model: 'yard/woodpile', x: x + wx, z: z + wz, turn },
        ...(n % 3 === 2 ? [] : [{ model: 'lake/boat', x: x + bx, z: z + bz, turn: turn + 70 }]),
      ];
    }),
    ...([[-392, 263, 40], [-408.6, 247, 110], [-376.4, 277.6, 200], [-281, 249.4, -60]] as const).map(([x, z, turn], n) => ({ model: 'lake/ice_hut', x, z, turn, y: WATER_LEVEL, paint: n })),
    ...([[-388.6, 260.6], [-405.4, 244.6], [-373.4, 274.6]] as const).map(([x, z]) => ({ model: 'lake/lantern_post', x, z, turn: 45, y: WATER_LEVEL })),
  );
  ICE.push([-312, 232, 36, 19, WATER_LEVEL], [-374, 231, 19, 21, WATER_LEVEL]);
  const by = (x: number, z: number, turn: number, who: string, y?: number): Spot => ({ model: `people/${who}`, x, z, turn, ...(y === undefined ? {} : { y }) });
  people.push(
    by(-308.8, 181.3, 180, 'person_red_coat'), by(-310.4, 181.4, 170, 'kid_teal'), by(-321.4, 183.4, 160, 'person_mustard'), by(-338, 207.6, 10, 'person_grey', 0.16), by(-339, 206.2, -30, 'kid_coral', 0.16),
    by(-389.4, 264.4, 200, 'person_green_earmuffs', WATER_LEVEL), by(-406.2, 248.4, 250, 'person_camel_bag', WATER_LEVEL), by(-345, 184.4, -110, 'kid_yellow'),
  );
  const kinds = ['fir_tall', 'fir_medium', 'tree_birch', 'fir_tall', 'fir_small', 'tree_oak', 'shrub_snowy', 'fir_medium'];
  yards.push(
    { x0: -300, x1: -238, z0: 169, z1: 188, count: 14, kinds }, { x0: -360, x1: -326, z0: 172, z1: 185, count: 8, kinds }, { x0: -424, x1: -362, z0: 180, z1: 190, count: 12, kinds },
    { x0: -470, x1: -446, z0: 200, z1: 290, count: 22, kinds }, { x0: -440, x1: -330, z0: 302, z1: 330, count: 30, kinds }, { x0: -320, x1: -240, z0: 290, z1: 318, count: 24, kinds }, { x0: -262, x1: -238, z0: 262, z1: 290, count: 8, kinds },
  );
}

/** By the letters of the plan (layout.ts). */
const MADE: Partial<Record<string, (b: Block) => void>> = {
  gr: (b) => (b.c > 4 ? green(b, 'park/bandstand', 6.4, 'park/kiosk_cocoa') : green(b, 'park/fountain_frozen', 5.6, 'park/kiosk_chestnuts')),
  ci: cityHall, ch: chapel, sc: school, th: theatre, pl: plaza, mk: market,
};
for (const b of BLOCKS) MADE[b.kind]?.(b);
lakeside();
