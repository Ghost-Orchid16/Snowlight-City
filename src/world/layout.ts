/**
 * The map of the city as plain data: its streets, and what stands along them (Phase 1). What is inside the
 * blocks is in blocks.ts, the country round them in land.ts, and city.ts puts it all up.
 *
 * Metres, three.js space: x runs east, z runs south, and a model with `turn` 0 faces south. Traffic keeps to
 * the right. Nothing here is left to chance: "random" choices come from numbers that belong to the place, so
 * the city is the same on every machine. `npm run check:city` looks for things that stand in each other's way.
 */
import type { Rect } from './cells';

/**
 * The plan of the city from above, north at the top. `---` and `|` are streets, `+` is where they meet, and two
 * letters say what a block is (KINDS below; capitals: made by hand in heart.ts). Where there is no street between
 * two cells they are one block. The game starts south-east of SQ, the Town Square. ~~ is the river, with streets
 * that cross it on bridges, and LK the frozen lake. Santa's hill rises north of the middle.
 */
const PLAN = [
  '            +---+---+---+---+---+---+---+---+    ', // Hill Street
  '            |ho  ho |ro |pa |ho  ho |fl |ho |    ',
  '    +---+---+---+---+---+---+---+---+---+---+---+', // Holly
  '    |ho |ho  ho |pa |ho |gr |ro |pa |fl |ro |ho |',
  '+---+---+---+---+---+---+---+---+---+---+---+---+', // Lantern
  '|ho  ho |ho |sc  sc |ro |pa |fl |of |of |fl |ro |',
  '+---+---+---+---+---+---+---+---+---+---+---+---+', // Clover
  '|ho |ho  ho |ro |pa |ch |fl |of |pl |of |of |fl |',
  '+---+---+---+---+---+---+---+---+   +---+---+---+', // Church
  '|ho  ho |gr |pa |ro |fl |ci |of |pl |of |of |fl |',
  '+---+---+---+---+---+---+---+---+---+---+---+---+', // Union
  '|ho |ho |ro |ro |fl |th |of |of |of |of |fl |ro |',
  '+   +---+---+---+---+---+---+---+---+---+---+---+', // Library
  '|ho |ho |PK  PK  PK |HO |DO |TR |of |fl |ro |ho |',
  '+---+---+           +---+---+---+---+---+---+---+', // Park
  '|ho  ho |PK  PK  PK |SQ |BA |PA |sh |ro |pa |ho |',
  '+---+---+---+---+---+---+---+---+---+---+---+   +', // Maple
  '|ho |ho |ro |pa |CA |GA |BR |CH |ro |pa |ro |ho |',
  '+---+---+---+---+---+---+---+---+---+---+---+---+', // River
  ' ~~  ~~  ~~ |~~  ~~  ~~ |~~  ~~ |~~  ~~ |~~  ~~  ',
  '            +---+---+---+---+---+---+---+---+---+', // Harbor
  ' LK  LK  LK |ho |lo |lo |mk |lo |lo |ro |pa |ho |',
  '            +---+---+---+---+---+---+---+---+---+', // Orchard
  ' LK  LK  LK |ho |ho  ho |ro |ho  ho |ho |ho |    ',
  '            +---+---+---+---+---+---+---+---+    ', // Meadow
] as const;

