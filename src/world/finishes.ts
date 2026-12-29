/**
 * What everything is made of, from close by (look steps 2 and 5): brick and mortar, shingles, brushed paint,
 * wool, drifted snow. The graphics card draws it all from code when the game starts, one square picture for
 * each recipe in blender/palette.json and a few more for the ground. There are no image files.
 *
 * So a pixel of the city looks into one picture, however many bricks are on it, and from afar the smaller
 * copies of the picture even out by themselves: nothing shimmers. Every picture goes on without a seam.
 *
 *   red          how light it is: 0.5 as its colour is, every quarter more doubles that (joints are dark, and no two bricks alike)
 *   green        brick: how much of it is mortar. Elsewhere how warm it is: 0.5 as its colour is
 *   blue, alpha  how the surface leans, to the right and upwards: 0.5 not at all
 *
 * Snow has its hollows in red and the light of its grains in green. Slush and ice have no lean: see EARTH.
 */
import {
  LinearFilter,
  LinearMipmapLinearFilter,
  MathUtils,
  RepeatWrapping,
  ShaderMaterial,
  Vector2,
  Vector4,
  WebGLArrayRenderTarget,
  type IUniform,
  type Texture,
  type WebGLRenderer,
} from 'three';
import paletteJson from '../../blender/palette.json';
import { drawFull, prepareFull } from '../core/fullScreen';
import { noiseSheet, SHEET_PARS } from './noiseSheet';

export interface Recipe {
  readonly unit?: readonly number[];
  readonly joint?: number;
  readonly bevel?: number;
  readonly depth?: number;
  readonly tones?: number;
  readonly warm?: number;
  readonly clouds?: number;
  readonly grain?: number;
  readonly fibres?: number;
  readonly chips?: number;
  readonly sheet?: number;
  readonly along?: boolean;
  readonly worn?: number;
  readonly gloss?: number;
  readonly bump?: number;
  readonly sheen?: number;
  readonly mirror?: number;
}

export const RECIPES = Object.entries<Recipe>(paletteJson.surfaces.recipes);

/** Texels each way. */
const SIZE = 512;
/** Metres: the pictures of the ground. Crystals have no size of their own: snow.ts lays them on so that they are as large from everywhere. */
const GROUND = { snow: 7, trodden: 4.7, slush: 8, crystals: 1, ice: 9, plates: 8.06 } as const;

/** `SURF_BRICK 1` and so on: the shader's names for the patterns, which are also the numbers of their pictures. */
export const KINDS = RECIPES.map(([name], kind) => `#define SURF_${name.toUpperCase()} ${kind}`).join('\n');

/**
 * How much of a wall a picture shows. Bricks, blocks and boards: whole ones, in rows that repeat after two or
 * three, about 4.8 metres each way (bricks less, or they would blur). Everything else: one sheet of noise.
 */
export function tileOf(name: string, { unit, sheet = 1 }: Recipe): { size: [number, number]; units: [number, number] } {
  if (!unit) return { size: [sheet, sheet], units: [0, 0] };
  const [wide, tall] = unit as [number, number];
  const rows = Math.min(36, 6 * Math.round(4.8 / tall / 6));
  const across = Math.max(1, Math.round((rows * tall) / wide));
  const size: [number, number] = [across * wide, rows * tall];
  return { size: name === 'planks' ? [size[1], size[0]] : size, units: [across, rows] }; // planks stand up
}

