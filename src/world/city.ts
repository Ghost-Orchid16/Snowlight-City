/**
 * Puts up the city (Phase 1): everything that layout.ts and blocks.ts list, on the land of land.ts, by the
 * river with its ice floes. chunks.ts decides how much of it is drawn in detail.
 *
 *   ?view=city             as the game begins: its own angles, distance and place (the default)
 *   ?view=city-near        close enough to see faces
 *   ?view=city-half        a part of the city, city-whole: all of it
 *   ?view=city-<place>     a look at every district: see the list below
 */
import { Box3, Group, Matrix4, Quaternion, Vector3, type Material, type Mesh, type Object3D, type PerspectiveCamera, type Vector4Tuple, type WebGLRenderer } from 'three';
import { CAMERA } from '../config/game';
import type { QualityPreset } from '../config/quality';
import type { Assets, LoadedModel } from '../core/assets';
import { fileOf, FIRST_FILES, LATER_FILES, modelUrl } from '../core/files';
import { waterInView } from '../core/mirror';
import { makeBanks } from './banks';
import { blockSpots, KERB_CARS, standingPeople } from './blocks';
import { Chunks } from './chunks';
import { Floes, type LanePlan } from './floes';
import { FAR_QUAY_WEST, Land, layCountry, QUAYS, RIM, RIVER, TOWN, WATER_FIELD, woods } from './land';
import { chance, EDGE, ROAD_LEVEL, START, STREETS_X, streetSpots, type Spot } from './layout';
import { Movers } from './movers';
import { PARKED } from './paints';
import { WATER_LEVEL, type Shore } from './shore';
import { makeSmoke } from './smoke';
import { Stock, type Copy, type Kind, type Placed } from './stock';
import { cityMade } from './surfaces';
import type { TableView } from './table';
import { makeWater } from './water';

const [X, Z] = START;
const { yawDeg: yaw, pitchDeg: pitch, fovDeg: fov, defaultDistance } = CAMERA;

export const CITY_VIEWS: Record<string, TableView> = {
  city: { target: [X - 4, 0, Z - 6.6], yaw, pitch, distance: defaultDistance, fov },
  'city-near': { target: [7, 0, 25], yaw, pitch: 48, distance: 30, fov },
  'city-half': { target: [40, 0, -30], yaw, pitch: 57, distance: 420, fov },
  'city-whole': { target: [57, 0, -28], yaw, pitch: 60, distance: 2000, fov },
  'city-square': { target: [-38, 2, -2], yaw: -45, pitch: 40, distance: 80, fov },
  'city-park': { target: [-192, 0, -26], yaw, pitch: 48, distance: 210, fov },
  'city-shops': { target: [30, 2.5, 24], yaw: -20, pitch: 24, distance: 44, fov },
  'city-rows': { target: [112, 5, 18], yaw: -24, pitch: 30, distance: 50, fov },
  'city-homes': { target: [-338, 0, -250], yaw, pitch: 45, distance: 110, fov },
  'city-downtown': { target: [196, 20, -176], yaw, pitch: 36, distance: 300, fov },
  'city-towers': { target: [190, 0, -176], yaw, pitch: 57, distance: 620, fov },
  'city-rink': { target: [187, 1, -200], yaw: 12, pitch: 50, distance: 78, fov },
  'city-hall': { target: [40, 6, -190], yaw, pitch: 38, distance: 110, fov },
  'city-church': { target: [97, 6, 84], yaw, pitch: 34, distance: 76, fov },
  'city-chapel': { target: [-37.6, 5, -250], yaw, pitch: 38, distance: 96, fov },
  'city-school': { target: [-150, 3, -316], yaw, pitch: 42, distance: 120, fov },
  'city-river': { target: [-20, 0, 128], yaw: 24, pitch: 26, distance: 80, fov },
  'city-bridges': { target: [146, 6, 136], yaw: 62, pitch: 24, distance: 150, fov },
  'city-lofts': { target: [-60, 4, 212], yaw, pitch: 42, distance: 130, fov },
  'city-market': { target: [40, 2, 208], yaw, pitch: 42, distance: 92, fov },
  'city-lake': { target: [-338, 0, 238], yaw, pitch: 42, distance: 170, fov },
  'city-street': { target: [-3, 2.4, 31], yaw: -68, pitch: 9, distance: 30, fov: 34 },
  'city-roofs': { target: [120, 20, -90], yaw: 60, pitch: 18, distance: 240, fov: 30 },
};

