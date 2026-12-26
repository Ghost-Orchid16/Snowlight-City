/**
 * More colours for the same models (Phase 1): every copy in stock.ts may wear one of a few colour schemes, and
 * no other model is needed for it. A scheme swaps palette swatches: brick for brick, door for door, coat for
 * coat. As a swatch also says what it is made of (surfaces.ts), a wall that turns from brick to brownstone gets
 * its pattern too. The vertex shader does it, by moving the corners of a model to another swatch.
 */
import { DataTexture, RedIntegerFormat, UnsignedByteType, type IUniform } from 'three';
import { swatch } from './palette';

/** Colours that may stand in for each other, and how many places further on each scheme takes them. */
const GROUPS: readonly (readonly [step: number, names: readonly string[]])[] = [
  [1, ['brick_red', 'brick_buff', 'brick_brown', 'brick_orange', 'brick_cream', 'brick_butter']],
  [1, ['brownstone', 'limestone', 'sandstone', 'granite']],
  [1, ['brownstone_dark', 'limestone_dark']],
  [1, ['siding_white', 'siding_sky', 'siding_sage', 'siding_butter', 'siding_barn', 'siding_mint', 'siding_navy', 'siding_coral', 'siding_teal']],
  [1, ['shingle_grey', 'shingle_brown', 'shingle_green', 'shingle_red']],
  [2, ['door_green', 'paint_navy', 'door_red', 'paint_teal', 'paint_plum', 'sign_green', 'paint_barn']],
  [2, ['paint_mint', 'paint_peach', 'paint_sky', 'paint_butter', 'paint_sage']],
  [2, ['paint_coral', 'paint_mustard', 'paint_tomato', 'paint_ochre', 'paint_slate_blue']],
  [1, ['awning_red', 'awning_blue', 'awning_green']],
  [1, ['glass_spandrel', 'cold_slate']],
  [1, ['car_red', 'car_silver', 'car_blue', 'car_cream', 'car_teal', 'car_green']],
  [2, ['coat_red', 'coat_blue', 'coat_camel', 'coat_green', 'coat_grey', 'coat_burgundy', 'coat_mustard']],
  [1, ['knit_red', 'knit_navy', 'knit_yellow', 'knit_blue', 'knit_cream']],
];

/** How many schemes there are, the model's own colours included: that is number 0. */
export const PAINTS = 6;
/** The same once more for cars that are parked: their lamps are off. */
export const PARKED = PAINTS;
const DARK = { headlight: 'chrome', taillight: 'fire_red', beacon_amber: 'awning_yellow' } as const;

function sheet(): DataTexture {
  const data = new Uint8Array(256 * 2 * PAINTS);
  for (let row = 0; row < 2 * PAINTS; row += 1) {
    const own = data.subarray(256 * row, 256 * (row + 1));
    own.set(own.map((_, i) => i));
    for (const [step, names] of GROUPS) names.forEach((name, i) => (own[swatch(name).index] = swatch(names[(i + step * (row % PAINTS)) % names.length]!).index));
    if (row >= PARKED) for (const [lamp, glass] of Object.entries(DARK)) own[swatch(lamp).index] = swatch(glass).index;
  }
  const texture = new DataTexture(data, 256, 2 * PAINTS, RedIntegerFormat, UnsignedByteType);
  texture.internalFormat = 'R8UI';
  texture.name = 'Paints';
  texture.needsUpdate = true;
  return texture;
}
let made: DataTexture | null = null;
export const paintUniform = (): IUniform<DataTexture> => ({ value: (made ??= sheet()) });

/** Vertex shader of everything that wears the palette. The numbers of a copy come from stock.ts. */
export const PAINT_PARS = /* glsl */ `
#ifdef USE_BATCHING
uniform highp usampler2D paintSheet;
#endif
`;
export const PAINT_MAIN = /* glsl */ `
#ifdef USE_BATCHING
if ( batchingOwn.x > 0.0 ) {
  ivec2 paintFrom = ivec2( vMapUv * 16.0 );
  int paintTo = int( texelFetch( paintSheet, ivec2( 16 * paintFrom.y + paintFrom.x, int( batchingOwn.x ) ), 0 ).r );
  vMapUv += vec2( ( paintTo & 15 ) - paintFrom.x, ( paintTo >> 4 ) - paintFrom.y ) / 16.0;
}
#endif
`;
