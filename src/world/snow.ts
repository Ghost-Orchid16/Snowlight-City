/**
 * How snow looks (look step 5), the same on roofs, ledges, roads and the ground: soft drifts and wind
 * ripples, blue in the hollows and in the shade, fine grains up close, and crystals that flash now and
 * then as the view moves. All of it is mixed from the noise sheet (noise.ts).
 *
 * GLSL only. It needs `surfSheet`, surfHash(), surfWider() and the varyings of surfaces.ts.
 */

/** What the light of the sky turns into on snow: snow in the shade is blue. */
export const SNOW_SHADE = 'vec3( 0.84, 0.96, 1.16 )';

export const SNOW_PARS = /* glsl */ `
uniform vec3 snowColour; // in the light
uniform vec3 snowHollow; // deep in a hollow

float snowy = 0.0; // how much of this pixel is snow
vec2 snowAt = vec2( 0.0 ); // where on the snow it lies, in metres
float snowPx = 1.0; // metres to a pixel

// A place on the snow: x how deep in a hollow (0 to 1), y how high (metres), z how light its grains are.
vec3 snowLook( vec2 at, vec2 dx, vec2 dy ) {
  const mat2 WIND = mat2( 0.3, - 0.12, 0.09, 0.22 ); // the sheet lies askew, 3 to 4 metres wide: ripples across the wind
  // Snow is soft: nothing in its drifts is smaller than a hand, nor than three pixels, or its light would jump from one to the next.
  float wider = surfWider( dx, dy, 0.09, 3.0 );
  vec4 drift = textureGrad( surfSheet, WIND * at, WIND * dx * wider, WIND * dy * wider ) - 0.5;
  float close = 1.0 - smoothstep( 0.012, 0.024, max( length( dx ), length( dy ) ) ); // metres to a pixel
  vec4 grain = close > 0.0 ? close * ( textureGrad( surfSheet, at * 1.7, dx * 1.7, dy * 1.7 ) - 0.5 ) : vec4( 0.0 );
  float height = 0.055 * drift.r + 0.02 * drift.b + 0.0018 * grain.r + 0.0006 * grain.g;
  return vec3( clamp( 0.26 - 1.5 * drift.r - 0.3 * drift.b, 0.0, 1.0 ), height, 1.0 + 0.09 * grain.g + 0.05 * grain.r );
}

vec3 snowPaint( vec3 look ) { return mix( snowColour, snowHollow, 0.55 * look.x ) * look.z; }

// Crystals, one to a cell: each flashes when the light happens to catch it, and they take turns as the view moves.
float snowCrystals( float cell, vec3 halfway ) {
  vec2 q = snowAt / cell;
  vec2 id = floor( q );
  vec2 spot = 0.2 + 0.6 * vec2( surfHash( id + 0.37 ), surfHash( id + 7.91 ) );
  float size = length( q - id - spot ) * cell / snowPx; // in pixels
  float turn = fract( 9.0 * surfHash( id + 3.3 ) + dot( halfway, vec3( 5.0, 9.0, 4.0 ) ) );
  return ( 1.0 - smoothstep( 0.35, 1.25, size ) ) * smoothstep( 0.9, 1.0, turn );
}

float snowGlints( vec3 halfway ) { // about as many to a stretch of screen, however near or far
  float level = log2( 13.0 * snowPx );
  float cell = exp2( floor( level ) );
  return mix( snowCrystals( cell, halfway ), snowCrystals( 2.0 * cell, halfway ), fract( level ) );
}
`;

/** After the lights: snow in the shade takes the blue of the sky, and crystals flash where light falls on it. */
export const SNOW_LIGHT = /* glsl */ `
if ( snowy > 0.0 ) {
  reflectedLight.indirectDiffuse *= mix( vec3( 1.0 ), ${SNOW_SHADE}, snowy );
  #if NUM_DIR_LIGHTS > 0
    if ( reflectedLight.directDiffuse.g > 0.001 ) {
      float glints = snowGlints( normalize( directionalLights[ 0 ].direction + geometryViewDir ) );
      reflectedLight.directDiffuse *= 1.0 + 9.0 * snowy * glints;
    }
  #endif
}
`;