const lines = (first: number, steps: readonly number[]): number[] => steps.reduce((all, step) => [...all, Math.round(10 * (all[all.length - 1]! + step)) / 10], [first]);
/** The middle lines of the streets: these run north to south, */
export const STREETS_X: readonly number[] = lines(-451.2, Array<number>(12).fill(75.2));
/** and these from west to east. The wide gap is the river. */
export const STREETS_Z: readonly number[] = lines(-474, [...Array<number>(9).fill(63.2), 83.2, 63.2, 63.2]);
const NAMES_X = ['birch', 'alder', 'hazel', 'willow', 'aspen', 'cedar', 'pine', 'elm', 'oak', 'linden', 'juniper', 'spruce', 'laurel'] as const;
const NAMES_Z = ['hill', 'holly', 'lantern', 'clover', 'church', 'union', 'library', 'park', 'maple', 'river', 'harbor', 'orchard', 'meadow'] as const;
/** Half as wide as a road, and as wide as a pavement. */
export const ROAD = 6;
export const PAVED = 3.6;
/** From the middle of a street to the blocks beside it. */
export const EDGE = ROAD + PAVED;
/** Where the lanes run, and where cars park: metres from the middle of the road. */
export const LANE = 1.65;
const PARKED = 4.75;
export const ROAD_LEVEL = -0.148;

/** Where the game starts, and where Home brings you back to: Maple Street and Pine Avenue. */
export const START = [0, 31.6] as const;

/** Is there a street from crossing (i, j) to the east, or to the south? */
const eastward = (i: number, j: number): boolean => PLAN[2 * j]?.[4 * i + 2] === '-';
const southward = (i: number, j: number): boolean => PLAN[2 * j + 1]?.[4 * i] === '|';
/** What the cell in column c and row r is. Outside the town: ''. */
const cell = (c: number, r: number): string => PLAN[2 * r + 1]?.slice(4 * c + 1, 4 * c + 3).trim() ?? '';

/** The row of the plan that is the river. */
export const RIVER_ROW = 9;
/** Santa's hill, north of the town: x, z of its top, how high, how wide that is, and where its foot is. */
export const SANTA_HILL = [40, -612, 27, 44, 128] as const;

export interface Block {
  /** Two letters: see the plan. */
  readonly kind: string;
  /** Its first column and row, and how many there are of each. */
  readonly c: number;
  readonly r: number;
  readonly wide: number;
  readonly deep: number;
  /** The ground inside its pavements. */
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
}

/** Every block of the city, from north to south, and which one a cell belongs to. The river and the lake are none. */
export const BLOCKS: Block[] = [];
const owner = new Map<string, Block>();
for (let r = 0; r < STREETS_Z.length - 1; r += 1) {
  for (let c = 0; c < STREETS_X.length - 1; c += 1) {
    const kind = cell(c, r);
    if (kind === '' || kind === '~~' || kind === 'LK' || owner.has(`${c},${r}`)) continue;
    let [wide, deep] = [1, 1];
    while (cell(c + wide, r) && !southward(c + wide, r)) wide += 1;
    while (cell(c, r + deep) && !eastward(c, r + deep)) deep += 1;
    const block: Block = { kind, c, r, wide, deep, x0: STREETS_X[c]! + EDGE, x1: STREETS_X[c + wide]! - EDGE, z0: STREETS_Z[r]! + EDGE, z1: STREETS_Z[r + deep]! - EDGE };
    BLOCKS.push(block);
    for (let i = 0; i < wide; i += 1) for (let j = 0; j < deep; j += 1) owner.set(`${c + i},${r + j}`, block);
  }
}
export const blockAt = (c: number, r: number): Block | null => owner.get(`${c},${r}`) ?? null;
/** Is this cell part of the town at all: a block, the river between its two halves, or the lake? */
export const inTown = (c: number, r: number): boolean => cell(c, r) !== '';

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
  /** Which colours a building wears (0: those that it was made in), and whether left and right are swapped. */
  readonly paint?: number;
  readonly flip?: boolean;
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
export function near(x: number, z: number, turn: number, model: string, dx: number, dz: number, own = 0, more: Partial<Spot> = {}): Spot {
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
  /** "lights", or "stop": somebody has to wait at a stop sign. "bend": the road just bends, "on": it runs straight on. */
  readonly kind: 'lights' | 'stop' | 'bend' | 'on';
  /** Who has to wait at a stop sign: the street that ends here, or else the lesser of the two. */
  readonly minor: readonly Arm[];
}

