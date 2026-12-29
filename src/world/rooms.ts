/**
 * What lies behind the window glass (look step 4): curtains, blinds, lace, candles and little trees on
 * the sill, shop displays, cafes, offices, halls and stained glass. The graphics card draws it all from code
 * when the game starts: a picture of each kind of room, with other curtains, colours, ornaments and frost
 * every time. windows.ts hangs them up behind the glass. There are no image files.
 *
 * - Every picture is a window as the game's camera sees it, a little from above and from the side. Things
 *   hang and stand at real distances behind the glass. Layers are put together from the glass inwards, each
 *   covering what lies behind it.
 * - Small things (lace, candles, cakes, toys) come from the mask sheet, coloured from the palette.
 * - The light in the rooms (look step 12): a lamp hangs in every room, so walls are brighter near it.
 *   Curtains and blinds let some of its light through, plants and cats stand dark against it, goods in a
 *   shop are lit from the front, and candles and paper stars glow by themselves.
 *
 *   light on   red, green, blue: the light that comes out of the window, one RANGE-th of it. Alpha: how light
 *              its things are by themselves, in the light of the street
 *   light off  red, green, blue: its things in the light of the street. Alpha: what glows by itself (golden)
 */
import {
  Color,
  DataTexture,
  FloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  NearestFilter,
  RGBAFormat,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector4,
  WebGLArrayRenderTarget,
  type IUniform,
  type Texture,
  type WebGLRenderer,
} from 'three';
import layout from '../../blender/masks.json';
import paletteJson from '../../blender/palette.json';
import { drawFull, prepareFull } from '../core/fullScreen';
import { maskSheet } from './masks';
import { noiseSheet, SHEET_PARS } from './noiseSheet';
import { swatchColor } from './palette';
import { HASH } from './surfaceShader';

const PICTURES = Object.entries(layout.tiles).flatMap(([name, tile]) => ('metres' in tile ? [{ name, tile }] : []));
/** Each kind of room: how wide and high the window in its pictures is (metres), and how many there are with the light on and off. */
const ROOMS = {
  home: { size: [1.25, 1.85], lit: 20, dark: 10 },
  plain: { size: [1.1, 1.1], lit: 3, dark: 2 },
  office: { size: [1.6, 2.6], lit: 9, dark: 5 },
  cafe: { size: [2.4, 3.4], lit: 3, dark: 0 },
  hall: { size: [2.4, 3.2], lit: 2, dark: 0 },
  stained: { size: [1.35, 2.7], lit: 3, dark: 0 },
  shop: { size: [2.8, 3.4], lit: 3, dark: 0 },
  garden: { size: [3, 3.2], lit: 5, dark: 0 },
  lantern: { size: [4.8, 2.2], lit: 1, dark: 0 },
} as const;
type Room = keyof typeof ROOMS;
/** Texels each way. */
const SIZE = [192, 256] as const;
/** How bright the pictures can get: 1 in them is so much light. */
const RANGE = 6;
/** Colours the rooms are made of, by the names the shader uses. */
const BASICS = {
  BRASS: 'gold_trim',
  WHITE: 'paint_white',
  CREAM: 'trim_cream',
  WOOD: 'wood_brown',
  STONE: 'limestone',
  SLATE: 'granite',
  LEAD: 'iron_black',
  RED: 'awning_red',
  SHADE: 'paint_teal',
  LAMP: 'lamp_gold',
  NIGHT: 'cold_slate',
  LEAF: 'paint_sage',
  FERN: 'fir_light',
};
const FABRICS = PICTURES.length;
const STAINED = FABRICS + 1;
const ROOM = FABRICS + 2;

const { light: LIGHT, lit: LIT, swatches: SURFACES } = paletteJson.surfaces as unknown as {
  readonly light: Record<Room, string>;
  readonly lit: Record<Room, number>;
  readonly swatches: Record<string, { readonly pattern: string; readonly glow?: number; readonly behind?: Room; readonly goods?: string; readonly cloth?: string }>;
};

/** The kinds of glass in the palette, and where the pictures of each begin. The one rose window comes first of all. */
const GLASS = Object.entries(SURFACES).flatMap(([swatch, { pattern, behind = 'plain', goods, cloth }]) => (pattern === 'glass' ? [{ swatch, behind, goods, cloth, first: 0 }] : []));
let count = 1;
for (const glass of GLASS) {
  glass.first = count;
  count += ROOMS[glass.behind].lit + ROOMS[glass.behind].dark;
}

/** The number of a glass swatch: its place in `roomKinds`. */
export function glassNumber(swatch: string): number {
  return GLASS.findIndex((glass) => glass.swatch === swatch);
}

/**
 * One row per small thing (its rectangle on the sheet, its width in metres, its three colours; alpha: this one
 * glows), then fabrics, stained glass and room colours.
 */
function colourTable(): DataTexture {
  const basics = Object.values(BASICS);
  const width = Math.max(5, layout.fabrics.length, layout.stained.length, basics.length);
  const data = new Float32Array(width * (ROOM + 1) * 4);
  const put = (row: number, column: number, values: readonly number[]): void => data.set(values, 4 * (row * width + column));
  const colours = (row: number, first: number, names: readonly string[]): void =>
    names.forEach((name, i) => put(row, first + i, [...swatchColor(name).toArray(), SURFACES[name]?.glow ? 1 : 0]));
  PICTURES.forEach(({ tile }, row) => {
    put(row, 0, tile.at.map((texels) => texels / layout.size));
    put(row, 1, [tile.metres]);
    colours(row, 2, tile.colours);
  });
  colours(FABRICS, 0, layout.fabrics);
  colours(STAINED, 0, layout.stained);
  colours(ROOM, 0, basics);
  const table = new DataTexture(data, width, ROOM + 1, RGBAFormat, FloatType);
  table.magFilter = NearestFilter;
  table.minFilter = NearestFilter;
  table.needsUpdate = true;
  return table;
}

