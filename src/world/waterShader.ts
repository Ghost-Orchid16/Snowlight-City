/**
 * Water in winter, in GLSL (look steps 8 and 9): a pond frozen all over, and a river that is frozen along
 * its banks and runs open in the middle. The chart of shore.ts tells every place how far the shore is and
 * which way the water runs there.
 *
 * - Ice: clear and dark, milky in places, with long cracks that go down into it, the arcs that skates have
 *   cut, and snow that the wind has left on it in drifts: a lot of it where nobody skates.
 * - Open water: dark, with ripples that run with the river. They bend what is mirrored in it, and draw the
 *   lamps out into long broken streaks. Slush drifts along, more of it beside the ice.
 * It needs the snow of snow.ts, `cityTime` of lamps.ts, nightSky() of night.ts and the mirror of mirror.ts.
 */
import { RIPPLE_SLOPE } from './ripples';

/** Seconds that a ripple drifts before a new one takes over. A share of the 4096 at which the city's clock starts again. */
const DRIFT = 4;

export const WATER_PARS = /* glsl */ `
#define SHINY // lamps glint in it on every quality level
uniform sampler2D waterChart; // red, green: the flow in metres a second; blue: metres from the shore; alpha: 0 a river, 0.6 to 1 a pond, 1 where people skate
uniform vec4 waterRect; // the chart's corner (x, z), and one over its size
uniform sampler2D waterRipples;
uniform float waterRuns; // 0: the flow map is left out

float waterOpen = 0.0; // how much of this pixel is not frozen
float waterMirror = 0.0; // how much it mirrors
float waterFrost = 0.0; // and how blurred
float waterRough = 0.5;
vec2 waterTilt = vec2( 0.0 ); // how the surface leans, along x and z

// Long cracks across the ice. x: the crack, y: the white wall that it makes down into the ice.
// lean: how far the view goes sideways for every metre down.
vec2 iceCracks( vec2 p, vec2 lean, float px ) {
  vec2 sum = vec2( 0.0 );
  p += 0.5 * ( textureLod( surfSheet, p / 9.0, 2.0 ).rg - 0.5 );
  for ( int i = 0; i < 7; i ++ ) {
    float f = float( i );
    float turn = 0.4488 * f + 0.7 * surfHash( vec2( f, 1.7 ) );
    vec2 n = vec2( cos( turn ), sin( turn ) );
    float gap = 3.6 + 4.4 * surfHash( vec2( f, 5.1 ) );
    float d = dot( p, n ) / gap, k = floor( d );
    float off = ( d - k - 0.25 - 0.5 * surfHash( vec2( k, f ) ) ) * gap; // metres from the crack
    float along = dot( p, vec2( - n.y, n.x ) );
    float part = smoothstep( 0.44, 0.6, surfNoise( vec2( along / 2.6 + 17.3 * k, 7.3 * f + k ) ) );
    float wide = 0.01 + 0.016 * part * surfNoise( vec2( along * 5.0, k + f ) );
    sum.x = max( sum.x, part * wide / max( px, wide ) * ( 1.0 - smoothstep( 0.0, max( px, wide ), abs( off ) ) ) );
    float way = dot( lean, n );
    float deep = - off / ( abs( way ) < 0.08 ? ( way < 0.0 ? - 0.08 : 0.08 ) : way ); // where the view meets the wall
    float wall = step( 0.0, deep ) * ( 1.0 - smoothstep( 0.02, 0.26, deep ) );
    sum.y += part * wall * mix( 0.45, 1.0, surfNoise( vec2( along * 9.0, deep * 14.0 + k ) ) );
  }
  return min( sum, 1.0 );
}

// Plates that the edge of the ice has broken into. x: metres from the rim of the one at p, yz: its middle.
vec3 icePlates( vec2 p, float size ) {
  vec2 q = p / size, id = floor( q ), f = q - id;
  vec2 own = vec2( 0.0 );
  float near = 9.0;
  for ( int k = 0; k < 9; k ++ ) {
    vec2 g = vec2( k % 3, k / 3 ) - 1.0;
    vec2 to = g + 0.5 + 0.8 * ( vec2( surfHash( id + g + 0.3 ), surfHash( id + g + 6.1 ) ) - 0.5 ) - f;
    float d = dot( to, to );
    if ( d < near ) { near = d; own = to; }
  }
  float rim = 9.0;
  for ( int k = 0; k < 9; k ++ ) {
    vec2 g = vec2( k % 3, k / 3 ) - 1.0;
    vec2 to = g + 0.5 + 0.8 * ( vec2( surfHash( id + g + 0.3 ), surfHash( id + g + 6.1 ) ) - 0.5 ) - f;
    vec2 between = to - own;
    if ( dot( between, between ) > 1e-4 ) rim = min( rim, dot( 0.5 * ( own + to ), normalize( between ) ) );
  }
  return vec3( rim * size, p + own * size );
}

// The arcs that skates have cut: long sweeps, hardly ever a whole ring.
float iceSkates( vec2 p, float px ) {
  float sum = 0.0;
  for ( int i = 0; i < 10; i ++ ) {
    float f = float( i );
    float cell = 3.4 + 0.9 * f, c = cos( 1.7 * f ), s = sin( 1.7 * f );
    vec2 q = mat2( c, s, - s, c ) * p / cell + 5.3 * f;
    vec2 id = floor( q );
    vec2 lot = vec2( surfHash( id + f ), surfHash( id + f + 11.1 ) );
    float r = 0.24 + 0.24 * lot.x;
    vec2 to = q - id - 0.5 - ( 0.5 - r ) * ( 2.0 * vec2( lot.y, fract( 7.0 * lot.x ) ) - 1.0 );
    float off = abs( length( to ) - r ) * cell;
    float part = smoothstep( 0.0, 0.5, sin( atan( to.y, to.x ) + 6.2832 * lot.y ) - 0.45 );
    const float WIDE = 0.013;
    sum += part * WIDE / max( px, WIDE ) * ( 1.0 - smoothstep( 0.0, 1.4 * max( px, WIDE ), off ) );
  }
  return min( sum, 1.0 );
}
`;