/** The streets with traffic lights where two of them cross: numbers of the lines, from the west and from the north. */
const MAIN_X = [1, 3, 5, 6, 7, 8, 9, 10];
const MAIN_Z = [2, 4, 5, 6, 7, 8, 9, 10];

export const CROSSINGS: readonly Crossing[] = STREETS_Z.flatMap((z, j) =>
  STREETS_X.flatMap((x, i) => {
    const arms = ([[0, eastward(i, j)], [90, southward(i, j - 1)], [180, eastward(i - 1, j)], [270, southward(i, j)]] as const).flatMap(([arm, open]) => (open ? [arm] : []));
    if (arms.length === 0) return [];
    if (arms.length === 1) throw new Error(`The plan has a dead end at crossing ${i}, ${j}.`);
    const opposite = (arm: Arm): boolean => arms.includes(((arm + 180) % 360) as Arm);
    const kind = arms.length === 2 ? (opposite(arms[0]!) ? 'on' : 'bend') : arms.length === 4 && MAIN_X.includes(i) && MAIN_Z.includes(j) ? 'lights' : 'stop';
    const lesser = arms.length === 3 ? arms.filter((arm) => !opposite(arm)) : MAIN_X.includes(i) && !MAIN_Z.includes(j) ? ([0, 180] as const) : ([90, 270] as const);
    return [{ i, j, x, z, arms, kind, minor: kind === 'stop' ? lesser : [] } as const];
  }),
);
const known = new Map(CROSSINGS.map((at) => [`${at.i},${at.j}`, at]));
export const crossing = (i: number, j: number): Crossing => known.get(`${i},${j}`)!;
/** The ground that every street takes, from the middle of one crossing to the next, pavements and corners included. */
export const STREETS: readonly Rect[] = CROSSINGS.flatMap(({ i, j, x, z, arms }): Rect[] => [
  ...(arms.includes(0) ? [[x - EDGE, crossing(i + 1, j).x + EDGE, z - EDGE, z + EDGE] as const] : []),
  ...(arms.includes(270) ? [[x - EDGE, x + EDGE, z - EDGE, crossing(i, j + 1).z + EDGE] as const] : []),
]);

/** Traffic lights stand this far from the middle of the crossing. */
const POLE = 6.95;

function crossingPieces({ i, j, x, z, arms, kind, minor }: Crossing): Spot[] {
  const has = (arm: number): boolean => arms.includes((((arm % 360) + 360) % 360) as Arm);
  const out: Spot[] = [];
  if (kind === 'on') {
    const along = arms[0]!;
    for (const s of [-4, 4]) out.push(near(x, z, along, 'street/avenue_straight', s, 0));
    for (const s of [-8.8, 8.8]) out.push(near(x, z, along, 'street/avenue_short', s, 0, 0, { stretch: 0.4 }));
    for (const turn of [along, along + 180]) for (const s of [-7.68, -3.84, 0, 3.84, 7.68]) out.push(near(x, z, turn, 'street/pavement_straight', s, -7.8, 0, { stretch: 0.96 }));
    return out;
  }
  const corners = ([0, 90, 180, 270] as const).filter((arm) => has(arm) && has(arm + 90));
  for (const turn of corners) out.push(near(x, z, turn, 'street/pavement_corner', 7.8, -7.8));
  if (kind === 'bend') return [...out, near(x, z, corners[0]!, 'street/avenue_bend', 0, 0)];
  out.push({ model: 'street/avenue_crossing', x, z, turn: 0 });
  for (const arm of arms) out.push(near(x, z, arm, 'street/avenue_crosswalk', 8.8, 0));
  if (kind === 'lights') {
    for (const turn of [0, 90, 180, 270]) {
      // On the far right corner, seen by a driver who comes from the south (turn 0), the east (90)...
      out.push(near(x, z, turn, 'street/traffic_light', POLE, -POLE));
      out.push(near(x, z, turn, `street/sign_${turn % 180 === 0 ? NAMES_Z[j]! : NAMES_X[i]!}`, POLE - 1.62, -POLE));
    }
    return out;
  }
  // The pavement runs through on the side without an arm.
  const closed = ([0, 90, 180, 270] as const).find((arm) => !has(arm));
  if (closed !== undefined) {
    for (const s of [-7.8, 7.8]) out.push(near(x, z, closed - 90, 'street/pavement_gap', s, -7.8));
    for (const s of [-4, 0, 4]) out.push(near(x, z, closed - 90, 'street/pavement_straight', s, -7.8));
  }
  // Who has to wait gets a stop sign, and there the streets have their names on a post.
  minor.forEach((arm, n) => {
    out.push(near(x, z, arm + 90, 'street/stop_sign', 6.6, 12.1));
    if (n) return;
    const post = near(x, z, arm + 90, 'street/street_sign', 9.1, 9.1);
    out.push(post, { ...post, model: `street/blade_${NAMES_Z[j]!}`, turn: 0 }, { ...post, model: `street/blade_${NAMES_X[i]!}`, turn: 90 });
  });
  return out;
}

