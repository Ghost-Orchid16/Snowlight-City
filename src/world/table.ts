/**
 * The night table (review only): a small stretch of street, a park with a frozen pond and a half-frozen
 * river, set up from the separate models on a painted base, like a diorama on a model maker's bench.
 * The look steps 6 to 12 are judged here. It is not the city map, nor the street corner of Phase 1.
 *
 *   ?view=table            the whole table from the front left
 *   ?view=table-game       as the game shows it (its own angles and distance)
 *   ?view=table-near, -street, -pond, -river, -roofs, -shops   closer looks
 *
 * Metres, three.js space: the houses face +z, their front line is z = 0, and the river is nearest by.
 */
import { BufferAttribute, BufferGeometry, Color, ExtrudeGeometry, Group, Matrix4, Mesh, Quaternion, Shape, Vector3, type MeshStandardMaterial, type Object3D, type PerspectiveCamera, type Vector4Tuple, type WebGLRenderer } from 'three';
import { CAMERA } from '../config/game';
import type { Assets } from '../core/assets';
import { waterInView } from '../core/mirror';
import { bankHeight, layLand, lump, measure, Shore, WATER_LEVEL, type Pond, type River } from './shore';
import { stockOf, type Placed } from './stock';
import { Floes, type LanePlan } from './floes';
import { swatchPlace } from './palette';
import { makeWater, setFlow } from './water';

export interface TableView {
  readonly target: readonly [number, number, number];
  readonly yaw: number;
  readonly pitch: number;
  readonly distance: number;
  readonly fov: number;
}

export const TABLE_VIEWS: Record<string, TableView> = {
  table: { target: [-1, 3, 6.5], yaw: -27, pitch: 23, distance: 82, fov: 30 },
  'table-game': { target: [1, 0, 6], yaw: CAMERA.yawDeg, pitch: CAMERA.pitchDeg, distance: 70, fov: CAMERA.fovDeg },
  'table-near': { target: [7, 0, 9], yaw: CAMERA.yawDeg, pitch: CAMERA.pitchDeg, distance: 34, fov: CAMERA.fovDeg },
  'table-street': { target: [2, 2.6, 5.5], yaw: -62, pitch: 13, distance: 27, fov: 34 },
  'table-shops': { target: [5.4, 3.1, 1], yaw: -20, pitch: 11, distance: 30, fov: 30 },
  'table-pond': { target: [-23, 0.6, 19.5], yaw: -24, pitch: 21, distance: 30, fov: 32 },
  'table-river': { target: [3, 1.2, 16.5], yaw: -33, pitch: 19, distance: 34, fov: 32 },
  'table-roofs': { target: [-12, 12, -4], yaw: 24, pitch: 17, distance: 44, fov: 30 },
};

/** The table: x, z, width, depth. */
export const TABLE: Vector4Tuple = [-32, -15, 64, 46];
const [LEFT, BACK] = TABLE;
const RIGHT = LEFT + TABLE[2];
const FRONT = BACK + TABLE[3];
/** Where the street ends and the promenade's quay (or the park) begins, and the face of the quay. */
const STREET_END = 14.4;
const ROAD_LEVEL = -0.148;
const QUAY = 15;
const PARK_END = -12;

export const RIVER: River = {
  left: [[36, 24.8], [28, 24.3], [19, 24.6], [10, 26.2], [4.5, 28.6], [2, 32.5]],
  right: [[36, QUAY], [20, QUAY], [4, QUAY], [-8, QUAY], [-11.2, 15.05], [-14.2, 17], [-16.2, 20.4], [-17.2, 25], [-17.8, 33]],
  speed: 0.42,
  rocks: [[-3, 22.6, 1.1], [13.5, 20.6, 0.9]],
};
export const POND: Pond = {
  outline: [[-29.6, 22.4], [-28.3, 19.7], [-25, 18.7], [-21.6, 19.2], [-19.9, 21.4], [-20.4, 24.3], [-22.9, 26.2], [-26.4, 26.1], [-28.9, 24.7]],
};