const NAMES = [
  ...PICTURES.map(({ name }, row) => `#define PIC_${name.toUpperCase()} ${row}`),
  `#define WIN_FABRICS ${FABRICS}`,
  `#define WIN_FABRIC_COUNT ${layout.fabrics.length.toFixed(1)}`,
  `#define WIN_STAINED ${STAINED}`,
  ...Object.keys(BASICS).map((name, column) => `#define WIN_${name} winData( ${ROOM}, ${column} ).rgb`),
  `#define WIN_SHEET ${layout.size.toFixed(1)}`,
].join('\n');

const DRAWING = /* glsl */ `
${NAMES}
${SHEET_PARS}
${HASH}
uniform sampler2D winMask;
uniform sampler2D winTable;
uniform vec2 size; // of the window, in metres
uniform float seed; // which one this is: its curtains, colours, ornaments and frost
uniform float style; // 0 to 1: how it is hung
uniform vec3 light; // the room's lamp; black: it is off
uniform int choice; // the goods of a shop, the cloth of a cafe
varying vec2 vUv;

// The pane: where on it this texel is and its size (metres from its lower left corner), how the view
// slants into the room (metres sideways and up per metre inwards), and the size of a texel.
vec2 winAt, winSize, winSlope, winDx, winDy, winPx;
float winSeed, winFine;
vec3 winSum; // what the street's light falls on
vec3 winGlow; // what the room's lamp shines on or through
vec3 winOwn; // what glows by itself
float winLeft; // how much of the view is still open
float winThrough; // how much of the room's light the next layer gives off towards the street
vec4 winLampAt; // where in the room the lamp is, and how sharply its light falls off

float winRand( float n ) { return surfHash( vec2( winSeed + 0.13, n * 17.31 + 0.71 ) ); }
vec4 winData( int row, int column ) { return texelFetch( winTable, ivec2( column, row ), 0 ); }
vec2 winLayer( float depth ) { return winAt + winSlope * depth; }
float winX( float d ) { return clamp( d / winPx.x + 0.5, 0.0, 1.0 ); } // 1 inside an upright edge, d metres from it
float winY( float d ) { return clamp( d / winPx.y + 0.5, 0.0, 1.0 ); }
float winWithin( float v, float lo, float hi, float px ) { return clamp( ( v - lo ) / px + 0.5, 0.0, 1.0 ) * clamp( ( hi - v ) / px + 0.5, 0.0, 1.0 ); }

void winAdd( vec3 colour, float cover ) {
  winSum += colour * ( cover * winLeft );
  winGlow += colour * ( cover * winLeft * winThrough );
  winLeft *= 1.0 - cover;
}

// How much of the lamp's light gets to a place in the room.
float winLampOn( vec3 at ) {
  vec3 to = at - winLampAt.xyz;
  return 1.45 / ( 1.0 + winLampAt.w * dot( to, to ) );
}

// The end of the view: a wall, floor or ceiling. day: how much of the street's light falls on it.
void winEnd( vec3 colour, float day, vec4 hit ) {
  winSum += colour * ( day * winLeft );
  winGlow += colour * ( winLampOn( hit.xyz ) * winLeft );
  winLeft = 0.0;
}

vec3 winFabric( float n ) { // one in five is cream or white
  float r = winRand( n );
  return winData( WIN_FABRICS, r < 0.2 ? int( r * 10.0 ) : 2 + int( ( r - 0.2 ) / 0.8 * ( WIN_FABRIC_COUNT - 2.0 ) ) ).rgb;
}

// A picture from the sheet, size metres wide; q: metres from its lower left corner.
void winPicture( int row, vec2 q, float size, float light ) {
  vec4 rect = winData( row, 0 );
  float scale = rect.z / size;
  float tall = rect.w / scale;
  if ( q.x <= 0.0 || q.y <= 0.0 || q.x >= size || q.y >= tall ) return;
  vec2 k = vec2( scale, - scale );
  vec4 t = textureGrad( winMask, rect.xy + vec2( q.x, tall - q.y ) * scale, winDx * k, winDy * k );
  float texels = WIN_SHEET * scale * max( length( winDx ), length( winDy ) );
  float cover = clamp( ( t.g - 0.5 ) * clamp( 3.0 / texels, 1.0, 9.0 ) + 0.5, 0.0, 1.0 );
  vec4 last = winData( row, 4 );
  vec3 colour = mix( mix( winData( row, 2 ).rgb, winData( row, 3 ).rgb, t.r ), last.rgb, t.b );
  winOwn += colour * ( last.a * t.b * t.a * cover * winLeft );
  winAdd( colour * ( t.a * 1.4 * light ), cover );
}

// A lace half-curtain on a brass rod. The pattern repeats, sideways and above its scalloped hem.
void winLace( vec2 q, float top, float light ) {
  vec4 rect = winData( PIC_LACE, 0 );
  float scale = rect.z / winData( PIC_LACE, 1 ).x;
  vec2 texel = q * scale * WIN_SHEET + vec2( 3.0 * sin( q.x * 23.0 ), 0.0 );
  texel.x = 8.0 + mod( texel.x, 112.0 );
  if ( texel.y > 44.0 ) texel.y = 44.0 + mod( texel.y - 44.0, 64.0 );
  float thread = 0.0;
  if ( q.y > 0.0 ) thread = textureGrad( winMask, rect.xy + vec2( texel.x, 128.0 - texel.y ) / WIN_SHEET, winDx * scale, winDy * scale ).g;
  float gather = 0.86 + 0.14 * cos( q.x * 58.0 ) * winFine;
  winThrough = 0.2;
  winAdd( WIN_BRASS * 0.8, winY( 0.012 - abs( q.y - top ) ) );
  winThrough = 0.72 * winLampOn( vec3( q, 0.4 ) );
  winAdd( WIN_WHITE * gather * light, winY( top - q.y ) * mix( 0.3, 0.95, thread ) );
}

// A pair of curtains. tied: 0 they hang straight, 1 they sweep aside to a tie. open: what each covers of
// its half of the window where it is narrowest.
void winDrapes( vec2 q, vec3 cloth, float tied, float open, float light ) {
  float middle = 0.5 * winSize.x;
  float aside = 1.0 - abs( q.x - middle ) / middle; // 0 at the frame, 1 in the middle
  float t = q.y / winSize.y;
  float sweep = t > 0.38 ? mix( open, 1.06, pow( min( ( t - 0.38 ) / 0.62, 1.0 ), 1.7 ) ) : open + 0.12 * ( 0.38 - t ) / 0.38;
  float reach = mix( open, sweep, tied );
  float s = aside / reach; // 1 at the curtain's edge
  float folds = 3.0 + floor( 3.0 * winRand( 21.0 ) + 4.0 * open * winSize.x );
  float fold = cos( s * folds * 6.2832 );
  vec3 colour = cloth * ( 0.8 + 0.2 * fold * winFine );
  colour = mix( colour, mix( cloth, WIN_CREAM, 0.7 ), step( 0.93, s ) * winFine * step( 0.5, winRand( 22.0 ) ) ); // a trimmed edge
  float tie = tied * winY( 0.022 - abs( q.y - ( 0.38 + 0.03 * s ) * winSize.y ) );
  colour = mix( colour, WIN_BRASS * 0.8, tie );
  winThrough = 0.85 * winLampOn( vec3( q, 0.4 ) ) * ( 1.0 - 0.7 * tie );
  winAdd( colour * light, winX( ( reach - aside ) * middle ) );
}

// A blind let down to foot. slats: 0 a plain roller blind with a ring to pull, 1 a venetian one.
void winBlind( vec3 colour, float foot, float slats ) {
  vec2 q = winLayer( 0.03 );
  float slat = mix( 0.8, 0.58 + 0.46 * fract( q.y / 0.055 ), winFine );
  float shade = mix( 0.93, slat, slats );
  winThrough = 0.95 * winLampOn( vec3( q, 0.5 ) );
  shade = mix( shade, 0.62, winY( 0.012 - abs( q.y - foot - 0.03 ) ) * winFine );
  if ( slats < 0.5 ) {
    float ring = abs( length( q - vec2( 0.5 * winSize.x, foot - 0.045 ) ) - 0.02 );
    winAdd( WIN_CREAM * 0.8, winY( 0.005 - ring ) );
  } else {
    float cords = min( abs( q.x - 0.22 * winSize.x ), abs( q.x - 0.78 * winSize.x ) );
    shade *= 1.0 - 0.35 * winX( 0.006 - cords ) * winFine;
  }
  winAdd( colour * shade, winY( q.y - foot ) );
}

// The window board, seen from above, up to deep metres behind the glass.
void winBoard( float deep ) {
  if ( winSlope.y > - 0.01 ) return;
  winThrough = 0.6;
  winAdd( WIN_WHITE * 0.72, clamp( ( - winSlope.y * deep - winAt.y ) / winPx.y + 0.5, 0.0, 1.0 ) );
}

// Something on the window board, or a paper star hanging over it.
void winOrnament() {
  float r = winRand( 5.0 );
  vec2 q = winLayer( 0.07 );
  if ( r < 0.2 ) {
    float size = min( 0.6, 0.62 * winSize.x );
    float top = winSize.y - 0.2 * ( winSize.y - size );
    winThrough = 0.2;
    winAdd( WIN_LEAD, winX( 0.004 - abs( q.x - 0.5 * winSize.x ) ) * step( top - 0.02 * size, q.y ) );
    winThrough = 1.0;
    winPicture( PIC_PAPER_STAR, q - vec2( 0.5 * ( winSize.x - size ), top - size ), size, 1.0 );
    return;
  }
  int row = r < 0.46 ? PIC_CANDLE : ( r < 0.62 ? PIC_POINSETTIA : ( r < 0.78 ? PIC_LITTLE_TREE : ( r < 0.9 ? PIC_LAMP : PIC_CAT ) ) );
  float size = min( winData( row, 1 ).x, 0.8 * winSize.x );
  winThrough = 0.28; // it stands against the light
  float place = row == PIC_CANDLE ? 0.5 : mix( 0.12, 0.88, winRand( 6.0 ) );
  winPicture( row, q - vec2( place * ( winSize.x - size ), 0.0 ), size, 0.96 );
}

// Where the view ends in a room: the point, its distance from the glass, and what it meets there
// (0 the back wall, 1 a side wall, 2 the floor, 3 the ceiling). under: the floor below the pane's foot.
vec4 winRoom( float under, float over, float aside, float deep ) {
  vec2 slope = winSlope + vec2( 1e-4 );
  vec2 d = ( mix( vec2( - aside, - under ), winSize + vec2( aside, over ), step( vec2( 0.0 ), slope ) ) - winAt ) / slope;
  if ( min( d.x, d.y ) >= deep ) return vec4( winLayer( deep ), deep, 0.0 );
  if ( d.x < d.y ) return vec4( winLayer( d.x ), d.x, 1.0 );
  return vec4( winLayer( d.y ), d.y, slope.y < 0.0 ? 2.0 : 3.0 );
}

float winDeeper() { return winPx.y / max( - winSlope.y, 0.2 ); } // the size of a pixel on a floor, inwards

void winPlain() {
  if ( winSize.y > 0.75 && winRand( 1.0 ) < 0.45 ) winLace( winLayer( 0.03 ), winSize.y * 0.97, 0.85 );
  vec4 hit = winRoom( 1.0, 0.5, 0.8, 2.5 );
  winEnd( hit.w > 1.5 && hit.w < 2.5 ? WIN_WOOD * 1.2 : WIN_CREAM, 0.2 / ( 1.0 + 0.8 * hit.z ), hit );
}

void winHome() {
  if ( winSize.y < 0.65 ) { // the light over a door
    winPlain();
    return;
  }
  bool small = winSize.y < 0.75 || winSize.x < 0.45;
  if ( ! small && winRand( 4.0 ) < 0.5 ) winOrnament();
  if ( style > 0.6 && style < 0.84 ) winBlind( winRand( 8.0 ) < 0.6 ? WIN_CREAM : winFabric( 9.0 ), winSize.y * mix( 0.3, 0.8, winRand( 2.0 ) ), step( 0.45, winRand( 3.0 ) ) );
  winBoard( 0.13 );
  vec2 q = winLayer( 0.14 );
  if ( style > 0.84 || winRand( 7.0 ) < 0.26 ) winLace( q, winSize.y * 0.5, 0.85 );
  if ( style < 0.6 ) {
    vec3 cloth = winFabric( 10.0 );
    if ( ! small && winRand( 11.0 ) < 0.4 ) { // a gathered valance along the top
      float hem = winSize.y - 0.2 - 0.05 * abs( sin( q.x * 3.1416 / 0.26 ) );
      float fold = 0.84 + 0.16 * cos( q.x * 6.2832 / 0.065 ) * winFine;
      winThrough = 0.8;
      winAdd( cloth * ( 0.72 * fold ), winY( q.y - hem ) );
    }
    float tied = step( style, 0.36 );
    float open = tied > 0.5 ? mix( 0.24, 0.36, winRand( 12.0 ) ) : ( style < 0.5 ? mix( 0.3, 0.45, winRand( 12.0 ) ) : mix( 0.8, 1.02, winRand( 12.0 ) ) );
    winDrapes( winLayer( 0.17 ), cloth, tied, open, 0.82 );
  }
  if ( ! small && winRand( 17.0 ) < 0.3 ) { // the Christmas tree in the room
    winThrough = 0.9;
    winPicture( PIC_LITTLE_TREE, winLayer( 0.5 ) - vec2( mix( - 0.2, 0.3, winRand( 18.0 ) ) * winSize.x, - 0.5 ), 1.5, 1.0 );
  }
  if ( winLeft < 0.01 ) return;
  vec4 hit = winRoom( 0.75, 0.35, 0.8, 2.8 );
  vec3 paper = mix( WIN_CREAM, winFabric( 13.0 ), 0.55 );
  vec3 colour = hit.w < 0.5 ? paper : ( hit.w < 1.5 ? paper * 0.8 : ( hit.w < 2.5 ? WIN_WOOD * 1.3 : WIN_CREAM * 0.8 ) );
  if ( hit.w > 1.5 && hit.w < 2.5 ) { // a rug
    float rug = winWithin( hit.x, 0.5 * winSize.x - 0.9, 0.5 * winSize.x + 0.9, winPx.x ) * winWithin( hit.z, 0.6, 2.0, winDeeper() );
    colour = mix( colour, winFabric( 14.0 ), rug );
  } else if ( hit.w < 0.5 ) { // a picture on the wall
    vec2 f = abs( hit.xy - vec2( 0.5 * winSize.x, 0.55 * winSize.y ) );
    colour = mix( colour, WIN_WOOD, winX( 0.36 - f.x ) * winY( 0.27 - f.y ) );
    colour = mix( colour, winFabric( 15.0 ), winX( 0.31 - f.x ) * winY( 0.22 - f.y ) );
  }
  winEnd( colour, 0.3 / ( 1.0 + 0.7 * hit.z ), hit );
}

void winOffice() {
  winBlind( winRand( 8.0 ) < 0.75 ? WIN_WHITE : WIN_STONE, winSize.y * ( style < 0.3 ? 0.93 : mix( 0.06, 0.82, winRand( 3.0 ) ) ), 1.0 );
  if ( winSlope.y < - 0.05 ) { // desks along the window, a little below its foot
    float d = ( winAt.y + 0.14 ) / - winSlope.y;
    float x = winAt.x + winSlope.x * d + 1.9 * winRand( 4.0 );
    float along = mod( x, 1.9 );
    float px = winDeeper();
    float paper = winWithin( along, 0.95, 1.17, winPx.x ) * winWithin( d, 0.45, 0.75, px );
    float screen = winWithin( along, 0.3, 0.82, winPx.x ) * winWithin( d, 0.55, 0.66, px );
    vec3 desk = mix( mix( WIN_WOOD * 1.7, WIN_WHITE, paper ), WIN_LEAD, screen );
    winOwn += vec3( 0.16, 0.24, 0.3 ) * ( screen * winLeft );
    winThrough = 1.6;
    winAdd( desk * 0.4, winWithin( along, 0.1, 1.6, winPx.x ) * winWithin( d, 0.3, 0.98, px ) );
  }
  vec4 hit = winRoom( 0.95, 0.15, 4.0, 5.0 );
  vec3 colour = hit.w > 2.5 ? WIN_WHITE * 0.7 : ( hit.w > 1.5 ? WIN_STONE * 0.6 : WIN_STONE );
  if ( hit.w > 2.5 ) { // light panels in the ceiling
    float panel = winWithin( mod( hit.x, 1.5 ), 0.2, 0.8, winPx.x ) * winWithin( mod( hit.z, 1.2 ), 0.3, 0.6, winPx.y / max( winSlope.y, 0.2 ) );
    colour = mix( colour, WIN_WHITE * 2.4, panel );
  }
  winEnd( colour, 0.26 / ( 1.0 + 0.35 * hit.z ), hit );
}

// A row of lamps with round shades on cords, one per cell metres, their lower rims at y.
void winPendants( vec2 q, float cell, float y, float size, vec3 shade ) {
  float count = max( 1.0, floor( winSize.x / cell + 0.3 ) );
  float x = 0.5 * winSize.x / count;
  q.x = mod( q.x, 2.0 * x );
  vec2 p = ( q - vec2( x, y ) ) / size;
  float dome = min( 1.0 - length( p * vec2( 1.0, 1.25 ) ), p.y ) * size;
  winThrough = 0.5;
  winAdd( shade * ( 0.75 + 0.35 * ( 1.0 - abs( p.x ) ) ), winX( dome ) );
  winThrough = 5.0;
  winAdd( WIN_LAMP, winX( 0.24 * size - length( q - vec2( x, y - 0.03 * size ) ) ) );
  winThrough = 0.2;
  winAdd( WIN_LEAD, winX( 0.006 - abs( q.x - x ) ) * step( y, q.y ) );
}

void winCafe( int cloth ) {
  if ( winRand( 4.0 ) < 0.45 && winSize.x > 0.5 ) winOrnament();
  winBoard( 0.1 );
  float top = 0.4 * winSize.y; // a gingham half-curtain on a brass rod
  vec2 q = winLayer( 0.12 );
  vec2 check = clamp( ( abs( fract( q / 0.15 ) - 0.5 ) - 0.25 ) * 0.15 / winPx + 0.5, 0.0, 1.0 );
  float fold = 0.88 + 0.12 * cos( q.x * 39.0 ) * winFine;
  winThrough = 0.3;
  winAdd( WIN_BRASS * 0.85, winY( 0.013 - abs( q.y - top ) ) );
  winThrough = 0.75;
  winAdd( mix( WIN_CREAM, winData( WIN_FABRICS, cloth ).rgb, 0.5 * mix( 1.0, check.x + check.y, winFine ) ) * ( 0.85 * fold ), winY( top - q.y ) );
  winPendants( winLayer( 0.55 ), 1.1, winSize.y * 0.74, 0.2, cloth == 4 ? WIN_RED : WIN_SHADE );
  if ( winSlope.y < - 0.05 ) { // round tables with a white cloth
    float d = ( winAt.y - 0.12 ) / - winSlope.y;
    vec2 at = vec2( mod( winAt.x + winSlope.x * d, 1.5 ) - 0.75, d - 0.85 );
    float px = max( winPx.x, winDeeper() );
    float r = length( at );
    winThrough = 3.0;
    winAdd( WIN_LAMP, clamp( ( 0.05 - r ) / px + 0.5, 0.0, 1.0 ) );
    winThrough = 1.7;
    winAdd( WIN_WHITE * 0.55, clamp( ( 0.38 - r ) / px + 0.5, 0.0, 1.0 ) );
  }
  vec4 hit = winRoom( 0.55, 0.6, 2.0, 4.0 );
  vec3 colour = hit.w > 1.5 && hit.w < 2.5 ? WIN_WOOD * 1.6 : mix( WIN_CREAM, WIN_WOOD * 2.4, winY( 0.5 * winSize.y - hit.y ) );
  winEnd( colour, 0.42 / ( 1.0 + 0.35 * hit.z ), hit );
}

void winHall() {
  winDrapes( winLayer( 0.15 ), WIN_RED, 0.0, min( 0.2, 0.9 / winSize.x ), 0.75 );
  winPendants( winLayer( 0.7 ), 1.2, winSize.y * 0.86, 0.3, WIN_BRASS );
  vec4 hit = winRoom( 0.9, 1.2, 2.5, 6.0 );
  vec3 colour = WIN_STONE;
  if ( hit.w > 1.5 && hit.w < 2.5 ) { // a chequered marble floor
    float px = max( winPx.x, winDeeper() );
    vec2 tile = clamp( ( abs( fract( vec2( hit.x, hit.z ) / 1.1 ) - 0.5 ) - 0.25 ) * 1.1 / px + 0.5, 0.0, 1.0 );
    colour = mix( WIN_WHITE * 1.1, WIN_STONE * 0.7, abs( tile.x - tile.y ) );
  } else if ( hit.w < 0.5 ) {
    colour *= 0.75 + 0.25 * winWithin( mod( hit.x, 1.7 ), 0.3, 1.4, winPx.x ); // pilasters
  }
  winEnd( colour, 0.3 / ( 1.0 + 0.25 * hit.z ), hit );
}

void winStained() {
  float px = max( winPx.x, winPx.y );
  vec3 colour;
  float lead; // metres to the nearest lead
  if ( winSize.x > 0.8 * winSize.y ) { // the rose window: petals round a star
    vec2 c = winAt - 0.5 * winSize;
    float r = length( c ) / ( 0.5 * winSize.x );
    float ring = r < 0.3 ? 0.0 : ( r < 0.66 ? 1.0 : 2.0 );
    float petals = ring < 0.5 ? 8.0 : 16.0;
    float a = atan( c.y, c.x ) / 6.2832 * petals + 0.5 * ring;
    float f = fract( a );
    float edge = min( abs( r - 0.3 ), abs( r - 0.66 ) ) * 0.5 * winSize.x;
    lead = min( min( f, 1.0 - f ) * 6.2832 * length( c ) / petals, edge );
    int pick = ring < 0.5 ? 2 : ( ring < 1.5 ? ( mod( floor( a ), 2.0 ) < 0.5 ? 1 : 0 ) : ( mod( floor( a ), 3.0 ) < 0.5 ? 3 : ( mod( floor( a ), 3.0 ) < 1.5 ? 4 : 0 ) ) );
    colour = winData( WIN_STAINED, pick ).rgb * ( 0.75 + 0.5 * surfHash( vec2( floor( a ), ring ) ) );
  } else { // tall windows: medallions on a lattice of small diamonds, in a border
    vec2 g = vec2( winAt.x / 0.26 + winAt.y / 0.4, winAt.x / 0.26 - winAt.y / 0.4 );
    vec2 f = min( fract( g ), 1.0 - fract( g ) );
    vec2 cell = floor( g );
    lead = min( f.x, f.y ) * 0.21;
    colour = winData( WIN_STAINED, mod( cell.x + 2.0 * cell.y, 5.0 ) < 0.5 ? 2 : ( mod( cell.x + cell.y, 2.0 ) < 0.5 ? 4 : 0 ) ).rgb * ( 0.65 + 0.6 * surfHash( cell ) );
    vec2 m = vec2( winAt.x - 0.5 * winSize.x, mod( winAt.y - 0.35, 1.35 ) - 0.675 );
    float radius = 0.36 * winSize.x;
    float r = length( m ) / radius;
    if ( r < 1.0 ) {
      float spoke = fract( atan( m.x, m.y ) / 6.2832 * 6.0 + 0.5 );
      float star = 0.62 - 0.34 * abs( spoke - 0.5 ) * 2.0;
      colour = winData( WIN_STAINED, r < star ? 2 : ( r < 0.74 ? 1 : 3 ) ).rgb * ( r < star ? 1.15 : 0.95 );
      lead = min( min( abs( r - 0.74 ), abs( r - star ) * 0.8 ), 1.0 - r ) * radius;
    }
    float side = min( winAt.x, winSize.x - winAt.x );
    if ( side < 0.12 ) {
      float bar = fract( winAt.y / 0.3 );
      colour = winData( WIN_STAINED, mod( floor( winAt.y / 0.3 ), 2.0 ) < 0.5 ? 1 : 2 ).rgb;
      lead = min( min( bar, 1.0 - bar ) * 0.3, 0.12 - side );
    }
  }
  float line = clamp( ( 0.011 - lead ) / px + 0.5, 0.0, 1.0 ) * ( 1.0 - smoothstep( 0.02, 0.09, px ) );
  winThrough = 2.6 * winLampOn( vec3( winAt, 0.6 ) );
  winAdd( mix( colour * 0.8, WIN_LEAD * 0.12, line ), 1.0 );
}

// A leaf of a palm: it bows over from where it grows, and is cut into fingers.
void winFrond( vec2 q, float angle, float size ) {
  float c = cos( angle ), s = sin( angle );
  q = vec2( c * q.x + s * q.y, c * q.y - s * q.x ) / size;
  q.y += ( c > 0.0 ? 0.45 : - 0.45 ) * q.x * q.x;
  float wide = 0.4 * sqrt( max( q.x, 0.0 ) ) * ( 1.0 - q.x );
  float finger = abs( fract( 8.0 * ( q.x - 0.7 * abs( q.y ) ) ) - 0.5 );
  winAdd( WIN_LEAF, winX( min( wide - abs( q.y ), 0.12 * ( 0.4 - finger ) ) * size ) * step( 0.0, q.x ) );
}

// Palms, bushes and flowers under glass, round a lamp.
void winGarden() {
  winLampAt = vec4( vec2( mix( 0.2, 0.8, winRand( 30.0 ) ), mix( 0.25, 0.75, winRand( 40.0 ) ) ) * winSize + winSlope * - 0.9, 0.9, 1.1 );
  for ( int n = 0; n < 2; n ++ ) {
    float at = float( n ), depth = 0.3 + 0.5 * at;
    vec2 q = winLayer( depth ) - vec2( winRand( 31.0 + at ), winRand( 33.0 + at ) ) * winSize - winSlope * depth;
    float size = mix( 0.6, 1.1, winRand( 35.0 + at ) ), lamp = winLampOn( vec3( winLayer( depth ), depth ) );
    for ( int i = 0; i < 7; i ++ ) {
      winThrough = lamp * ( 0.9 + 0.15 * float( i ) );
      winFrond( q, 0.9 * float( i ) + 6.2832 * winRand( 37.0 + at ), size );
    }
  }
  float near = length( winLayer( winLampAt.z ) - winLampAt.xy );
  winOwn += WIN_LAMP * ( winLeft * ( winX( 0.14 - near ) + 0.3 / ( 1.0 + 14.0 * near * near ) ) );
  for ( int i = 0; i < 26; i ++ ) {
    float at = float( i ), depth = 1.0 + 0.04 * at, size = mix( 0.32, 0.7, winRand( 60.0 + at ) );
    vec2 q = winLayer( depth ) - vec2( winRand( 90.0 + at ), winRand( 120.0 + at ) ) * winSize - winSlope * depth;
    float leaves = surfHash( floor( q / 0.09 ) + at );
    vec3 colour = mix( WIN_LEAF, WIN_FERN, 0.7 * winRand( 150.0 + at ) );
    if ( winRand( 180.0 + at ) < 0.3 ) colour = mix( colour, winRand( 210.0 + at ) < 0.5 ? WIN_RED : WIN_WHITE, step( 0.72, leaves ) ); // in flower
    winThrough = winLampOn( vec3( winLayer( depth ), depth ) ) * ( 0.3 + 1.1 * leaves ) * smoothstep( - 1.3 * size, 0.7 * size, q.y );
    winAdd( colour, winX( size * ( 0.88 + 0.12 * sin( 5.0 * atan( q.y, q.x ) + at ) ) - length( q ) ) );
  }
  winEnd( mix( WIN_WOOD, WIN_CREAM, 0.4 ), 0.2, vec4( winLayer( 2.0 ), 2.0, 2.0 ) );
}

// A row of pictures side by side, every other one or so mirrored.
float winTile( float x, float size, float n ) {
  float at = mod( x, size );
  return winRand( n + floor( x / size ) ) < 0.5 ? size - at : at;
}

void winShop( int goods ) {
  float swags = max( 1.0, floor( winSize.x / 1.5 + 0.5 ) );
  float wide = winSize.x / swags;
  vec2 q = winLayer( 0.05 );
  winThrough = 0.45;
  winPicture( PIC_SWAG, vec2( mod( q.x, wide ), q.y - winSize.y + 0.44 * wide ), wide, 1.0 );
  float side = winRand( 3.0 ) < 0.5 ? 0.27 : 0.73;
  float star = min( 0.5, 0.36 * winSize.x );
  q = winLayer( 0.24 );
  winThrough = 0.2;
  winAdd( WIN_LEAD, winX( 0.004 - abs( q.x - side * winSize.x ) ) * step( 0.62 * winSize.y + 0.96 * star, q.y ) );
  winThrough = 1.0;
  winPicture( PIC_PAPER_STAR, q - vec2( side * winSize.x - 0.5 * star, 0.62 * winSize.y ), star, 0.95 );
  // Two rows of goods on a stepped stand under a white cloth, in front of a panel.
  float rows = max( 1.0, floor( winSize.x / 1.35 + 0.5 ) );
  float size = winSize.x / rows;
  q = winLayer( 0.36 );
  winThrough = 1.0 + 0.5 * smoothstep( 0.2, 1.2, q.y ); // small lamps over the display
  winPicture( goods, vec2( winTile( q.x, size, 30.0 ), q.y - 0.06 ), size, 0.95 );
  vec3 cloth = WIN_WHITE * 0.72;
  if ( winSlope.y < - 0.01 ) winAdd( cloth, clamp( ( - winSlope.y * 0.52 - winAt.y + 0.06 ) / winPx.y + 0.5, 0.0, 1.0 ) );
  q = winLayer( 0.52 );
  float fold = 0.84 + 0.16 * cos( q.x * 27.0 ) * winFine;
  winAdd( cloth * fold, winWithin( q.y, - 1.0, 0.5, winPx.y ) );
  q = winLayer( 0.72 );
  winPicture( goods, vec2( winTile( q.x + 0.5 * size, size, 40.0 ), q.y - 0.5 ), size, 0.8 );
  if ( winSlope.y < - 0.01 ) winAdd( cloth * 0.9, clamp( ( - winSlope.y * 1.0 - winAt.y + 0.5 ) / winPx.y + 0.5, 0.0, 1.0 ) );
  q = winLayer( 1.0 );
  float boards = 0.9 + 0.1 * step( 0.06, fract( q.x / 0.24 ) );
  const int PANELS[5] = int[5]( 5, 7, 11, 4, 0 ); // bakery sage, toys blue, books camel, jars teal, flowers cream
  winAdd( winData( WIN_FABRICS, PANELS[ clamp( goods - PIC_GOODS_BAKERY, 0, 4 ) ] ).rgb * ( 0.6 * boards ), winY( min( 1.62, 0.8 * winSize.y + 0.3 ) - q.y ) );
  vec4 hit = winRoom( 0.6, 0.7, 2.0, 5.0 );
  winEnd( WIN_CREAM, 0.3 / ( 1.0 + 0.35 * hit.z ), hit );
}

// Frost on the outside of the pane, thick in its lower corners and along its foot and thinning out from
// there, more of it on some windows than on others. most: how far it reaches at most, in metres.
float winFrost( float most ) {
  float amount = winRand( 16.0 );
  float reach = min( most * mix( 0.35, 1.0, amount ), 0.7 * min( winSize.x, winSize.y ) );
  vec2 corner = vec2( min( winAt.x, winSize.x - winAt.x ), winAt.y );
  float near = max( 1.0 - length( corner * vec2( 1.0, 0.8 ) ) / reach, 0.55 - corner.y / ( 0.35 * reach ) );
  if ( near <= - 0.3 || amount < 0.2 ) return 0.0;
  // Its feathers run out from the corner: the fibres of the noise sheet, turned by half a right angle.
  float side = winAt.x < 0.5 * winSize.x ? 1.0 : - 1.0;
  mat2 turn = 1.9 * mat2( side, side, - 1.0, 1.0 );
  vec4 ice = textureGrad( surfSheet, turn * vec2( side * corner.x, corner.y ) + amount, turn * winDx, turn * winDy ) - 0.5;
  float cover = smoothstep( - 0.3, 1.0, near + 0.5 * ice.r + 0.35 * ice.b );
  return 0.8 * cover * clamp( 1.0 + 0.8 * ice.b + 0.8 * ice.g, 0.0, 1.0 );
}

void main() {
  winSize = size;
  winSeed = seed;
  winAt = vUv * size;
  winPx = size / vec2( ${SIZE.map((n) => n.toFixed(1)).join(', ')} );
  winDx = vec2( winPx.x, 0.0 );
  winDy = vec2( 0.0, winPx.y );
  winFine = 1.0 - smoothstep( 0.012, 0.04, max( winPx.x, winPx.y ) );
  winSlope = vec2( 0.55, - 1.15 );
  winSum = winGlow = winOwn = vec3( 0.0 );
  winLeft = 1.0;
  winThrough = 1.0;
  const bool cosy = ROOM < 2; // homes: a lamp somewhere in the room; elsewhere the light is even
  winLampAt = vec4( size.x * mix( 0.5, cosy ? mix( 0.1, 0.9, winRand( 52.0 ) ) : 0.5, 0.8 ), size.y * ( cosy ? 0.78 : 1.05 ), cosy ? 1.1 : 1.6, cosy ? 0.42 : 0.12 );
  #if ROOM == 0
    winHome();
  #elif ROOM == 1
    winPlain();
  #elif ROOM == 2
    winOffice();
  #elif ROOM == 3
    winCafe( choice );
  #elif ROOM == 4
    winHall();
  #elif ROOM == 5
    winStained();
  #elif ROOM == 7
    winGarden();
  #elif ROOM == 8
    winEnd( WIN_CREAM, 0.2, vec4( winLayer( 0.6 ), 0.6, 0.0 ) ); // one looks straight in through the roof: no floor, only the glow
  #else
    winShop( choice );
  #endif
  // The reveal shades the edges.
  float rim = smoothstep( 0.0, 0.14, min( min( winAt.x, size.x - winAt.x ), size.y - winAt.y ) );
  vec3 look = winSum * mix( 0.62, 1.0, rim ), shine = winGlow * light * mix( 0.6, 1.0, rim ), own = 3.2 * winOwn;
  #if ROOM != 5
    float frost = winFrost( cosy ? 0.5 : 0.28 );
    shine = mix( shine, 0.36 * light + 0.3 * shine, frost ); // ice on the pane lights up all over
    own *= 1.0 - 0.7 * frost;
    look = mix( look, vec3( 0.75, 0.82, 0.9 ), frost );
  #endif
  gl_FragColor = light.r > 0.0 ? vec4( ( shine + own ) / RANGE, dot( look, vec3( 0.33 ) ) ) : vec4( look, own.r / RANGE );
}`;

