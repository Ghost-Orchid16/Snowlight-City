/**
 * Puts up the city (Phase 1): everything that layout.ts and blocks.ts list, on the land of land.ts, by the
 * river with its ice floes. chunks.ts decides how much of it is drawn in detail.
 *
 *   ?view=city             as the game begins: its own angles, distance and place (the default)
 *   ?view=city-near        close enough to see faces
 *   ?view=city-whole       the whole town
 *   ?view=city-<place>     closer looks: square, park, shops, rows, homes, downtown, church, river, street, roofs
 */
import { Box3, BufferAttribute, Group, Matrix4, Mesh, Quaternion, Vector3, type Material, type Object3D, type PerspectiveCamera, type Vector4Tuple, type WebGLRenderer } from 'three';
import { CAMERA } from '../config/game';
import type { Assets, LoadedModel } from '../core/assets';
import { waterInView } from '../core/mirror';
import { makeBanks } from './banks';
import { merge, type Placed, type Standing } from './batch';
import { blockSpots, standingPeople } from './blocks';
import { Chunks, QUARTERS, quarterAt } from './chunks';
import { Floes, type LanePlan } from './floes';
import { Land, layCountry, QUAY, RIM, TOWN, WATER_FIELD, woods } from './land';
import { PARKED_SPOTS, ROAD_LEVEL, START, STREETS_X, streetSpots, type Spot } from './layout';
import { swatchPlace } from './palette';
import { WATER_LEVEL, type Shore } from './shore';
import { makeSmoke } from './smoke';
import { fromAfar } from './surfaces';
import type { TableView } from './table';
import { makeWater } from './water';

const [X, Z] = START;
const { yawDeg: yaw, pitchDeg: pitch, fovDeg: fov, defaultDistance } = CAMERA;

export const CITY_VIEWS: Record<string, TableView> = {
  city: { target: [X - 4, 0, Z - 6.6], yaw, pitch, distance: defaultDistance, fov },
  'city-near': { target: [7, 0, 25], yaw, pitch: 48, distance: 30, fov },
  'city-whole': { target: [0, 0, 2], yaw, pitch: 60, distance: 600, fov },
  'city-half': { target: [-20, 0, 10], yaw, pitch: 57, distance: 190, fov },
  'city-square': { target: [-40.6, 2, 0], yaw, pitch: 44, distance: 62, fov },
  'city-park': { target: [-113, 0, 2], yaw, pitch: 48, distance: 66, fov },
  'city-shops': { target: [30, 2.5, 26], yaw: 14, pitch: 24, distance: 46, fov },
  'city-rows': { target: [112, 5, 18], yaw: -24, pitch: 30, distance: 50, fov },
  'city-homes': { target: [-106, 0, -58], yaw, pitch: 45, distance: 72, fov },
  'city-downtown': { target: [34, 14, -58], yaw, pitch: 34, distance: 128, fov },
  'city-church': { target: [97, 6, 84], yaw, pitch: 34, distance: 76, fov },
  'city-river': { target: [-20, 0, 112], yaw: 24, pitch: 26, distance: 70, fov },
  'city-street': { target: [-3, 2.4, 31], yaw: -68, pitch: 9, distance: 30, fov: 34 },
  'city-roofs': { target: [20, 8, 0], yaw: 60, pitch: 18, distance: 120, fov: 30 },
};

/** Floes from the largest to the smallest, with half their width in metres. */
export const FLOES = [['ice_floe_a', 1.1], ['ice_floe_b', 0.8], ['ice_floe_c', 0.57], ['ice_floe_d', 0.41], ['ice_floe_e', 0.22]] as const;
/** Where they drift: x, z, width, depth. They come up before the town, and sink behind it. */
export const FLOE_FIELD: Vector4Tuple = [-238, 96, 476, 84];
const again = (floes: LanePlan['floes'], times: number): LanePlan['floes'] => Array.from({ length: times }, () => floes).flat();
/** The lanes that they drift down in, from the quay to the far bank (npm run check:water). */
export const FLOE_LANES: readonly LanePlan[] = [
  { from: [236, 130.4], room: 0.6, floes: again([[3, 7.2], [4, 3.9], [4, 10.4], [3, 5.2], [3, 13], [4, 2.8], [4, 5.6], [3, 14], [3, 4.8], [4, 11]], 6) },
  { from: [236, 134.5], room: 1.1, floes: again([[1, 8.8], [2, 5.2], [1, 15], [3, 4.2], [2, 11], [0, 6.8], [4, 13], [2, 6], [1, 11], [3, 9]], 5) },
  { from: [236, 140.5], room: 1.1, floes: again([[0, 11], [3, 5], [1, 17], [2, 6], [4, 14], [1, 7], [3, 12]], 6) },
  { from: [236, 148], room: 1.1, floes: again([[0, 9.2], [3, 4.4], [1, 12], [2, 6], [4, 13], [0, 8.8], [1, 6.8], [4, 3.6], [2, 12]], 5) },
  { from: [236, 155.5], room: 0.6, floes: again([[3, 8], [4, 4], [2, 12], [4, 9], [3, 6], [4, 13]], 8) },
];