/** Floes from the largest to the smallest, with half their width in metres. */
export const FLOES = [['ice_floe_a', 1.1], ['ice_floe_b', 0.8], ['ice_floe_c', 0.57], ['ice_floe_d', 0.41], ['ice_floe_e', 0.22]] as const;
/** The lanes that they drift down in, from the quay to the far bank (npm run check:water). */
export const LANES: readonly LanePlan[] = [
  { from: [31.4, 16.9], room: 0.6, floes: [[3, 3.6], [4, 1.9], [4, 5.2], [3, 2.6], [3, 6.5], [4, 1.4], [4, 2.8], [3, 7], [3, 2.4], [4, 5.5], [3, 3], [4, 6]] },
  { from: [31.4, 18.9], room: 1.1, floes: [[1, 4.4], [2, 2.6], [1, 7.5], [3, 2.1], [2, 5.5], [1, 3.2], [4, 6.5], [2, 3], [1, 5.5], [3, 4.5]] },
  { from: [31.4, 21.8], room: 1.1, floes: [[0, 4.6], [3, 2.2], [1, 5.5], [2, 3], [4, 6], [0, 4.4], [1, 3.4], [4, 1.8], [2, 5.5]] },
];

/** family/model, then x, z, how far it is turned (degrees), and its height. */
type Spot = readonly [model: string, x: number, z: number, turn?: number, y?: number];

const row = (model: string, z: number, from: number, step: number, count: number, turn = 0): Spot[] =>
  Array.from({ length: count }, (_, i) => [model, from + i * step, z, turn] as const);

const LAYOUT: readonly Spot[] = [
  // The houses: front steps on the line z = 0, shops a little back from it under their awnings.
  ['rowhouses/painted_sky', -28.9, -7.5],
  ['rowhouses/row_brownstone_arched', -22.6, -8.4],
  ['rowhouses/row_brick_fire_escape', -16, -7],
  ['shops/shop_books', -1.5, -6.1],
  ['shops/cafe_cocoa', 6.6, -6.1],
  ['shops/shop_bakery', 14.6, -6.1],
  ['rowhouses/row_brick_keystone', 22, -8.4],
  ['rowhouses/painted_butter', 28.2, -7.5],
  // A garden behind an iron gate in the gap between them.
  ['street/gate_iron', -9.3, -1.2],
  ['trees/tree_birch', -10.7, -8.4, 40],
  ['trees/fir_medium', -7.9, -6.2, 80],
  ['trees/shrub_snowy', -11.4, -3.4, 10],
  ['trees/shrub_snowy', -7.2, -3.1, 130],
  // The street.
  ...row('street/pavement_straight', 1.8, -30, 4, 16),
  ...row('street/road_straight', 7.2, -28, 8, 8),
  ...row('street/pavement_straight', 12.6, -30, 4, 16, 180),
  ['street/streetlight_wreath', -25.8, 3],
  ['street/streetlight_snowflake', -12.9, 3],
  ['street/streetlight_wreath', 2.6, 3],
  ['street/streetlight_snowflake', 18.6, 3],
  ['street/streetlight_wreath', 30.6, 3],
  ['street/streetlight_twin', -16.6, 11.6],
  ['street/streetlight_twin', -3.6, 13.6],
  ['street/streetlight_twin', 9.2, 13.6],
  ['street/streetlight_twin', 22, 13.6],
  ['trees/tree_street_lights', 2.9, 13, 25],
  ['trees/tree_street_lights', 15.7, 13, 200],
  ['trees/tree_street_lights', 28.4, 13, 110],
  ['street/bench', -0.6, 13.75],
  ['street/bench', 12.4, 13.75],
  ['street/trash_can', 10.7, 13.7],
  ['street/hydrant', 11.6, 3.05],
  ['street/mailbox', -5.2, 3],
  ['street/street_sign', -15, 3.1],
  ['street/blade_maple', -15, 3.1],
  ['street/blade_pine', -15, 3.1, 90],
  // The quay with its railings.
  ...row('water/quay_straight', QUAY, PARK_END + 2, 4, 11),
  ...row('street/fence_iron', QUAY - 0.22, PARK_END + 2, 4, 11),
  // The park and its pond.
  ['trees/tree_maple', -27, 16.6, 60],
  ['trees/tree_birch', -19.2, 27.4, 200],
  ['trees/tree_birch', -18.4, 17, 90],
  ['trees/fir_garden_lights', -30.4, 27.2, 0],
  ['trees/fir_medium', -30, 19.4, 30],
  ['trees/fir_small', -28.2, 29.2, 75],
  ['trees/fir_small', -20.3, 28.6, 200],
  ['trees/shrub_snowy', -18.1, 24.4, 75],
  ['street/streetlight_classic', -23.4, 16.9],
  ['street/streetlight_classic', -25.2, 28.6],
  ['street/bench', -21.4, 17.1],
  ['street/snowman', -18.6, 19.7, 25],
  ['water/reeds_wide', -28.7, 24.6, 20, WATER_LEVEL],
  ['water/reeds_tuft', -20.4, 25.2, 150, WATER_LEVEL],
  ['water/rock_pair', -29.2, 21.3, 40, WATER_LEVEL],
  // The other bank, nearest to the camera.
  ['trees/fir_tall', 28.6, 28.4, 10],
  ['trees/fir_medium', 23.6, 28.7, 130],
  ['trees/fir_medium', 14, 29.3, 250],
  ['trees/fir_small', 19.4, 27.9, 60],
  ['trees/tree_birch', 17.2, 29.4, 10],
  ['trees/shrub_snowy', 26.2, 26.9, 60],
  ['water/reeds_wide', 11.4, 26.1, 100, WATER_LEVEL],
  ['water/reeds_tuft', 21.3, 24.8, 20, WATER_LEVEL],
  ['water/rock_group', 7.4, 27.4, 200, WATER_LEVEL + 0.05],
  ['water/rock_pair', 30, 25, 80, WATER_LEVEL],
  ['water/rock_single', -13.7, 17.4, 80, WATER_LEVEL],
  ['water/rock_group', -3, 22.6, 30, WATER_LEVEL - 0.1],
  ['water/rock_pair', 13.5, 20.6, 130, WATER_LEVEL - 0.08],
  // People, out for a walk, at the shops and on the ice.
  ['people/person_red_coat', -4.4, 1.5, 100],
  ['people/person_blue_cocoa', 8.6, 2.4, 200],
  ['people/person_mustard', 7.7, 2.6, 110],
  ['people/person_burgundy_cocoa', 13.2, 1.9, 190],
  ['people/kid_teal', 14, 2, 170],
  ['people/person_camel_bag', 21.6, 1.7, -80],
  ['people/person_green_earmuffs', -19.8, 1.6, 85],
  ['people/person_grey', 5.7, 12.4, -95],
  ['people/person_red_coat', 24.9, 13, 15],
  ['people/kid_yellow', -24.6, 22, 40, WATER_LEVEL],
  ['people/person_blue_cocoa', -22.4, 23.2, 215, WATER_LEVEL],
  ['people/kid_coral', -17.4, 20.3, -110],
  ['people/person_green_earmuffs', -26.4, 24, 100, WATER_LEVEL],
];