// -- streets -------------------------------------------------------------------------------------

/** The pavement on one side of a street, from one corner to the next. */
export interface Strip {
  /** The middle of its kerb-to-wall strip, and which way it faces: towards the road. */
  readonly x: number;
  readonly z: number;
  readonly turn: 0 | 90 | 180 | -90;
  readonly long: number;
  /** The block that it runs along; null at the edge of the town, at the river and on a bridge. */
  readonly block: Block | null;
  readonly style: Style;
}

/** A place on a strip: `t` metres from its left end as seen from the road, `inn` metres from the kerb (below 0: on the road). */
export function onStrip({ x, z, turn, long }: Pick<Strip, 'x' | 'z' | 'turn' | 'long'>, model: string, t: number, inn: number, own = 0, more: Partial<Spot> = {}): Spot {
  return near(x, z, turn, model, t - 0.5 * long, 0.5 * PAVED - inn, own, more);
}

const HALFWAY = ROAD + 0.5 * PAVED;

/** What a stretch of pavement looks like. */
export type Style = 'shops' | 'square' | 'park' | 'homes' | 'rows' | 'downtown' | 'river' | 'bridge' | 'country';

/** What each kind of block is like towards its streets: all round, or on its south, east, north and west side. */
export const KINDS: Record<string, Style | readonly [Style, Style, Style, Style]> = {
  ho: 'homes', // wooden houses with gardens
  ro: 'rows', // brownstones and other terraced houses
  pa: 'rows', // painted wooden townhouses
  fl: 'rows', // blocks of flats
  sh: 'shops',
  mk: 'shops', // the market hall
  th: 'shops', // theatres and restaurants
  lo: 'rows', // old brick warehouses by the river, where people live now
  of: 'downtown', // offices and other towers
  pl: 'downtown', // the plaza under the tallest of them
  ci: 'square', // city hall
  gr: 'park', // a small green
  sc: 'homes', // the school
  ch: 'homes', // the white church
  SQ: 'square', // Town Square
  PK: 'park', // the park with its pond
  HO: 'downtown', // hotels, flats and the library, north of the square
  DO: 'downtown', // the first towers
  TR: 'downtown', // more of them, and a bank
  BA: ['shops', 'shops', 'shops', 'square'], // Bakery Street: the shops of Maple Street
  PA: 'rows', // painted townhouses
  CA: 'homes', // cabins and small houses by the river
  GA: 'homes', // houses with gardens, by the crossing where the game starts
  BR: ['rows', 'rows', 'square', 'square'], // brownstones, and the lot at that crossing
  CH: ['homes', 'homes', 'rows', 'rows'], // the stone church, a firehouse and a bank
};

