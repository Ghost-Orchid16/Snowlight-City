/**
 * The twelve blocks of the city as plain data (the map is at the top of layout.ts): which houses stand on
 * each of their four sides, and what is in the yards behind them.
 *
 * A row of houses is listed from left to right as one sees it from its street. The city is first seen from
 * the south-east, so the finest fronts face south and east; but it can be turned, so every side has some.
 */
import { chance, EDGE, onStrip, pick, STREETS_X, STREETS_Z, STRIPS, turned, type Spot } from './layout';

export type Side = 'south' | 'east' | 'north' | 'west';

export interface Block {
  readonly c: number;
  readonly r: number;
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
}

export const block = (c: number, r: number): Block => ({ c, r, x0: STREETS_X[c]! + EDGE, x1: STREETS_X[c + 1]! - EDGE, z0: STREETS_Z[r]! + EDGE, z1: STREETS_Z[r + 1]! - EDGE });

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
const family = (id: string): string => `${FAMILY.find(([test]) => test.test(id))![1]}/${id}`;

const TURN: Record<Side, number> = { south: 0, east: 90, north: 180, west: -90 };

/** How long a side of a block is. */
const long = ({ x0, x1, z0, z1 }: Block, side: Side): number => (side === 'south' || side === 'north' ? x1 - x0 : z1 - z0);

/** A place `t` metres along a side of a block, from its left end as seen from the street, and `inn` metres in from its edge. */
export function onSide(b: Block, side: Side, t: number, inn: number): [x: number, z: number] {
  if (side === 'south') return [b.x0 + t, b.z1 - inn];
  if (side === 'north') return [b.x1 - t, b.z0 + inn];
  if (side === 'east') return [b.x1 - inn, b.z1 - t];
  return [b.x0 + inn, b.z0 + t];
}

function thing(b: Block, side: Side, model: string, t: number, inn: number, own = 0, more: Partial<Spot> = {}): Spot {
  const [x, z] = onSide(b, side, t, inn);
  return { model, x, z, turn: TURN[side] + own, ...more };
}

