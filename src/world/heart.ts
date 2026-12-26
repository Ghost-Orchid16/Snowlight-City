/**
 * The heart of the city, made by hand: the ten blocks round the crossing where the game starts, with the Town
 * Square, Bakery Street, the first towers, the brownstones and the church. The plan is at the top of layout.ts
 * (the blocks in capitals), the park has a file of its own (park.ts), all other blocks come from districts.ts.
 *
 * The city is first seen from the south-east, so the finest fronts face south and east; but it can be turned,
 * so every side has some.
 */
import { BLOCKS, chance, onStrip, STRIPS, turned, type Block, type Spot } from './layout';
import { row, steps, type Path, type Yard } from './lots';

const by = (kind: string): Block => BLOCKS.find((one) => one.kind === kind)!;
const [HOTELS, TOWERS, BANK, BAKERY, PAINTED, CABINS, GARDENS, BROWNSTONES, CHURCH, SQUARE_BLOCK] = ['HO', 'DO', 'TR', 'BA', 'PA', 'CA', 'GA', 'BR', 'CH', 'SQ'].map(by) as [Block, Block, Block, Block, Block, Block, Block, Block, Block, Block];

/** The Town Square: paving round the tree, with lights strung from post to post. The giant tree comes in Phase 3. */
export const plaza = { x: -40.6, z: -2.2, ring: 10.4 };

/** Eight posts in a ring, and a string of lights from each to the next. */
export function festoon(x: number, z: number, ring: number): Spot[] {
  const out: Spot[] = [];
  for (let i = 0; i < 8; i += 1) {
    const [px, pz] = turned(0, ring, 45 * i + 22.5);
    out.push({ model: 'street/festoon_post', x: x + px, z: z + pz, turn: 45 * i + 22.5, y: 0 });
    const [sx, sz] = turned(0, ring * Math.cos(Math.PI / 8), 45 * i);
    out.push({ model: 'street/string_lights_span', x: x + sx, z: z + sz, turn: 45 * i, y: 0.06, stretch: (2 * ring * Math.sin(Math.PI / 8)) / 10 });
  }
  return out;
}

/** Strings of bulbs from post to post along both sides of a path. */
function strings(path: Path): Spot[] {
  const at = steps(path, 2.4, 8.6);
  return [-2.6, 2.6].flatMap((off) => {
    const posts = at.map(([x, z, ux, uz]) => ({ x: x - off * uz, z: z + off * ux }));
    return posts.flatMap((post, n): Spot[] => {
      const next = posts[n + 1];
      const own = { model: 'street/festoon_post', ...post, turn: 0 };
      if (!next) return [own];
      const [ex, ez] = [next.x - post.x, next.z - post.z];
      return [own, { model: 'street/string_lights_span', x: post.x + 0.5 * ex, z: post.z + 0.5 * ez, turn: (Math.atan2(-ez, ex) * 180) / Math.PI, y: 0.1, stretch: Math.hypot(ex, ez) / 10 }];
    });
  });
}

/** Stalls round the tree, that look at it: degrees (0 is south of it, 90 east), and what they sell. */
const STALLS = [[158, 'cocoa'], [202, 'chestnuts'], [257, 'cocoa'], [285, 'chestnuts']] as const;
/** A place that so many metres from the tree lies in a direction. */
const round = (far: number, angle: number): Pick<Spot, 'x' | 'z'> => {
  const [dx, dz] = turned(0, far, angle);
  return { x: plaza.x + dx, z: plaza.z + dz };
};