const FINISH = /* glsl */ `
${KINDS}
${SHEET_PARS}
uniform int kind;
uniform vec4 mixes; // clouds, grain, fibres, chips
uniform vec4 make; // a unit's width and height, half its joint, its bevel (metres)
uniform vec4 more; // how deep its joints are, how much the units differ, the relief of the grain, sheets to a metre (below 0: fibres along)
uniform vec2 tile; // metres
uniform vec2 units; // how many there are, across and up
varying vec2 vUv;

float lot( vec2 p ) {
  p = fract( p * vec2( 123.34, 456.21 ) );
  p += dot( p, p + 45.32 );
  return fract( p.x * p.y );
}

// Which unit (brick, block, board or tile) a point belongs to (xy), and where on it that is (zw, 0 to 1).
vec4 unitAt( vec2 p ) {
  if ( kind == SURF_PLANKS ) p = p.yx;
  vec2 q = p / make.xy;
  float row = mod( floor( q.y ), units.y );
  if ( kind == SURF_BRICK ) q.x += 0.5 * mod( row, 2.0 );
  else if ( kind == SURF_SHINGLE || kind == SURF_SLATE ) q.x += 0.5 * mod( row, 2.0 ) + 0.27 * lot( vec2( row, 3.0 ) );
  else if ( kind == SURF_SIDING || kind == SURF_PLANKS ) q.x += lot( vec2( row, 3.0 ) );
  else q.x += 0.37 * mod( row, 3.0 );
  return vec4( mod( floor( q.x ), units.x ), row, fract( q ) );
}

// How high a point of a unit stands: 0 deep in the joint, 1 on top.
float unitHigh( vec2 p ) {
  vec4 unit = unitAt( p );
  vec2 soft = kind == SURF_PLANKS ? tile.yx / ${SIZE.toFixed(1)} : tile / ${SIZE.toFixed(1)}; // edges are a texel wide
  vec2 rim = clamp( ( min( unit.zw, 1.0 - unit.zw ) * make.xy - make.z + 0.5 * soft ) / ( make.w + soft ), 0.0, 1.0 );
  rim *= rim * ( 3.0 - 2.0 * rim );
  float own = lot( unit.xy + 0.5 );
  if ( kind == SURF_BRICK ) return rim.x * rim.y * ( 0.88 + 0.12 * own );
  if ( kind == SURF_PLANKS ) return rim.y;
  float lap = smoothstep( 0.0, 0.006 + soft.y, unit.w * make.y ); // boards, shingles and slates lap over the row below
  if ( kind == SURF_SIDING ) return mix( 0.3, 1.0 - 0.7 * unit.w, lap );
  if ( kind == SURF_SHINGLE ) return mix( 0.35, 1.0 - 0.6 * unit.w, lap ) * rim.x * ( 0.86 + 0.14 * own );
  if ( kind == SURF_SLATE ) return mix( 0.35, 1.0 - 0.35 * unit.w, lap ) * rim.x * ( 0.86 + 0.14 * own );
  return rim.x * rim.y;
}

// The noise here, 0 on average: every unit has its own piece of the sheet.
vec4 grainAt( vec2 p ) {
  if ( units.x > 0.0 ) {
    vec4 unit = unitAt( p );
    vec2 on = unit.zw * make.xy;
    p = ( kind == SURF_PLANKS ? on.yx : on ) + 7.3 * vec2( lot( unit.xy + 0.5 ), lot( unit.xy + 10.2 ) );
  }
  p *= abs( more.w );
  return textureLod( surfSheet, more.w < 0.0 || kind == SURF_BIRCH ? p.yx : p, max( log2( tile.x * abs( more.w ) ), 0.0 ) ) - 0.5;
}

// Knitting: rows of little Vs. Dark between the loops, light on the yarn.
float stitch( vec2 p ) {
  float side = abs( fract( 27.0 * p.x / tile.x ) - 0.5 ); // 0 where the legs of a V meet
  float loop = abs( fract( 18.0 * p.y / tile.y - 1.7 * side ) - 0.5 );
  return smoothstep( 0.0, 0.13, side ) * ( 1.0 - smoothstep( 0.4, 0.5, side ) ) * ( 1.0 - smoothstep( 0.22, 0.5, loop ) );
}

// How high the point stands within the pattern (0 to 1), and how dark it is at the bottom of it.
vec2 pattern( vec2 p, vec4 grain ) {
  if ( units.x > 0.0 ) return vec2( unitHigh( p ), kind == SURF_BRICK ? 0.8 : 0.66 );
  if ( kind == SURF_KNIT ) return vec2( stitch( p ), 0.72 );
  if ( kind == SURF_BARK ) return vec2( smoothstep( - 0.16, 0.14, 0.8 * grain.b + 0.4 * grain.r ), 0.5 );
  if ( kind == SURF_BIRCH ) return vec2( 1.0 - max( smoothstep( 0.24, 0.32, grain.b + 0.4 * grain.r ), smoothstep( 0.3, 0.36, grain.r ) ), 0.25 ); // thin dark dashes, and a few scars
  if ( kind == SURF_NEEDLES ) return vec2( smoothstep( - 0.24, 0.2, grain.b ), 0.5 ); // fine strokes
  return vec2( 1.0 );
}

float heightAt( vec2 p ) {
  vec4 grain = grainAt( p );
  return more.x * pattern( p, grain ).x + 2.0 * more.z * dot( mixes.yzw, grain.gba );
}

void main() {
  vec2 p = vUv * tile;
  vec4 grain = grainAt( p );
  vec2 high = pattern( p, grain );
  float tone = mixes.x * grain.r + 2.0 * dot( mixes.yzw, grain.gba ), hue = 2.0 * grain.r, share = 0.0;
  if ( units.x > 0.0 ) {
    vec4 unit = unitAt( p );
    vec2 own = unit.xy + 0.5;
    tone += more.y * ( 2.0 * lot( own + 3.1 ) - 1.0 ) * ( lot( own + 17.3 ) > 0.86 ? 1.7 : 0.75 ); // no two alike, and one in seven stands out
    hue += 2.0 * lot( own + 5.9 ) - 1.0;
    if ( kind == SURF_BRICK ) {
      share = 1.0 - smoothstep( 0.15, 0.75, high.x );
      tone = mix( tone, 1.7 * grain.g, share );
    } else if ( kind == SURF_SIDING ) tone += log2( 1.0 - 0.45 * ( 1.0 - smoothstep( 0.0015, 0.004 + tile.x / ${SIZE.toFixed(1)}, min( unit.z, 1.0 - unit.z ) * make.x ) ) ); // where one board ends
  }
  // Joints and grooves lie in shadow. A wall keeps its colour from afar: what they take, the rest gives back.
  tone += log2( mix( high.y, 1.0, high.x ) / mix( high.y, 1.0, units.x > 0.0 ? 0.88 : 0.6 + 0.4 * step( 1.0, high.y ) ) );
  vec2 e = tile / ${SIZE.toFixed(1)};
  vec2 lean = vec2( heightAt( p + vec2( e.x, 0.0 ) ) - heightAt( p - vec2( e.x, 0.0 ) ), heightAt( p + vec2( 0.0, e.y ) ) - heightAt( p - vec2( 0.0, e.y ) ) ) / ( 2.0 * e );
  gl_FragColor = clamp( vec4( 0.5 + 0.25 * tone, kind == SURF_BRICK ? share : 0.5 + hue / 2.8, 0.5 + 0.5 * lean ), 0.0, 1.0 );
}`;

