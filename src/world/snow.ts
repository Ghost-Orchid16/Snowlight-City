/**
 * How snow looks (look step 5), the same on roofs, ledges, roads and the ground: soft drifts and wind
 * ripples, blue in the hollows and in the shade, fine grains up close, and crystals that flash now and
 * then as the view moves. Its pictures are drawn by finishes.ts, once.
 *
 * GLSL only. It needs the pictures of finishes.ts and the varyings of surfaces.ts.
 */

/** What the light of the sky turns into on snow: snow in the shade is blue. */
export const SNOW_SHADE = 'vec3( 0.84, 0.96, 1.16 )';

export const SNOW_PARS = /* glsl */ `
uniform vec3 snowColour; // in the light
uniform vec3 snowHollow; // deep in a hollow

float snowy = 0.0; // how much of this pixel is snow
vec2 snowAt = vec2( 0.0 ); // where on the snow it lies, in metres
float snowPx = 1.0; // metres to a pixel

// From the picture of snow to its colour.
vec3 snowPaint( vec4 look ) { return mix( snowColour, snowHollow, 0.55 * look.r ) * ( 0.75 + 0.5 * look.g ); }

// Two sizes of crystals, about as many to a stretch of screen however near or far. How bright one here can be, and when its turn comes.
bool snowFound = false;
vec2 snowCrystals = vec2( 0.0 ), snowTurns = vec2( 0.0 );
void snowFind() {
  float level = log2( 13.0 * snowPx ), larger = fract( level );
  vec2 at = snowAt * CRYSTALS.y * exp2( - 5.0 - floor( level ) );
  vec2 one = textureLod( finishes, vec3( at, CRYSTALS.x ), 0.0 ).rg, two = textureLod( finishes, vec3( 0.5 * at, CRYSTALS.x ), 0.0 ).rg;
  snowCrystals = vec2( one.r * ( 1.0 - larger ), two.r * larger );
  snowTurns = 9.0 * vec2( one.g, two.g ) + vec2( dot( floor( at ), vec2( 0.37, 0.61 ) ), dot( floor( 0.5 * at ), vec2( 0.37, 0.61 ) ) );
  snowFound = true;
}
// Each flashes when a light happens to catch it, and they take turns as the view moves.
float snowGlints( vec3 halfway ) {
  if ( finishShows <= 0.0 ) return 0.0; // from high up there is nothing to be seen of them
  if ( ! snowFound ) snowFind();
  return finishShows * dot( snowCrystals, smoothstep( 0.9, 1.0, fract( snowTurns + dot( halfway, vec3( 5.0, 9.0, 4.0 ) ) ) ) );
}
`;

/** After the lights: snow in the shade takes the blue of the sky, and crystals flash where light falls on it. */
export const SNOW_LIGHT = /* glsl */ `
if ( snowy > 0.0 ) {
  reflectedLight.indirectDiffuse *= mix( vec3( 1.0 ), ${SNOW_SHADE}, snowy );
  #if NUM_DIR_LIGHTS > 0
    if ( reflectedLight.directDiffuse.b > 0.0 ) reflectedLight.directDiffuse *= 1.0 + 9.0 * snowy * snowGlints( normalize( directionalLights[ 0 ].direction + geometryViewDir ) );
  #endif
}
`;

/** The snow material (M_Snow): laid on from above, or from the side where it stands steep. */
export const SNOW_MAP = /* glsl */ `
vec2 surfLean; // how it leans, along the two ways that its picture lies
bool snowFlat, snowSide; // seen from above, or from the side and then from the east
{
  vec3 n = abs( normalize( vSurfNormal ) );
  float steep = 1.0 - smoothstep( 0.42, 0.72, n.y );
  snowFlat = steep < 0.5;
  snowSide = n.x > n.z;
  snowAt = snowFlat ? vSurfPos.xz : snowSide ? vSurfPos.zy : vSurfPos.xy;
  vec3 px = dFdx( vSurfPos ), py = dFdy( vSurfPos );
  snowPx = max( length( px ), length( py ) );
  // Where one side takes over from the other, the picture fades.
  float shows = finishShows * abs( 2.0 * steep - 1.0 ) * ( snowFlat ? 1.0 : smoothstep( 0.0, 0.25, abs( n.x - n.z ) ) );
  vec4 look = vec4( 0.28, 0.5, 0.5, 0.5 );
  if ( finishShows > 0.0 ) look = mix( look, texture( finishes, vec3( snowAt * SNOW.y, SNOW.x ) ), shows );
  diffuseColor.rgb = snowPaint( look );
  surfLean = 2.0 * look.ba - 1.0;
  #if BANK > 0 // it has been on the road, and is dark at its foot, until snow has covered that
  float bankUp = max( smoothstep( - 0.15, 0.25, vSurfWorld.y ), snowOnGround( vSurfWorld.xz ).r );
  diffuseColor.rgb *= mix( vec3( 0.62, 0.69, 0.78 ), vec3( 0.95, 0.97, 1.0 ), bankUp );
  #endif
  #if CITY > 0
  vec2 at = vSurfWorld.xz, dx = dFdx( at ), dy = dFdy( at );
  if ( vSurfWorld.y < 0.75 && snowFlat ) { // on the ground: people have trodden paths
    vec2 field = ( at - snowField.xy ) * snowField.zw;
    float tracks = min( min( field.x, field.y ), min( 1.0 - field.x, 1.0 - field.y ) ) > 0.0 ? snowOnGround( at ).g : 0.0;
    if ( tracks > 0.02 ) {
      vec4 trodden = groundLook( TRODDEN, at, dx, dy );
      float ragged = trodden.g - 0.5, trod = smoothstep( 0.28, 0.62, tracks + 0.7 * ragged ), prints = smoothstep( 0.05, 0.5, tracks + 0.6 * ragged );
      diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.6, 0.68, 0.8 ), trod ) * ( 1.0 - 0.2 * prints * trodden.r );
      surfLean = ( 1.0 - 0.65 * trod ) * surfLean + prints * ( 2.0 * trodden.ba - 1.0 );
    }
  }
  #endif
  snowy = 1.0;
}
`;

/** And how the light finds it. */
export const SNOW_NORMAL = /* glsl */ `
normal = normalize( normal - surfLean.x * viewMatrix[ ! snowFlat && snowSide ? 2 : 0 ].xyz - surfLean.y * viewMatrix[ snowFlat ? 2 : 1 ].xyz );
`;
