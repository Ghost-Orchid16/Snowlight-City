/**
 * The road surface (look step 5, docs/SPEC.md 6): asphalt, slush, packed snow or fresh snow, by how deep
 * the snow lies.
 *
 * roadDepth() says how deep that is. Until the city's snow-depth map exists it draws the road as it looks
 * some time after the plough went by: wheels have cleared their tracks, slush lies between them and a
 * bank along the kerb. The map will replace only that function.
 *
 * Models meet end to end, so everything irregular follows the place in the world, not in the model.
 * GLSL only. It needs `surfSheet`, surfHash() and the snow of snow.ts.
 */

export const ROAD_PARS = /* glsl */ `
// Metres from the nearest wheel track: two to a lane, on a road 7.2 metres wide.
float roadTrack( float across ) { return min( abs( across - 1.05 ), abs( across - 2.55 ) ); }

// at: metres along and across the road from the middle of its model. drift, lumps: noise, 0 on average.
// marking: this is a painted line, which holds less snow than the asphalt.
// Gives the depth (0 bare, 1 untouched) and how far this is a wheel track (1 in the middle of one).
vec2 roadDepth( vec2 at, bool crossing, bool marking, vec4 drift, vec4 lumps ) {
  float wander = 0.5 * drift.r;
  float track = roadTrack( abs( at.y + wander ) );
  float rut = 1.0 - smoothstep( 0.12, 0.44, track + 0.3 * lumps.r );
  float deep = 0.6 + 0.4 * smoothstep( 2.75, 3.5, abs( at.y ) ) - 0.22 * ( 1.0 - smoothstep( 0.15, 0.6, abs( at.y + 0.5 * wander ) ) );
  if ( crossing ) { // cars go both ways, wander more, and turn round the corners: little is left
    vec2 sway = at + 1.3 * drift.rg;
    float corner = length( 3.6 - abs( sway ) );
    float cross = 1.0 - smoothstep( 0.12, 0.6, roadTrack( abs( sway.x ) ) + 0.6 * lumps.r );
    float turn = 1.0 - smoothstep( 0.1, 0.7, roadTrack( corner ) + 0.6 * lumps.r );
    deep = 0.42 - 0.2 * turn + 0.5 * ( 1.0 - smoothstep( 0.2, 1.0, corner ) );
    rut = max( rut, max( cross, 0.7 * turn ) );
  }
  if ( marking ) deep -= 0.13;
  return vec2( clamp( ( deep + 0.7 * lumps.r + 0.3 * drift.r ) * ( 1.0 - 0.95 * rut ), 0.0, 1.0 ), rut );
}

// Turns the bare surface into the road as it lies there. height in metres, rough: 0 shines to 1 is matt.
void roadSurface( bool crossing, bool marking, vec2 dx, vec2 dy, vec4 fine, inout vec3 colour, inout float height, inout float rough ) {
  vec2 world = vSurfWorld.xz;
  vec4 drift = textureGrad( surfSheet, world / 11.0, dx / 11.0, dy / 11.0 ) - 0.5;
  // Slush runs together: no lump of it is smaller than a hand.
  vec4 lumps = textureGrad( surfSheet, world.yx / 2.3, ( dx.yx + vec2( 0.05, 0.0 ) ) / 2.3, ( dy.yx + vec2( 0.0, 0.05 ) ) / 2.3 ) - 0.5;
  float px = length( abs( dx ) + abs( dy ) );
  float close = 1.0 - smoothstep( 0.015, 0.03, px );
  vec4 crumbs = close > 0.0 ? close * ( textureGrad( surfSheet, world / 0.6, dx / 0.6, dy / 0.6 ) - 0.5 ) : vec4( 0.0 );
  vec2 lie = roadDepth( vSurfPos.xz, crossing, marking, drift, lumps );
  float depth = lie.x + 0.2 * crumbs.r + 0.05 * crumbs.a * ( 1.0 - lie.y );
  float slush = smoothstep( 0.1, 0.19, depth ); // a wet film that the road shows through
  float packed = smoothstep( 0.29, 0.4, depth ); // driven down hard, with a ragged edge
  float fresh = smoothstep( 0.7, 0.98, depth );

  // Bare asphalt is wet: darker, and it shines.
  colour *= 0.78;
  rough = 0.46 + 0.5 * fine.r;
  // Tyres leave their tread in what is left in the tracks.
  float tread = step( 0.5, fract( vSurfPos.x / 0.052 + 1.4 * abs( fract( vSurfPos.z / 0.11 ) - 0.5 ) ) ) * step( 0.16, abs( fract( vSurfPos.z / 0.055 ) - 0.5 ) );
  tread *= lie.y * ( 1.0 - slush ) * smoothstep( - 0.05, 0.14, crumbs.r + lumps.g ) * ( 1.0 - smoothstep( 0.006, 0.016, px ) ) * ( crossing ? 0.0 : 1.0 );

  vec3 look = snowLook( world, dx, dy );
  vec3 snow = snowPaint( look );
  vec3 wet = mix( colour * 1.5, snow * vec3( 0.44, 0.49, 0.56 ), clamp( 0.4 + 3.2 * ( depth - 0.15 ) + 0.5 * crumbs.r, 0.0, 1.0 ) ) * ( 1.0 + 0.3 * crumbs.a );
  colour = mix( colour, snow * 0.5, 0.45 * tread );
  colour = mix( colour, wet, slush );
  colour = mix( colour, snow * vec3( 0.79, 0.85, 0.92 ) * ( 1.0 + 0.3 * lumps.r + 0.12 * crumbs.r ), packed );
  colour = mix( colour, snow, fresh );
  rough = mix( rough, mix( 0.55, 0.95, packed ), slush );
  height = height * ( 1.0 - slush ) + 0.03 * clamp( depth, 0.0, 1.0 ) + 0.012 * packed + slush * ( 0.005 * crumbs.a + 0.004 * crumbs.g ) + fresh * look.y + 0.004 * tread;
  snowy = packed;
  snowAt = world;
  snowPx = px;
}
`;