const uniforms = {
  /** The pictures. */
  rooms: { value: null } as IUniform<Texture | null>,
  /**
   * For every kind of glass: the size of its windows and which pictures it has (the first, how many with the light
   * on), then how many with the light off, how many windows of 101 are lit, in how many of the dark ones
   * somebody watches television, and whether every window has a lamp of its own.
   */
  roomKinds: {
    value: GLASS.flatMap(({ behind, first }) => {
      const { size, lit, dark } = ROOMS[behind];
      const home = behind === 'home';
      return [new Vector4(...size, first, lit), new Vector4(dark, LIT[behind] * 101, home ? 0.28 : 0, home || behind === 'plain' ? 1 : 0)];
    }),
  },
  roomGold: { value: swatchColor('lamp_gold').multiplyScalar(RANGE / swatchColor('lamp_gold').r) },
};

/** Every material with windows needs these (in onBeforeCompile). */
export const ROOM_UNIFORMS: Readonly<Record<string, IUniform>> = uniforms;

/** Declares the pictures. */
export const ROOM_PARS = /* glsl */ `
#define ROOM_STAINED ${GLASS.findIndex(({ behind }) => behind === 'stained')}
#define ROOM_MEAN ${Math.floor(Math.log2(Math.max(...SIZE)))} // the smallest copy of a picture: a single texel
#define ROOM_RANGE ${RANGE.toFixed(1)}
uniform highp sampler2DArray rooms;
uniform vec4 roomKinds[ ${2 * GLASS.length} ];
uniform vec3 roomGold;
`;