/** Streets with shops, whatever is in the blocks beside them: from west to east (z of the street), and from north to south (x). */
const SHOPPING: readonly { readonly x: readonly [number, number]; readonly z: readonly [number, number] }[] = [
  { x: [STREETS_X[5]!, STREETS_X[10]!], z: [STREETS_Z[8]!, STREETS_Z[8]!] }, // Maple Street
  { x: [STREETS_X[6]!, STREETS_X[6]!], z: [STREETS_Z[0]!, STREETS_Z[3]!] }, // Pine Avenue below the hill
  { x: [STREETS_X[7]!, STREETS_X[7]!], z: [STREETS_Z[10]!, STREETS_Z[11]!] }, // Elm Avenue south of the river
  { x: [STREETS_X[1]!, STREETS_X[3]!], z: [STREETS_Z[5]!, STREETS_Z[5]!] }, // Union Street in the west
];
const isShopping = (x: number, z: number): boolean => SHOPPING.some((one) => x > one.x[0] - EDGE && x < one.x[1] + EDGE && z > one.z[0] - EDGE && z < one.z[1] + EDGE);

function strip(x: number, z: number, turn: Strip['turn'], long: number, c: number, r: number, bridge = false): Strip {
  const block = blockAt(c, r);
  const own = block ? KINDS[block.kind]! : r === RIVER_ROW || cell(c, r) === 'LK' ? 'river' : 'country';
  const style = typeof own === 'string' ? own : own[([0, 90, 180, -90] as const).indexOf(turn)]!;
  const plain = block !== null && block.kind === block.kind.toLowerCase() && !['sc', 'ch', 'gr', 'pl', 'ci', 'mk'].includes(block.kind);
  return { x, z, turn, long, block, style: bridge ? 'bridge' : plain && isShopping(x, z) ? 'shops' : style };
}

export const STRIPS: readonly Strip[] = [
  ...STREETS_Z.flatMap((z, j) =>
    STREETS_X.slice(0, -1).flatMap((x, i) => {
      if (!eastward(i, j)) return [];
      const long = STREETS_X[i + 1]! - x - 2 * EDGE;
      const middle = x + EDGE + 0.5 * long;
      return [strip(middle, z - HALFWAY, 0, long, i, j - 1), strip(middle, z + HALFWAY, 180, long, i, j)];
    }),
  ),
  ...STREETS_X.flatMap((x, i) =>
    STREETS_Z.slice(0, -1).flatMap((z, j) => {
      if (!southward(i, j)) return [];
      const long = STREETS_Z[j + 1]! - z - 2 * EDGE;
      const middle = z + EDGE + 0.5 * long;
      return [strip(x - HALFWAY, middle, 90, long, i - 1, j, j === RIVER_ROW), strip(x + HALFWAY, middle, -90, long, i, j, j === RIVER_ROW)];
    }),
  ),
];

