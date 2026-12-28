/**
 * The sample board (review only): one sample of every finish, drawn by the same code as on the models.
 *
 *   ?view=cat-samples-<n>   page 0 walls, 1 roofs and wood, 2 ground, 3 paint and metal, 4 cloth, 5 the rest
 */
import {
  BufferAttribute,
  ConeGeometry,
  CylinderGeometry,
  DataTexture,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  SRGBColorSpace,
  type BufferGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import paletteJson from '../../blender/palette.json';
import { swatch, swatchColor } from './palette';

// Life size, in metres, standing on the ground like every asset. The slabs lie where a car's wheels pass.
const wall = (): BufferGeometry => new RoundedBoxGeometry(1.7, 1.7, 0.2, 3, 0.03).translate(0, 0.85, 0);
const slab = (): BufferGeometry => new RoundedBoxGeometry(2.6, 0.08, 2.6, 3, 0.02).translate(0, 0.04, 1.9);
const ball = (): BufferGeometry => new SphereGeometry(0.16, 72, 48).translate(0, 0.16, 0);
const pot = (): BufferGeometry => new CylinderGeometry(0.15, 0.11, 0.3, 48).translate(0, 0.15, 0);
const log = (): BufferGeometry => new CylinderGeometry(0.12, 0.13, 0.32, 48).translate(0, 0.16, 0);
const cone = (): BufferGeometry => new ConeGeometry(0.16, 0.34, 48).translate(0, 0.17, 0);

const BOARD: readonly (readonly [string, () => BufferGeometry])[] = [
  ['brick_red', wall], ['siding_sky', wall], ['limestone', wall], ['brownstone', wall], ['granite', wall], ['concrete', wall],
  ['shingle_green', wall], ['roof_slate', wall], ['copper_green', wall], ['tar_black', wall], ['wood_planks', wall], ['wood_brown', wall],
  ['snow', slab], ['asphalt', slab], ['asphalt_crossing', slab], ['road_line_yellow', slab], ['concrete_light', slab], ['granite_kerb', slab],
  ['door_green', ball], ['taxi_yellow', ball], ['iron_black', ball], ['steel', ball], ['chrome', ball], ['gold_trim', ball],
  ['awning_red', ball], ['coat_red', ball], ['fleece_cream', ball], ['knit_navy', ball], ['jeans_blue', ball], ['boot_brown', ball],
  ['hair_auburn', ball], ['skin_mid', ball], ['terracotta', pot], ['bark_brown', log], ['birch_white', log], ['fir_green', cone],
];

/** The palette as the models carry it: one texel per colour. */
function paletteTexture(): DataTexture {
  const { size, swatches } = paletteJson;
  const data = new Uint8Array(size * size * 4);
  swatches.forEach(({ hex }, index) => data.set([1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).concat(255), 4 * index));
  const texture = new DataTexture(data, size, size);
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function makeSampleBoard(): Group {
  const board = new Group();
  board.userData.gap = 0.16; // the space between two samples, as a share of their width (catalogue.ts)
  const painted = new MeshStandardMaterial({ name: 'M_Palette', map: paletteTexture() });
  const snowy = new MeshStandardMaterial({ name: 'M_Snow', color: swatchColor('snow'), roughness: 0.9 });
  const { size } = paletteJson;
  for (const [name, shape] of BOARD) {
    const geometry = shape();
    const { index } = swatch(name);
    const uv = new Float32Array(2 * geometry.getAttribute('position').count);
    for (let i = 0; i < uv.length; i += 2) uv.set([((index % size) + 0.5) / size, (Math.floor(index / size) + 0.5) / size], i);
    geometry.setAttribute('uv', new BufferAttribute(uv, 2));
    const sample = new Mesh(geometry, name === 'snow' ? snowy : painted);
    sample.name = name;
    board.add(sample);
  }
  return board;
}
