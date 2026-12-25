/**
 * The map of the city as plain data: its streets, and what stands along them (Phase 1). The twelve blocks
 * between the streets are in blocks.ts, the country round them in land.ts, and city.ts puts it all up.
 *
 *     x   -150     -75       0        75      150
 *  z -95    +--------+--------+--------+--------+
 *           | wooden | hotels | down-  | down-  |
 *           | houses | library| town   | town   |
 *  z -32    +--------+--------+--------+--------+  Park Street
 *           | park,  | Town   | Bakery | painted|
 *           | pond   | Square | Street | houses |
 *  z  32    +--------+--------X--------+--------+  Maple Street     X: where the game starts
 *           | cabins | houses | brown- | church |
 *           |        | gardens| stones |        |
 *  z  95    +--------+--------+--------+--------+
 *             ~  ~  ~  ~  the river  ~  ~  ~  ~
 *                 Cedar     Pine     Elm Avenue
 *
 * Metres, three.js space: x runs east, z runs south, and a model with `turn` 0 faces south. Traffic keeps to
 * the right. Nothing here is left to chance: "random" choices come from numbers that belong to the place, so
 * the city is the same on every machine. `npm run check:city` looks for things that stand in each other's way.
 */

/** The middle lines of the streets: these run north to south, */
export const STREETS_X = [-150.4, -75.2, 0, 75.2, 150.4] as const;
/** and these from west to east. */
export const STREETS_Z = [-94.8, -31.6, 31.6, 94.8] as const;
/** Half as wide as a road, and as wide as a pavement. */
export const ROAD = 6;
export const PAVED = 3.6;
/** From the middle of a street to the blocks beside it. */
export const EDGE = ROAD + PAVED;
/** Where the lanes run, and where cars park: metres from the middle of the road. */
export const LANE = 1.65;
export const PARKED = 4.75;
export const ROAD_LEVEL = -0.148;

/** Where the game starts, and where Home brings you back to: Maple Street and Pine Avenue. */
export const START = [0, 31.6] as const;

export interface Spot {
  /** family/model */
  readonly model: string;
  readonly x: number;
  readonly z: number;
  /** Degrees; 0 faces south, 90 east, 180 north, -90 west. */
  readonly turn: number;
  /** Its height. Without one it stands on the snow of a yard, or on the pavement, whichever is there. */
  readonly y?: number;
  readonly size?: number;
  /** Straight road pieces may be stretched along their length. */
  readonly stretch?: number;
}

/** A number from 0 to 1 that belongs to a few others: always the same one. */
export function chance(a: number, b = 0, c = 0): number {
  const v = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719 + 4.1) * 43758.5453;
  return v - Math.floor(v);
}

export const pick = <T>(from: readonly T[], a: number, b = 0, c = 0): T => from[Math.floor(chance(a, b, c) * from.length)]!;

