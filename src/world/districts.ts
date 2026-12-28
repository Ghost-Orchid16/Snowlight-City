/**
 * The houses of all the blocks that are not made by hand: about a hundred of them, filled from their two letters
 * in the plan (layout.ts). Houses, shops, flats or towers go along every side; what is behind them is in yards.ts.
 * Outside the town, a few more houses stand along its last streets.
 *
 * - A side is filled by trying: many rows are put together from the models that suit it, and the best one
 *   stays. Good is what leaves no holes, and what does not stand round the corner already.
 * - The same model comes in several colours, and swapped left to right. No two that look the same stand near
 *   each other (`npm run check:city`).
 * - Everything follows from numbers that belong to the place, so the city is the same on every machine.
 */
import { BLOCKS, chance, pick, SANTA_HILL, STREETS, STRIPS, type Block, type Spot, type Style } from './layout';
import { emptyPlot, family, footprint, long, LOTS, nameOf, row, thing, type Ground, type Side } from './lots';
import { PAINTS } from './paints';

const BROWNSTONES = ['row_brick_keystone', 'row_brownstone_arched', 'row_limestone_bay', 'row_brick_fire_escape', 'row_federal_dormers', 'row_painted_butter'];
const PAINTED = ['painted_teal', 'painted_coral_gable', 'painted_butter', 'painted_sage_gable', 'painted_sky'];
const HOUSES = ['house_colonial_white', 'house_cape_sky', 'house_farmhouse_butter', 'house_bungalow_sage', 'house_folk_barn', 'house_cross_navy', 'house_cottage_mint'];
const SHOPS = [
  'shop_bakery', 'shop_toys', 'shop_books', 'shop_pharmacy', 'shop_florist', 'shop_deli', 'shop_barber', 'shop_hardware', 'shop_pizzeria', 'cafe_snowdrop', 'cafe_cocoa', 'cafe_warm_cup', 'restaurant_trattoria',
  'store_records', 'store_department', 'store_skis', 'store_tailor', 'store_grocer', 'store_candy', 'store_clocks', 'store_wool', 'store_lamps', 'store_tea', 'store_bistro',
];
const FLATS = ['apartment_alden', 'apartment_maple_court', 'apartment_winslow', 'apartment_park_view', 'court_linden', 'court_belmont', 'walkup_juniper', 'walkup_larch'];
const HOTELS = ['hotel_northstar', 'hotel_evergreen'];
const TRADES = ['trade_keystone', 'trade_mercantile'];
const LOFTS = ['loft_mitten', 'loft_cocoa', 'loft_lantern', 'loft_sledge'];
const TOWERS = ['deco_tower_buff', 'deco_tower_cream', 'deco_tower_red', 'office_glass_blue', 'office_podium', 'office_ribbon'];
const BANKS = ['bank_savings', 'bank_city_trust'];
/** The tallest, for the middle of downtown. */
const SKYLINE = ['skyline_meridian', 'skyline_union', 'skyline_summit', 'skyline_copper', 'skyline_chimes', 'skyline_aurora', 'skyline_glacier', 'skyline_terrace'];

interface Filling {
  /** What may stand there; who is listed twice comes twice as often. */
  readonly pool: readonly string[];
  /** Metres that houses stand apart, at least. */
  readonly gap: number;
  /** What is left over goes: all to the two ends, or evenly to the gaps too. */
  readonly spread: boolean;
  /** Builders put up several of the same house in a row: how often the next one is like the last. */
  readonly same: number;
}
const SMALL = [...SHOPS, ...BROWNSTONES];
export const FILLINGS = {
  homes: { pool: HOUSES, gap: 3.3, spread: true, same: 0 }, // with a driveway between any two of them
  outside: { pool: HOUSES, gap: 14, spread: true, same: 0 },
  rows: { pool: [...BROWNSTONES, ...BROWNSTONES, ...PAINTED], gap: 0, spread: false, same: 0.4 },
  painted: { pool: [...PAINTED, ...PAINTED, ...PAINTED, ...BROWNSTONES], gap: 0, spread: false, same: 0.35 },
  shops: { pool: [...SHOPS, 'row_brick_fire_escape', 'row_federal_dormers'], gap: 0, spread: false, same: 0 },
  flats: { pool: [...FLATS, ...FLATS, ...SHOPS], gap: 0.5, spread: true, same: 0 },
  lofts: { pool: [...LOFTS, ...LOFTS, ...TRADES], gap: 0.5, spread: true, same: 0 },
  towers: { pool: [...TOWERS, ...TOWERS, ...TRADES, ...TRADES, ...BANKS, ...HOTELS, 'skyline_chimes', 'skyline_terrace'], gap: 0.7, spread: true, same: 0 },
  core: { pool: [...SKYLINE, ...SKYLINE, 'deco_tower_red', 'office_glass_blue', 'trade_keystone'], gap: 0.7, spread: true, same: 0 },
  small: { pool: SMALL, gap: 0, spread: false, same: 0 },
} as const satisfies Record<string, Filling>;
/** How the kinds of blocks are filled along their streets. The others are made by hand (landmarks.ts, heart.ts, park.ts). */
const ALONG: Partial<Record<string, keyof typeof FILLINGS>> = { ho: 'homes', ro: 'rows', pa: 'painted', fl: 'flats', sh: 'shops', lo: 'lofts', of: 'towers' };
/** Downtown is tallest round the plaza: column and row of its middle, and how many blocks from there on. */
const CORE = [8, 3.5, 1.6] as const;