const EARTH = /* glsl */ `
${SHEET_PARS}
uniform int kind; // 0 drifted snow, 1 trodden snow, 2 slush, 3 crystals, 4 ice, 5 the plates that it breaks into
uniform int many; // cracks and arcs
varying vec2 vUv;

vec4 sheet( vec2 at, float level ) { return textureLod( surfSheet, at, level ) - 0.5; }
vec3 lots( vec3 p ) {
  p = fract( p * vec3( 0.1031, 0.103, 0.0973 ) );
  p += dot( p, p.yxz + 33.33 );
  return fract( ( p.xxy + p.yzz ) * p.zyx );
}

// The sheet lies askew, three metres wide: ripples across the wind. (Whole numbers, or it would have a seam.)
const mat2 WIND = mat2( 2.0, 1.0, - 1.0, 2.0 );
float snowHigh( vec2 uv ) {
  vec4 drift = sheet( WIND * uv, 4.0 ), grain = sheet( 12.0 * uv, 3.0 ); // nothing in a drift is smaller than a hand
  return 0.055 * drift.r + 0.02 * drift.b + 0.0018 * grain.r;
}

// Prints of boots, this way and that: how deep.
float prints( vec2 uv ) {
  float deep = 0.0;
  for ( int i = 0; i < 2; i ++ ) {
    vec2 q = uv * 10.0 + 0.5 * float( i ), id = floor( q );
    vec3 lot = lots( vec3( mod( id, 10.0 ), 91.7 * float( i ) + 3.0 ) );
    float turn = 6.2832 * lot.z, c = cos( turn ), s = sin( turn );
    vec2 off = ( q - id - 0.5 - 0.5 * ( lot.xy - 0.5 ) ) * mat2( c, - s, s, c );
    deep = max( deep, smoothstep( 0.1, 0.7, fract( 5.0 * ( lot.x + lot.y ) ) ) * ( 1.0 - smoothstep( 0.6, 1.1, length( off / vec2( 0.15, 0.33 ) ) ) ) );
  }
  return deep;
}

// A line so many metres away, half as wide as that.
float drawn( float off, float wide ) { return 1.0 - smoothstep( wide, wide + ${(GROUND.ice / SIZE).toFixed(4)}, abs( off ) ); }

// Ice. x: cracks and the arcs of skates, y: the arcs alone, z: the white walls that cracks make down into it, as
// one sees them from where the camera usually is. Each goes on over the edge of the picture.
vec3 iceAt( vec2 uv ) {
  const vec2 LEAN = vec2( - 0.37 );
  vec3 sum = vec3( 0.0 );
  vec2 bent = uv + 0.03 * vec2( sheet( uv, 2.0 ).r, sheet( uv.yx + 0.4, 2.0 ).r );
  for ( int i = 0; i < many; i ++ ) {
    vec3 a = lots( vec3( float( i ), 3.7, 11.3 ) ), b = lots( vec3( 5.1, float( i ), 2.9 ) );
    bool crack = i % 3 == 0;
    vec2 off = ( fract( ( crack ? bent : uv ) - a.xy + 0.5 ) - 0.5 ) * ${GROUND.ice.toFixed(1)}; // metres from its middle
    if ( crack ) {
      float turn = 3.1416 * a.z, half_ = mix( 1.4, 4.2, b.x );
      vec2 n = vec2( cos( turn ), sin( turn ) );
      float d = dot( off, n ), along = dot( off, vec2( - n.y, n.x ) ), end = 1.0 - smoothstep( 0.7, 1.0, abs( along ) / half_ );
      sum.x = max( sum.x, end * drawn( d, 0.004 + 0.009 * end * b.y ) );
      float way = dot( LEAN, n ), deep = - d / ( abs( way ) < 0.05 ? 0.05 : way );
      sum.z = max( sum.z, end * step( 0.0, deep ) * ( 1.0 - smoothstep( 0.02, 0.3, deep ) ) * ( 0.7 + sheet( vec2( along, deep ), 1.0 ).b ) );
    } else {
      float r = mix( 0.8, 4.0, b.x ), arc = smoothstep( 0.0, 0.5, sin( atan( off.y, off.x ) + 6.2832 * a.z ) - 0.45 );
      sum.y = max( sum.y, arc * drawn( length( off ) - r, 0.003 ) );
    }
  }
  return sum;
}

// Plates, 13 to a side. x: from here to the rim of this one, yz: to its middle, all in shares of a plate.
vec3 plateAt( vec2 uv ) {
  vec2 q = uv * 13.0, id = floor( q ), f = q - id, own = vec2( 9.0 );
  for ( int k = 0; k < 9; k ++ ) {
    vec2 g = vec2( k % 3, k / 3 ) - 1.0, to = g + 0.5 + 0.8 * ( lots( vec3( mod( id + g, 13.0 ), 7.0 ) ).xy - 0.5 ) - f;
    if ( dot( to, to ) < dot( own, own ) ) own = to;
  }
  float rim = 9.0;
  for ( int k = 0; k < 9; k ++ ) {
    vec2 g = vec2( k % 3, k / 3 ) - 1.0, to = g + 0.5 + 0.8 * ( lots( vec3( mod( id + g, 13.0 ), 7.0 ) ).xy - 0.5 ) - f, between = to - own;
    if ( dot( between, between ) > 1e-4 ) rim = min( rim, dot( 0.5 * ( own + to ), normalize( between ) ) );
  }
  return vec3( rim, own );
}

void main() {
  const float E = ${(1 / SIZE).toFixed(8)};
  if ( kind == 0 ) {
    vec4 drift = sheet( WIND * vUv, 3.0 ), grain = sheet( 12.0 * vUv, 2.0 );
    vec2 lean = vec2( snowHigh( vUv + vec2( E, 0.0 ) ) - snowHigh( vUv - vec2( E, 0.0 ) ), snowHigh( vUv + vec2( 0.0, E ) ) - snowHigh( vUv - vec2( 0.0, E ) ) ) / ( 2.0 * E * ${GROUND.snow.toFixed(1)} );
    gl_FragColor = vec4( 0.26 - 1.5 * drift.r - 0.3 * drift.b, 0.5 + 0.18 * grain.g + 0.1 * grain.r, 0.5 + 0.5 * lean );
  } else if ( kind == 1 ) {
    vec4 ragged = sheet( 2.0 * vUv, 1.0 );
    vec2 lean = vec2( prints( vUv + vec2( E, 0.0 ) ) - prints( vUv - vec2( E, 0.0 ) ), prints( vUv + vec2( 0.0, E ) ) - prints( vUv - vec2( 0.0, E ) ) ) * ( - 0.034 / ( 2.0 * E * ${GROUND.trodden.toFixed(1)} ) );
    gl_FragColor = vec4( prints( vUv ), 0.5 + ragged.r, 0.5 + 0.5 * lean );
  } else if ( kind == 2 ) {
    vec4 lumps = sheet( 3.0 * vUv.yx, 0.0 ), crumbs = sheet( 13.0 * vUv, 2.0 );
    gl_FragColor = 0.5 + vec4( 0.75 * lumps.r + 0.4 * sheet( vUv + 0.2, 1.0 ).r, crumbs.r + 0.4 * crumbs.g, sheet( vUv + 0.37, 1.0 ).r, lumps.b );
  } else if ( kind == 3 ) { // one to a cell: how bright it is, and when its turn comes
    vec2 q = vUv * ${(SIZE / 16).toFixed(1)}, id = floor( q );
    vec3 lot = lots( vec3( id, 5.0 ) );
    gl_FragColor = vec4( 1.0 - smoothstep( 0.02, 0.085, length( q - id - 0.2 - 0.6 * lot.xy ) ), lot.z, 0.5, 0.5 );
  } else if ( kind == 4 ) gl_FragColor = vec4( iceAt( vUv ), 1.0 );
  else gl_FragColor = vec4( plateAt( vUv ) * vec3( 1.5, 0.4, 0.4 ) + vec3( 0.0, 0.5, 0.5 ), 1.0 );
}`;

