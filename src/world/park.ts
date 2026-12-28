/**
 * The park, west of the Town Square: six cells of the plan without a street between them. The pond lies in
 * its south-east corner, the bandstand where the ways meet. A promenade runs from gate to gate between lit
 * trees. North of it are the playground and a hill to sledge down, south of it the big meadow for snowball
 * fights and the carousel.
 */
import { festoon } from './heart';
import { playground } from './landmarks';
import { BLOCKS, chance, type Spot } from './layout';
import { long, onRing, ring, steps, thing, Ways, type Path, type Side, type Yard } from './lots';

const PARK = BLOCKS.find(({ kind }) => kind === 'PK')!;

/** The pond, frozen over. Outlines are smooth curves through these points (shore.ts). */
export const POND_OUTLINE = [[-128.6, 2.4], [-126.2, -5.2], [-119.4, -9.4], [-110.6, -9.8], [-103, -6.4], [-99.6, 0.2], [-102.4, 6.8], [-109.6, 10.2], [-118.6, 9.6], [-125.6, 7.4]] as const;

/** The bandstand and the carousel, each with a way round it: x, z and how far from the middle that is. */
const BANDSTAND = [-196, -34.5, 7.4] as const;
const CAROUSEL = [-190, 3, 7.6] as const;
/** The lit fir in the winter garden, and the middle of the playground. */
const FIR = [-112, -54] as const;
const PLAY = playground(-190, -67.6, -1);
/** Round places that are kept clear of snow: x, z and how far from the middle. */
export const ROUNDS = [[BANDSTAND[0], BANDSTAND[1], 8.7], [CAROUSEL[0], CAROUSEL[1], 8.9], [-190, -67.6, 9.6], [...FIR, 5.2]] as const;
/** The hill for sledges: x, z, how high, and how far from the middle it ends. */
export const SLEDGE_HILL = [-252, -57.5, 4.6, 19] as const;
/** Where sledges have gone down it: from here to there. */
export const SLEDGE_RUNS = [[-250.6, -55.6, -239.2, -42], [-249.6, -57.2, -233, -50.6], [-252.4, -55.4, -250, -39.4]] as const;

/** Trodden paths across the snow: from place to place, and how wide. */
export const PARK_PATHS: readonly Path[] = [
  // The promenade.
  { wide: 3.6, along: [[-291.4, -31.6], [-272, -32.4], [-246, -35.6], [-222, -37], onRing(...BANDSTAND, 266)] },
  { wide: 3.6, along: [onRing(...BANDSTAND, 83), [-166, -28.6], [-150, -25.6], [-132, -26.6], [-112, -30], [-97, -31.8], [-84.4, -31.6]] },
  // Round the bandstand, and to it from the gates and the playground.
  ...ring(...BANDSTAND, 2.6, [50, 83, 137, 180, 213, 266, 332]),
  { wide: 2.8, along: [[-225.6, -85.6], [-223.4, -73], [-215, -58], [-206, -47], onRing(...BANDSTAND, 213)] },
  { wide: 2.8, along: [[-150.4, -85.6], [-153, -74], [-162, -60], [-176, -48], onRing(...BANDSTAND, 137)] },
  { wide: 2.8, along: [[-225.6, 22.4], [-223.6, 11], [-217, -3], [-208, -16], onRing(...BANDSTAND, 332)] },
  { wide: 2.8, along: [[-150.4, 22.4], [-153, 10], [-161, -3], [-173, -16.4], onRing(...BANDSTAND, 50)] },
  { wide: 2.4, along: [onRing(...BANDSTAND, 180), [-194.6, -49.4], [-190.6, -56.4]] },
  { wide: 2.4, along: [[-215, -58], [-203, -55.4], [-190.6, -56.4], [-177, -57.4], [-162, -60]] },
  // Round the carousel, and to it.
  ...ring(...CAROUSEL, 2.6, [90, 270]),
  { wide: 2.6, along: [[-217, -3], [-207, 1.6], onRing(...CAROUSEL, 270)] },
  { wide: 2.6, along: [onRing(...CAROUSEL, 90), [-171, 1.2], [-161, -3]] },
  // Round the meadow, round the hill, and up on it.
  { wide: 2.2, along: [[-223.6, 11], [-240, 14.4], [-262, 13.4], [-279, 4], [-283.4, -13], [-277, -32.2]] },
  { wide: 2.2, along: [[-272, -32.4], [-281.6, -46], [-281.4, -64], [-268, -78], [-246, -79.6], [-223.4, -73]] },
  { wide: 1.8, along: [[-246, -79.6], [-250.4, -69], [-252, -59.4]] },
  // Round the pond.
  { wide: 2.4, along: [[-84.4, -14.6], [-92, -13.4], [-101, -14.8], [-112, -16.4], [-124, -14.6], [-132.6, -8.4], [-134.8, 1.6], [-131.4, 11.4], [-122, 16], [-110, 16.8], [-99, 14.2], [-92.6, 6.4], [-91.4, -3], [-92, -13.4]] },
  { wide: 2.2, along: [[-160.4, -2], [-147, 2.4], [-134.8, 1.6]] },
  { wide: 2.2, along: [[-112, -30], [-112, -16.4]] },
  { wide: 2.2, along: [[-110, 22.4], [-110, 16.8]] },
  { wide: 2.2, along: [[-84.4, 12.6], [-92.6, 6.4]] },
  // The winter garden.
  { wide: 2.2, along: [[-97, -31.8], [-92.4, -45], [-97, -60], [-110, -67.6], [-126, -64.6], [-133.4, -52], [-130, -38.6], [-122, -28.4]] },
  { wide: 2, along: [[-112, -59], [-111, -67.4]] },
  { wide: 2, along: [[-112, -49], [-112, -30]] },
];