/** Left and right may be swapped where nothing is written on the walls. */
const FLIPS = /^(row|painted|house)_/;

export const DISTRICTS = emptyPlot();
const { buildings } = DISTRICTS;

/** How many of a model stand within so many metres already. */
const crowd = (model: string, x: number, z: number, far: number): number => buildings.reduce((sum, one) => sum + Number(one.model === model && Math.hypot(one.x - x, one.z - z) < far), 0);

/** Names for a stretch of street, from left to right, and the metres left over. */
function compose(length: number, { pool, gap, same, spread }: Filling, x: number, z: number): [names: string[], left: number] {
  const seen = new Map(pool.map((model) => [model, (spread ? 3 : 0.35) * crowd(family(model), x, z, spread ? 130 : 95)])); // where gaps do not show, sameness weighs more
  let best: string[] = [];
  let [least, rest] = [Infinity, length];
  for (let n = 0; n < 70; n += 1) {
    const names: string[] = [];
    let left = length + gap;
    for (let k = 0; ; k += 1) {
      const last = names[names.length - 1];
      const free = pool.filter((model) => LOTS[model]![0] + gap <= left && model !== last);
      const again = last && last !== names[names.length - 3] && LOTS[last]![0] + gap <= left && chance(x + n, z + k, 21) < same;
      if (!free.length && !again) break;
      const next = again ? last : pick(free, x + 3 * n, z + k, 22);
      names.push(next);
      left -= LOTS[next]![0] + gap;
    }
    const repeats = names.reduce((sum, model, i) => sum + seen.get(model)! + (names.indexOf(model) < i && !same ? (spread ? 9 : 1.2) : 0), 0);
    if (left + repeats >= least) continue;
    [least, rest, best] = [left + repeats, left, names];
  }
  return [best, rest];
}

/** Houses along a part of a block's side, each in colours that none of the same kind near it wears. */
export function fill(b: Ground, side: Side, from: number, to: number, filling: Filling): Spot[] {
  const [mx, mz] = (({ x, z }) => [x, z])(thing(b, side, '', 0.5 * (from + to), 6));
  const [names, left] = compose(to - from, filling, mx, mz);
  if (!names.length) return [];
  const share = filling.spread ? left / (names.length + 1) : 0;
  const start = from + (filling.spread ? share : 0.5 * left);
  const free = filling.gap === 0;
  const spots = row(b, side, start, names.flatMap((model, i) => (i ? [filling.gap + share, model] : [model])), free ? 'lr' : '');
  return spots.map((spot) => {
    if (spot.model.startsWith('street/')) return spot;
    const flip = FLIPS.test(nameOf(spot)) && chance(spot.x, spot.z, 24) < 0.5;
    const first = Math.floor(PAINTS * chance(spot.x, spot.z, 23));
    let [paint, least] = [first, Infinity];
    for (let n = 0; n < PAINTS; n += 1) {
      const some = (first + n) % PAINTS;
      const like = buildings.reduce((sum, one) => (one.model === spot.model && (one.paint ?? 0) === some ? sum + 1 / (1 + Math.hypot(one.x - spot.x, one.z - spot.z) / 20) ** 2 : sum), 0);
      if (like < least) [paint, least] = [some, like];
    }
    const whole = { ...spot, paint, flip };
    buildings.push(whole);
    return whole;
  });
}

const styleAt = (b: Block, side: Side): Style | null => {
  const strip = STRIPS.find(({ block, turn }) => block === b && turn === { south: 0, east: 90, north: 180, west: -90 }[side]);
  return strip?.style ?? null;
};
const isBuilding = (spot: Spot): boolean => !spot.model.startsWith('street/');