const uniforms = { finishes: { value: null } as IUniform<Texture | null>, finishShows: { value: 1 } };

/** Every material that shows a finish or snow needs these (in onBeforeCompile). */
export const FINISH_UNIFORMS: Readonly<Record<string, IUniform>> = uniforms;

/**
 * From high up a brick, a board or a ripple in the snow is smaller than a pixel: there the shaders spare themselves the
 * dear look into the pictures, and take the mean of each. `pixel`: metres on the ground to a pixel.
 */
export function showFinishes(pixel: number): void {
  uniforms.finishShows.value = 1 - MathUtils.smoothstep(pixel, 0.19, 0.27);
}

/** Declares the pictures, and for the ground's a way to look at them: groundLook( SNOW, place, dx, dy ), where dx and dy are how far the next pixel is (metres). */
export const FINISH_PARS = /* glsl */ `
#ifndef FINISHES
  #define FINISHES
  uniform highp sampler2DArray finishes;
  uniform float finishShows; // from 1 to 0 as the pictures give way to their means (showFinishes)
  const int FINISH_MEAN = ${Math.log2(SIZE)}; // the smallest copy of each: a single texel
  ${Object.entries(GROUND)
    .map(([name, metres], n) => `const vec2 ${name.toUpperCase()} = vec2( ${(RECIPES.length + n).toFixed(1)}, ${(1 / metres).toFixed(5)} );`)
    .join('\n  ')}
  vec4 groundLook( vec2 which, vec2 at, vec2 dx, vec2 dy ) { return textureGrad( finishes, vec3( at * which.y, which.x ), dx * which.y, dy * which.y ); }
#endif
`;

