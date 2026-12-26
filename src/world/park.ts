/**
 * The park, west of the Town Square: six cells of the plan without a street between them. The pond lies in
 * its south-east corner, the bandstand where the ways meet. A promenade runs from gate to gate, the playground
 * is north of it, the big meadow for snowball fights south, and in the north-west stands a hill to sledge down.
 */
import { BLOCKS, chance, type Spot } from './layout';
import { long, thing, type Path, type Side, type Yard } from './lots';

const PARK = BLOCKS.find(({ kind }) => kind === 'PK')!;

/** The pond, frozen over. Outlines are smooth curves through these points (shore.ts). */
export const POND_OUTLINE = [[-128.6, 2.4], [-126.2, -5.2], [-119.4, -9.4], [-110.6, -9.8], [-103, -6.4], [-99.6, 0.2], [-102.4, 6.8], [-109.6, 10.2], [-118.6, 9.6], [-125.6, 7.4]] as const;

/** Round places that are kept clear of snow: x, z and how far from the middle. The first is the bandstand. */
export const ROUNDS = [[-196, -34.5, 8.6], [-190, -67, 0], [-112, -54, 5.2]] as const;
/** The hill for sledges: x, z, how high, and how far from the middle it ends. */
export const SLEDGE_HILL = [-252, -57.5, 4.6, 19] as const;

/** Trodden paths across the snow: from place to place, and how wide. */
export const PARK_PATHS: readonly Path[] = [
  // The promenade.
  { wide: 3.6, along: [[-291.4, -31.6], [-272, -32.4], [-246, -35.6], [-222, -37], [-204.6, -35]] },
  { wide: 3.6, along: [[-187.4, -33.4], [-166, -28.6], [-150, -25.6], [-132, -26.6], [-112, -30], [-97, -31.8], [-84.4, -31.6]] },
  // From the gates to the bandstand.
  { wide: 2.8, along: [[-225.6, -85.6], [-223.4, -73], [-215, -58], [-206, -47], [-200.4, -41.8]] },
  { wide: 2.8, along: [[-150.4, -85.6], [-153, -74], [-162, -60], [-176, -48], [-190.2, -40.8]] },
  { wide: 2.8, along: [[-225.6, 22.4], [-223.6, 11], [-217, -3], [-208, -16], [-200, -26.9]] },
  { wide: 2.8, along: [[-150.4, 22.4], [-153, 10], [-161, -3], [-173, -16.4], [-189.4, -29]] },
  // Round the meadow and round the hill.
  { wide: 2.2, along: [[-223.6, 11], [-240, 14.4], [-262, 13.4], [-279, 4], [-283.4, -13], [-277, -32.2]] },
  { wide: 2.2, along: [[-272, -32.4], [-281.6, -46], [-281.4, -64], [-268, -78], [-246, -79.6], [-223.4, -73]] },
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

/** Lamps along the wider paths, now on this side and now on the other, where nothing else stands. */
function lights(others: readonly Spot[]): Spot[] {
  const out: Spot[] = [];
  PARK_PATHS.forEach(({ wide, along }, p) => {
    let left = 6;
    let n = p;
    for (let i = 1; i < along.length; i += 1) {
      const [ax, az] = along[i - 1]!;
      const [ex, ez] = [along[i]![0] - ax, along[i]![1] - az];
      const way = Math.hypot(ex, ez);
      for (; left < way; left += LAMPS_APART) {
        const s = (n += 1) % 2 ? 1 : -1;
        const off = 0.5 * wide + 0.75;
        const [x, z] = [ax + (ex * left - s * off * ez) / way, az + (ez * left + s * off * ex) / way];
        if (toPaths(x, z) < 0.55 || out.some((one) => Math.hypot(one.x - x, one.z - z) < 8.5) || others.some((one) => Math.hypot(one.x - x, one.z - z) < 1.9)) continue;
        out.push({ model: `street/${wide > 3 ? 'streetlight_twin' : 'streetlight_classic'}`, x, z, turn: (Math.atan2(ex, ez) * 180) / Math.PI });
      }
      left -= way;
    }
  });
  return out;
}

/** Metres to the edge of the nearest path or round place: below 0 on it. */
function toPaths(x: number, z: number): number {
  let far = Infinity;
  for (const [cx, cz, r] of ROUNDS) if (r) far = Math.min(far, Math.hypot(x - cx, z - cz) - r);
  for (const { wide, along } of PARK_PATHS) {
    for (let i = 1; i < along.length; i += 1) {
      const [ax, az] = along[i - 1]!;
      const [ex, ez] = [along[i]![0] - ax, along[i]![1] - az];
      const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
      far = Math.min(far, Math.hypot(ax + t * ex - x, az + t * ez - z) - 0.5 * wide);
    }
  }
  return far;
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
    [ROUNDS[2][0], ROUNDS[2][1], 'fir_town'],
  ] as const;
  const benches = [
    [-111.6, -13.4, 0], [-99.8, -12.2, 30], [-131.6, 6, 100], [-113.4, 14.2, 180], [-94.8, 5.6, -60], // round the pond
    [-117.8, -52, 70], [-106.2, -52, -70], [-117.6, -57.4, 120], [-106.4, -57.4, -120], // round the lit fir
    [-205.4, -29.6, 118], [-186.6, -39.6, -62], [-207.2, -41, 60], [-189, -26, 215], // round the bandstand
    [-241.6, 16.4, 180], [-262, 15.8, 180], [-236, -33.6, 0], [-256, -32, 0], // by the meadow
  ] as const;
  const out: Spot[] = [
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
  return [...out, ...lights(out), ...railings()];
}

/** Where trees may grow, thicker along the railings. */
export const PARK_YARDS: readonly Yard[] = [
  { x0: -290, x1: -228, z0: -84, z1: -36, count: 20, kinds: ['fir_tall', 'tree_oak', 'fir_medium', 'fir_tall', 'tree_plane', 'shrub_snowy'] },
  { x0: -290, x1: -228, z0: -30, z1: 21, count: 20, kinds: ['tree_oak', 'fir_medium', 'tree_plane', 'fir_tall', 'tree_maple', 'shrub_snowy'] },
  { x0: -222, x1: -156, z0: -84, z1: -46, count: 18, kinds: ['fir_medium', 'tree_plane', 'fir_tall', 'tree_maple', 'fir_small'] },
  { x0: -220, x1: -156, z0: -24, z1: 21, count: 22, kinds: ['tree_plane', 'tree_oak', 'fir_medium', 'tree_birch', 'fir_tall', 'tree_maple', 'shrub_snowy'] },
  { x0: -149, x1: -86, z0: -84, z1: -34, count: 24, kinds: ['fir_medium', 'tree_birch', 'fir_garden_lights', 'tree_maple', 'fir_tall', 'fir_small', 'tree_oak'] },
  { x0: -158, x1: -138, z0: -22, z1: 21, count: 8, kinds: ['tree_oak', 'fir_medium', 'tree_birch', 'fir_tall'] },
];

/** Open ground in the park where no tree grows: x, z, and half its width and depth. */
export const CLEARINGS = [[-254, -9, 22, 17], [-190, -67, 19, 13], [SLEDGE_HILL[0], SLEDGE_HILL[1], 17, 17], [-190, 3, 11, 11]] as const;

export function parkPeople(): Spot[] {
  const by = (x: number, z: number, turn: number, who: string): Spot => ({ model: `people/${who}`, x, z, turn });
  return [by(-91.8, 11, 50, 'kid_teal')];
}
