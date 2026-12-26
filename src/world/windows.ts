/**
 * What lies behind the window glass (look step 4): curtains, blinds, lace, candles and little trees on
 * the sill, shop displays, cafes, offices, halls and stained glass, drawn in the palette shader.
 *
 * - A pane is one flat quad. Its UVs spread across its swatch's texel, so the shader knows where on the
 *   pane it is; how fast that changes over the surface gives the pane's size (whole decimetres, kit/shapes.py).
 * - The swatch says what is behind the glass (blender/palette.json "surfaces", pattern "glass"), and the
 *   seed in `_WINDOW` picks curtains, colours, ornaments and frost, so no two windows need to look the same.
 * - Things hang and stand at real distances behind the glass and shift with the view (on Low they stay
 *   flat). Layers are put together from the glass inwards, each covering what lies behind it; their
 *   edges are smoothed over one pixel, and fine patterns turn into plain tones from afar.
 * - Pictures (lace, candles, cakes, toys) come from the mask sheet, coloured from the palette.
 *
 * - The light in the rooms (look step 12): most windows are lit, which ones follows from the seed by the
 *   rule that the kit uses too (blender/kit/shade.py). A lamp hangs in every room, so walls are brighter
 *   near it. Curtains and blinds let some of its light through, plants and cats stand dark against it,
 *   goods in a shop are lit from the front, and candles and paper stars glow by themselves. In a few of
 *   the dark rooms somebody watches television.
 */
import { Color, DataTexture, FloatType, NearestFilter, RGBAFormat } from 'three';
import layout from '../../blender/masks.json';
import paletteJson from '../../blender/palette.json';
import { CITY_PARS } from './lamps';
import { swatchColor } from './palette';

const PICTURES = Object.entries(layout.tiles).flatMap(([name, tile]) => ('metres' in tile ? [{ name, tile }] : []));
const BEHIND = ['home', 'plain', 'office', 'cafe', 'hall', 'stained', 'shop'];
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
};
const FABRICS = PICTURES.length;
const STAINED = FABRICS + 1;
const ROOM = FABRICS + 2;
const LIGHTS = FABRICS + 3;

const { light: LIGHT, lit: LIT, swatches: SURFACES } = paletteJson.surfaces as unknown as {
  readonly light: Record<string, string>;
  readonly lit: Record<string, number>;
  readonly swatches: Record<string, { readonly glow?: number }>;
};

/** How a glass swatch is stored in the surface-properties texture: what is behind it, and which goods or cloth. */
export function glassCode(behind = 'plain', goods?: string, cloth?: string): [number, number] {
  const kind = BEHIND.indexOf(behind);
  const choice = goods ? PICTURES.findIndex(({ name }) => name === goods) : cloth ? layout.fabrics.indexOf(cloth) : 0;
  if (kind < 0 || choice < 0) throw new Error(`Unknown glass: ${behind} ${goods ?? cloth ?? ''}`);
  return [kind * 16, choice * 8];
}

let table: DataTexture | null = null;

/**
 * One row per picture (its rectangle on the sheet, its width in metres, its three colours; alpha: this one
 * glows), then fabrics, stained glass, room colours, and the light behind each kind of window (alpha: how
 * many of them are lit).
 */
export function windowTable(): DataTexture {
  if (table) return table;
  const basics = Object.values(BASICS);
  const width = Math.max(5, layout.fabrics.length, layout.stained.length, basics.length, BEHIND.length);
  const data = new Float32Array(width * (LIGHTS + 1) * 4);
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
  BEHIND.forEach((kind, i) => put(LIGHTS, i, [...new Color(LIGHT[kind]).toArray(), LIT[kind] ?? 0]));
  table = new DataTexture(data, width, LIGHTS + 1, RGBAFormat, FloatType);
  table.name = 'WindowTable';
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
  `#define WIN_LIGHTS ${LIGHTS}`,
  `#define WIN_SHEET ${layout.size.toFixed(1)}`,
].join('\n');

/** Vertex shader: is this glass, which seed (whole numbers survive interpolation) and where on the pane. */
export const WINDOW_VERTEX_PARS = /* glsl */ `
attribute vec2 _window;
varying vec4 vWindow;
`;
export const WINDOW_VERTEX = /* glsl */ `
vWindow = vec4( 0.0 ); // meshes without _window read (0, 0)
if ( _window.x > 0.5 ) {
  vec2 texel = fract( uv * 16.0 ); // the glass spans 0.84 of its texel (Builder.TEXEL_INSET), upside down in glTF
  float seed = floor( _window.y * 1024.0 );
  #ifdef USE_BATCHING
    // Other curtains for another copy. What is lit stays lit, as the kit has stored its light (shade.py): that goes by the rest after 101.
    if ( seed < 1010.0 ) seed = mod( seed, 101.0 ) + 101.0 * mod( floor( seed / 101.0 ) + batchingOwn.y, 10.0 );
  #endif
  vWindow = vec4( 1.0, seed + 0.5, ( texel.x - 0.08 ) / 0.84, ( 0.92 - texel.y ) / 0.84 );
}
`;

