/**
 * The windows of the city: which room each of them shows, whether its light is on, and what the glass mirrors
 * (look steps 4 and 12). The rooms are pictures, drawn by rooms.ts when the game starts.
 *
 * - A pane is one flat quad. Its UVs spread across its swatch's texel, so the shader knows where on the pane it is.
 * - The swatch says what is behind the glass (blender/palette.json "surfaces", pattern "glass"), and the seed in
 *   `_WINDOW` picks the picture, so no two windows need to look the same. A wide pane shows several, side by side.
 * - Most windows are lit; which ones follows from the seed by the rule that the kit uses too (blender/kit/shade.py).
 *   In a few of the dark rooms somebody watches television.
 * - The panes mirror the night sky, or, seen from above, the street in front of them with its lamps.
 */
import { CITY_PARS } from './lamps';
import { ROOM_PARS } from './rooms';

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

/**
 * Declarations for the palette shader. It needs surfHash(), `surfKind`, the colours of snow.ts, `cityLit`, `cityTime` and lampsAt() of
 * lamps.ts, and nightSky() of night.ts.
 */
export const WINDOW_PARS = /* glsl */ `
${CITY_PARS}
${ROOM_PARS}
varying vec4 vWindow;
vec3 winShine = vec3( 0.0 ); // the light that comes out

#if LAMPS > 0
vec3 lampsAt( vec3 place );
#endif
vec3 winMirrors( vec3 way ) {
#if NIGHT > 0
  vec3 seen = nightSky( way );
  #if LAMPS > 0
    if ( way.y < 0.0 ) { // the snow down there, with the light of the lamps on it
      float far = vSurfWorld.y / max( - way.y, 0.02 );
      vec2 there = vSurfWorld.xz + way.xz * min( far, 400.0 );
      seen = mix( nightHaze + 0.5 * lampsAt( vec3( there.x, 1.0, there.y ) ), seen, smoothstep( 100.0, 300.0, far ) );
    }
  #endif
  return seen;
#else
  return vec3( 0.01, 0.018, 0.03 );
#endif
}

// kind: of glass. a, b, posX, posY: how the place on the pane and the place in the city change from this pixel to its neighbours.
vec3 winLook( int kind, vec2 a, vec2 b, vec3 posX, vec3 posY ) {
  vec4 room = roomKinds[ 2 * kind ], more = roomKinds[ 2 * kind + 1 ];
  float seed = floor( vWindow.y ), own = mod( seed, 101.0 );
  // As many pictures as fit. A pane of another shape shows a part of one, from the top.
  vec2 size = vec2( length( posX * b.y - posY * a.y ), length( posY * a.x - posX * b.x ) ) / max( abs( a.x * b.y - b.x * a.y ), 1e-9 );
  vec2 many = clamp( floor( size / room.xy + 0.5 ), 1.0, 30.0 );
  bool rose = kind == ROOM_STAINED && size.x > 0.8 * size.y;
  if ( rose ) many = vec2( 1.0 );
  vec2 at = clamp( vWindow.zw, 0.0, 1.0 ) * many, tile = min( floor( at ), many - 1.0 );
  vec2 one = size / ( many * room.xy );
  vec2 part = rose ? vec2( 1.0 ) : min( 1.25 * one / one.yx, 1.0 );
  at = vec2( 0.5, 1.0 ) + ( at - tile - vec2( 0.5, 1.0 ) ) * part;

  bool on = mod( own * 37.0, 101.0 ) < more.y;
  float pick = surfHash( vec2( seed + 0.13, dot( tile, vec2( 3.1, 7.7 ) ) + 0.71 ) );
  float lamp = more.w > 0.5 ? seed : own; // whose lamp this is
  bool office = more.w < 0.5 && more.y < 101.0; // one tenant likes it bright, the next one works by a warm desk lamp
  float turn = clamp( ( cityLit - 0.9 * surfHash( vec2( lamp, 50.3 ) ) ) * 10.0, 0.0, 1.0 ); // the city's lights go on one by one
  if ( fract( 37.0 * pick ) < 0.5 && ! rose ) at.x = 1.0 - at.x;
  float which = rose ? 0.0 : room.z + floor( on ? pick * room.w : room.w + pick * more.x );
  vec4 seen = finishShows < 1.0 ? texelFetch( rooms, ivec3( 0, 0, which ), ROOM_MEAN ) : vec4( 0.0 ); // from high up a pane is a pixel or two (finishes.ts)
  if ( finishShows > 0.0 ) seen = mix( seen, textureGrad( rooms, vec3( at, which ), a * many * part, b * many * part ), finishShows );

  vec3 look;
  if ( on ) {
    look = 0.6 * seen.aaa;
    float cool = surfHash( vec2( lamp, 53.3 ) ), bright = surfHash( vec2( lamp, 54.3 ) );
    if ( office ) cool *= cool;
    winShine = seen.rgb * mix( vec3( 1.06, office ? 0.84 : 0.92, office ? 0.5 : 0.74 ), vec3( 0.97, 1.04, 1.16 ), cool ) * ( ROOM_RANGE * turn * ( office ? mix( 0.35, 1.6, bright * bright ) : mix( 0.6, 1.25, bright ) ) );
  } else {
    look = 0.35 * seen.rgb; // little of the street's light gets in, and less comes out again
    winShine = roomGold * ( seen.a * turn );
    if ( fract( 91.0 * pick ) < more.z ) {
      float beat = cityTime * 1.6 + 97.0 * pick, k = floor( beat ); // a new picture less than twice a second
      float bright = mix( surfHash( vec2( k, seed ) ), surfHash( vec2( k + 1.0, seed ) ), smoothstep( 0.6, 1.0, beat - k ) );
      winShine += look * mix( vec3( 0.2, 0.36, 0.75 ), vec3( 0.42, 0.52, 0.72 ), bright ) * ( 5.0 * turn * mix( 0.5, 1.1, bright ) );
    }
  }
  // More is mirrored at a flat angle, and by the coated glass of office towers.
  vec3 view = normalize( vSurfWorld - cameraPosition ), facing = normalize( cross( posX, posY ) );
  float glance = 1.0 - abs( dot( view, facing ) );
  float share = ( office ? 0.16 : 0.05 ) + 0.5 * glance * glance * glance * glance;
  winShine = mix( winShine, winMirrors( reflect( view, facing ) ), share );
  return look * ( 1.0 - share );
}
`;

/** Runs after the palette colour is read, and sets `winShine`. Derivatives are taken outside the branch, as GLSL asks. */
export const WINDOW_MAP = /* glsl */ `
{
  vec3 posX = dFdx( vSurfWorld ), posY = dFdy( vSurfWorld );
  vec2 paneX = dFdx( vWindow.zw ), paneY = dFdy( vWindow.zw );
  if ( vWindow.x > 0.5 && surfKind == SURF_GLASS ) diffuseColor.rgb = winLook( int( surfProps.g * 255.0 + 0.5 ), paneX, paneY, posX, posY );
}
`;