/** The snow material (M_Snow): laid on from above, and from the side where it stands steep. */
export const SNOW_MAP = /* glsl */ `
float surfHeight = 0.0;
const vec2 surfClimb = vec2( 0.0 );
{
  vec3 px = dFdx( vSurfPos ), py = dFdy( vSurfPos );
  vec3 n = abs( normalize( vSurfNormal ) );
  float steep = 1.0 - smoothstep( 0.42, 0.72, n.y );
  vec3 look = vec3( 0.0 );
  if ( steep < 1.0 ) look += ( 1.0 - steep ) * snowLook( vSurfPos.xz, px.xz, py.xz );
  float side = smoothstep( - 0.25, 0.25, n.x - n.z );
  if ( steep * side > 0.0 ) look += steep * side * snowLook( vSurfPos.zy, px.zy, py.zy );
  if ( steep * ( 1.0 - side ) > 0.0 ) look += steep * ( 1.0 - side ) * snowLook( vSurfPos.xy, px.xy, py.xy );
  diffuseColor.rgb = snowPaint( look );
  surfHeight = look.y;
  #if BANK > 0 // it has been on the road, and is dark at its foot, until snow has covered that
  float bankUp = max( smoothstep( - 0.15, 0.25, vSurfWorld.y ), snowOnGround( vSurfWorld.xz ).r );
  diffuseColor.rgb *= mix( vec3( 0.62, 0.69, 0.78 ), vec3( 0.95, 0.97, 1.0 ), bankUp ) * ( 1.0 + 0.7 * ( textureLod( surfSheet, vSurfWorld.xz / 1.3, 1.0 ).r - 0.5 ) );
  #endif
  #if CITY > 0
  vec2 at = vSurfWorld.xz, dx = dFdx( at ), dy = dFdy( at );
  if ( vSurfWorld.y < 0.75 && steep < 0.5 ) { // on the ground: people have trodden paths
    vec2 field = ( at - snowField.xy ) * snowField.zw;
    float tracks = min( min( field.x, field.y ), min( 1.0 - field.x, 1.0 - field.y ) ) > 0.0 ? snowOnGround( at ).g : 0.0;
    if ( tracks > 0.02 ) {
      vec4 ragged = textureLod( surfSheet, at / 2.9, 1.0 ) - 0.5;
      float trod = smoothstep( 0.28, 0.62, tracks + 0.7 * ragged.r );
      float px = max( length( dx ), length( dy ) );
      // Prints of boots, this way and that, where they still show.
      float prints = 0.0;
      for ( int i = 0; i < 2; i ++ ) {
        vec2 q = at / 0.47 + 0.5 * float( i ), id = floor( q );
        vec3 lots = fract( vec3( id, id.x + 91.7 * float( i ) ) * vec3( 0.1031, 0.103, 0.0973 ) ); // surfHash() repeats every few cells
        lots += dot( lots, lots.yxz + 33.33 );
        lots = fract( ( lots.xxy + lots.yzz ) * lots.zyx );
        float turn = 6.2832 * lots.z, c = cos( turn ), s = sin( turn );
        vec2 off = ( q - id - 0.5 - 0.5 * ( lots.xy - 0.5 ) ) * mat2( c, - s, s, c );
        prints = max( prints, smoothstep( 0.1, 0.7, fract( 5.0 * ( lots.x + lots.y ) ) ) * ( 1.0 - smoothstep( 0.6, 1.0 + 5.0 * px, length( off / vec2( 0.15, 0.33 ) ) ) ) );
      }
      prints *= smoothstep( 0.05, 0.5, tracks + 0.6 * ragged.b ) * ( 1.0 - smoothstep( 0.05, 0.13, px ) );
      diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.74, 0.81, 0.9 ), trod ) * ( 1.0 - 0.2 * prints );
      surfHeight = mix( surfHeight, 0.35 * surfHeight - 0.02, trod ) - 0.035 * prints;
    }
  }
  #endif
  snowy = 1.0;
  snowAt = steep < 0.5 ? vSurfPos.xz : ( side > 0.5 ? vSurfPos.zy : vSurfPos.xy );
  snowPx = max( length( px ), length( py ) );
}
`;