/** Turn a place round the origin, as a model there would turn. */
export function turned(x: number, z: number, turn: number): [number, number] {
  const a = (turn * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return [x * c + z * s, z * c - x * s];
}

/** Something placed relative to a point that is itself turned: `turn` degrees about (x, z). */
function near(x: number, z: number, turn: number, model: string, dx: number, dz: number, own = 0, more: Partial<Spot> = {}): Spot {
  const [ox, oz] = turned(dx, dz, turn);
  return { model, x: x + ox, z: z + oz, turn: turn + own, ...more };
}

// -- crossings -----------------------------------------------------------------------------------

/** The ways out of a crossing: east, north, west and south, as the turn of a piece that begins there. */
export type Arm = 0 | 90 | 180 | 270;

export interface Crossing {
  readonly i: number;
  readonly j: number;
  readonly x: number;
  readonly z: number;
  readonly arms: readonly Arm[];
  /** Four arms: traffic lights. Three: the street that ends here has a stop sign. Two: the road just bends. */
  readonly kind: 'lights' | 'stop' | 'bend';
}

export const CROSSINGS: readonly Crossing[] = STREETS_Z.flatMap((z, j) =>
  STREETS_X.map((x, i) => {
    const arms: Arm[] = [];
    if (i < STREETS_X.length - 1) arms.push(0);
    if (j > 0) arms.push(90);
    if (i > 0) arms.push(180);
    if (j < STREETS_Z.length - 1) arms.push(270);
    return { i, j, x, z, arms, kind: arms.length === 4 ? 'lights' : arms.length === 3 ? 'stop' : 'bend' } as const;
  }),
);
export const crossing = (i: number, j: number): Crossing => CROSSINGS[j * STREETS_X.length + i]!;

/** The boards with the names of the streets, for a driver who is about to cross them. */
const NAMES_X = [null, 'sign_cedar', 'sign_pine', 'sign_elm', null] as const;
const NAMES_Z = [null, 'sign_park', 'sign_maple', null] as const;
/** Traffic lights stand this far from the middle of the crossing. */
export const POLE = 6.95;

function crossingPieces({ i, j, x, z, arms, kind }: Crossing): Spot[] {
  const has = (arm: number): boolean => arms.includes((((arm % 360) + 360) % 360) as Arm);
  const out: Spot[] = [];
  const corners = ([0, 90, 180, 270] as const).filter((arm) => has(arm) && has(arm + 90));
  for (const turn of corners) out.push(near(x, z, turn, 'street/pavement_corner', 7.8, -7.8));
  if (kind === 'bend') return [...out, near(x, z, corners[0]!, 'street/avenue_bend', 0, 0)];
  out.push({ model: 'street/avenue_crossing', x, z, turn: 0 });
  for (const arm of arms) out.push(near(x, z, arm, 'street/avenue_crosswalk', 8.8, 0));
  if (kind === 'lights') {
    for (const turn of [0, 90, 180, 270]) {
      // On the far right corner, seen by a driver who comes from the south (turn 0), the east (90)...
      out.push(near(x, z, turn, 'street/traffic_light', POLE, -POLE));
      const name = turn % 180 === 0 ? NAMES_Z[j] : NAMES_X[i];
      if (name) out.push(near(x, z, turn, `street/${name}`, POLE - 1.62, -POLE));
    }
  } else {
    // The pavement runs through on the side without an arm, and the street that ends here gets the stop sign.
    const closed = ([0, 90, 180, 270] as const).find((arm) => !has(arm))! - 90;
    for (const s of [-7.8, 7.8]) out.push(near(x, z, closed, 'street/pavement_gap', s, -7.8));
    for (const s of [-4, 0, 4]) out.push(near(x, z, closed, 'street/pavement_straight', s, -7.8));
    out.push(near(x, z, closed, 'street/stop_sign', 6.6, 12.1));
    out.push(near(x, z, closed, 'street/street_sign', 9.1, 9.1, 20));
  }
  return out;
}

// -- streets -------------------------------------------------------------------------------------

/** The pavement on one side of a street, from one corner to the next. */
export interface Strip {
  /** The middle of its kerb-to-wall strip, and which way it faces: towards the road. */
  readonly x: number;
  readonly z: number;
  readonly turn: number;
  readonly long: number;
  /** The block that it runs along (column, row), or null outside the town. */
  readonly block: readonly [number, number] | null;
}

/** A place on a strip: `t` metres from its left end as seen from the road, `inn` metres from the kerb (below 0: on the road). */
export function onStrip({ x, z, turn, long }: Strip, model: string, t: number, inn: number, own = 0, more: Partial<Spot> = {}): Spot {
  return near(x, z, turn, model, t - 0.5 * long, 0.5 * PAVED - inn, own, more);
}

const LONG_X = STREETS_X[1] - STREETS_X[0] - 2 * EDGE; // 56 metres
const LONG_Z = STREETS_Z[1] - STREETS_Z[0] - 2 * EDGE; // 44 metres
const HALFWAY = ROAD + 0.5 * PAVED;

const inTown = (c: number, r: number): readonly [number, number] | null => (c >= 0 && c < STREETS_X.length - 1 && r >= 0 && r < STREETS_Z.length - 1 ? [c, r] : null);

export const STRIPS: readonly Strip[] = [
  ...STREETS_Z.flatMap((z, j) =>
    STREETS_X.slice(0, -1).flatMap((x, i) => [
      { x: x + EDGE + 0.5 * LONG_X, z: z - HALFWAY, turn: 0, long: LONG_X, block: inTown(i, j - 1) },
      { x: x + EDGE + 0.5 * LONG_X, z: z + HALFWAY, turn: 180, long: LONG_X, block: inTown(i, j) },
    ]),
  ),
  ...STREETS_X.flatMap((x, i) =>
    STREETS_Z.slice(0, -1).flatMap((z, j) => [
      { x: x - HALFWAY, z: z + EDGE + 0.5 * LONG_Z, turn: 90, long: LONG_Z, block: inTown(i - 1, j) },
      { x: x + HALFWAY, z: z + EDGE + 0.5 * LONG_Z, turn: -90, long: LONG_Z, block: inTown(i, j) },
    ]),
  ),
];

function roadPieces(): Spot[] {
  const out: Spot[] = [];
  /** From one crossing to the next, `turn` 0 to the east, -90 to the south. */
  const run = (from: Crossing, to: Crossing, turn: number): void => {
    const start = from.kind === 'bend' ? EDGE : EDGE + 2;
    const end = Math.hypot(to.x - from.x, to.z - from.z) - (to.kind === 'bend' ? EDGE : EDGE + 2);
    let at = start;
    while (end - at > 7.99) {
      out.push(near(from.x, from.z, turn, 'street/avenue_straight', at + 4, 0));
      at += 8;
    }
    if (end - at > 0.01) out.push(near(from.x, from.z, turn, 'street/avenue_short', 0.5 * (at + end), 0, 0, { stretch: (end - at) / 4 }));
  };
  for (const from of CROSSINGS) {
    if (from.arms.includes(0)) run(from, crossing(from.i + 1, from.j), 0);
    if (from.arms.includes(270)) run(from, crossing(from.i, from.j + 1), -90);
  }
  return out;
}

const PAVEMENTS = ['street/pavement_long_a', 'street/pavement_long_b', 'street/pavement_long_c'] as const;

function pavementPieces(strip: Strip): Spot[] {
  const out: Spot[] = [];
  let at = 0;
  for (; strip.long - at > 7.99; at += 8) out.push(onStrip(strip, pick(PAVEMENTS, strip.x, strip.z, at), at + 4, 0.5 * PAVED));
  if (strip.long - at > 3.99) out.push(onStrip(strip, 'street/pavement_straight', at + 2, 0.5 * PAVED));
  return out;
}

// -- what stands along the streets ---------------------------------------------------------------

/** What a stretch of pavement looks like. */
type Style = 'shops' | 'square' | 'park' | 'homes' | 'rows' | 'downtown' | 'river' | 'country';

/** The style of every block's four sides: south, east, north, west. */
const STYLES: readonly (readonly (readonly [Style, Style, Style, Style])[])[] = [
  [
    ['homes', 'homes', 'homes', 'homes'],
    ['downtown', 'downtown', 'downtown', 'downtown'],
    ['downtown', 'downtown', 'downtown', 'downtown'],
    ['downtown', 'downtown', 'downtown', 'downtown'],
  ],
  [
    ['park', 'park', 'park', 'park'],
    ['square', 'square', 'square', 'square'],
    ['shops', 'shops', 'shops', 'square'],
    ['rows', 'rows', 'rows', 'rows'],
  ],
  [
    ['homes', 'homes', 'homes', 'homes'],
    ['homes', 'homes', 'homes', 'homes'],
    ['rows', 'rows', 'square', 'square'],
    ['homes', 'homes', 'rows', 'rows'],
  ],
];

export function styleOf({ turn, block, z }: Strip): Style {
  if (!block) return z > STREETS_Z[3] ? 'river' : 'country';
  return STYLES[block[1]]![block[0]]![[0, 90, 180, -90].indexOf(turn)]!;
}

/** Along the kerb: [model, share of the strip's length, metres from the kerb, own turn]. */
type Item = readonly [model: string, at: number, inn: number, turn?: number];

const LAMP_IN = 0.55;
const lamps = (model: string, count: number): Item[] => Array.from({ length: count }, (_, n) => [`street/${model}`, (n + 0.5) / count, LAMP_IN] as const);

const FURNITURE: Record<Style, (strip: Strip) => Item[]> = {
  shops: () => [
    ['street/streetlight_wreath', 0.125, LAMP_IN], ['street/streetlight_snowflake', 0.375, LAMP_IN], ['street/streetlight_wreath', 0.625, LAMP_IN], ['street/streetlight_snowflake', 0.875, LAMP_IN],
    ['street/trash_can', 0.33, 0.62], ['street/mailbox', 0.68, 0.62], ['street/trash_can', 0.93, 0.62], ['trees/tree_sapling', 0.25, 0.75, 40], ['trees/tree_sapling', 0.75, 0.75, 200],
  ],
  square: ({ long }) => [
    ['street/streetlight_wreath', 0.125, LAMP_IN], ['street/streetlight_banner', 0.375, LAMP_IN], ['street/streetlight_wreath', 0.625, LAMP_IN], ['street/streetlight_banner', 0.875, LAMP_IN],
    ['trees/tree_street_lights', 0.25, 0.8, 30], ['trees/tree_street_lights', 0.75, 0.8, 160], ...(long > 50 ? [['trees/tree_street_lights', 0.5, 0.8, 250] as const] : []),
    ['street/bench', 0.2, 3.22], ['street/bench', 0.3, 3.22], ['street/trash_can', 0.25, 3.2],
  ],
  park: ({ long }) => [
    ...lamps('streetlight_twin', long > 50 ? 4 : 3),
    ['trees/tree_plane', 0.25, 0.8, 80], ['trees/tree_street', 0.75, 0.8, 10], ...(long > 50 ? [['trees/tree_maple', 0.5, 0.85, 120] as const] : []),
  ],
  homes: ({ long, x, z }) => [
    ...lamps('streetlight_classic', long > 50 ? 3 : 2),
    [pick(['trees/tree_street', 'trees/tree_birch', 'trees/tree_plane'], x, z, 1), 0.335, 0.8, 360 * chance(x, z, 2)],
    [pick(['trees/tree_street', 'trees/tree_birch', 'trees/tree_maple'], x, z, 3), 0.665, 0.8, 360 * chance(x, z, 4)],
    [pick(['street/hydrant', 'street/mailbox'], x, z, 5), 0.42, 0.62],
  ],
  rows: ({ long, x, z }) => [
    ...lamps(pick(['streetlight_wreath', 'streetlight_classic'], x, z, 6), long > 50 ? 4 : 3),
    ['trees/tree_street', 0.25, 0.8, 360 * chance(x, z, 2)], [pick(['trees/tree_street', 'trees/tree_sapling'], x, z, 3), 0.75, 0.8, 360 * chance(x, z, 4)],
    ['street/hydrant', 0.45, 0.62], ['street/trash_can', 0.55, 0.62],
  ],
  downtown: ({ long, x, z }) => [
    ['street/streetlight_cobra', long > 50 ? 0.17 : 0.25, 0.5], ['street/streetlight_cobra', long > 50 ? 0.5 : 0.75, 0.5], ...(long > 50 ? [['street/streetlight_cobra', 0.83, 0.5] as const] : []),
    ['street/streetlight_banner', long > 50 ? 0.335 : 0.5, LAMP_IN], ...(long > 50 ? [['street/streetlight_banner', 0.665, LAMP_IN] as const] : []),
    ['trees/tree_sapling', 0.4, 0.75, 360 * chance(x, z, 2)], ['trees/tree_sapling', 0.6, 0.75, 360 * chance(x, z, 4)],
    ['street/trash_can', 0.28, 0.62], ['street/hydrant', 0.72, 0.62], ['street/mailbox', 0.92, 0.62],
  ],
  river: () => [
    ...lamps('streetlight_twin', 4), ['street/bench', 0.2, 3.0, 180], ['street/bench', 0.3, 3.0, 180], ['street/bench', 0.7, 3.0, 180], ['street/bench', 0.8, 3.0, 180], ['street/trash_can', 0.25, 3.05],
    ['trees/tree_street_lights', 0.25, 0.8, 20], ['trees/tree_street', 0.5, 0.8, 200], ['trees/tree_street_lights', 0.75, 0.8, 100],
  ],
  country: ({ long }) => lamps('streetlight_classic', long > 50 ? 3 : 2),
};

/** On which strips the cars park, and which ones. Everybody has their own way home. */
const PARKED_CARS = ['car_sedan_red', 'car_wagon_blue', 'car_sedan_cream', 'car_pickup_teal', 'car_sedan_blue', 'car_wagon_red', 'car_sedan_silver', 'car_van_green', 'car_sedan_teal', 'car_pickup_red', 'car_wagon_tree', 'car_van_red'] as const;
const SPACE = 6.3; // metres that a parked car needs
const FREE = 6.6; // and how far it keeps from the corner

/** Every parked car, in the spaces along the strips: the busier the street, the fewer are free. */
export const PARKED_SPOTS: readonly Spot[] = (() => {
  const out: Spot[] = [];
  let n = 0;
  STRIPS.forEach((strip, s) => {
    const style = styleOf(strip);
    const busy = { shops: 0.42, square: 0.2, park: 0.3, homes: 0.3, rows: 0.42, downtown: 0.32, river: 0.16, country: 0 }[style];
    const spaces = Math.floor((strip.long - 2 * FREE) / SPACE);
    for (let i = 0; i < spaces; i += 1) {
      if (chance(s, i, 11) >= busy) continue;
      const t = FREE + (strip.long - 2 * FREE - spaces * SPACE) / 2 + (i + 0.5) * SPACE + 0.5 * (chance(s, i, 12) - 0.5);
      if (FURNITURE[style](strip).some(([model, at]) => model === 'street/hydrant' && Math.abs(at * strip.long - t) < 3.6)) continue; // nobody parks at a hydrant
      out.push(onStrip(strip, `vehicles/${PARKED_CARS[(n * 5 + 3) % PARKED_CARS.length]!}`, t, PARKED - ROAD + 0.12 * (chance(s, i, 13) - 0.5), -90 + 3 * (chance(s, i, 14) - 0.5), { y: ROAD_LEVEL }));
      n += 1;
    }
  });
  // The school bus sleeps by the church hall.
  const bus = STRIPS.find(({ block, turn }) => block?.[0] === 3 && block[1] === 2 && turn === 90)!;
  return [...out.filter(({ x, z }) => Math.hypot(x - (bus.x + 3.2), z - (bus.z - 5)) > 9.5), onStrip(bus, 'vehicles/school_bus', 0.5 * bus.long + 5, PARKED - ROAD - 0.1, -90, { y: ROAD_LEVEL })];
})();

/** Garlands over Maple Street and snowflakes over Pine Avenue, on posts of their own. */
const ARCHES: readonly Spot[] = [
  ...[-56.4, -37.6, -18.8, 18.8, 37.6, 56.4].map((x) => ({ model: 'street/arch_garland', x, z: STREETS_Z[2], turn: 90, y: 0 })),
  ...[-12.5, 0, 12.5].map((z) => ({ model: 'street/arch_snowflakes', x: STREETS_X[2], z, turn: 0, y: 0 })),
];

/** Everything along the streets, but not the parked cars. */
export function streetSpots(): Spot[] {
  const things = STRIPS.flatMap((strip) => FURNITURE[styleOf(strip)](strip).map(([model, at, inn, own = 0]) => onStrip(strip, model, at * strip.long, inn, own, { y: 0 })));
  // A lamp or a tree gives way to the post of an arch.
  const clear = things.filter(({ x, z }) => ARCHES.every((arch) => [-6.75, 6.75].every((s) => Math.hypot(x - arch.x - turned(s, 0, arch.turn)[0], z - arch.z - turned(s, 0, arch.turn)[1]) > 1.3)));
  const pieces = [...CROSSINGS.flatMap(crossingPieces), ...roadPieces(), ...STRIPS.flatMap(pavementPieces)];
  return [...pieces.map((spot) => ({ ...spot, y: 0 })), ...clear, ...ARCHES];
}