export const WATER_MAP = /* glsl */ `
float surfHeight = 0.0;
vec2 surfClimb = vec2( 0.0 );
{
  vec2 at = vSurfWorld.xz, dx = dFdx( at ), dy = dFdy( at );
  float px = max( length( dx ), length( dy ) );
  vec4 shore = textureLod( waterChart, ( at - waterRect.xy ) * waterRect.zw, 0.0 );
  bool pond = shore.a > 0.3;
  float wild = pond ? clamp( 2.5 - 2.5 * shore.a, 0.0, 1.0 ) : 0.0; // nobody skates here
  shore.rg *= waterRuns;
  float far = shore.b;
  // Far from the town the river is frozen over, and then under snow. It closes in bays and pools, not all across at once.
  float shut = pond ? 0.0 : smoothstep( 515.0, 700.0, abs( at.x ) + 100.0 * ( 0.7 * surfNoise( at / vec2( 34.0, 15.0 ) ) + 0.3 * surfNoise( at / 8.0 ) - 0.5 ) );
  float shelf = 1.2; // metres of ice along its banks: some more of it where it is wide
  #if CITY > 0
    shelf = 5.0 + 9.0 * ( surfNoise( vec2( at.x / 23.0, 3.7 * step( 136.4, at.y ) ) ) - 0.4 ) + 60.0 * shut;
  #endif
  // Snow and ice have soft outlines: nothing in them is smaller than a hand (or a finger, in mid).
  float hand = surfWider( dx, dy, 0.2, 1.0 ), finger = surfWider( dx, dy, 0.06, 1.0 );
  vec4 big = textureGrad( surfSheet, at / 7.0, dx * hand / 7.0, dy * hand / 7.0 ) - 0.5;
  vec4 mid = textureGrad( surfSheet, at.yx / 1.9, dx.yx * finger / 1.9, dy.yx * finger / 1.9 ) - 0.5;
  // Metres from the edge of the ice; below 0 is open water. A pond has none. A river's ice ends in broken
  // plates: whole ones belong to it or not, and water shows between the last of them.
  float edge = pond ? 9.0 : shelf + 2.3 * big.r + 0.3 * mid.r - far;
  float lip = 0.0; // the wet blue rim of a plate
  waterOpen = edge > 0.0 ? 0.0 : 1.0;
  if ( abs( edge ) < 1.5 ) {
    vec3 plate = icePlates( at + 0.16 * vec2( mid.r, mid.b ), 0.62 );
    float reach = shelf + 2.3 * ( textureLod( surfSheet, plate.yz / 7.0, 1.0 ).r - 0.5 ) - textureLod( waterChart, ( plate.yz - waterRect.xy ) * waterRect.zw, 0.0 ).b;
    float loose = 1.0 - smoothstep( 0.05, 0.75, reach );
    float in_ = plate.x - 0.055 * loose;
    float whole = reach > 0.0 ? mix( 1.0, smoothstep( - 0.6 * px - 0.003, 0.6 * px + 0.003, in_ ), smoothstep( 0.0, 0.12, loose ) ) : 0.0;
    lip = loose * ( 1.0 - smoothstep( 0.0, 0.08 + px, in_ ) );
    waterOpen = 1.0 - whole;
    edge = reach > 0.0 ? max( reach, 0.02 ) : min( edge, - 0.02 );
  }

  vec3 colour = vec3( 0.0 );
  if ( waterOpen < 1.0 ) {
    vec3 eye = normalize( cameraPosition - vSurfWorld );
    vec2 lean = - 0.75 * eye.xz / max( eye.y, 0.3 );
    // The snow on it: along the banks, and in drifts that the wind has drawn out.
    // No two of them are alike: every few metres the sheet jumps to another part of itself.
    float lot = 9.0 * textureLod( surfSheet, at / 131.0, 5.0 ).r, part = floor( lot );
    vec2 along = vec2( 0.12 * at.x + 0.044 * at.y, 0.052 * at.y - 0.032 * at.x ) + 0.17 + part * vec2( 0.37, 0.61 );
    vec4 blown = mix( textureGrad( surfSheet, along, 0.12 * dx * hand, 0.12 * dy * hand ), textureGrad( surfSheet, along + vec2( 0.37, 0.61 ), 0.12 * dx * hand, 0.12 * dy * hand ), smoothstep( 0.15, 0.85, lot - part ) ) - 0.5;
    vec2 field = vec2( 0.94 * at.x + 0.34 * at.y, 0.94 * at.y - 0.34 * at.x ) / vec2( 41.0, 17.0 );
    float thick = wild * ( 0.9 * surfNoise( field ) + 0.5 * surfNoise( 2.7 * field + 7.3 ) - 0.58 ); // here more, there less
    float bank = pond ? 1.0 - smoothstep( 0.1, 1.5, far + 2.6 * big.r + 0.8 * mid.r ) : 1.0 - 0.9 * smoothstep( 0.1, 0.34, blown.r + 0.5 * mid.r );
    float drifts = smoothstep( 0.1, 0.3, blown.r + thick + 0.45 * big.g + 0.25 * mid.r ) * ( pond ? 1.0 - 0.7 * ( 1.0 - wild ) * smoothstep( 1.4, 2.8, far ) : 1.0 );
    float deep = clamp( max( bank, drifts ) + 0.12 * mid.g * ( bank + drifts ), 0.0, 1.0 );
    float cover = max( smoothstep( 0.2, 0.52, deep ), smoothstep( 0.4, 0.9, shut + 0.4 * big.r ) );
    float dust = smoothstep( 0.0, 0.42, deep + 0.4 * mid.b ); // thin snow that the ice shows through

    // The ice: two layers of milk in it, the lower one shifted by the view.
    vec4 below = textureGrad( surfSheet, ( at + 0.3 * lean ) / 3.1, dx / 3.1, dy / 3.1 ) - 0.5;
    float milk = smoothstep( - 0.12, 0.42, big.g + 0.6 * below.r );
    vec3 ice = mix( vec3( 0.008, 0.026, 0.042 ), vec3( 0.075, 0.15, 0.2 ), milk );
    vec2 cracks = iceCracks( at, lean, px );
    ice += vec3( 0.13, 0.2, 0.25 ) * cracks.y * ( 0.35 + 0.4 * milk );
    if ( far > 12.0 ) cracks.x = max( cracks.x, iceCracks( at / 9.0, lean, px / 9.0 ).x ); // a wide lake has great ones too
    float cuts = pond ? ( 1.0 - wild ) * iceSkates( at, px ) * smoothstep( 0.6, 1.6, far ) : 0.0;
    float white = max( cracks.x, 0.85 * cuts );
    ice = mix( ice, vec3( 0.55, 0.66, 0.74 ), 0.9 * white );
    ice = mix( ice, snowColour * vec3( 0.42, 0.5, 0.58 ), 0.55 * dust );
    ice = mix( ice, vec3( 0.3, 0.45, 0.54 ), 0.75 * lip ); // light comes through the edge of a plate, and it is wet
    cover *= 1.0 - smoothstep( 0.35, 0.8, lip );
    vec3 look = snowLook( at, dx, dy );
    colour = mix( ice, snowPaint( look ), cover );
    surfHeight = cover * ( 0.012 + look.y ) * ( 1.0 - smoothstep( 0.006, 0.03, px ) ) + 0.7 * cover * look.y * smoothstep( 0.006, 0.03, px );
    snowy = cover * ( 1.0 - waterOpen );
    snowAt = at;
    snowPx = px;
    waterMirror = ( 1.0 - cover ) * ( 1.0 - 0.7 * dust ) * ( 1.0 - 0.6 * white );
    waterFrost = clamp( 0.16 + 0.5 * dust + 0.35 * milk + 0.5 * mid.g, 0.0, 1.0 );
    waterRough = mix( 0.2 + 0.4 * waterFrost, 0.95, cover );
    waterTilt = 0.012 * vec2( below.r, big.r );
  }
  if ( waterOpen > 0.0 ) {
    // The ripples move with the river. No picture may drift far, or it would be pulled out of shape: two take turns.
    float beat = cityTime / ${DRIFT.toFixed(1)} + 0.7 * big.b;
    float a = fract( beat ), b = fract( beat + 0.5 );
    vec2 shares = vec2( 1.0 - abs( 2.0 * a - 1.0 ), 1.0 - abs( 2.0 * b - 1.0 ) );
    vec2 bent = at + 3.0 * textureLod( surfSheet, at / 23.0, 5.0 ).rb; // gently, over metres, or one would see that the ripples repeat
    vec2 one = bent - shore.rg * ( ${DRIFT.toFixed(1)} * ( a - 0.5 ) ), two = bent - shore.rg * ( ${DRIFT.toFixed(1)} * ( b - 0.5 ) );
    vec2 jump = vec2( 0.37, 0.61 ) * floor( beat ), jump2 = vec2( 0.37, 0.61 ) * floor( beat + 0.5 ) + 0.5;
    float even = 1.0 / length( shares );
    // Ripples finer than a finger only make noise of what is mirrored.
    float wider = surfWider( dx, dy, 0.045, 1.0 );
    vec2 rx = dx * wider, ry = dy * wider;
    vec2 slope = shares.x * ( textureGrad( waterRipples, one / 3.3 + jump, rx / 3.3, ry / 3.3 ).rg - 0.5 ) + shares.y * ( textureGrad( waterRipples, two / 3.3 + jump2, rx / 3.3, ry / 3.3 ).rg - 0.5 );
    vec2 small = shares.x * ( textureGrad( waterRipples, one.yx / 1.1 + jump, rx.yx / 1.1, ry.yx / 1.1 ).gr - 0.5 ) + shares.y * ( textureGrad( waterRipples, two.yx / 1.1 + jump2, rx.yx / 1.1, ry.yx / 1.1 ).gr - 0.5 );
    float pace = length( shore.rg );
    vec2 tilt = ${(2 * RIPPLE_SLOPE).toFixed(1)} * even * ( slope + 0.5 * small ) * ( 0.12 + 0.6 * pace );
    // Slush and a thin skin of new ice.
    vec4 skins = shares.x * ( textureGrad( surfSheet, one / 2.9 + jump, rx / 2.9, ry / 2.9 ) - 0.5 ) + shares.y * ( textureGrad( surfSheet, two / 2.9 + jump2, rx / 2.9, ry / 2.9 ) - 0.5 );
    float beside = 1.0 - smoothstep( 0.0, 1.1, - edge );
    float skin = smoothstep( 0.2, 0.36, even * ( skins.r + 0.45 * skins.g ) + 0.24 * beside - 0.05 );
    vec3 water = mix( vec3( 0.006, 0.017, 0.029 ), vec3( 0.013, 0.042, 0.055 ), beside );
    water = mix( water, vec3( 0.17, 0.23, 0.28 ) * ( 1.0 + 0.8 * even * skins.g ), 0.75 * skin );
    colour = mix( colour, water, waterOpen );
    waterMirror = mix( waterMirror, 1.0 - 0.6 * skin, waterOpen );
    waterFrost = mix( waterFrost, 0.25 + 0.35 * skin, waterOpen );
    waterRough = mix( waterRough, 0.3 + 0.3 * skin, waterOpen );
    waterTilt = mix( waterTilt, tilt * ( 1.0 - 0.65 * skin ), waterOpen );
  }
  diffuseColor.rgb = colour;
}
`;