const FAMILIES = [...new Set(LAYOUT.map(([model]) => model.split('/')[0]!))];

/** Palette colour for a geometry made here: every corner samples the swatch's texel. */
function painted(geometry: BufferGeometry, swatch: string): BufferGeometry {
  const at = swatchPlace(swatch);
  const count = geometry.getAttribute('position').count;
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(Array.from({ length: 2 * count }, (_, i) => at[i % 2]!)), 2));
  return geometry;
}

export interface Table {
  readonly root: Group;
  readonly shore: Shore;
  /** Every model that stands on it, and where. */
  readonly placed: readonly Placed[];
  /** The highest thing on it, in metres. */
  readonly top: number;
  /** Moves what drifts on the river. `time`: seconds. */
  update(time: number): void;
  /** The height that should be a mirror for this view: the water if there is some to see, or else the road. */
  mirrorLevel(camera: PerspectiveCamera): number;
}

/** `still`: the river neither runs nor carries floes, for pictures without look step 9. */
export async function makeTable(renderer: WebGLRenderer, assets: Assets, dress: (root: Object3D) => void, sources: Record<string, 'glb' | 'placeholder'>, still = false): Promise<Table> {
  const families = await Promise.all(FAMILIES.map((family) => assets.model(family)));
  const models = new Map<string, Object3D>();
  for (const { name, root, source } of families) {
    sources[name] = source;
    for (const model of root.children) models.set(`${name}/${model.name}`, model);
  }
  const shore = new Shore({ rivers: [RIVER], ponds: [POND] });

  /** The snow away from the water: the garden, the park and the far bank, with soft drifts. */
  const meadow = (x: number, z: number): number => 0.07 + 0.08 * lump(x / 3.7, z / 3.7, 1) + 0.035 * lump(x / 1.3, z / 1.3, 2);
  const height = (x: number, z: number): number | null => {
    if (z > 0.3 && z < STREET_END - 0.12) return null; // the street has its own ground
    if (z <= 0.3) return -0.04 + (x > -12.6 && x < -6 ? 0.1 + 0.6 * meadow(x, z) : 0) * Math.min(1, Math.max(0, (-0.3 - z) / 1.5)); // behind the houses, and the garden
    if (x > PARK_END + 0.4 && z < QUAY - 0.02) return null;
    return bankHeight(shore, x, z, meadow(x, z) * Math.min(1, (z - STREET_END + 0.2) / 1.2));
  };
  /** The ground anywhere, for standing on. */
  const ground = (x: number, z: number): number => (z > 0 && z < STREET_END ? 0 : height(x, z) ?? 0);

  const placed: Placed[] = LAYOUT.map(([name, x, z, turn = 0, y]) => {
    const model = models.get(name);
    if (!model) throw new Error(`The night table has no model ${name}.`);
    const settled = y ?? (z > STREET_END && !name.startsWith('water/quay') && !name.startsWith('street/fence') ? ground(x, z) - 0.03 : 0);
    const spin = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (turn * Math.PI) / 180);
    return { model, matrix: new Matrix4().compose(new Vector3(x, settled, z), spin, new Vector3(1, 1, 1)) };
  });
  const root = new Group();
  root.name = 'NightTable';
  const street = stockOf(placed, 'Street').group;
  root.add(street);
  const [palette, snow] = ['M_Palette', 'M_Snow'].map((name) => street.getObjectByName(`Street:${name}`) as Mesh) as [Mesh, Mesh];
  root.add(Object.assign(new Mesh(layLand(measure(LEFT, RIGHT, BACK, FRONT, [160, 115], (x, z) => height(x, z) ?? NaN)), snow.material), { name: 'Land' }));

  // The base: painted boards that follow the ground along the edges, as on a museum model.
  const edge = (x: number, z: number): number => {
    if (z > 3.6 && z < 10.8) return -0.17;
    if (z > 0 && z < STREET_END) return -0.03;
    return Math.max(height(x, z) ?? -0.03, WATER_LEVEL) - 0.02;
  };
  const DEEP = 1.9;
  const THICK = 0.45;
  const board = (from: Vector3, to: Vector3): Mesh => {
    const long = from.distanceTo(to);
    const along = to.clone().sub(from).normalize();
    const shape = new Shape().moveTo(-THICK, -DEEP);
    const steps = Math.round(long / 0.4);
    for (let i = 0; i <= steps; i += 1) {
      const s = (long * i) / steps;
      const at = from.clone().addScaledVector(along, s);
      if (i === 0) shape.lineTo(-THICK, edge(at.x, at.z));
      shape.lineTo(s, edge(at.x, at.z));
      if (i === steps) shape.lineTo(s + THICK, edge(at.x, at.z));
    }
    shape.lineTo(long + THICK, -DEEP);
    const geometry = new ExtrudeGeometry(shape, { depth: THICK - 0.1, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 });
    geometry.deleteAttribute('uv');
    const mesh = new Mesh(painted(geometry, 'midnight_navy'), palette.material);
    mesh.applyMatrix4(new Matrix4().makeBasis(along, new Vector3(0, 1, 0), new Vector3().crossVectors(along, new Vector3(0, 1, 0))).setPosition(from));
    mesh.name = 'Base';
    return mesh;
  };
  root.add(
    board(new Vector3(LEFT, 0, FRONT), new Vector3(RIGHT, 0, FRONT)),
    board(new Vector3(RIGHT, 0, FRONT), new Vector3(RIGHT, 0, BACK)),
    board(new Vector3(RIGHT, 0, BACK), new Vector3(LEFT, 0, BACK)),
    board(new Vector3(LEFT, 0, BACK), new Vector3(LEFT, 0, FRONT)),
  );
  root.add(makeWater(renderer, shore, TABLE));
  if (still) setFlow(0);
  const floes = new Floes(FLOES.map(([name]) => ({ looks: [models.get(`water/${name}`)!, null, null], reach: [Infinity, Infinity, Infinity] })), shore, LANES, TABLE);
  if (!still) root.add(floes.group);
  dress(root);
  (palette.material as MeshStandardMaterial).color = new Color(0xffffff);
  return { root, shore, placed, top: 16.5, update: (time) => floes.update(time, root.position, [1, 1]), mirrorLevel: (camera) => (waterInView(camera, WATER_LEVEL, (x, z) => shore.at(x, z).out > 0.3) > 0.12 ? WATER_LEVEL : ROAD_LEVEL) };
}