/** Declarations for the palette shader. It needs surfHash(), `surfKind`, the noise sheet, the colours of snow.ts, and `cityLit` and `cityTime` of lamps.ts. */
export const WINDOW_PARS = /* glsl */ `
${NAMES}
${CITY_PARS}
uniform sampler2D winMask;
uniform sampler2D winTable;
varying vec4 vWindow;

// The pane: where on it this pixel is and its size (metres from its lower left corner), how the view
// slants into the room (metres sideways and up per metre inwards), and the size of a pixel.
vec2 winAt, winSize, winSlope, winDx, winDy, winPx;
float winSeed, winFine;
vec3 winSum; // what the street's light falls on
vec3 winGlow; // what the room's lamp shines on or through
vec3 winOwn; // what glows by itself
vec3 winShine = vec3( 0.0 ); // the light that comes out in the end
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

vec3 winFabric( float n ) { // two in five are cream or white
  float r = winRand( n );
  return winData( WIN_FABRICS, r < 0.4 ? int( r * 5.0 ) : 2 + int( ( r - 0.4 ) / 0.6 * ( WIN_FABRIC_COUNT - 2.0 ) ) ).rgb;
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
  float style = winRand( 1.0 );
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
  float r = winRand( 2.0 );
  winBlind( winRand( 8.0 ) < 0.75 ? WIN_WHITE : WIN_STONE, winSize.y * ( r < 0.3 ? 0.93 : mix( 0.06, 0.82, winRand( 3.0 ) ) ), 1.0 );
  if ( winSlope.y < - 0.05 ) { // desks along the window, a little below its foot
    float d = ( winAt.y + 0.14 ) / - winSlope.y;
    float x = winAt.x + winSlope.x * d + 1.9 * winRand( 4.0 );
    float along = mod( x, 1.9 );
    float px = winDeeper();
    float paper = winWithin( along, 0.95, 1.17, winPx.x ) * winWithin( d, 0.45, 0.75, px );
    float screen = winWithin( along, 0.3, 0.82, winPx.x ) * winWithin( d, 0.55, 0.66, px );
    vec3 desk = mix( mix( WIN_WOOD * 1.7, WIN_WHITE, paper ), WIN_LEAD, screen );
    winThrough = 1.6;
    winAdd( desk * 0.4, winWithin( along, 0.1, 1.6, winPx.x ) * winWithin( d, 0.3, 0.98, px ) );
  }
  vec4 hit = winRoom( 0.95, 0.15, 4.0, 5.0 );
  vec3 colour = hit.w > 2.5 ? WIN_WHITE * 0.7 : ( hit.w > 1.5 ? WIN_SLATE * 0.7 : WIN_STONE );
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
  winPendants( winLayer( 1.1 ), 2.4, winSize.y * 0.72, 0.28, WIN_BRASS );
  vec4 hit = winRoom( 0.9, 1.2, 2.5, 6.0 );
  vec3 colour = WIN_STONE;
  if ( hit.w > 1.5 && hit.w < 2.5 ) { // a chequered marble floor
    float px = max( winPx.x, winDeeper() );
    vec2 tile = clamp( ( abs( fract( vec2( hit.x, hit.z ) / 1.1 ) - 0.5 ) - 0.25 ) * 1.1 / px + 0.5, 0.0, 1.0 );
    colour = mix( WIN_WHITE * 1.2, WIN_SLATE * 0.5, abs( tile.x - tile.y ) );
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

// a, b, posX, posY: how the place on the pane and the surface point change from this pixel to its neighbours.
vec3 winLook( vec4 props, vec2 a, vec2 b, vec3 posX, vec3 posY ) {
  float det = a.x * b.y - b.x * a.y;
  if ( abs( det ) < 1e-10 ) return WIN_NIGHT * 0.3; // edge-on, or smaller than a pixel
  vec3 right = ( posX * b.y - posY * a.y ) / det, up = ( posY * a.x - posX * b.x ) / det;
  winSize = max( floor( vec2( length( right ), length( up ) ) * 10.0 + 0.5 ) / 10.0, 0.1 );
  right = normalize( right );
  up = normalize( up );
  winAt = clamp( vWindow.zw, 0.0, 1.0 ) * winSize;
  winDx = a * winSize;
  winDy = b * winSize;
  winPx = max( abs( winDx ) + abs( winDy ), vec2( 1e-5 ) );
  winFine = 1.0 - smoothstep( 0.012, 0.04, max( winPx.x, winPx.y ) );
  vec3 view = normalize( vSurfView );
  float facing = clamp( dot( view, cross( right, up ) ), 0.0, 1.0 );
  winSlope = vec2( 0.0 );
  #if SURF_STEPS > 0
    winSlope = - vec2( dot( view, right ), dot( view, up ) ) / max( facing, 0.2 );
  #endif
  winSeed = floor( vWindow.y );
  winSum = winGlow = winOwn = vec3( 0.0 );
  winLeft = 1.0;
  winThrough = 1.0;
  int behind = int( floor( props.g * 255.0 / 16.0 + 0.5 ) ), choice = int( floor( props.b * 255.0 / 8.0 + 0.5 ) );
  // The lamp in the room: off for some, and in some of those a television flickers.
  vec4 light = winData( WIN_LIGHTS, behind );
  float turn = clamp( ( cityLit - 0.9 * winRand( 50.0 ) ) * 10.0, 0.0, 1.0 ); // the city's lights go on one by one
  bool on = mod( winSeed * 37.0, 101.0 ) < light.a * 101.0;
  bool cosy = behind < 2; // homes: a lamp somewhere in the room; elsewhere the light is even
  winLampAt = vec4( winSize.x * mix( 0.5, cosy ? mix( 0.1, 0.9, winRand( 52.0 ) ) : 0.5, 0.8 ), winSize.y * ( cosy ? 0.78 : 1.05 ), cosy ? 1.1 : 1.6, cosy ? 0.42 : 0.12 );
  vec3 lamp = light.rgb * mix( vec3( 1.06, 0.92, 0.74 ), vec3( 0.97, 1.04, 1.16 ), winRand( 53.0 ) ) * ( ( cosy ? 1.5 : 2.0 ) * mix( 0.6, 1.25, winRand( 54.0 ) ) );
  if ( ! on ) {
    lamp = vec3( 0.0 );
    if ( behind == 0 && winRand( 51.0 ) < 0.28 ) {
      float beat = cityTime * 1.6 + 97.0 * winRand( 55.0 ), k = floor( beat ); // a new picture less than twice a second
      float bright = mix( surfHash( vec2( k, winSeed ) ), surfHash( vec2( k + 1.0, winSeed ) ), smoothstep( 0.6, 1.0, beat - k ) );
      lamp = mix( vec3( 0.2, 0.36, 0.75 ), vec3( 0.42, 0.52, 0.72 ), bright ) * mix( 0.5, 1.1, bright );
      winLampAt = vec4( winRand( 52.0 ) < 0.5 ? 0.0 : winSize.x, 0.3 * winSize.y, 1.2, 0.5 );
    }
  }
  lamp *= turn;
  if ( behind == 0 ) winHome();
  else if ( behind == 2 ) winOffice();
  else if ( behind == 3 ) winCafe( choice );
  else if ( behind == 4 ) winHall();
  else if ( behind == 5 ) winStained();
  else if ( behind == 6 ) winShop( choice );
  else winPlain();
  // The reveal shades the edges, and the glass mirrors a little sky, more of it at a flat angle.
  float rim = min( min( winAt.x, winSize.x - winAt.x ), winSize.y - winAt.y );
  vec3 look = winSum * mix( 0.62, 1.0, smoothstep( 0.0, 0.14, rim ) );
  float sky = 0.05 + 0.5 * pow( 1.0 - facing, 4.0 );
  look = mix( look, WIN_NIGHT, sky );
  winShine = ( winGlow * lamp + winOwn * ( 3.2 * turn ) ) * ( mix( 0.6, 1.0, smoothstep( 0.0, 0.14, rim ) ) * ( 1.0 - sky ) );
  if ( behind == 5 ) return look;
  float frost = winFrost( cosy ? 0.5 : 0.28 );
  winShine = mix( winShine, 0.36 * lamp + 0.3 * winShine, frost ); // ice on the pane lights up all over
  return mix( look, 0.9 * mix( snowHollow, snowColour, 0.6 ), frost );
}
`;

/** Runs after the palette colour is read, and sets `winShine`. Derivatives are taken outside the branch, as GLSL asks. */
export const WINDOW_MAP = /* glsl */ `
{
  vec3 posX = dFdx( vSurfPos ), posY = dFdy( vSurfPos );
  vec2 paneX = dFdx( vWindow.zw ), paneY = dFdy( vWindow.zw );
  if ( vWindow.x > 0.5 && surfKind == SURF_GLASS ) diffuseColor.rgb = winLook( surfProps, paneX, paneY, posX, posY );
}
`;