/** How deep the houses along the south or north side reach into the block, near its east or west end. */
function deep(b: Ground, spots: readonly Spot[], end: 'east' | 'west', side: 'south' | 'north'): number {
  let most = 0;
  for (const spot of spots.filter(isBuilding)) {
    const [x0, x1, z0, z1] = footprint(spot);
    if (end === 'east' ? x1 > b.x1 - 17 : x0 < b.x0 + 17) most = Math.max(most, side === 'south' ? b.z1 - z0 : z1 - b.z0);
  }
  return most;
}

/** Houses round all four sides of a block. The long rows stand north and south, and what fits between them east and west. */
function surround(b: Block, kind: keyof typeof FILLINGS): void {
  const filling = (side: Side): Filling => FILLINGS[styleAt(b, side) === 'shops' ? 'shops' : kind];
  const rows = new Map<Side, Spot[]>();
  for (const side of ['south', 'north'] as const) {
    const whole = long(b, side);
    const own = filling(side);
    // A row that goes on and on has a way through to the yards.
    let parts = whole > 80 && own.gap === 0 ? [[0.1, 0.5 * whole - 1.8], [0.5 * whole + 1.8, whole - 0.1]] : [[0.1, whole - 0.1]];
    if (kind === 'lofts' && side === 'north') parts = [chance(b.x0, b.z0, 26) < 0.5 ? [0.1, 31] : [whole - 31, whole - 0.1]]; // the rest is the yard where they load their goods
    rows.set(side, parts.flatMap(([from, to]) => fill(b, side, from!, to!, own)));
  }
  if (kind === 'lofts') return;
  // One end stays open behind shops and blocks of flats, for those who come by car.
  const open = kind !== 'flats' && kind !== 'shops' ? null : styleAt(b, 'west') === 'shops' || (styleAt(b, 'east') !== 'shops' && chance(b.x0, b.z0, 25) < 0.5) ? 'east' : 'west';
  for (const side of ['east', 'west'] as const) {
    if (side === open) continue;
    const [south, north] = [deep(b, rows.get('south')!, side, 'south'), deep(b, rows.get('north')!, side, 'north')];
    const whole = long(b, side);
    const [from, to] = side === 'east' ? [south, whole - north] : [north, whole - south];
    const own = filling(side);
    const room = to - from - 1.6;
    // Between two blocks of flats or towers there is only room for something small.
    const fits = own.pool.some((model) => LOTS[model]![0] <= room) ? own : FILLINGS.small;
    fill(b, side, from + 0.8, to - 0.8, fits);
  }
}

for (const b of BLOCKS) {
  const kind = ALONG[b.kind];
  if (kind) surround(b, kind === 'towers' && Math.hypot(b.c - CORE[0], b.r - CORE[1]) < CORE[2] ? 'core' : kind);
}

/** Ground beyond the last streets, where houses stand far apart: none by Santa's hill, or where the town goes on. */
export const OUTSIDE: Ground[] = [];
const meets = (a: Ground, x0: number, x1: number, z0: number, z1: number): boolean => Math.min(a.x1, x1) - Math.max(a.x0, x0) > 0.1 && Math.min(a.z1, z1) - Math.max(a.z0, z0) > 0.1;
for (const { x, z, turn, long: far, block, style } of STRIPS) {
  if (block || style !== 'country' || chance(x, z, 27) < 0.2) continue;
  const [half, deepest] = [0.5 * far, 30];
  const g: Ground = {
    0: { x0: x - half, x1: x + half, z0: z - deepest, z1: z - 1.8 },
    180: { x0: x - half, x1: x + half, z0: z + 1.8, z1: z + deepest },
    90: { x0: x - deepest, x1: x - 1.8, z0: z - half, z1: z + half },
    [-90]: { x0: x + 1.8, x1: x + deepest, z0: z - half, z1: z + half },
  }[turn]!;
  if (Math.hypot(x - SANTA_HILL[0], z - SANTA_HILL[1]) < SANTA_HILL[4] + 40) continue;
  if (STREETS.some((street) => meets(g, ...street)) || OUTSIDE.some(({ x0, x1, z0, z1 }) => meets(g, x0, x1, z0, z1))) continue;
  OUTSIDE.push(g);
  fill(g, ({ 0: 'south', 90: 'east', 180: 'north', [-90]: 'west' } as const)[turn], 2, far - 2, FILLINGS.outside);
}