/** Floes from the largest to the smallest, with half their width in metres. */
export const FLOES = [['ice_floe_a', 1.1], ['ice_floe_b', 0.8], ['ice_floe_c', 0.57], ['ice_floe_d', 0.41], ['ice_floe_e', 0.22]] as const;
/** Where they drift: x, z, width, depth. They come up before the town, and sink behind it. */
export const FLOE_FIELD: Vector4Tuple = [-500, 104, 1000, 90];
const again = (floes: LanePlan['floes'], times: number): LanePlan['floes'] => Array.from({ length: times }, () => floes).flat();
/** The lanes that they drift down in, between the piers of the bridges (npm run check:water). */
export const FLOE_LANES: readonly LanePlan[] = [
  { from: [496, 115.7], room: 0.6, floes: again([[3, 7.2], [4, 3.9], [4, 10.4], [3, 5.2], [3, 13], [4, 2.8], [4, 5.6], [3, 14], [3, 4.8], [4, 11]], 12) },
  { from: [496, 127.4], room: 1.1, floes: again([[1, 8.8], [2, 5.2], [1, 15], [3, 4.2], [2, 11], [0, 6.8], [4, 13], [2, 6], [1, 11], [3, 9]], 10) },
  { from: [496, 131.9], room: 1.1, floes: again([[0, 21], [3, 5], [1, 27], [2, 6], [4, 24], [1, 7], [3, 12]], 9) },
  { from: [496, 141.5], room: 1.1, floes: again([[0, 9.2], [3, 4.4], [1, 12], [2, 6], [4, 13], [0, 8.8], [1, 6.8], [4, 3.6], [2, 12]], 11) },
  { from: [496, 145.5], room: 1.1, floes: again([[1, 19], [4, 4], [2, 23], [0, 7], [3, 26], [1, 12], [4, 17]], 9) },
  { from: [496, 157.1], room: 0.6, floes: again([[3, 8], [4, 4], [2, 12], [4, 9], [3, 6], [4, 13]], 19) },
];

/** When the camera is higher than this (metres), nobody could tell what ice and wet road reflect. */
const MIRROR_TOP = 130;