function roadPieces(): Spot[] {
  const out: Spot[] = [];
  /** From one crossing to the next, `turn` 0 to the east, -90 to the south. */
  const run = (from: Crossing, to: Crossing, turn: number): void => {
    const ends = ({ kind }: Crossing): number => (kind === 'bend' || kind === 'on' ? EDGE : EDGE + 2);
    const end = Math.hypot(to.x - from.x, to.z - from.z) - ends(to);
    let at = ends(from);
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
  bridge: () => [], // they have their own lamps
  country: ({ long }) => lamps('streetlight_classic', long > 50 ? 3 : 2),
};

/** On which strips the cars park, and which ones. Everybody has their own way home. */
export const PARKED_CARS = ['car_sedan_red', 'car_wagon_blue', 'car_sedan_cream', 'car_pickup_teal', 'car_sedan_blue', 'car_wagon_red', 'car_sedan_silver', 'car_van_green', 'car_sedan_teal', 'car_pickup_red', 'car_wagon_tree', 'car_van_red'] as const;
const SPACE = 6.3; // metres that a parked car needs
const FREE = 6.6; // and how far it keeps from the corner

/** Every parked car, in the spaces along the strips: the busier the street, the fewer are free. */
export const PARKED_SPOTS: readonly Spot[] = (() => {
  const out: Spot[] = [];
  let n = 0;
  STRIPS.forEach((strip, s) => {
    const { style } = strip;
    const busy = { shops: 0.42, square: 0.2, park: 0.3, homes: 0.3, rows: 0.42, downtown: 0.32, river: 0.16, bridge: 0, country: 0 }[style];
    const spaces = Math.floor((strip.long - 2 * FREE) / SPACE);
    for (let i = 0; i < spaces; i += 1) {
      if (chance(s, i, 11) >= busy) continue;
      const t = FREE + (strip.long - 2 * FREE - spaces * SPACE) / 2 + (i + 0.5) * SPACE + 0.5 * (chance(s, i, 12) - 0.5);
      if (FURNITURE[style](strip).some(([model, at]) => model === 'street/hydrant' && Math.abs(at * strip.long - t) < 3.6)) continue; // nobody parks at a hydrant
      out.push(onStrip(strip, `vehicles/${PARKED_CARS[(n * 5 + 3) % PARKED_CARS.length]!}`, t, PARKED - ROAD + 0.12 * (chance(s, i, 13) - 0.5), -90 + 3 * (chance(s, i, 14) - 0.5), { y: ROAD_LEVEL }));
      n += 1;
    }
  });
  // A school bus sleeps by the church hall.
  const bus = STRIPS.find(({ block, turn }) => block?.kind === 'CH' && turn === 90)!;
  return [...out.filter(({ x, z }) => Math.hypot(x - (bus.x + 3.2), z - (bus.z - 5)) > 9.5), onStrip(bus, 'vehicles/school_bus', 0.5 * bus.long + 5, PARKED - ROAD - 0.1, -90, { y: ROAD_LEVEL })];
})();

/** Garlands over the shopping streets that run from west to east, and snowflakes over those from north to south, on posts of their own. */
const ARCHES: readonly Spot[] = [
  ...SHOPPING.flatMap(({ x: [west, east], z: [north, south] }): Spot[] => {
    const out: Spot[] = [];
    const [wide, deep] = [18.8, 12.5];
    for (const x of STREETS_X.filter((line) => line < east && line >= west)) for (const n of [1, 2, 3]) out.push({ model: 'street/arch_garland', x: x + n * wide, z: north, turn: 90, y: 0 });
    if (west !== east) return out;
    for (const [n, z] of STREETS_Z.entries()) if (z < south && z >= north) for (const s of [-deep, 0, deep]) out.push({ model: 'street/arch_snowflakes', x: west, z: 0.5 * (z + STREETS_Z[n + 1]!) + s, turn: 0, y: 0 });
    return out;
  }),
  ...[-12.5, 0, 12.5].map((z) => ({ model: 'street/arch_snowflakes', x: START[0], z, turn: 0, y: 0 })), // by the Town Square
];

/** Lamps, trees, benches and bins along the kerbs. One gives way where the post of an arch stands. */
export const KERB_THINGS: readonly Spot[] = STRIPS.flatMap((strip) => FURNITURE[strip.style](strip).map(([model, at, inn, own = 0]) => onStrip(strip, model, at * strip.long, inn, own, { y: 0 })))
  .filter(({ x, z }) => ARCHES.every((arch) => [-6.75, 6.75].every((s) => Math.hypot(x - arch.x - turned(s, 0, arch.turn)[0], z - arch.z - turned(s, 0, arch.turn)[1]) > 1.3)));

/** Everything along the streets, but not the parked cars. */
export function streetSpots(): Spot[] {
  const pieces = [...CROSSINGS.flatMap(crossingPieces), ...roadPieces(), ...STRIPS.flatMap(pavementPieces)];
  return [...pieces.map((spot) => ({ ...spot, y: 0 })), ...KERB_THINGS, ...ARCHES];
}