/** When the camera is higher than this (metres), nobody could tell what ice and wet road reflect. */
const MIRROR_TOP = 130;

/** What a parked car's lamps look like when they are off. */
const DARK: Record<number, string> = { 20: 'chrome', 21: 'fire_red', 22: 'awning_yellow' };

/** The same model with its lamps off. */
function parked(model: Object3D): Object3D {
  const out = model.clone(true);
  out.traverse((object) => {
    const mesh = object as Mesh;
    const part = mesh.geometry?.getAttribute('_part');
    if (!mesh.isMesh || !part || (mesh.material as Material).name !== 'M_Palette') return;
    const uv = mesh.geometry.getAttribute('uv');
    const next = new Float32Array(2 * uv.count);
    for (let i = 0; i < uv.count; i += 1) {
      const off = DARK[Math.round(part.getX(i))];
      next.set(off ? swatchPlace(off) : [uv.getX(i), uv.getY(i)], 2 * i);
    }
    mesh.geometry = mesh.geometry.clone().setAttribute('uv', new BufferAttribute(next, 2));
  });
  return out;
}

const UP = new Vector3(0, 1, 0);

/** Where a thing stands, with the height of the ground under it if the plan does not say. */
export function stand({ x, z, turn, y, size = 1, stretch = 1 }: Spot, land: Land): Matrix4 {
  const spin = new Quaternion().setFromAxisAngle(UP, (turn * Math.PI) / 180);
  return new Matrix4().compose(new Vector3(x, y ?? land.height(x, z) - 0.03, z), spin, new Vector3(size * stretch, size, size));
}

/** Reeds and rocks along the far bank of the river, and a few in it. */
function riverside(shore: Shore): Spot[] {
  const out: Spot[] = [];
  const lot = (n: number): number => {
    const v = Math.sin(n * 91.7 + 3.1) * 43758.5453;
    return v - Math.floor(v);
  };
  for (let n = 0, x = -226; x < 226; n += 1, x += 7 + 9 * lot(n)) {
    let z = 175;
    while (z > 120 && shore.at(x, z).out < 0.1) z -= 0.4;
    out.push({ model: `water/${['reeds_wide', 'reeds_tuft', 'rock_single', 'reeds_wide', 'rock_pair'][n % 5]!}`, x, z: z + 0.3, turn: 360 * lot(n + 0.5), y: WATER_LEVEL });
  }
  for (const [model, x, z, turn, down] of [['rock_group', 66, 127, 30, 0.1], ['rock_pair', -22.5, 118.6, 130, 0.08], ['rock_group', -104, 131.5, 210, 0.05], ['rock_pair', 131, 121.5, 60, 0.08]] as const) {
    out.push({ model: `water/${model}`, x, z, turn, y: WATER_LEVEL - down, size: model === 'rock_group' ? 1.25 : 1 });
  }
  return out;
}

/** The quay wall along the promenade, with its railings. */
function quay(): Spot[] {
  const out: Spot[] = [];
  for (let x = TOWN[0] + 2; x < TOWN[2]; x += 4) {
    out.push({ model: 'water/quay_straight', x, z: QUAY, turn: 0, y: 0 }, { model: 'street/fence_iron', x, z: QUAY - 0.22, turn: 0, y: 0 });
  }
  return out;
}

export interface City {
  readonly root: Group;
  readonly land: Land;
  readonly chunks: Chunks;
  /** All that has a place of its own, for its lamps and the shade on the ground. */
  readonly placed: readonly Standing[];
  /** The traffic lights and the people who stand about: their parts move, so life.ts draws them. */
  readonly signals: readonly Standing[];
  readonly standing: readonly Standing[];
  /** A model by its name (family/model), with its light version. */
  model(id: string): Omit<Standing, 'matrix'>;
  /** All there is of the world: what shadows fall on. */
  readonly bounds: Box3;
  /** Moves what drifts on the river. `time`: seconds. */
  update(time: number): void;
  /** The height that should be a mirror for this view: the water if there is some to see, or else the road. From high up, nothing. */
  mirrorLevel(camera: PerspectiveCamera): number | null;
}

const FAMILIES = ['rowhouses', 'houses', 'shops', 'civic', 'towers', 'apartments', 'street', 'trees', 'vehicles', 'people'] as const;