/** Metres from the camera: from here on the light version of a model does, then the lightest, and in the end nothing. */
export const REACH: readonly (readonly [RegExp, Kind['reach']])[] = [
  [/^trees\//, [100, 330, Infinity]],
  [/^people\//, [54, 190, 900]],
  [/^vehicles\//, [92, 250, Infinity]],
  [/^street\/(avenue|pavement|streetlight|traffic|arch|string|festoon)/, [104, 260, Infinity]],
  [/^(street|water)\//, [104, 260, 560]],
  [/^(park|yard|lake)\//, [104, 320, 750]],
  [/^(skyline|towers)\//, [104, 380, Infinity]],
  [/./, [104, 300, Infinity]],
];

const UP = new Vector3(0, 1, 0);

/** Where a thing stands, with the height of the ground under it if the plan does not say. */
export function stand({ x, z, turn, y, size = 1, stretch = 1, flip = false }: Spot, land: Land): Matrix4 {
  const spin = new Quaternion().setFromAxisAngle(UP, (turn * Math.PI) / 180);
  return new Matrix4().compose(new Vector3(x, y ?? land.height(x, z) - 0.03, z), spin, new Vector3(size * stretch * (flip ? -1 : 1), size, size));
}

/** Reeds and rocks where the banks are open: along the river in the west, and round the lake. */
function riverside(shore: Shore): Spot[] {
  const out: Spot[] = [];
  /** From a place in the water towards the land, as far as its edge. */
  const ashore = (x: number, z: number, dx: number, dz: number, n: number): void => {
    while (shore.at(x, z).out > 0.1) [x, z] = [x + 0.4 * dx, z + 0.4 * dz];
    out.push({ model: `water/${['reeds_wide', 'reeds_tuft', 'rock_single', 'reeds_wide', 'rock_pair'][n % 5]!}`, x: x - 0.4 * dx, z: z - 0.4 * dz, turn: 360 * chance(n, 1), y: WATER_LEVEL });
  };
  for (let n = 0, x = -540; x < STREETS_X[3]! - EDGE - 6; n += 1, x += 7 + 9 * chance(n)) {
    ashore(x, 140 + (x < TOWN[0] ? 0.8 * (TOWN[0] - x) : 0), 0, 1, n);
    if (x < TOWN[0] - 8) ashore(x, 140 + 0.8 * (TOWN[0] - x), 0, -1, n + 1);
  }
  for (let n = 0, x = 480; x < 640; n += 1, x += 7 + 9 * chance(n, 2)) for (const way of [-1, 1]) ashore(x, 140 + 0.52 * (x - 480), 0, way, n);
  for (let n = 0, turn = 0; turn < 360; n += 1, turn += 5 + 8 * chance(n, 3)) ashore(-345, 243, Math.sin((turn * Math.PI) / 180), Math.cos((turn * Math.PI) / 180), n);
  RIVER.rocks?.forEach(([x, z, radius], n) => {
    out.push({ model: `water/${radius > 1.15 ? 'rock_group' : 'rock_pair'}`, x, z, turn: 360 * chance(n, 4), y: WATER_LEVEL - 0.08, size: radius > 1.15 ? 1.25 : 1 });
  });
  return out;
}

/** The quay walls along the promenades, with their railings; none where a bridge begins. */
function quays(): Spot[] {
  const out: Spot[] = [];
  const isBridge = (x: number): boolean => BRIDGES.some((bridge) => Math.abs(x - bridge.x) < EDGE);
  for (const [z, from, turn, inn] of [[QUAYS[0], TOWN[0], 0, -0.22], [QUAYS[1], FAR_QUAY_WEST, 180, 0.22]] as const) {
    const count = Math.round((TOWN[2] - from) / 4);
    for (let i = 0; i < count; i += 1) {
      const x = from + 4 * i + 2;
      out.push({ model: 'water/quay_straight', x, z, turn, y: 0 });
      if (!isBridge(x)) out.push({ model: 'street/fence_iron', x, z: z + inn, turn, y: 0 });
    }
  }
  return out;
}

/** The bridges, each over its own part of the river: the towers and cables of the longest are seen from downtown. */
const BRIDGES: readonly Spot[] = ([[3, 'truss'], [6, 'stone'], [8, 'cables'], [10, 'truss']] as const).map(([line, id]) => ({ model: `bridges/bridge_${id}`, x: STREETS_X[line]!, z: 0.5 * (QUAYS[0] + QUAYS[1]), turn: 0, y: 0 }));

/** One thing that has a place of its own. */
export interface Standing extends Copy, Placed {}

export interface City {
  readonly root: Group;
  readonly land: Land;
  readonly chunks: Chunks;
  /** All that has a place of its own, for its lamps and the shade on the ground. */
  readonly placed: readonly Placed[];
  /** The tall buildings of downtown: the wind blows powder off their roofs. */
  readonly towers: readonly Placed[];
  /** The traffic lights and the people who stand about: their parts move, so life.ts draws them. */
  readonly signals: readonly Standing[];
  readonly standing: readonly Standing[];
  /** A model by its name (family/model), in all its versions. */
  kind(id: string): Kind;
  /** Bring in what the first picture can do without. `pause`: called between two small steps, and waited for. */
  finish(pause?: () => Promise<void>): Promise<void>;
  /** All there is of the world: what shadows fall on. */
  readonly bounds: Box3;
  /** Moves what drifts on the river, if that is in view. `time`: seconds, `view`: what the camera sees of the ground (x0, z0, x1, z1), `eye`: where it is, `reach`: see Renderer. */
  update(time: number, view: readonly [number, number, number, number], eye: Vector3, reach: QualityPreset['reach']): void;
  /** The height that should be a mirror for this view: the water if there is some to see, or else the road. From high up, nothing. */
  mirrorLevel(camera: PerspectiveCamera): number | null;
}

/** Put the models into memory that are there and not in it yet. The nearer ones hide the others, so they are drawn first. */
const NEAR = (things: Stock): Generator<void, Group> => things.shelving([0], (material, flat) => cityMade(material, false, flat));
const AFAR = (things: Stock): Generator<void, Group> => things.shelving([1, 2], (material, flat) => cityMade(material, true, flat));

/** A few trees in all the materials that the city has: enough to have their shaders made. */
function rehearsal(trees: readonly Object3D[]): Object3D {
  const copies = trees.flatMap((tree) => [false, true].map((flat): Copy => ({ kind: { looks: [tree, tree, tree], reach: [1, 2, 3], flat }, matrix: new Matrix4() })));
  const things = new Stock('Rehearsal', copies);
  for (const work of [NEAR(things), AFAR(things)]) while (!work.next().done);
  return new Group().add(things.group, new Movers(copies).group);
}

/**
 * The city as it is at the start: near the place where the game begins it is all there, and from further off
 * in the lightest version. finish() brings the rest.
 *
 * `compile`: has shaders made in the background. `reached`: called with the share of the work that is done (0 to 1), and waited for.
 */
export async function makeCity(renderer: WebGLRenderer, assets: Assets, dress: (root: Object3D) => void, sources: Record<string, LoadedModel['source']>, compile: (root: Object3D) => void, reached: (share: number) => Promise<void>): Promise<City> {
  const models = new Map<string, Object3D>();
  const take = async (file: string): Promise<void> => {
    const { root, source } = await assets.model(file);
    sources[file] = source;
    for (const model of root.children) {
      models.set(`${file}/${model.name}`, model);
      model.name = model.name.replace(/_(far|least)$/, ''); // all versions of a model go by its own name
    }
  };
  // Shaders, water and land do not have to wait for the models.
  const [trees, ...others] = FIRST_FILES;
  await take(trees!);
  const stage = rehearsal([...models.values()]);
  const banks = makeBanks();
  for (const root of [stage, banks.group]) {
    dress(root);
    compile(root);
  }
  const loaded = Promise.all(others.map(take));
  await reached(0);
  const land = new Land();
  const { shore } = land;
  const rest = new Group();
  rest.add(makeWater(renderer, shore, WATER_FIELD, 1));
  dress(rest);
  compile(rest);
  await reached(0.2);
  // The land wears the snow of the models.
  let snow: Material | null = null;
  stage.traverse((object) => {
    if (object.name === 'Rehearsal:M_Snow') snow = (object as Mesh).material as Material;
  });
  if (!snow) throw new Error('No model of the city has any snow on it.');
  const country = layCountry(land, snow);
  dress(country.group);
  for (const low of [country, banks]) low.group.traverse((object) => (object.castShadow = false));
  await reached(0.6);
  await loaded;

  const kinds = new Map<string, Kind>();
  const looksOf = (id: string): Kind['looks'] => {
    const [family, name] = id.split('/');
    return [id, `${family}_far/${name}_far`, `${family}_least/${name}_least`].map((one) => models.get(one) ?? null);
  };
  const kind = (id: string): Kind => {
    const known = kinds.get(id);
    if (known) return known;
    const looks = looksOf(id);
    if (!looks.some((model) => model)) throw new Error(`The city has no model ${id}.`);
    const made: Kind = { looks, reach: REACH.find(([test]) => test.test(id))![1], flat: /^street\/(avenue|pavement)/.test(id) };
    kinds.set(id, made);
    return made;
  };
  const put = (spot: Spot): Standing => {
    const own = kind(spot.model);
    const parked = spot.model.startsWith('vehicles/');
    return { kind: own, model: own.looks[2] ?? own.looks[0]!, matrix: stand(spot, land), paint: (spot.paint ?? 0) + (parked ? PARKED : 0), panes: Math.floor(10 * chance(spot.x, spot.z, 31)) };
  };
  const streets = streetSpots();
  const isSignal = ({ model }: Spot): boolean => model === 'street/traffic_light';
  const signals = streets.filter(isSignal).map(put);
  const standing = standingPeople().map(put);
  const spots = [...streets.filter((spot) => !isSignal(spot)), ...KERB_CARS, ...blockSpots(), ...BRIDGES, ...quays(), ...riverside(shore), ...woods()];
  const placed = spots.map(put);

  const things = new Stock('Things', placed);
  const shelve = async (pause?: () => Promise<void>): Promise<void> => {
    for (const work of [NEAR(things), AFAR(things)]) {
      let step = work.next();
      for (; !step.done; step = work.next()) await pause?.();
      dress(step.value);
    }
  };
  await shelve();
  const smoke = makeSmoke(placed);
  const chunks = new Chunks(things, [country, banks], placed, smoke.lower);

  const root = new Group();
  root.name = 'City';
  const floes = new Floes(FLOES.map(([name]) => kind(`water/${name}`)), shore, FLOE_LANES, FLOE_FIELD);
  rest.add(smoke.points, floes.group);
  dress(rest);
  rest.traverse((object) => (object.castShadow = false)); // water hides nothing, and floes drift while the shadows of the city stay as they are (moon.ts)
  root.add(chunks.group, rest);

  return {
    root,
    land,
    chunks,
    placed: [...placed, ...signals, ...standing],
    towers: placed.filter((_, n) => /^(towers|skyline)/.test(spots[n]!.model)),
    signals,
    standing,
    kind,
    finish: async (pause) => {
      const files = LATER_FILES.map((file) => ({ file, bytes: fileOf(modelUrl(`${file}.glb`)) }));
      for (const { file, bytes } of files) {
        await bytes;
        await take(file);
        await pause?.();
      }
      for (const [id, { looks }] of kinds) looks.splice(0, looks.length, ...looksOf(id));
      await shelve(pause);
    },
    bounds: new Box3(new Vector3(RIM[0], -1, RIM[1]), new Vector3(RIM[2], chunks.top(-Infinity, -Infinity, Infinity, Infinity), RIM[3])),
    update: (time, [x0, z0, x1, z1], eye, reach) => {
      const [x, z, wide, deep] = FLOE_FIELD;
      if (x0 < x + wide && x1 > x && z0 < z + deep && z1 > z) floes.update(time, eye, reach);
    },
    mirrorLevel: (camera) => (camera.position.y > MIRROR_TOP ? null : waterInView(camera, WATER_LEVEL, (x, z) => shore.at(x, z).out > 0.3) > 0.12 ? WATER_LEVEL : ROAD_LEVEL),
  };
}

/** The part of the ground that gets a map of its shade: the town with a rim of the country round it. */
export const SHADE_FIELD: Vector4Tuple = [TOWN[0] - 24, TOWN[1] - 24, TOWN[2] - TOWN[0] + 48, TOWN[3] - TOWN[1] + 48];
/** Where low mist lies: over the town and the river. */
export const MIST_FIELD: Vector4Tuple = [TOWN[0] - 60, TOWN[1] - 40, TOWN[2] - TOWN[0] + 120, TOWN[3] - TOWN[1] + 80];