function square(): Spot[] {
  const { x, z, ring } = plaza;
  const out: Spot[] = [{ model: 'trees/fir_town', x, z, turn: 0, y: 0.05 }, ...festoon(x, z, ring)];
  for (const [angle, what] of STALLS) out.push({ model: `park/kiosk_${what}`, ...round(15.8, angle), turn: angle + 180 });
  // Lights lead to the tree from the corners.
  out.push(...SQUARE_PATHS.slice(0, 3).flatMap(strings));
  for (const [turn, far, model] of [[0, 7.4, 'street/bench'], [90, 7.4, 'street/bench'], [180, 7.4, 'street/bench'], [270, 7.4, 'street/bench'], [45, 7.6, 'street/trash_can'], [225, 7.6, 'street/trash_can']] as const) {
    const [dx, dz] = turned(0, far, turn);
    out.push({ model, x: x + dx, z: z + dz, turn: turn + 180, y: 0 });
  }
  const firs = [[-62.2, -12.2, 'fir_tall'], [-55.2, -18.9, 'fir_medium'], [-52.6, -16.6, 'fir_small'], [-12.4, -13.4, 'fir_tall'], [-23.6, -19.4, 'fir_medium'], [-31, -19, 'fir_garden_lights'],
    [-62.6, 12.4, 'fir_medium'], [-55.4, 18.8, 'fir_tall'], [-52.6, 16.2, 'fir_garden_lights'], [-37.4, 17.2, 'fir_medium'], [-34.6, 13.2, 'fir_garden_lights'], [-15.8, 0.2, 'fir_garden_lights'], [-12.8, -2.6, 'fir_medium']] as const;
  for (const [fx, fz, model] of firs) out.push({ model: `trees/${model}`, x: fx, z: fz, turn: 360 * chance(fx, fz) });
  out.push(
    { model: 'street/snowman', x: -49.4, z: 12.6, turn: 40 },
    { model: 'street/snowman', x: -45, z: 11.6, turn: -20 },
    { model: 'street/snowman', x: -19.4, z: -10.6, turn: -30 },
    ...([[-20.4, -4.6, 60], [-22, -6, 110]] as const).map(([dx, dz, turn], n) => ({ model: `yard/deer_${n ? 'grazing' : 'standing'}`, x: dx, z: dz, turn })),
    ...([[-47.6, 16.6, 15], [-42.4, 17, -10], [-28.6, -16.2, 70]] as const).map(([tx, tz, turn]) => ({ model: 'park/picnic_table', x: tx, z: tz, turn })),
    { model: 'park/street_clock', x: -28.4, z: -6, turn: 45 },
    { model: 'street/streetlight_twin', x: -59.6, z: -1.6, turn: 90, y: 0 },
    { model: 'street/streetlight_twin', x: -25.2, z: -2.2, turn: 90, y: 0 },
    { model: 'street/streetlight_twin', x: -40.6, z: -17.4, turn: 0, y: 0 },
    { model: 'street/streetlight_twin', x: -40.6, z: 13, turn: 0, y: 0 },
  );
  return out;
}

/** Trodden paths across the snow of the square: from place to place, and how wide. */
export const SQUARE_PATHS: readonly Path[] = [
  { wide: 3.4, along: [[-66, -22.4], [-58.6, -14.4], [-48.6, -7.6]] },
  { wide: 3.4, along: [[-9.2, -22.4], [-18.8, -15.4], [-32.6, -7.6]] },
  { wide: 3.4, along: [[-66, 22.4], [-57.4, 13], [-48.6, 3.6]] },
  { wide: 3, along: [[-34, 22.4], [-31.4, 13], [-33.6, 4.8]] },
  { wide: 3, along: [[-9.2, 6.2], [-20, 3], [-31, -1.4]] },
];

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