/** Draw all the pictures. Once, before anything of the city is drawn. */
export async function drawRooms(renderer: WebGLRenderer): Promise<void> {
  if (uniforms.rooms.value) return;
  const target = new WebGLArrayRenderTarget(...SIZE, count, { depthBuffer: false, colorSpace: SRGBColorSpace, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: 4 });
  target.texture.name = 'Rooms';
  const shared = { winMask: { value: maskSheet() }, winTable: { value: colourTable() }, surfSheet: { value: noiseSheet() } };
  /** One for each picture, in their order. */
  const materials: ShaderMaterial[] = [];
  const plan = (behind: Room, layer: number, lit: boolean, style: number, choice = 0, size: readonly [number, number] = ROOMS[behind].size): void => {
    const own = { size: { value: new Vector2(...size) }, seed: { value: 7 * layer + 5 }, style: { value: style }, choice: { value: choice }, light: { value: new Color(0, 0, 0) } };
    if (lit) own.light.value.set(LIGHT[behind]).multiplyScalar(behind === 'home' || behind === 'plain' || behind === 'lantern' ? 1.5 : behind === 'garden' ? 3.5 : 2);
    materials[layer] = new ShaderMaterial({ name: `Room ${behind}`, defines: { ROOM: Object.keys(ROOMS).indexOf(behind), RANGE: RANGE.toFixed(1) }, fragmentShader: DRAWING, uniforms: { ...shared, ...own } });
  };
  plan('stained', 0, true, 0, 0, [2.5, 2.5]);
  for (const { behind, goods, cloth, first } of GLASS) {
    const { lit, dark } = ROOMS[behind];
    const choice = goods ? PICTURES.findIndex(({ name }) => name === goods) : cloth ? layout.fabrics.indexOf(cloth) : 0;
    if (choice < 0) throw new Error(`palette.json: there is no ${goods ?? cloth} to put behind a window.`);
    for (let n = 0; n < lit + dark; n += 1) plan(behind, first + n, n < lit, n < lit ? (n + 0.5) / lit : (n - lit + 0.5) / dark, choice);
  }
  await prepareFull(renderer, materials);
  const before = renderer.getRenderTarget();
  materials.forEach((material, layer) => {
    target.texture.generateMipmaps = layer === count - 1; // of all pictures at once, after the last one
    drawFull(renderer, material, target, layer);
    material.dispose();
  });
  renderer.setRenderTarget(before);
  shared.winTable.value.dispose();
  uniforms.rooms.value = target.texture;
}