/** Houses side by side from `t` metres on; numbers are gaps between them. "wall": the end walls that stand free get windows. */
function row(b: Block, side: Side, t: number, houses: readonly (string | number)[], ends: '' | 'l' | 'r' | 'lr' = ''): Spot[] {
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

// -- the blocks ----------------------------------------------------------------------------------

const [A, B, C, D] = [0, 1, 2, 3];

/** The lots across an outermost street, as if there were one more block. */
function rim(where: 'north' | 'west' | 'east', n: number): Block {
  const deep = 26;
  if (where === 'north') return { ...block(n, 0), r: -1, z0: STREETS_Z[0] - EDGE - deep, z1: STREETS_Z[0] - EDGE };
  if (where === 'west') return { ...block(0, n), c: -1, x0: STREETS_X[0] - EDGE - deep, x1: STREETS_X[0] - EDGE };
  return { ...block(3, n), c: 4, x0: STREETS_X[4] + EDGE, x1: STREETS_X[4] + EDGE + deep };
}

/** The Town Square: paving round the tree, with lights strung from post to post. The giant tree comes in Phase 3. */
const SQUARE = { x: -40.6, z: -2.2, ring: 10.4 };

function square(): Spot[] {
  const { x, z, ring } = SQUARE;
  const out: Spot[] = [
    { model: 'trees/fir_town', x, z, turn: 0, y: 0.05 },
  ];
  // Eight posts in a ring, and a string of lights from each to the next.
  for (let i = 0; i < 8; i += 1) {
    const [px, pz] = turned(0, ring, 45 * i + 22.5);
    out.push({ model: 'street/festoon_post', x: x + px, z: z + pz, turn: 45 * i + 22.5, y: 0 });
    const [sx, sz] = turned(0, ring * Math.cos(Math.PI / 8), 45 * i);
    out.push({ model: 'street/string_lights_span', x: x + sx, z: z + sz, turn: 45 * i, y: 0.06, stretch: (2 * ring * Math.sin(Math.PI / 8)) / 10 });
  }
  for (const [turn, far, model] of [[0, 7.4, 'street/bench'], [90, 7.4, 'street/bench'], [180, 7.4, 'street/bench'], [270, 7.4, 'street/bench'], [45, 7.6, 'street/trash_can'], [225, 7.6, 'street/trash_can']] as const) {
    const [dx, dz] = turned(0, far, turn);
    out.push({ model, x: x + dx, z: z + dz, turn: turn + 180, y: 0 });
  }
  const firs = [[-62.2, -12.2, 'fir_tall'], [-55.2, -18.9, 'fir_medium'], [-52.6, -16.6, 'fir_small'], [-12.4, -13.4, 'fir_tall'], [-19.6, -18.9, 'fir_medium'], [-23, -17.2, 'fir_garden_lights'],
    [-62.6, 12.4, 'fir_medium'], [-55.4, 18.8, 'fir_tall'], [-52.6, 16.2, 'fir_garden_lights'], [-37.4, 17.2, 'fir_medium'], [-34.6, 13.2, 'fir_garden_lights'], [-15.8, 0.2, 'fir_garden_lights'], [-12.8, -2.6, 'fir_medium']] as const;
  for (const [fx, fz, model] of firs) out.push({ model: `trees/${model}`, x: fx, z: fz, turn: 360 * chance(fx, fz) });
  out.push(
    { model: 'street/snowman', x: -49.4, z: 12.6, turn: 40 },
    { model: 'street/snowman', x: -19.4, z: -10.6, turn: -30 },
    { model: 'street/streetlight_twin', x: -56, z: -2.2, turn: 90, y: 0 },
    { model: 'street/streetlight_twin', x: -25.2, z: -2.2, turn: 90, y: 0 },
    { model: 'street/streetlight_twin', x: -40.6, z: -17.4, turn: 0, y: 0 },
    { model: 'street/streetlight_twin', x: -40.6, z: 13, turn: 0, y: 0 },
  );
  return out;
}

/** The pond in the park, frozen over. Outlines are smooth curves through these points (shore.ts). */
export const POND_OUTLINE = [[-128.6, 2.4], [-126.2, -5.2], [-119.4, -9.4], [-110.6, -9.8], [-103, -6.4], [-99.6, 0.2], [-102.4, 6.8], [-109.6, 10.2], [-118.6, 9.6], [-125.6, 7.4]] as const;

/** Trodden paths across the snow of the park and the square: from place to place, and how wide. */
export const PATHS: readonly { readonly wide: number; readonly along: readonly (readonly [number, number])[] }[] = [
  { wide: 2.4, along: [[-84.4, -14.6], [-92, -13.4], [-101, -14.8], [-112, -16.4], [-124, -14.6], [-132.6, -8.4], [-134.8, 1.6], [-131.4, 11.4], [-122, 16], [-110, 16.8], [-99, 14.2], [-92.6, 6.4], [-91.4, -3], [-92, -13.4]] },
  { wide: 2.2, along: [[-141, 1.6], [-134.8, 1.6]] },
  { wide: 2.2, along: [[-112, -22.4], [-112, -16.4]] },
  { wide: 2.2, along: [[-110, 22.4], [-110, 16.8]] },
  { wide: 2.2, along: [[-84.4, 12.6], [-92.6, 6.4]] },
  { wide: 3.4, along: [[-66, -22.4], [-58.6, -14.4], [-48.6, -7.6]] },
  { wide: 3.4, along: [[-9.2, -22.4], [-18.8, -15.4], [-32.6, -7.6]] },
  { wide: 3.4, along: [[-66, 22.4], [-57.4, 13], [-48.6, 3.6]] },
  { wide: 3, along: [[-34, 22.4], [-31.4, 13], [-33.6, 4.8]] },
  { wide: 3, along: [[-9.2, 6.2], [-20, 3], [-31, -1.4]] },
];

function park(): Spot[] {
  const trees = [
    [-137.4, -18.2, 'tree_oak'], [-124.6, -19, 'fir_tall'], [-120.6, -18.6, 'fir_medium'], [-105.2, -19, 'tree_maple'], [-97.6, -19.4, 'fir_medium'], [-88.6, -18.4, 'tree_birch'], [-86.8, -8.4, 'tree_birch'],
    [-86.6, 2.2, 'fir_medium'], [-88.4, 17.6, 'tree_oak'], [-103.2, 19.4, 'fir_small'], [-116.8, 19.6, 'tree_maple'], [-127, 19, 'fir_medium'], [-137, 17.6, 'fir_tall'], [-138.4, 11.8, 'fir_medium'], [-138.2, -6.4, 'tree_birch'],
    [-96, -9.4, 'shrub_snowy'], [-97.2, 9, 'shrub_snowy'], [-131.4, -12.2, 'fir_garden_lights'], [-128.2, 11, 'tree_birch'], [-95.6, 1.8, 'fir_garden_lights'],
  ] as const;
  const out: Spot[] = trees.map(([x, z, model]) => ({ model: `trees/${model}`, x, z, turn: 360 * chance(x, z) }));
  const lamps = [[-93.6, -11.2], [-106.4, -13.8], [-119, -13.6], [-131.6, -3.8], [-129.4, 14], [-116, 14.6], [-104, 14], [-90.4, 1.4]] as const;
  for (const [x, z] of lamps) out.push({ model: 'street/streetlight_classic', x, z, turn: 360 * chance(x, z) });
  const benches = [[-111.6, -13.4, 0], [-99.8, -12.2, 30], [-131.6, 6, 100], [-113.4, 14.2, 180], [-94.8, 5.6, -60]] as const;
  for (const [x, z, turn] of benches) out.push({ model: 'street/bench', x, z, turn });
  out.push(
    { model: 'street/snowman', x: -90.4, z: 12.2, turn: 60 },
    { model: 'street/snowman', x: -135.6, z: -12.6, turn: 110 },
    { model: 'street/trash_can', x: -97.8, z: -12.6, turn: 0 },
    { model: 'water/reeds_wide', x: -127.6, z: -1.8, turn: 20, y: -0.9 },
    { model: 'water/reeds_tuft', x: -126, z: 6.2, turn: 100, y: -0.9 },
    { model: 'water/rock_pair', x: -100.6, z: -3.2, turn: 40, y: -0.9 },
    { model: 'water/rock_single', x: -122.6, z: -7.2, turn: 200, y: -0.9 },
  );
  // Iron railings round the park, with a gate at every path.
  const gates: Partial<Record<Side, readonly number[]>> = { south: [30.8], north: [28], east: [9.4, 36.6], west: [23.6] };
  const b = block(A, 1);
  for (const side of ['south', 'east', 'north', 'west'] as const) {
    const all = long(b, side);
    let from = 0.3;
    for (const gate of [...(gates[side] ?? []), all + 2.36]) {
      const to = gate - 2.66;
      const count = Math.round((to - from) / 4);
      for (let i = 0; i < count; i += 1) out.push(thing(b, side, 'street/fence_iron', from + ((i + 0.5) * (to - from)) / count, 0.3, 0, { y: 0, stretch: (to - from) / count / 4 }));
      if (gate < all) out.push(thing(b, side, 'street/gate_iron', gate, 0.3, 0, { y: 0 }));
      from = gate + 2.63;
    }
  }
  return out;
}

/** The empty lot at the corner where the game starts: a car that has not moved for a week, and firs for sale under a string of bulbs. */
function lot(): Spot[] {
  return [
    { model: 'vehicles/car_snowed_in', x: 15.6, z: 47.4, turn: 24, y: 0.04 },
    { model: 'trees/fir_tall', x: 12.8, z: 54, turn: 70 },
    { model: 'street/bench', x: 21.6, z: 42.6, turn: 180, y: 0 },
    { model: 'trees/shrub_snowy', x: 18.6, z: 54.6, turn: 10 },
    ...[[24.4, 46.6, 'fir_small'], [26.8, 48.2, 'fir_small'], [29.4, 46.4, 'fir_medium'], [24.6, 50.6, 'fir_garden_lights'], [27.6, 51.8, 'fir_small'], [30.4, 50.2, 'fir_small'], [25.2, 54.4, 'fir_medium'], [30.2, 54, 'fir_small']].map(
      ([x, z, model]) => ({ model: `trees/${model}`, x: x as number, z: z as number, turn: 360 * chance(x as number, z as number) }),
    ),
    { model: 'street/festoon_post', x: 22.6, z: 44.6, turn: 0 },
    { model: 'street/festoon_post', x: 32.6, z: 44.6, turn: 90 },
    { model: 'street/string_lights_span', x: 27.6, z: 44.6, turn: 0, y: 0.1 },
    { model: 'street/festoon_post', x: 22.6, z: 54.6, turn: 180 },
    { model: 'street/string_lights_span', x: 22.6, z: 49.6, turn: 90, y: 0.1 },
    { model: 'vehicles/car_pickup_red', x: 28.2, z: 58.6, turn: 78, y: 0.02 },
  ];
}

/** The houses and other buildings of the city. */
export const BUILDINGS: readonly Spot[] = [
  // Wooden houses with gardens, in the north-west.
  ...row(block(A, 0), 'south', 1.2, ['house_farmhouse_butter', 2.1, 'house_cape_sky', 2.1, 'house_colonial_white', 2.1, 'house_cottage_mint']),
  ...row(block(A, 0), 'north', 1.6, ['house_cross_navy', 2.2, 'house_folk_barn', 2.2, 'house_cape_sky', 2.2, 'house_bungalow_sage']),
  ...row(block(A, 0), 'east', 16.4, ['house_folk_barn']),
  ...row(block(A, 0), 'west', 16.2, ['house_colonial_white']),
  // Hotels, flats and the library look over the square.
  ...row(block(B, 0), 'south', 0.6, ['library_public', 0.9, 'hotel_evergreen', 0.6, 'apartment_winslow']),
  ...row(block(B, 0), 'north', 0.8, ['apartment_park_view', 0.6, 'apartment_alden', 1.2, 'shop_pharmacy', 'shop_barber']),
  // Downtown.
  ...row(block(C, 0), 'south', 0.8, ['deco_tower_cream', 1, 'office_podium', 1, 'deco_tower_buff']),
  ...row(block(C, 0), 'north', 1, ['office_ribbon', 1.4, 'office_glass_blue', 1.4, 'shop_deli']),
  ...row(block(D, 0), 'south', 0.4, ['deco_tower_red', 0.7, 'bank_savings', 0.7, 'hotel_northstar']),
  ...row(block(D, 0), 'north', 0.4, ['apartment_maple_court', 0.7, 'apartment_winslow', 0.7, 'apartment_alden']),
  // Three rowhouses in a corner of the Town Square, by the crossing where the game starts.
  ...row(block(B, 1), 'south', 36.5, ['row_brick_fire_escape', 'row_brownstone_arched', 'row_limestone_bay'], 'lr'),
  // Bakery Street: the Maple Street Bakery on the corner where the game starts, and its neighbours.
  ...row(block(C, 1), 'south', 0.3, ['shop_bakery', 'shop_florist', 0.3, 'cafe_snowdrop', 0.3, 'shop_books', 'shop_toys', 'shop_barber', 'shop_deli']),
  ...row(block(C, 1), 'north', 0.1, ['shop_hardware', 'restaurant_trattoria', 0.2, 'shop_pharmacy', 'cafe_cocoa', 0.2, 'shop_pizzeria', 'row_federal_dormers', 'row_brick_fire_escape']),
  ...row(block(C, 1), 'east', 15.5, ['cinema_starlight']),
  ...row(block(C, 1), 'west', 14.7, ['diner_holly']),
  // Painted townhouses.
  ...row(block(D, 1), 'south', 0.4, ['painted_teal', 'painted_coral_gable', 'painted_butter', 'painted_sky', 'row_limestone_bay', 'row_painted_butter', 'painted_sage_gable', 'row_federal_dormers', 'row_brick_keystone'], 'lr'),
  ...row(block(D, 1), 'north', 0.4, ['row_brick_fire_escape', 'painted_butter', 'painted_sage_gable', 'painted_teal', 'row_brownstone_arched', 'painted_coral_gable', 'painted_sky', 'row_limestone_bay', 'row_painted_butter'], 'lr'),
  ...row(block(D, 1), 'east', 15.7, ['row_brownstone_arched', 'row_painted_butter'], 'lr'),
  ...row(block(D, 1), 'west', 16, ['painted_butter', 'row_brick_keystone'], 'lr'),
  // Cabins and small houses by the river.
  ...row(block(A, 2), 'south', 1.4, ['house_bungalow_sage', 2.4, 'house_cross_navy', 2.4, 'house_cottage_mint', 2.4, 'house_cape_sky']),
  ...row(block(A, 2), 'north', 1.4, ['house_cottage_mint', 2.6, 'house_farmhouse_butter', 2.6, 'house_folk_barn', 2.6, 'house_colonial_white']),
  ...row(block(A, 2), 'east', 16.4, ['house_bungalow_sage']),
  // Houses with gardens. The one on the corner where the game starts looks east.
  ...row(block(B, 2), 'south', 1, ['house_colonial_white', 2, 'house_folk_barn', 2, 'house_cape_sky', 2, 'house_cross_navy']),
  ...row(block(B, 2), 'east', 14.6, ['house_cottage_mint', 5.6, 'house_farmhouse_butter']),
  ...row(block(B, 2), 'north', 14.7, ['house_bungalow_sage', 2.2, 'house_cross_navy', 2.2, 'house_cape_sky']),
  // Brownstones, with an empty lot on the corner where the game starts.
  ...row(block(C, 2), 'south', 0.1, ['row_painted_butter', 'row_brownstone_arched', 'painted_teal', 'row_brick_keystone', 'row_limestone_bay', 'painted_sky', 'row_brick_fire_escape', 'row_federal_dormers', 'painted_butter'], 'lr'),
  ...row(block(C, 2), 'east', 15.4, ['row_painted_butter', 'row_brownstone_arched'], 'lr'),
  ...row(block(C, 2), 'north', 0.4, ['row_brick_fire_escape', 'row_brick_keystone', 'row_limestone_bay', 'row_federal_dormers'], 'lr'),
  ...row(block(C, 2), 'west', 17.2, ['row_limestone_bay', 'row_brick_keystone'], 'lr'),
  // The church, the firehouse and a bank.
  ...row(block(D, 2), 'south', 3.4, ['church_stone', 13.2, 'house_colonial_white', 2.2, 'house_cottage_mint']),
  ...row(block(D, 2), 'north', 0.3, ['bank_city_trust', 0.6, 'firehouse_engine7', 0.7, 'shop_toys', 'shop_barber', 'shop_pizzeria']),
  // The far side of the outermost streets, where the town ends.
  ...row(rim('north', A), 'south', 3, ['house_cottage_mint', 5.4, 'house_colonial_white', 6, 'house_folk_barn']),
  ...row(rim('north', B), 'south', 2.4, ['house_farmhouse_butter', 5, 'house_bungalow_sage', 5.4, 'house_cape_sky']),
  ...row(rim('north', C), 'south', 1.4, ['apartment_alden', 3.6, 'house_cross_navy', 4.4, 'house_cottage_mint']),
  ...row(rim('north', D), 'south', 4, ['house_cape_sky', 5, 'house_folk_barn', 5.4, 'house_farmhouse_butter']),
  ...row(rim('west', 0), 'east', 4, ['house_bungalow_sage', 6, 'house_farmhouse_butter']),
  ...row(rim('west', 1), 'east', 5, ['house_cape_sky', 7, 'house_cross_navy']),
  ...row(rim('west', 2), 'east', 4, ['house_folk_barn', 7, 'house_colonial_white']),
  ...row(rim('east', 0), 'west', 2, ['apartment_maple_court', 3.4, 'house_cottage_mint']),
  ...row(rim('east', 1), 'west', 6, ['painted_sky', 'painted_sage_gable', 'row_brick_fire_escape', 'painted_butter', 'painted_teal'], 'lr'),
  ...row(rim('east', 2), 'west', 5, ['house_colonial_white', 6, 'house_bungalow_sage']),
];

/** Where a yard may have a tree: its rectangle, and how many. */
const YARDS: readonly (readonly [x0: number, x1: number, z0: number, z1: number, count: number, kinds: readonly string[]])[] = [
  [-126, -100, -72.6, -55.6, 7, ['tree_maple', 'fir_medium', 'tree_birch', 'shrub_snowy', 'fir_small']],
  [48, 62, 61, 70, 2, ['tree_birch', 'shrub_snowy']],
  [28, 50, -7, 7, 4, ['tree_maple', 'fir_medium', 'tree_birch']],
  [102, 124, -7, 7, 5, ['tree_maple', 'fir_medium', 'shrub_snowy', 'tree_birch']],
  [-138, -100, 56, 71, 8, ['fir_tall', 'fir_medium', 'tree_oak', 'fir_small', 'tree_birch', 'shrub_snowy']],
  [-63, -25, 57, 71, 7, ['tree_maple', 'fir_medium', 'tree_birch', 'shrub_snowy', 'fir_small']],
  [28, 46, 59, 70, 3, ['tree_birch', 'shrub_snowy', 'fir_small']],
  [103.4, 112.4, 57, 84, 5, ['fir_tall', 'fir_medium', 'tree_oak', 'tree_birch']],
  [118, 139, 61, 70, 4, ['tree_maple', 'fir_small', 'shrub_snowy']],
];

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

const FOOTPRINTS = BUILDINGS.filter(({ model }) => !model.startsWith('street/')).map((spot) => footprint(spot));

/** Trees and shrubs in the back yards, wherever there is room for them. */
function yardTrees(): Spot[] {
  const out: Spot[] = [];
  YARDS.forEach(([x0, x1, z0, z1, count, kinds], n) => {
    const here: Spot[] = [];
    for (let tries = 0; here.length < count && tries < 60 * count; tries += 1) {
      const kind = kinds[here.length % kinds.length]!;
      const x = x0 + (x1 - x0) * chance(n, tries, 1);
      const z = z0 + (z1 - z0) * chance(n, tries, 2);
      const room = CROWN[kind]!;
      if (FOOTPRINTS.some((rect) => outside(rect, x, z) < 0.85 * room)) continue;
      if (here.some((other) => Math.hypot(other.x - x, other.z - z) < room + CROWN[other.model.split('/')[1]!]!)) continue;
      here.push({ model: `trees/${kind}`, x, z, turn: 360 * chance(n, tries, 3) });
    }
    out.push(...here);
  });
  return out;
}

/** Things that belong to one yard or another: vans behind the shops, snowmen, bins, benches. */
const YARD_THINGS: readonly Spot[] = [
  { model: 'vehicles/car_van_red', x: 33.4, z: 3.6, turn: 12, y: 0.02 },
  { model: 'street/snowman', x: -11.15, z: 44.7, turn: 70 }, // in front of the house on the corner
  { model: 'street/snowman', x: -112.4, z: -64.4, turn: 20 },
  { model: 'street/snowman', x: 118.6, z: 2.2, turn: 60 },
  { model: 'street/snowman', x: -117.6, z: 61.6, turn: 30 },
  { model: 'street/streetlight_classic', x: 107.4, z: 66.4, turn: 0 },
  { model: 'street/streetlight_classic', x: 104.2, z: 78.6, turn: 0 },
  { model: 'street/bench', x: 102.4, z: 71.4, turn: 90 },
];

/** Everything inside the blocks. */
export function blockSpots(): Spot[] {
  return [...BUILDINGS, ...square(), ...park(), ...lot(), ...yardTrees(), ...YARD_THINGS];
}

/** People who stand about: at the shop windows, round the tree, on the ice. The others walk (walkers.ts). */
export function standingPeople(): Spot[] {
  const by = (x: number, z: number, turn: number, who: string, more: Partial<Spot> = {}): Spot => ({ model: `people/${who}`, x, z, turn, ...more });
  const strip = STRIPS.find(({ block: b, turn }) => b?.[0] === C && b[1] === 1 && turn === 0)!;
  const shop = (t: number, inn: number, own: number, who: string): Spot => onStrip(strip, `people/${who}`, t, inn, own, { y: 0 });
  return [
    shop(3.4, 3.0, 175, 'person_blue_cocoa'), shop(4.5, 2.95, 200, 'kid_yellow'), shop(12.8, 3.1, 150, 'person_burgundy_cocoa'), shop(27.4, 3.1, 185, 'person_camel_bag'), shop(35.8, 3.05, 170, 'kid_coral'), shop(36.6, 3.0, 200, 'person_green_earmuffs'),
    by(-41.8, 3.4, 190, 'person_red_coat', { y: 0 }), by(-40.6, 3.7, 170, 'kid_teal', { y: 0 }), by(-35.2, -1.4, -80, 'person_mustard', { y: 0 }), by(-35.4, -3, -110, 'person_blue_cocoa', { y: 0 }), by(-46.4, -4.2, 70, 'person_grey', { y: 0 }), by(-40.4, -7.6, 10, 'kid_coral', { y: 0 }),
    by(-48.2, 13.5, 220, 'kid_yellow'), by(-50.6, 13.8, 130, 'person_green_earmuffs'), by(-91.8, 11, 50, 'kid_teal'),
    by(20.8, 43.6, 200, 'person_grey', { y: 0 }), by(26.4, 45.2, 20, 'person_mustard'),
  ];
}

export const plaza = SQUARE;
export { pick };