/** Draw all the pictures. Once, before anything of the city is drawn. */
export async function drawFinishes(renderer: WebGLRenderer): Promise<void> {
  if (uniforms.finishes.value) return;
  const grounds = Object.keys(GROUND).length;
  const target = new WebGLArrayRenderTarget(SIZE, SIZE, RECIPES.length + grounds, { depthBuffer: false, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, anisotropy: 4 });
  target.texture.name = 'Finishes';
  const surfSheet = { value: noiseSheet() };
  const [mixes, make, more, tile, units] = [new Vector4(), new Vector4(), new Vector4(), new Vector2(), new Vector2()];
  const finish = new ShaderMaterial({ name: 'Finish', fragmentShader: FINISH, uniforms: { surfSheet, kind: { value: 0 }, mixes: { value: mixes }, make: { value: make }, more: { value: more }, tile: { value: tile }, units: { value: units } } });
  const earth = new ShaderMaterial({ name: 'Ground', fragmentShader: EARTH, uniforms: { surfSheet, kind: { value: 0 }, many: { value: 60 } } });
  await prepareFull(renderer, [finish, earth]);
  const before = renderer.getRenderTarget();
  RECIPES.forEach(([name, recipe], kind) => {
    const { clouds = 0, grain = 0, fibres = 0, chips = 0, sheet = 1, along = false, tones = 0, depth = 0, bump = 0, unit = [0, 0], joint = 0, bevel = 0 } = recipe;
    const own = tileOf(name, recipe);
    mixes.set(clouds, grain, fibres, chips);
    make.set(unit[0]!, unit[1]!, joint, bevel);
    more.set(depth, tones, bump, (along ? -1 : 1) / sheet);
    tile.set(...own.size);
    units.set(...own.units);
    finish.uniforms.kind!.value = kind;
    drawFull(renderer, finish, target, kind);
  });
  for (let n = 0; n < grounds; n += 1) {
    earth.uniforms.kind!.value = n;
    target.texture.generateMipmaps = n === grounds - 1; // of all pictures at once, after the last one
    drawFull(renderer, earth, target, RECIPES.length + n);
  }
  renderer.setRenderTarget(before);
  finish.dispose();
  earth.dispose();
  uniforms.finishes.value = target.texture;
}