/** Runs after the relief: the surface leans with its ripples. */
export const WATER_NORMAL = /* glsl */ `
normal = normalize( normal + ( viewMatrix * vec4( waterTilt.x, 0.0, waterTilt.y, 0.0 ) ).xyz );
`;

/**
 * After the lights: what is mirrored. Real ice and water mirror only a fiftieth of what is right above
 * them. The model maker's varnish does more, or the city's lights would hardly show in it from above.
 */
export const WATER_LIGHT = /* glsl */ `
#if NIGHT > 0
#define WATER_LOOKS ( LAMPS > 1 ? 5 : 1 )
vec3 waterUp = inverseTransformDirection( normal, viewMatrix );
vec3 waterLook = normalize( vSurfWorld - cameraPosition );
float waterApart = mirrorApart( vSurfWorld, reflect( waterLook, waterUp ), 6.0 );
if ( waterMirror > 0.0 ) {
  vec3 up = waterUp, look = waterLook;
  // Ripples too small to see draw lights out towards the eye.
  vec3 ahead = 0.16 * waterOpen * vec3( look.x, 0.0, look.z ) / max( length( look.xz ), 1e-3 );
  float soft = max( 4.0 * waterFrost, waterApart );
  soft = max( soft, mirrorBetween( vSurfWorld, reflect( look, normalize( up - 0.5 * ahead ) ), reflect( look, normalize( up + 0.5 * ahead ) ), 6.0, float( WATER_LOOKS ) ) );
  vec3 seen = vec3( 0.0 );
  for ( int i = 0; i < WATER_LOOKS; i ++ ) {
    float s = ( float( i ) + 0.5 ) / float( WATER_LOOKS ) - 0.5;
    vec3 way = reflect( look, normalize( up + s * ahead ) );
    way.y = max( way.y, 0.02 );
    seen += mirrorSees( vSurfWorld, way, 6.0, soft );
  }
  float glance = 1.0 - clamp( - dot( look, up ), 0.0, 1.0 );
  float share = waterMirror * mix( 0.22, 1.0, glance * glance * glance );
  reflectedLight.directDiffuse *= 1.0 - share;
  reflectedLight.indirectDiffuse *= 1.0 - share;
  totalEmissiveRadiance += seen * ( share / float( WATER_LOOKS ) );
}
#endif
`;