const LAMPS_APART = 15;

const ways = new Ways();
for (const path of PARK_PATHS) ways.add(path);
/** Metres to the edge of the nearest path or round place: below 0 on it. */
const toPaths = (x: number, z: number): number => ROUNDS.reduce((far, [cx, cz, r]) => Math.min(far, Math.hypot(x - cx, z - cz) - r), ways.to(x, z));
/** Is nothing else within so many metres of a place? */
const free = (x: number, z: number, far: number, others: readonly Spot[]): boolean => others.every((one) => Math.hypot(one.x - x, one.z - z) > far);

/** Lamps along the paths, now on this side and now on the other, where nothing else stands. */
function lights(others: readonly Spot[]): Spot[] {
  const out: Spot[] = [];
  PARK_PATHS.forEach((path, p) => {
    for (const [n, [px, pz, ux, uz]] of steps(path, 6, LAMPS_APART).entries()) {
      const off = ((n + p) % 2 ? -1 : 1) * (0.5 * path.wide + 0.75);
      const [x, z] = [px - off * uz, pz + off * ux];
      if (toPaths(x, z) < 0.55 || !free(x, z, 8.5, out) || !free(x, z, 1.9, others)) continue;
      out.push({ model: `street/${path.wide > 3 ? 'streetlight_twin' : 'streetlight_classic'}`, x, z, turn: (Math.atan2(ux, uz) * 180) / Math.PI });
    }
  });
  return out;
}

/** Trees full of small lights on both sides of the promenade. */
function avenue(others: readonly Spot[]): Spot[] {
  const places = PARK_PATHS.slice(0, 2).flatMap((path) => steps(path, 5, 9)).flatMap(([x, z, ux, uz]) => [-3.9, 3.9].map((off) => [x - off * uz, z + off * ux] as const));
  return places.filter(([x, z]) => toPaths(x, z) > 1.4 && free(x, z, 3.6, others)).map(([x, z]) => ({ model: 'trees/tree_street_lights', x, z, turn: 360 * chance(x, z) }));
}

/** Iron railings all round, with a gate at every path. */
function railings(): Spot[] {
  const gates: Record<Side, readonly number[]> = { south: [65.6, 140.8, 181.2], north: [65.8, 141], east: [9.4, 36.6, 53.6], west: [53.6] };
  const out: Spot[] = [];
  for (const side of ['south', 'east', 'north', 'west'] as const) {
    const all = long(PARK, side);
    let from = 0.3;
    for (const gate of [...gates[side], all + 2.36]) {
      const to = gate - 2.66;
      const count = Math.round((to - from) / 4);
      for (let i = 0; i < count; i += 1) out.push(thing(PARK, side, 'street/fence_iron', from + ((i + 0.5) * (to - from)) / count, 0.3, 0, { y: 0, stretch: (to - from) / count / 4 }));
      if (gate < all) out.push(thing(PARK, side, 'street/gate_iron', gate, 0.3, 0, { y: 0 }));
      from = gate + 2.63;
    }
  }
  return out;
}

