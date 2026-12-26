/**
 * Lots: how much ground every building takes, and how to put buildings side by side along a street. The
 * blocks made by hand (heart.ts) and all the others (districts.ts) are built from this.
 *
 * A row of houses is listed from left to right as one sees it from its street.
 */
import { turned, type Block, type Spot } from './layout';

export type Side = 'south' | 'east' | 'north' | 'west';
export const SIDES: readonly Side[] = ['south', 'east', 'north', 'west'];
/** The ground of a block, or any part of it. */
export type Ground = Pick<Block, 'x0' | 'x1' | 'z0' | 'z1'>;

/** Width along the street, and metres from the middle of the model to the front of its lot and to its back wall. */
export const LOTS: Record<string, readonly [width: number, front: number, back: number]> = {
  row_brick_keystone: [6.2, 8.45, 5.55],
  row_brownstone_arched: [6.4, 8.45, 5.55],
  row_painted_butter: [6, 8.45, 5.55],
  row_limestone_bay: [6.4, 8.45, 5.55],
  row_brick_fire_escape: [6.6, 8.45, 6.05],
  row_federal_dormers: [6.2, 7.95, 5.45],
  painted_teal: [6, 7.55, 6.05],
  painted_coral_gable: [6, 7.55, 6.35],
  painted_butter: [6, 7.55, 6.05],
  painted_sage_gable: [6, 7.55, 6.35],
  painted_sky: [6, 7.55, 6.05],
  house_colonial_white: [12.95, 8.75, 4.45],
  house_cape_sky: [11.95, 8.75, 4.45],
  house_farmhouse_butter: [13.15, 8.95, 4.65],
  house_bungalow_sage: [11.55, 9.75, 5.35],
  house_folk_barn: [10.55, 9.75, 5.35],
  house_cross_navy: [13.15, 8.75, 4.45],
  house_cottage_mint: [9.75, 8.45, 4.05],
  shop_bakery: [8.4, 6.05, 6.05],
  shop_toys: [8, 6.05, 6.05],
  shop_books: [8.6, 6.05, 6.05],
  shop_pharmacy: [8.2, 6.05, 6.05],
  shop_florist: [7.4, 5.55, 5.55],
  shop_deli: [8, 6.05, 6.05],
  shop_barber: [7.2, 5.55, 5.55],
  shop_hardware: [9, 6.05, 6.05],
  shop_pizzeria: [7.6, 5.55, 5.55],
  cafe_snowdrop: [7.4, 8.25, 4.8],
  cafe_cocoa: [7.8, 8.25, 4.8],
  cafe_warm_cup: [7, 8.25, 4.8],
  restaurant_trattoria: [10, 6.05, 6.05],
  diner_holly: [14.7, 5.1, 3.5],
  bank_savings: [16.1, 11.5, 8.6],
  bank_city_trust: [18.1, 11, 8.1],
  firehouse_engine7: [12.6, 8.85, 8.25],
  church_stone: [13.4, 14.5, 11.3],
  library_public: [19.6, 9.75, 8.3],
  cinema_starlight: [12.9, 13.6, 10.1],
  deco_tower_buff: [16.4, 8.4, 8.2],
  deco_tower_cream: [14.4, 7.4, 7.2],
  deco_tower_red: [18.4, 8.4, 8.2],
  office_glass_blue: [20.3, 9.9, 9.15],
  office_podium: [22.2, 11.7, 10.1],
  office_ribbon: [22.3, 8.9, 8.15],
  apartment_alden: [17.6, 9.5, 7.8],
  apartment_maple_court: [19.6, 9.5, 7.8],
  apartment_winslow: [16.6, 9, 7.3],
  apartment_park_view: [18.6, 9.5, 7.8],
  hotel_northstar: [19.6, 11.75, 8.8],
  hotel_evergreen: [17.6, 11.25, 8.3],
};

const FAMILY: readonly (readonly [RegExp, string])[] = [
  [/^(row|painted)_/, 'rowhouses'],
  [/^house_/, 'houses'],
  [/^(shop|cafe|restaurant|diner)_/, 'shops'],
  [/^(bank|firehouse|church|library|cinema)_/, 'civic'],
  [/^(deco|office)_/, 'towers'],
  [/^(apartment|hotel)_/, 'apartments'],
];
export const family = (id: string): string => `${FAMILY.find(([test]) => test.test(id))![1]}/${id}`;

