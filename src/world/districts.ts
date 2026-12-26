/**
 * All the blocks that are not made by hand: about a hundred of them, filled from their two letters in the plan
 * (layout.ts). Houses, shops, flats or towers go along every side, trees and what else belongs there behind them.
 *
 * - A side is filled by trying: many rows are put together from the models that suit it, and the best one
 *   stays. Good is what leaves no holes, and what does not stand round the corner already.
 * - The same model comes in several colours, and swapped left to right. No two that look the same stand near
 *   each other (`npm run check:city`).
 * - Everything follows from numbers that belong to the place, so the city is the same on every machine.
 */
import { BLOCKS, chance, pick, STRIPS, type Block, type Spot, type Style } from './layout';
import { family, footprint, long, LOTS, row, thing, type Ground, type Path, type Side, type Yard } from './lots';
import { PAINTS } from './paints';

const BROWNSTONES = ['row_brick_keystone', 'row_brownstone_arched', 'row_limestone_bay', 'row_brick_fire_escape', 'row_federal_dormers', 'row_painted_butter'];
const PAINTED = ['painted_teal', 'painted_coral_gable', 'painted_butter', 'painted_sage_gable', 'painted_sky'];
const HOUSES = ['house_colonial_white', 'house_cape_sky', 'house_farmhouse_butter', 'house_bungalow_sage', 'house_folk_barn', 'house_cross_navy', 'house_cottage_mint'];
const SHOPS = ['shop_bakery', 'shop_toys', 'shop_books', 'shop_pharmacy', 'shop_florist', 'shop_deli', 'shop_barber', 'shop_hardware', 'shop_pizzeria', 'cafe_snowdrop', 'cafe_cocoa', 'cafe_warm_cup', 'restaurant_trattoria'];
const FLATS = ['apartment_alden', 'apartment_maple_court', 'apartment_winslow', 'apartment_park_view'];
const HOTELS = ['hotel_northstar', 'hotel_evergreen'];
const TOWERS = ['deco_tower_buff', 'deco_tower_cream', 'deco_tower_red', 'office_glass_blue', 'office_podium', 'office_ribbon'];
const BANKS = ['bank_savings', 'bank_city_trust'];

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
const FILLINGS: Partial<Record<string, Filling>> = {
  homes: { pool: HOUSES, gap: 1.9, spread: true, same: 0 },
  rows: { pool: [...BROWNSTONES, ...BROWNSTONES, ...PAINTED], gap: 0, spread: false, same: 0.4 },
  painted: { pool: [...PAINTED, ...PAINTED, ...PAINTED, ...BROWNSTONES], gap: 0, spread: false, same: 0.35 },
  shops: { pool: [...SHOPS, 'row_brick_fire_escape', 'row_federal_dormers'], gap: 0, spread: false, same: 0 },
  flats: { pool: [...FLATS, ...FLATS, ...SHOPS], gap: 0.5, spread: true, same: 0 },
  towers: { pool: [...TOWERS, ...TOWERS, ...BANKS, ...HOTELS], gap: 0.7, spread: true, same: 0 },
  small: { pool: SMALL, gap: 0, spread: false, same: 0 },
};
/** How the kinds of blocks are filled along their streets. */
const ALONG: Record<string, string> = { ho: 'homes', ro: 'rows', pa: 'painted', fl: 'flats', sh: 'shops', th: 'shops', lo: 'flats', of: 'towers', pl: 'towers', ci: 'towers', sc: 'homes', ch: 'homes' };

/** Left and right may be swapped where nothing is written on the walls. */
const FLIPS = /^(row|painted|house)_/;

const buildings: Spot[] = [];
const yards: Yard[] = [];
const things: Spot[] = [];
const drives: Path[] = [];
const paths: Path[] = [];

const name = ({ model }: Spot): string => model.split('/')[1]!;
/** How many of a model stand within so many metres already. */
const crowd = (model: string, x: number, z: number, far: number): number => buildings.reduce((sum, one) => sum + Number(one.model === model && Math.hypot(one.x - x, one.z - z) < far), 0);