export function parkThings(): Spot[] {
  const trees = [
    [-105.2, -19.6, 'tree_maple'], [-97.6, -19.4, 'fir_medium'], [-88.6, -18.6, 'tree_birch'], [-86.8, -8.4, 'tree_birch'],
    [-86.6, 2.2, 'fir_medium'], [-88.4, 17.6, 'tree_oak'], [-103.2, 19.4, 'fir_small'], [-116.8, 19.6, 'tree_maple'], [-127, 19, 'fir_medium'], [-137, 17.6, 'fir_tall'], [-138.4, 11.8, 'fir_medium'], [-138.2, -6.4, 'tree_birch'],
    [-96, -9.4, 'shrub_snowy'], [-97.2, 9, 'shrub_snowy'], [-131.4, -12.2, 'fir_garden_lights'], [-128.2, 11, 'tree_birch'], [-95.6, 1.8, 'fir_garden_lights'],
    [...FIR, 'fir_town'], [-105.4, -46.6, 'fir_garden_lights'], [-119, -61.6, 'fir_garden_lights'], [-104.4, -60.8, 'fir_garden_lights'], [-119.8, -47.2, 'fir_garden_lights'],
  ] as const;
  const benches = [
    [-111.6, -13.4, 0], [-99.8, -12.2, 30], [-131.6, 6, 100], [-113.4, 14.2, 180], [-94.8, 5.6, -60], // round the pond
    [-117.8, -52, 70], [-106.2, -52, -70], [-117.6, -57.4, 120], [-106.4, -57.4, -120], // round the lit fir
    [-205.4, -29.6, 118], [-186.6, -39.6, -62], [-206.2, -40.6, 60], [-195.4, -24.6, 180], // round the bandstand
    [-196.4, -13.2, 40], [-183.4, -13.4, -40], // by the carousel
    [-241.6, 16.4, 180], [-262, 15.8, 180], [-236, -33.6, 0], [-256, -32, 0], // by the meadow
  ] as const;
  const kiosk = (x: number, z: number, turn: number, what: string): Spot => ({ model: `park/kiosk_${what}`, x, z, turn });
  const out: Spot[] = [
    { model: 'park/bandstand', x: BANDSTAND[0], z: BANDSTAND[1], turn: 0, y: 0 },
    { model: 'park/carousel', x: CAROUSEL[0], z: CAROUSEL[1], turn: 0, y: 0 },
    ...festoon(CAROUSEL[0], CAROUSEL[1], 10.6),
    ...PLAY.things,
    kiosk(-201.6, 13.6, 132, 'cocoa'), kiosk(-178.4, 13.6, -132, 'chestnuts'), kiosk(-232, -42.8, 0, 'chestnuts'), kiosk(-141, -19, 180, 'cocoa'),
    ...([[-193.2, 15.4, 12], [-186.6, 15.8, -20], [-227.4, -42.2, -30], [-136.6, -19.6, 80]] as const).map(([x, z, turn]) => ({ model: 'park/picnic_table', x, z, turn })),
    { model: 'park/snow_fort', x: -265.5, z: -9, turn: 90 },
    { model: 'park/snow_fort', x: -243, z: -9, turn: -90 },
    ...([[-250.8, -58.4, 140], [-253.4, -56.4, 190], [-238, -40.8, 140], [-249.6, -38.9, 186]] as const).map(([x, z, turn]) => ({ model: 'park/sledge', x, z, turn })),
    { model: 'park/street_clock', x: -88.4, z: -28.6, turn: 90 },
    ...([[-121.6, -43.4, 130, 'standing'], [-123.2, -42.4, 170, 'grazing'], [-107.2, -63.1, 10, 'grazing'], [-108.8, -60.8, -50, 'standing'], [-99.2, -54.4, 250, 'standing']] as const).map(([x, z, turn, how]) => ({ model: `yard/deer_${how}`, x, z, turn })),
    ...trees.map(([x, z, model]) => ({ model: `trees/${model}`, x, z, turn: 360 * chance(x, z) })),
    ...benches.map(([x, z, turn]) => ({ model: 'street/bench', x, z, turn })),
    { model: 'street/snowman', x: -90.4, z: 12.2, turn: 60 },
    { model: 'street/snowman', x: -240, z: 8, turn: 150 },
    { model: 'street/snowman', x: -270, z: -4, turn: 40 },
    { model: 'street/snowman', x: -100.8, z: -47, turn: -30 },
    { model: 'street/trash_can', x: -97.8, z: -12.6, turn: 0 },
    { model: 'street/trash_can', x: -207.4, z: -32.4, turn: 0 },
    { model: 'water/reeds_wide', x: -127.6, z: -1.8, turn: 20, y: -0.9 },
    { model: 'water/reeds_tuft', x: -126, z: 6.2, turn: 100, y: -0.9 },
    { model: 'water/rock_pair', x: -100.6, z: -3.2, turn: 40, y: -0.9 },
    { model: 'water/rock_single', x: -122.6, z: -7.2, turn: 200, y: -0.9 },
  ];
  out.push(...avenue(out));
  return [...out, ...lights(out), ...railings()];
}