/** The houses and other buildings. */
export const HEART: readonly Spot[] = [
  // Hotels, flats and the library look over the square.
  ...row(HOTELS, 'south', 0.6, ['library_public', 0.9, 'hotel_evergreen', 0.6, 'apartment_winslow']),
  ...row(HOTELS, 'north', 0.8, ['apartment_park_view', 0.6, 'apartment_alden', 1.2, 'shop_pharmacy', 'shop_barber']),
  // Downtown.
  ...row(TOWERS, 'south', 0.8, ['deco_tower_cream', 1, 'office_podium', 1, 'deco_tower_buff']),
  ...row(TOWERS, 'north', 1, ['office_ribbon', 1.4, 'office_glass_blue', 1.4, 'shop_deli']),
  ...row(BANK, 'south', 0.4, ['deco_tower_red', 0.7, 'bank_savings', 0.7, 'hotel_northstar']),
  ...row(BANK, 'north', 0.4, ['apartment_maple_court', 0.7, 'apartment_winslow', 0.7, 'apartment_alden']),
  // Three rowhouses in a corner of the Town Square, by the crossing where the game starts.
  ...row(SQUARE_BLOCK, 'south', 36.5, ['row_brick_fire_escape', 'row_brownstone_arched', 'row_limestone_bay'], 'lr'),
  // Bakery Street: the Maple Street Bakery on the corner where the game starts, and its neighbours.
  ...row(BAKERY, 'south', 0.3, ['shop_bakery', 'shop_florist', 0.3, 'cafe_snowdrop', 0.3, 'shop_books', 'shop_toys', 'shop_barber', 'shop_deli']),
  ...row(BAKERY, 'north', 0.1, ['shop_hardware', 'restaurant_trattoria', 0.2, 'shop_pharmacy', 'cafe_cocoa', 0.2, 'shop_pizzeria', 'row_federal_dormers', 'row_brick_fire_escape']),
  ...row(BAKERY, 'east', 15.5, ['cinema_starlight']),
  ...row(BAKERY, 'west', 14.7, ['diner_holly']),
  // Painted townhouses.
  ...row(PAINTED, 'south', 0.4, ['painted_teal', 'painted_coral_gable', 'painted_butter', 'painted_sky', 'row_limestone_bay', 'row_painted_butter', 'painted_sage_gable', 'row_federal_dormers', 'row_brick_keystone'], 'lr'),
  ...row(PAINTED, 'north', 0.4, ['row_brick_fire_escape', 'painted_butter', 'painted_sage_gable', 'painted_teal', 'row_brownstone_arched', 'painted_coral_gable', 'painted_sky', 'row_limestone_bay', 'row_painted_butter'], 'lr'),
  ...row(PAINTED, 'east', 15.7, ['row_brownstone_arched', 'row_painted_butter'], 'lr'),
  ...row(PAINTED, 'west', 16, ['painted_butter', 'row_brick_keystone'], 'lr'),
  // Cabins and small houses by the river.
  ...row(CABINS, 'south', 1.4, ['house_bungalow_sage', 2.4, 'house_cross_navy', 2.4, 'house_cottage_mint', 2.4, 'house_cape_sky']),
  ...row(CABINS, 'north', 1.4, ['house_cottage_mint', 2.6, 'house_farmhouse_butter', 2.6, 'house_folk_barn', 2.6, 'house_colonial_white']),
  ...row(CABINS, 'east', 16.4, ['house_bungalow_sage']),
  // Houses with gardens. The one on the corner where the game starts looks east.
  ...row(GARDENS, 'south', 1, ['house_colonial_white', 2, 'house_folk_barn', 2, 'house_cape_sky', 2, 'house_cross_navy']),
  ...row(GARDENS, 'east', 14.6, ['house_cottage_mint', 5.6, 'house_farmhouse_butter']),
  ...row(GARDENS, 'north', 14.7, ['house_bungalow_sage', 2.2, 'house_cross_navy', 2.2, 'house_cape_sky']),
  // Brownstones, with an empty lot on the corner where the game starts.
  ...row(BROWNSTONES, 'south', 0.1, ['row_painted_butter', 'row_brownstone_arched', 'painted_teal', 'row_brick_keystone', 'row_limestone_bay', 'painted_sky', 'row_brick_fire_escape', 'row_federal_dormers', 'painted_butter'], 'lr'),
  ...row(BROWNSTONES, 'east', 15.4, ['row_painted_butter', 'row_brownstone_arched'], 'lr'),
  ...row(BROWNSTONES, 'north', 0.4, ['row_brick_fire_escape', 'row_brick_keystone', 'row_limestone_bay', 'row_federal_dormers'], 'lr'),
  ...row(BROWNSTONES, 'west', 17.2, ['row_limestone_bay', 'row_brick_keystone'], 'lr'),
  // The church, the firehouse and a bank.
  ...row(CHURCH, 'south', 3.4, ['church_stone', 13.2, 'house_colonial_white', 2.2, 'house_cottage_mint']),
  ...row(CHURCH, 'north', 0.3, ['bank_city_trust', 0.6, 'firehouse_engine7', 0.7, 'shop_toys', 'shop_barber', 'shop_pizzeria']),
];

