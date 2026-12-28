/**
 * The road surface (look step 5, docs/SPEC.md 6): asphalt, slush, packed snow or fresh snow, by how deep
 * the snow lies.
 *
 * In the city (CITY is 1) the map of the snow says how deep that is (snowMap.ts), and everything follows the
 * plan of the streets. On the night table and in the catalogue, where there is no such map, roadDepth() draws
 * a road 7.2 metres wide as it looks some time after the plough went by: wheels have cleared their tracks,
 * slush lies between them and a bank along the kerb.
 *
 * Models meet end to end, so everything irregular follows the place in the world, not in the model. Only
 * the streaks that tyres leave run along the model. They repeat every 2 metres, so a road model has to be
 * a multiple of 4 metres long.
 * GLSL only. It needs `surfSheet` and the snow of snow.ts.
 */

export const ROAD_PARS = /* glsl */ `
const float ROAD_HALF = 3.6; // half as wide as a road, and half as long as a crossing
float surfWet = 0.0; // how much of this pixel is a wet or icy film that mirrors

// Metres from the nearest wheel track (below 0: towards the middle of the road), two to a lane.
#if CITY > 0
float roadBeside( float across ) { return across - ( across < 1.65 ? 0.9 : 2.4 ); }
#else
float roadBeside( float across ) { return across - ( across < 1.8 ? 1.05 : 2.55 ); }
#endif
float roadTrack( float across ) { return abs( roadBeside( across ) ); }

// at: metres along and across the road, from its middle. inside: how far this is a crossing (0 at its edge).
// bend: how far the cars swerve there, on two roads. drift, lumps, streaks: noise, 0 on average.
// marking: this is a painted line, which holds less snow than the asphalt.
// Gives the depth (0 bare, 1 untouched) and how far this is a wheel track (1 in the middle of one).
vec2 roadDepth( vec2 at, float inside, bool marking, vec2 bend, vec4 drift, vec4 lumps, vec4 streaks ) {
  float rut = 1.0 - smoothstep( 0.1, 0.42, roadTrack( abs( at.y ) + bend.x ) + 0.3 * lumps.r + 0.2 * streaks.r );
  float deep = 0.6 + 0.4 * smoothstep( 2.75, 3.5, abs( at.y ) ) - 0.22 * ( 1.0 - smoothstep( 0.15, 0.6, abs( at.y ) ) );
  if ( inside > 0.0 ) { // cars go both ways, wander more, and turn round the corners: mostly slush is left
    vec2 sway = abs( at ) + bend.x + 2.0 * bend;
    float corner = length( ROAD_HALF - sway );
    float ahead = min( roadTrack( sway.x ), roadTrack( sway.y ) ), turn = roadTrack( corner ) + 0.1;
    deep = mix( deep, 0.36 + 0.3 * ( 1.0 - smoothstep( 0.4, 1.0, corner ) ), inside );
    rut = mix( rut, 1.0 - smoothstep( 0.05, 0.6, min( ahead, turn ) + 0.45 * lumps.r ), inside );
  }
  if ( marking ) deep -= 0.13;
  return vec2( clamp( ( deep + 0.7 * lumps.r + 0.3 * drift.r ) * ( 1.0 - 0.95 * rut ) + 0.42 * rut * ( streaks.b + 0.6 * lumps.g ), 0.0, 1.0 ), rut );
}

#if CITY > 0
// The same from the map of the snow: a metre of it has only a few texels, noise gives them ragged edges.
vec2 roadLies( vec4 map, bool marking, vec4 drift, vec4 lumps, vec4 streaks ) {
  float loose = smoothstep( 0.02, 0.4, map.r ); // where a blade has just been, there is nothing left to be ragged
  float rut = smoothstep( 0.22, 0.8, map.g + 0.3 * lumps.r + 0.2 * streaks.r );
  float deep = map.r + loose * ( 0.55 * lumps.r + 0.3 * drift.r ) + ( 1.0 - loose ) * 0.25 * max( lumps.r, 0.0 ) - ( marking ? 0.13 * loose : 0.0 );
  deep = mix( deep, 1.0, smoothstep( 0.1, 0.4, map.b ) );
  deep = deep * ( 1.0 - 0.93 * rut ) + 0.36 * rut * loose * ( streaks.b + 0.6 * lumps.g );
  return vec2( clamp( deep - map.a * ( 0.22 + 0.3 * lumps.b ) * ( 1.0 - deep ), 0.0, 1.0 ), rut );
}
#endif

// The print of a tyre: slanted blocks on either side of a groove. across: -1 to 1 over its width.
float roadPrint( float along, float across ) {
  float side = abs( across );
  float blocks = smoothstep( 0.3, 0.55, abs( 2.0 * fract( along / 0.075 + 0.8 * side ) - 1.0 ) );
  return blocks * smoothstep( 0.06, 0.14, side ) * ( 1.0 - smoothstep( 0.86, 1.0, side ) );
}

// Turns the bare surface into the road as it lies there. dx, dy: how far the next pixel is in the city,
// ox, oy: and on the model. height in metres, rough: 0 shines to 1 is matt.
void roadSurface( bool crossing, bool marking, vec2 dx, vec2 dy, vec2 ox, vec2 oy, vec4 fine, inout vec3 colour, inout float height, inout float rough ) {
  vec2 world = vSurfWorld.xz, at = vSurfPos.xz;
  float inside = 0.0;
  #if CITY > 0
  vec2 way;
  vec3 street = cityStreet( world, way );
  at = street.xy;
  ox = vec2( dot( dx, way ), dot( dx, vec2( - way.y, way.x ) ) );
  oy = vec2( dot( dy, way ), dot( dy, vec2( - way.y, way.x ) ) );
  inside = 1.0 - smoothstep( 4.6, 6.6, street.z );
  crossing = false;
  #endif
  if ( crossing ) { // it takes over from the road that ends nearest by
    if ( abs( at.x ) < abs( at.y ) ) { at = at.yx; ox = ox.yx; oy = oy.yx; }
    at.x = abs( at.x ) - ROAD_HALF;
    inside = smoothstep( 0.1, 1.3, - at.x );
  }
  vec4 drift = textureGrad( surfSheet, world / 11.0, dx / 11.0, dy / 11.0 ) - 0.5;
  // Slush runs together: no lump of it is smaller than a hand.
  float wider = surfWider( dx, dy, 0.05, 1.0 );
  vec4 lumps = textureGrad( surfSheet, world.yx / 2.3, dx.yx * wider / 2.3, dy.yx * wider / 2.3 ) - 0.5;
  float px = length( abs( dx ) + abs( dy ) );
  float close = 1.0 - smoothstep( 0.015, 0.03, px );
  vec4 crumbs = close > 0.0 ? close * ( textureGrad( surfSheet, world / 0.6, dx / 0.6, dy / 0.6 ) - 0.5 ) : vec4( 0.0 );
  // Cars swerve in smooth bends, and their tyres drag slush along with them.
  const vec2 LONG = vec2( 1.0 / 1.7, 0.5 );
  vec2 bend = textureGrad( surfSheet, world / 11.0, vec2( 0.12, 0.0 ), vec2( 0.0, 0.12 ) ).rg - 0.5;
  vec4 streaks = ( 1.0 - inside ) * ( textureGrad( surfSheet, LONG * vec2( abs( at.y ) + bend.x, at.x ), LONG * ox.yx, LONG * oy.yx ) - 0.5 );
  #if CITY > 0
  vec4 map = snowOnGround( world );
  vec2 lie = roadLies( map, marking, drift, lumps, streaks );
  #else
  vec2 lie = roadDepth( crossing ? vec2( at.x + ROAD_HALF, at.y ) : at, inside, marking, bend, drift, lumps, streaks );
  #endif
  float depth = lie.x + 0.14 * crumbs.r + 0.05 * crumbs.a * ( 1.0 - lie.y );
  float slush = smoothstep( 0.1, 0.19, depth ); // a wet film that the road shows through
  float packed = smoothstep( 0.29, 0.4, depth ); // driven down hard, with a ragged edge
  float fresh = smoothstep( 0.7, 0.98, depth );

  // Bare asphalt is wet: darker, and it shines.
  rough = 0.46 + 0.5 * fine.r;
  #if CITY > 0
  colour = mix( colour * vec3( 1.3, 1.36, 1.46 ), vec3( 0.075, 0.09, 0.11 ), 0.35 ) * ( 1.0 - 0.25 * map.a ); // a grey film of slush is on it; salted, it is wetter still
  #else
  colour *= 0.78;
  #endif
  // Now and then a car strays from the tracks, and its tyre leaves a print in the snow beside them.
  float across = ( roadBeside( abs( at.y ) + bend.x ) - 0.26 - 4.0 * bend.y ) / 0.1;
  float rolled = ( 1.0 - inside ) * packed * ( 1.0 - smoothstep( 0.85 - 5.0 * px, 1.0 + 5.0 * px, abs( across ) ) );
  float tread = rolled > 0.0 ? rolled * roadPrint( at.x, across ) * ( 1.0 - smoothstep( 0.008, 0.02, px ) ) : 0.0;

  vec3 look = snowLook( world, dx, dy );
  vec3 snow = snowPaint( look );
  vec3 wet = mix( colour * 1.5, snow * vec3( 0.44, 0.49, 0.56 ), clamp( 0.4 + 3.2 * ( depth - 0.15 ) + 0.5 * crumbs.r, 0.0, 1.0 ) ) * ( 1.0 + 0.3 * crumbs.a );
  colour = mix( colour, wet, slush );
  colour = mix( colour, snow * vec3( 0.79, 0.85, 0.92 ) * ( 1.0 + 0.3 * lumps.r + 0.12 * crumbs.r ), packed );
  colour = mix( colour, snow, fresh * ( 1.0 - rolled ) );
  colour *= 1.0 - 0.1 * rolled - 0.14 * tread;
  rough = mix( rough, mix( 0.55, 0.95, packed ), slush );
  surfWet = 0.45 * ( 1.0 - slush );
  // Here and there meltwater has run together and frozen: a dark smooth sheet with a white rim.
  wider = surfWider( dx, dy, 0.2, 1.0 );
  vec4 pools = textureGrad( surfSheet, world / 9.3 + 0.37, dx * wider / 9.3, dy * wider / 9.3 ) - 0.5;
  float pool = pools.r - 0.25 * max( lie.x - 0.35, 0.0 ) - 0.19;
  #if CITY > 0
  pool -= 0.05 + 0.9 * max( lie.x - 0.5, 0.0 ) + 0.25 * map.a; // under deep snow there is none to be seen, and salt melts it
  #endif
  float ice = smoothstep( 0.0, 0.02 + 0.2 * px, pool );
  float rim = 1.0 - smoothstep( 0.02, 0.1, pool ); // white with frost at the edge, clear in the middle
  vec3 sheet = mix( vec3( 0.012, 0.022, 0.032 ), vec3( 0.07, 0.115, 0.15 ), clamp( 0.3 + 1.2 * fine.g + 1.6 * lumps.b, 0.0, 1.0 ) );
  sheet = mix( sheet, snow * vec3( 0.5, 0.58, 0.66 ), 0.4 * rim * rim );
  colour = mix( colour, sheet, ice );
  rough = mix( rough, 0.15 + 0.4 * rim, ice );
  surfWet = mix( surfWet, 1.0 - 0.6 * rim, ice );
  packed *= 1.0 - ice;
  fresh *= 1.0 - ice;
  slush *= 1.0 - ice;
  height = height * ( 1.0 - slush ) + 0.03 * clamp( depth, 0.0, 1.0 ) + 0.012 * packed + slush * ( 0.005 * crumbs.a + 0.004 * crumbs.g ) - 0.012 * rolled - 0.008 * tread;
  height = height * ( 1.0 - smoothstep( 0.003, 0.014, px ) ) + fresh * look.y; // from afar its edges are thinner than a pixel and would break up into dots
  snowy = packed;
  snowAt = world;
  snowPx = px;
}
`;