/** Where trees may grow, thicker along the railings. */
export const PARK_YARDS: readonly Yard[] = [
  { x0: -289.4, x1: -228, z0: -83.4, z1: -39, count: 36, kinds: ['fir_tall', 'tree_oak', 'fir_medium', 'fir_tall', 'tree_plane', 'shrub_snowy'] },
  { x0: -289.4, x1: -228, z0: -28, z1: 19.8, count: 30, kinds: ['tree_oak', 'fir_medium', 'tree_plane', 'fir_tall', 'tree_maple', 'shrub_snowy'] },
  { x0: -228, x1: -156, z0: -83.4, z1: -41, count: 36, kinds: ['fir_medium', 'tree_plane', 'fir_tall', 'tree_maple', 'fir_small'] },
  { x0: -228, x1: -156, z0: -24, z1: 19.8, count: 30, kinds: ['tree_plane', 'tree_oak', 'fir_medium', 'tree_birch', 'fir_tall', 'tree_maple', 'shrub_snowy'] },
  { x0: -156, x1: -86.4, z0: -83.4, z1: -35, count: 38, kinds: ['fir_medium', 'tree_birch', 'fir_garden_lights', 'tree_maple', 'fir_tall', 'fir_small', 'tree_oak'] },
  { x0: -158, x1: -138, z0: -20, z1: 19.8, count: 12, kinds: ['tree_oak', 'fir_medium', 'tree_birch', 'fir_tall'] },
];

/** Open ground in the park where no tree grows: x, z, and half its width and depth. */
export const CLEARINGS = [[-254, -9, 19, 14], [-190, -67.6, 12, 11], [SLEDGE_HILL[0] + 5, SLEDGE_HILL[1] + 4, 14, 14], [-190, 3, 14, 13]] as const;

export function parkPeople(): Spot[] {
  const by = (x: number, z: number, turn: number, who: string): Spot => ({ model: `people/${who}`, x, z, turn });
  const round = [[24, 'person_mustard'], [44, 'kid_coral'], [142, 'person_blue_cocoa'], [204, 'kid_teal'], [226, 'person_red_coat'], [318, 'person_grey'], [336, 'kid_yellow']] as const;
  return [
    ...round.map(([angle, who]) => by(...onRing(CAROUSEL[0], CAROUSEL[1], 9.7, angle), angle + 180, who)), // round the carousel
    ...PLAY.people,
    by(-267.2, -10.2, 100, 'kid_teal'), by(-267.4, -7.8, 80, 'kid_coral'), by(-241.3, -10.1, -80, 'kid_yellow'), by(-241.1, -7.7, -100, 'person_green_earmuffs'), by(-255.4, -3.2, 70, 'kid_coral'), by(-252.6, -16.2, -120, 'kid_teal'), // a snowball fight
    by(-250.2, -59.4, 150, 'kid_yellow'), by(-254.4, -57.2, 150, 'person_burgundy_cocoa'), by(-237.2, -42.6, -40, 'kid_coral'), by(-248.5, -39.6, 160, 'person_camel_bag'), // at the hill
    by(-231.4, -39.6, 180, 'person_grey'), by(-232.8, -39.5, 170, 'kid_teal'), by(-141.6, -22.4, 0, 'person_mustard'), by(-140.4, -22.3, -10, 'person_red_coat'), // at the kiosks
    by(-108.2, -46.8, 210, 'person_blue_cocoa'), by(-107, -47.4, 220, 'kid_yellow'), by(-91.8, 11, 50, 'kid_teal'),
  ];
}