/** The back yards. */
export const HEART_YARDS: readonly Yard[] = [
  { x0: 48, x1: 62, z0: 61, z1: 70, count: 2, kinds: ['tree_birch', 'shrub_snowy'] },
  { x0: 102, x1: 124, z0: -7, z1: 7, count: 5, kinds: ['tree_maple', 'fir_medium', 'shrub_snowy', 'tree_birch'] },
  { x0: -138, x1: -100, z0: 56, z1: 71, count: 8, kinds: ['fir_tall', 'fir_medium', 'tree_oak', 'fir_small', 'tree_birch', 'shrub_snowy'] },
  { x0: -63, x1: -25, z0: 57, z1: 71, count: 7, kinds: ['tree_maple', 'fir_medium', 'tree_birch', 'shrub_snowy', 'fir_small'] },
  { x0: 28, x1: 46, z0: 59, z1: 70, count: 3, kinds: ['tree_birch', 'shrub_snowy', 'fir_small'] },
  { x0: 103.4, x1: 112.4, z0: 57, z1: 84, count: 5, kinds: ['fir_tall', 'fir_medium', 'tree_oak', 'tree_birch'] },
  { x0: 118, x1: 139, z0: 61, z1: 70, count: 4, kinds: ['tree_maple', 'fir_small', 'shrub_snowy'] },
];

/** Things that belong to one yard or another: snowmen, lamps, a bench. */
const YARD_THINGS: readonly Spot[] = [
  { model: 'street/snowman', x: -11.15, z: 44.7, turn: 70 }, // in front of the house on the corner
  { model: 'street/snowman', x: 118.6, z: 2.2, turn: 60 },
  { model: 'street/snowman', x: -117.6, z: 61.6, turn: 30 },
  { model: 'street/streetlight_classic', x: 107.4, z: 66.4, turn: 0 },
  { model: 'street/streetlight_classic', x: 104.2, z: 78.6, turn: 0 },
  { model: 'street/bench', x: 102.4, z: 71.4, turn: 90 },
];

/** Everything that is not a building. */
export const heartThings = (): Spot[] => [...square(), ...lot(), ...YARD_THINGS];

/** People who stand about: at the shop windows, round the tree, on the ice. The others walk (walkers.ts). */
export function heartPeople(): Spot[] {
  const by = (x: number, z: number, turn: number, who: string, more: Partial<Spot> = {}): Spot => ({ model: `people/${who}`, x, z, turn, ...more });
  const strip = STRIPS.find(({ block, turn }) => block === BAKERY && turn === 0)!;
  const shop = (t: number, inn: number, own: number, who: string): Spot => onStrip(strip, `people/${who}`, t, inn, own, { y: 0 });
  return [
    shop(3.4, 3.0, 175, 'person_blue_cocoa'), shop(4.5, 2.95, 200, 'kid_yellow'), shop(12.8, 3.1, 150, 'person_burgundy_cocoa'), shop(27.4, 3.1, 185, 'person_camel_bag'), shop(35.8, 3.05, 170, 'kid_coral'), shop(36.6, 3.0, 200, 'person_green_earmuffs'),
    by(-41.8, 3.4, 190, 'person_red_coat', { y: 0 }), by(-40.6, 3.7, 170, 'kid_teal', { y: 0 }), by(-35.2, -1.4, -80, 'person_mustard', { y: 0 }), by(-35.4, -3, -110, 'person_blue_cocoa', { y: 0 }), by(-46.4, -4.2, 70, 'person_grey', { y: 0 }), by(-40.4, -7.6, 10, 'kid_coral', { y: 0 }),
    ...STALLS.flatMap(([angle], n) => [[-1.6, 'person_camel_bag'], [2.6, 'person_burgundy_cocoa'], [6.4, 'kid_yellow']].slice(0, 2 + (n % 2)).map(([off, who]) => ({ model: `people/${who}`, ...round(12.3, angle + 1.4 * (off as number)), turn: angle }))),
    by(-48.2, 13.5, 220, 'kid_yellow'), by(-50.6, 13.8, 130, 'person_green_earmuffs'), by(-46.2, 12.6, 80, 'kid_coral'), by(-52.4, 11.6, -130, 'kid_teal'),
    by(-27, -15.4, -100, 'person_mustard'), by(-21.8, -3.6, 130, 'kid_yellow'), by(-22.8, -4.2, 120, 'person_red_coat'), by(-49.2, 17.2, 90, 'person_grey'),
    by(20.8, 43.6, 200, 'person_grey', { y: 0 }), by(26.4, 45.2, 20, 'person_mustard'),
  ];
}

