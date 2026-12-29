/**
 * The road surface (look step 5, docs/SPEC.md 6): asphalt, slush, packed snow or fresh snow, by how deep
 * the snow lies.
 *
 * In the city (CITY is 1) the map of the snow says how deep that is (snowMap.ts). On the night table and in the
 * catalogue, where there is no such map, roadDepth() draws a road 7.2 metres wide as it looks some time after
 * the plough went by: wheels have cleared their tracks, slush lies between them and a bank along the kerb.
 *
 * Models meet end to end, so everything irregular follows the place in the world, not in the model. Only
 * the streaks that tyres leave run along the model. They repeat every 2 metres, so a road model has to be
 * a multiple of 4 metres long.
 * GLSL only. It needs `surfSheet`, the pictures of finishes.ts and the snow of snow.ts.
 */

export const ROAD_PARS = /* glsl */ `
const float ROAD_HALF = 3.6; // half as wide as a road, and half as long as a crossing
float surfWet = 0.0; // how much of this pixel is a wet or icy film that mirrors

// How deep the snow lies (0 bare, 1 untouched), and how far this is a wheel track (1 in the middle of one).
// slush: noise, 0 on average: lumps, crumbs, pools, patches. streaks: noise drawn out along the road.
// marking: this is a painted line, which holds less snow than the asphalt.
#if CITY > 0
// From the map of the snow: a metre of it has only a few texels, noise gives them ragged edges.
vec2 roadLies( vec4 map, bool marking, vec4 slush, vec4 streaks ) {
  float loose = smoothstep( 0.02, 0.4, map.r ); // where a blade has just been, there is nothing left to be ragged
  float rut = smoothstep( 0.22, 0.8, map.g + 0.4 * slush.r + 0.2 * streaks.r );
  float deep = map.r + mix( 0.3 * max( slush.r, 0.0 ), 0.74 * slush.r - ( marking ? 0.13 : 0.0 ), loose );
  deep = mix( deep, 1.0, smoothstep( 0.1, 0.4, map.b ) );
  deep = deep * ( 1.0 - 0.93 * rut ) + 0.36 * rut * loose * ( streaks.b + 0.5 * slush.a );
  return vec2( clamp( deep - map.a * ( 0.22 + 0.3 * slush.a ) * ( 1.0 - deep ), 0.0, 1.0 ), rut );
}
#else
// Metres from the nearest wheel track, two to a lane.
float roadTrack( float across ) { return abs( across - ( across < 1.8 ? 1.05 : 2.55 ) ); }
// at: metres along and across the road, from its middle. inside: how far this is a crossing (0 at its edge). bend: how far the cars swerve there, on two roads.
vec2 roadDepth( vec2 at, float inside, bool marking, vec2 bend, vec4 slush, vec4 streaks ) {
  float rut = 1.0 - smoothstep( 0.1, 0.42, roadTrack( abs( at.y ) + bend.x ) + 0.4 * slush.r + 0.2 * streaks.r );
  float deep = 0.6 + 0.4 * smoothstep( 2.75, 3.5, abs( at.y ) ) - 0.22 * ( 1.0 - smoothstep( 0.15, 0.6, abs( at.y ) ) );
  if ( inside > 0.0 ) { // cars go both ways, wander more, and turn round the corners: mostly slush is left
    vec2 sway = abs( at ) + bend.x + 2.0 * bend;
    float corner = length( ROAD_HALF - sway );
    float ahead = min( roadTrack( sway.x ), roadTrack( sway.y ) ), turn = roadTrack( corner ) + 0.1;
    deep = mix( deep, 0.36 + 0.3 * ( 1.0 - smoothstep( 0.4, 1.0, corner ) ), inside );
    rut = mix( rut, 1.0 - smoothstep( 0.05, 0.6, min( ahead, turn ) + 0.6 * slush.r ), inside );
  }
  if ( marking ) deep -= 0.13;
  return vec2( clamp( ( deep + 0.9 * slush.r ) * ( 1.0 - 0.95 * rut ) + 0.42 * rut * ( streaks.b + 0.5 * slush.a ), 0.0, 1.0 ), rut );
}
#endif

// Turns the bare surface into the road as it lies there. dx, dy: how far the next pixel is in the city,
// ox, oy: and on the model. height in metres, rough: 0 shines to 1 is matt, lean: how the surface leans, east and north.
void roadSurface( bool crossing, bool marking, vec2 dx, vec2 dy, vec2 ox, vec2 oy, float fine, inout vec3 colour, inout float height, inout float rough, inout vec2 lean ) {
  vec2 world = vSurfWorld.xz, at = vSurfPos.xz;
  float px = length( abs( dx ) + abs( dy ) );
  vec4 lies = groundLook( SLUSH, world, dx, dy ) - 0.5;
  const vec2 LONG = vec2( 1.0 / 1.7, 0.5 );
  vec4 streaks = crossing ? vec4( 0.0 ) : textureGrad( surfSheet, LONG * at.yx, LONG * ox.yx, LONG * oy.yx ) - 0.5;
  #if CITY > 0
  vec4 map = snowOnGround( world );
  vec2 lie = roadLies( map, marking, lies, streaks );
  #else
  float inside = 0.0;
  if ( crossing ) { // it takes over from the road that ends nearest by
    if ( abs( at.x ) < abs( at.y ) ) at = at.yx;
    inside = smoothstep( 0.1, 1.3, ROAD_HALF - abs( at.x ) );
  }
  vec2 lie = roadDepth( at, inside, marking, textureLod( surfSheet, world / 11.0, 5.0 ).rg - 0.5, lies, streaks );
  #endif
  float depth = lie.x + 0.14 * lies.g;
  float slush = smoothstep( 0.1, 0.19, depth ); // a wet film that the road shows through
  float packed = smoothstep( 0.29, 0.4, depth ); // driven down hard, with a ragged edge
  float fresh = smoothstep( 0.7, 0.98, depth );

  // Bare asphalt is wet: darker, and it shines.
  rough = 0.46 + 0.5 * fine;
  #if CITY > 0
  colour = mix( colour * vec3( 1.3, 1.36, 1.46 ), vec3( 0.075, 0.09, 0.11 ), 0.35 ) * ( 1.0 - 0.25 * map.a ); // a grey film of slush is on it; salted, it is wetter still
  #else
  colour *= 0.78;
  #endif
  vec4 look = groundLook( SNOW, world, dx, dy );
  vec3 snow = snowPaint( look );
  vec3 wet = mix( colour * 1.5, snow * vec3( 0.44, 0.49, 0.56 ), clamp( 0.4 + 3.2 * ( depth - 0.15 ) + 0.5 * lies.g, 0.0, 1.0 ) );
  colour = mix( colour, wet, slush );
  colour = mix( colour, snow * vec3( 0.79, 0.85, 0.92 ) * ( 1.0 + 0.4 * lies.r + 0.12 * lies.g ), packed );
  colour = mix( colour, snow, fresh );
  rough = mix( rough, mix( 0.55, 0.95, packed ), slush );
  surfWet = 0.45 * ( 1.0 - slush );
  // Here and there meltwater has run together and frozen: a dark smooth sheet with a white rim.
  float pool = lies.b - 0.25 * max( lie.x - 0.35, 0.0 ) - 0.19;
  #if CITY > 0
  pool -= 0.05 + 0.9 * max( lie.x - 0.5, 0.0 ) + 0.25 * map.a; // under deep snow there is none to be seen, and salt melts it
  #endif
  float ice = smoothstep( 0.0, 0.02 + 0.2 * px, pool );
  float rim = 1.0 - smoothstep( 0.02, 0.1, pool ); // white with frost at the edge, clear in the middle
  vec3 sheet = mix( vec3( 0.012, 0.022, 0.032 ), vec3( 0.07, 0.115, 0.15 ), clamp( 0.3 + 1.2 * fine + 1.6 * lies.a, 0.0, 1.0 ) );
  sheet = mix( sheet, snow * vec3( 0.5, 0.58, 0.66 ), 0.4 * rim * rim );
  colour = mix( colour, sheet, ice );
  rough = mix( rough, 0.15 + 0.4 * rim, ice );
  surfWet = mix( surfWet, 1.0 - 0.6 * rim, ice );
  packed *= 1.0 - ice;
  fresh *= 1.0 - ice;
  // From afar its edges are thinner than a pixel and would break up into dots.
  height = ( 0.03 * clamp( depth, 0.0, 1.0 ) + 0.012 * packed + 0.005 * slush * ( 1.0 - ice ) * lies.g ) * ( 1.0 - smoothstep( 0.003, 0.014, px ) );
  lean = mix( lean * ( 1.0 - smoothstep( 0.0, 0.4, surfWet ) ), vec2( 2.0, - 2.0 ) * look.ba + vec2( - 1.0, 1.0 ), max( 0.5 * packed, fresh ) ); // water and ice are smooth
  snowy = packed;
  snowAt = world;
  snowPx = px;
}
`;