export async function makeCity(renderer: WebGLRenderer, assets: Assets, dress: (root: Object3D) => void, sources: Record<string, LoadedModel['source']>): Promise<City> {
  const files = [...FAMILIES.flatMap((family) => [family, `${family}_far`]), 'water'];
  const loaded = await Promise.all(files.map((file) => assets.model(file)));
  const models = new Map<string, Object3D>();
  for (const { name, root, source } of loaded) {
    sources[name] = source;
    for (const model of root.children) models.set(`${name}/${model.name}`, model);
  }
  const near = (id: string): Object3D => {
    const model = models.get(id);
    if (!model) throw new Error(`The city has no model ${id}.`);
    return model;
  };
  const afar = (id: string): Object3D | undefined => models.get(id.replace('/', '_far/') + '_far');

  const land = new Land();
  const { shore } = land;
  const model = (id: string): Omit<Standing, 'matrix'> => ({ model: near(id), far: afar(id) });
  const put = (spot: Spot): Standing => ({ ...model(spot.model), matrix: stand(spot, land) });
  const streets = streetSpots();
  const isRoad = ({ model: id }: Spot): boolean => id.startsWith('street/avenue_');
  const isSignal = ({ model: id }: Spot): boolean => id === 'street/traffic_light';
  const signals = streets.filter(isSignal).map(put);
  const standing = standingPeople().map(put);

  const off = new Map<Object3D, Object3D>();
  const dark = (car: Object3D | undefined): Object3D | undefined => {
    if (!car) return undefined;
    const known = off.get(car) ?? parked(car);
    off.set(car, known);
    return known;
  };
  const isCar = ({ model: id }: Spot): boolean => id.startsWith('vehicles/');
  const cars = [...PARKED_SPOTS, ...blockSpots().filter(isCar)];
  const placed: Standing[] = [
    ...[...streets.filter((spot) => !isRoad(spot) && !isSignal(spot)), ...blockSpots().filter((spot) => !isCar(spot)), ...quay(), ...riverside(shore), ...woods(land)].map(put),
    ...cars.map(put).map((car) => ({ model: dark(car.model)!, far: dark(car.far), matrix: car.matrix })),
  ];

  const root = new Group();
  root.name = 'City';
  const chunks = new Chunks(placed, fromAfar);
  root.add(chunks.group);

  // The roads are a few flat pieces: they are always there, each quarter as one.
  const roads: Placed[][] = Array.from({ length: QUARTERS }, () => []);
  for (const spot of streets.filter(isRoad)) roads[quarterAt(spot.x, spot.z)]!.push(put(spot));
  root.add(merge(roads, 'Roads').group);

  // The land wears the snow of the models.
  let snow: Material | null = null;
  chunks.group.traverse((object) => {
    if ((object as Mesh).isMesh && object.name === 'Near:M_Snow') snow = (object as Mesh).material as Material;
  });
  if (!snow) throw new Error('No model of the city has any snow on it.');
  const ground = layCountry(land).map((geometry) => [{ model: new Mesh(geometry, snow!), matrix: new Matrix4() }]);
  const country = merge(ground, 'Land').group;
  const banks = makeBanks();
  root.add(country, banks, makeSmoke(placed));

  root.add(makeWater(renderer, shore, WATER_FIELD, 2));
  const floes = new Floes(FLOES.map(([name]) => near(`water/${name}`)), shore, FLOE_LANES, FLOE_FIELD);
  root.add(floes.group);
  dress(root);
  for (const low of [country, banks]) low.traverse((object) => (object.castShadow = false));

  const bounds = new Box3(new Vector3(RIM[0], -1, RIM[1]), new Vector3(RIM[2], Math.max(...chunks.quarters.map(({ box }) => (box.isEmpty() ? 0 : box.max.y))), RIM[3]));
  return {
    root,
    land,
    chunks,
    placed: [...placed, ...signals, ...standing, ...roads.flat()],
    signals,
    standing,
    model,
    bounds,
    update: (time) => floes.update(time),
    mirrorLevel: (camera) => (camera.position.y > MIRROR_TOP ? null : waterInView(camera, WATER_LEVEL, (x, z) => shore.at(x, z).out > 0.3) > 0.12 ? WATER_LEVEL : ROAD_LEVEL),
  };
}

/** The part of the ground that gets a map of its shade: the town with a rim of the country round it. */
export const SHADE_FIELD: Vector4Tuple = [TOWN[0] - 32, TOWN[1] - 32, TOWN[2] - TOWN[0] + 64, QUAY - TOWN[1] + 34];
/** Where low mist lies: over the town and the river. */
export const MIST_FIELD: Vector4Tuple = [STREETS_X[0] - 60, TOWN[1] - 40, STREETS_X[4] - STREETS_X[0] + 120, QUAY - TOWN[1] + 84];