const TURN: Record<Side, number> = { south: 0, east: 90, north: 180, west: -90 };

/** How long a side of a block is. */
export const long = ({ x0, x1, z0, z1 }: Ground, side: Side): number => (side === 'south' || side === 'north' ? x1 - x0 : z1 - z0);

/** A place `t` metres along a side of a block, from its left end as seen from the street, and `inn` metres in from its edge. */
function onSide(b: Ground, side: Side, t: number, inn: number): [x: number, z: number] {
  if (side === 'south') return [b.x0 + t, b.z1 - inn];
  if (side === 'north') return [b.x1 - t, b.z0 + inn];
  if (side === 'east') return [b.x1 - inn, b.z1 - t];
  return [b.x0 + inn, b.z0 + t];
}

/** A thing on a side of a block, facing its street unless it has a turn of its own. */
export function thing(b: Ground, side: Side, model: string, t: number, inn: number, own = 0, more: Partial<Spot> = {}): Spot {
  const [x, z] = onSide(b, side, t, inn);
  return { model, x, z, turn: TURN[side] + own, ...more };
}

/** Houses side by side from `t` metres on; numbers are gaps between them. "wall": the end walls that stand free get windows. */
export function row(b: Ground, side: Side, t: number, houses: readonly (string | number)[], ends: '' | 'l' | 'r' | 'lr' = ''): Spot[] {
  const out: Spot[] = [];
  let at = t;
  for (const house of houses) {
    if (typeof house === 'number') {
      at += house;
      continue;
    }
    const [wide, front] = LOTS[house]!;
    out.push(thing(b, side, family(house), at + 0.5 * wide, front, 0, { y: 0 }));
    at += wide;
  }
  const names = houses.filter((house): house is string => typeof house === 'string');
  for (const [end, name, house] of [['l', names[0]!, out[0]!], ['r', names[names.length - 1]!, out[out.length - 1]!]] as const) {
    if (!ends.includes(end)) continue;
    const windows = name.startsWith('row_') ? 'wall_windows_tall' : name === 'painted_butter' ? 'wall_windows_high' : 'wall_windows_low';
    const s = end === 'l' ? -1 : 1;
    const [dx, dz] = turned(s * (0.5 * LOTS[name]![0] + 0.004), 0.4, house.turn);
    out.push({ model: `street/${windows}`, x: house.x + dx, z: house.z + dz, turn: house.turn + s * 90, y: 0 });
  }
  return out;
}

/** A yard: its ground, how many trees and shrubs may stand there, and which. */
export interface Yard extends Ground {
  readonly count: number;
  readonly kinds: readonly string[];
}

/** A trodden path across the snow: from place to place, and how wide. */
export interface Path {
  readonly wide: number;
  readonly along: readonly (readonly [x: number, z: number])[];
}

/** How much room a tree needs round its trunk, for its branches. */
export const CROWN: Record<string, number> = { tree_oak: 4.4, tree_maple: 3.2, tree_plane: 3.4, tree_birch: 1.9, tree_street: 2, tree_street_lights: 2.2, tree_sapling: 0.9, shrub_snowy: 1, fir_small: 0.95, fir_garden_lights: 0.9, fir_medium: 1.6, fir_tall: 2.2, fir_town: 3.2 };

/** The rectangle on the ground that a building covers, front garden and steps included; or only so far to the front. */
export function footprint({ model, x, z, turn }: Spot, most = Infinity): [x0: number, x1: number, z0: number, z1: number] {
  const lotOf = LOTS[model.split('/')[1]!];
  if (!lotOf) throw new Error(`No lot for ${model}`);
  const [wide, front, back] = lotOf;
  const [ax, az] = turned(-0.5 * wide, Math.min(front, most), turn);
  const [bx, bz] = turned(0.5 * wide, -back, turn);
  return [x + Math.min(ax, bx), x + Math.max(ax, bx), z + Math.min(az, bz), z + Math.max(az, bz)];
}

/** Metres from a place to a rectangle (0 inside it). */
export const outside = ([x0, x1, z0, z1]: readonly [number, number, number, number], x: number, z: number): number => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));