/** Names for a stretch of street, from left to right, and the metres left over. */
function compose(length: number, { pool, gap, same }: Filling, x: number, z: number): [names: string[], left: number] {
  const seen = new Map(pool.map((model) => [model, crowd(family(model), x, z, 95)]));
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
    const repeats = names.reduce((sum, model, i) => sum + 0.35 * seen.get(model)! + (names.indexOf(model) < i && !same ? 1.2 : 0), 0);
    if (left + repeats >= least) continue;
    [least, rest, best] = [left + repeats, left, names];
  }
  return [best, rest];
}

/** Houses along a part of a block's side, each in colours that none of the same kind near it wears. */
function fill(b: Ground, side: Side, from: number, to: number, filling: Filling): Spot[] {
  const [mx, mz] = (({ x, z }) => [x, z])(thing(b, side, '', 0.5 * (from + to), 6));
  const [names, left] = compose(to - from, filling, mx, mz);
  if (!names.length) return [];
  const share = filling.spread ? left / (names.length + 1) : 0;
  const start = from + (filling.spread ? share : 0.5 * left);
  const free = filling.gap === 0;
  const spots = row(b, side, start, names.flatMap((model, i) => (i ? [filling.gap + share, model] : [model])), free ? 'lr' : '');
  return spots.map((spot) => {
    if (spot.model.startsWith('street/')) return spot;
    const flip = FLIPS.test(name(spot)) && chance(spot.x, spot.z, 24) < 0.5;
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
function surround(b: Block): Spot[] {
  const kind = ALONG[b.kind]!;
  const filling = (side: Side): Filling => FILLINGS[styleAt(b, side) === 'shops' ? 'shops' : kind]!;
  const all: Spot[] = [];
  const rows = new Map<Side, Spot[]>();
  for (const side of ['south', 'north'] as const) {
    const whole = long(b, side);
    const own = filling(side);
    // A row that goes on and on has a way through to the yards.
    const parts = whole > 80 && own.gap === 0 ? [[0.1, 0.5 * whole - 1.8], [0.5 * whole + 1.8, whole - 0.1]] : [[0.1, whole - 0.1]];
    rows.set(side, parts.flatMap(([from, to]) => fill(b, side, from!, to!, own)));
    all.push(...rows.get(side)!);
  }
  for (const side of ['east', 'west'] as const) {
    const [south, north] = [deep(b, rows.get('south')!, side, 'south'), deep(b, rows.get('north')!, side, 'north')];
    const whole = long(b, side);
    const [from, to] = side === 'east' ? [south, whole - north] : [north, whole - south];
    const own = filling(side);
    const room = to - from - 1.6;
    // Between two blocks of flats or towers there is only room for something small.
    const fits = own.pool.some((model) => LOTS[model]![0] <= room) ? own : FILLINGS.small!;
    all.push(...fill(b, side, from + 0.8, to - 0.8, fits));
  }
  return all;
}

/** What grows behind the houses. */
const GROWTH: Record<string, readonly string[]> = {
  homes: ['tree_maple', 'fir_medium', 'tree_birch', 'shrub_snowy', 'fir_tall', 'fir_small', 'tree_oak'],
  rows: ['tree_birch', 'shrub_snowy', 'tree_maple', 'fir_small', 'tree_birch', 'fir_medium'],
  towers: ['tree_birch', 'shrub_snowy', 'fir_small'],
};

for (const b of BLOCKS) {
  const kind = ALONG[b.kind];
  if (!kind) continue;
  const own = surround(b);
  const area = (b.x1 - b.x0) * (b.z1 - b.z0) - own.filter(isBuilding).reduce((sum, spot) => {
    const [x0, x1, z0, z1] = footprint(spot);
    return sum + (x1 - x0) * (z1 - z0);
  }, 0);
  yards.push({ x0: b.x0 + 9, x1: b.x1 - 9, z0: b.z0 + 9, z1: b.z1 - 9, count: Math.round(area / (kind === 'homes' ? 75 : 95)), kinds: GROWTH[kind] ?? GROWTH.rows! });
}

export const DISTRICT_BUILDINGS: readonly Spot[] = buildings;
export const DISTRICT_YARDS: readonly Yard[] = yards;
export const DISTRICT_PATHS: readonly Path[] = paths;
/** Where cars stand beside their houses: the snow is cleared, but nobody goes for a walk there. */
export const DRIVES: readonly Path[] = drives;
export const districtThings = (): readonly Spot[] => things;
export const districtPeople = (): readonly Spot[] => [];
