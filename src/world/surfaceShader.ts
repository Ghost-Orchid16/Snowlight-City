/**
 * The surfaces of everything painted from the palette, in GLSL: which picture of finishes.ts lies on a wall
 * (bricks, boards, tiles, wool: look steps 2 and 5), and how. surfaces.ts puts these pieces into the material.
 */

import { SHEET_PARS } from './noiseSheet';

/** Vertex shader: where a point is and which way it faces, in the model's own space, so that patterns stay put on it. */
export const VERTEX_PARS = /* glsl */ `
varying vec3 vSurfPos;
varying vec3 vSurfNormal;
varying vec3 vSurfView;
varying vec3 vSurfWorld;
`;

export const VERTEX_MAIN = /* glsl */ `
vSurfPos = position;
vSurfNormal = normal;
mat4 surfModel = modelMatrix;
#ifdef USE_INSTANCING
  surfModel = modelMatrix * instanceMatrix;
#elif defined( USE_BATCHING )
  surfModel = modelMatrix * batchingMatrix;
#endif
vSurfWorld = ( surfModel * vec4( transformed, 1.0 ) ).xyz; // for what runs on from one model to the next
vSurfView = ( cameraPosition - vSurfWorld ) * mat3( surfModel ); // turned back into the model's space; its length means nothing
#if BANK > 0
  vSurfPos = vSurfWorld;
  vSurfNormal = bankFaces;
#endif
`;

/** A number from 0 to 1 for every place, without any order. */
export const HASH = /* glsl */ `
float surfHash( vec2 p ) {
  p = fract( p * vec2( 123.34, 456.21 ) );
  p += dot( p, p + 45.32 );
  return fract( p.x * p.y );
}
`;

/** Declarations every surface needs. */
export const SURFACE_PARS = /* glsl */ `
#if MOVING > 0
flat varying float vMoveGlow;
#endif
varying vec3 vSurfPos;
varying vec3 vSurfNormal;
varying vec3 vSurfView;
varying vec3 vSurfWorld;
${SHEET_PARS}

${HASH}
float surfNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( surfHash( i ), surfHash( i + vec2( 1.0, 0.0 ) ), u.x ),
              mix( surfHash( i + vec2( 0.0, 1.0 ) ), surfHash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}

// How many times wider than a pixel to look at a picture, so that nothing in it is finer than so many metres (and pixels).
float surfWider( vec2 dx, vec2 dy, float metres, float pixels ) {
  return max( pixels, metres / max( max( length( dx ), length( dy ) ), 1e-4 ) );
}

// Tilt the normal by a relief. climb: how many metres it rises to the next pixel on the right and above.
vec3 surfTilt( vec3 at, vec3 facing, vec2 climb, float faceDir ) {
  vec3 right = dFdx( at ), up = dFdy( at );
  vec3 a = cross( up, facing ), b = cross( facing, right );
  float area = dot( right, a ) * faceDir;
  vec3 slope = sign( area ) * ( climb.x * a + climb.y * b );
  slope *= min( 1.0, 1.1 * abs( area ) / max( length( slope ), 1e-12 ) ); // no steeper than this
  return normalize( abs( area ) * facing - slope );
}
`;

export const NORMAL = /* glsl */ `
#if SURF_BUMP > 0
  normal = surfTilt( - vViewPosition, normal, vec2( dFdx( surfHeight ), dFdy( surfHeight ) ) + surfClimb, faceDirection );
#endif
`;

/** Vertex shader: the pattern on a mirrored copy is not mirrored, or its relief would catch the light from the wrong side. (Windows see to that themselves.) */
export const PALETTE_VERTEX = /* glsl */ `
if ( _window.x < 0.5 && determinant( mat3( surfModel ) ) < 0.0 ) {
  vSurfPos.x = - vSurfPos.x;
  vSurfNormal.x = - vSurfNormal.x;
}
`;

export const PALETTE_PARS = /* glsl */ `
uniform sampler2D surfaceProps; // for each colour: its recipe, scale, relief and roughness
uniform sampler2D surfRecipes; // for each recipe: two texels of amounts (surfaceTable.ts)
// Where the wind came from, in the model's space: front left, a little from above.
const vec3 SURF_WIND = vec3( -0.812, 0.287, 0.507 );
`;

/**
 * The colour, relief and shine of the surface. Ends with these set: `surfKind`, `surfRough`, `surfMirror`,
 * `surfLean`, how the relief leans, to the right and upwards, and the snow variables of snow.ts.
 */
export const PALETTE_MAP = /* glsl */ `
vec4 surfProps = texture2D( surfaceProps, vMapUv );
int surfKind = int( surfProps.r * 255.0 + 0.5 );
float surfRough = surfProps.a, surfMirror;
vec2 surfLean;
#if ROAD > 0
float surfHeight = 0.0;
#endif
{
  vec4 amounts = texelFetch( surfRecipes, ivec2( 0, surfKind ), 0 ); // one over the picture's width and height in metres, clouds, warm
  vec4 shine = texelFetch( surfRecipes, ivec2( 1, surfKind ), 0 ); // gloss, sheen (below 0: mirror), whether it is made of units
  vec3 n = normalize( vSurfNormal ), a = abs( n );
  vec3 px = dFdx( vSurfPos ), py = dFdy( vSurfPos );
  float footprint = length( abs( px ) + abs( py ) ); // metres to a pixel
  float curvature = length( fwidth( n ) ) / max( footprint, 1e-4 );
  bool isRound = curvature > 0.6;

  // The surface's own right and up: along a wall and up it, along a ridge and up the slope, or from above.
  // Rounded things (columns, people) take them from the side that they face most.
  vec3 T = vec3( 1.0, 0.0, 0.0 ), B = vec3( 0.0, 0.0, - 1.0 );
  if ( isRound ? a.y < max( a.x, a.z ) : a.y < 0.97 ) {
    T = ! isRound ? normalize( vec3( n.z, 0.0, - n.x ) ) : a.x > a.z ? vec3( 0.0, 0.0, - sign( n.x ) ) : vec3( sign( n.z ), 0.0, 0.0 );
    B = isRound ? vec3( 0.0, 1.0, 0.0 ) : cross( n, T );
  }
  vec2 uv = vec2( dot( vSurfPos, T ), dot( vSurfPos, B ) );
  vec2 at = uv * amounts.xy / mix( 0.5, 2.0, surfProps.g );
  if ( isRound && shine.z > 0.0 ) {
    at.x = surfKind == SURF_PLANKS ? 0.4775 * atan( n.x, n.z ) : 0.31; // three times round a tank; elsewhere only the courses
    if ( curvature < 12.0 && surfKind >= SURF_LIMESTONE && surfKind <= SURF_GRANITE ) at.y /= 3.0; // the drums of a column
  }
  vec4 finish = texture( finishes, vec3( at, surfKind ) );

  // The noise sheet once more, laid on large (9 metres wide) for soft patches, and drawn out down the walls,
  // as rain does. Paving takes them from the city, as its pieces repeat. On trees they are small: snow clings to those.
  vec2 stain = isRound ? vec2( vSurfPos.x + 0.35 * vSurfPos.y - vSurfPos.z, vSurfPos.y ) : uv + 3.7 * dot( vSurfPos, n );
  #if ROAD > 0
  if ( surfKind == SURF_PAVING ) stain = vSurfWorld.xz;
  #endif
  vec4 wide = texture2D( surfSheet, ( surfKind == SURF_BARK ? vec2( 1.7 ) : vec2( 0.11, a.y < 0.5 ? 0.055 : 0.11 ) ) * stain ) - 0.5;

  vec3 colour = diffuseColor.rgb;
  float tone = 4.0 * finish.r - 2.0;
  float clouds = 2.0 * amounts.z * wide.r;
  float hue = amounts.w * ( wide.r + ( surfKind == SURF_BRICK ? 0.8 * tone : 2.8 * finish.g - 1.4 ) );
  vec3 made = colour * exp2( tone + clouds ) * vec3( 1.0 + hue, 1.0, 1.0 - hue );
  if ( surfKind == SURF_BRICK ) {
    // Mortar: greyer than the brick. The bricks make up for it, so a wall keeps its colour from afar.
    vec3 mortar = mix( colour, vec3( 0.23, 0.2, 0.17 ), 0.55 );
    made = mix( max( made + 0.2 * ( colour - mortar ), 0.0 ), mortar * exp2( tone ), finish.g );
  }
  colour = made;
  surfRough = clamp( surfRough + shine.x * ( tone + 1.2 * wide.r ), 0.08, 1.0 );
  surfMirror = max( - shine.y, 0.0 );
  surfLean = ( 2.0 * finish.ba - 1.0 ) * ( shine.z > 0.0 ? surfProps.b : 1.0 );

  if ( shine.y > 0.0 ) { // wool catches the light round its outline
    float rim = 1.0 - clamp( dot( normalize( vNormal ), normalize( vViewPosition ) ), 0.0, 1.0 );
    colour *= 1.0 + shine.y * rim * rim * rim;
  } else if ( surfKind == SURF_BARK ) { // snow blown in patches onto one side of trunks and thick limbs
    float held = 0.9 * dot( n, SURF_WIND ) + 2.2 * wide.r;
    float near = ( 1.0 - smoothstep( 0.015, 0.05, footprint ) ) * ( 1.0 - smoothstep( 10.0, 17.0, curvature ) );
    snowy = smoothstep( 0.86, 0.94, held ) * near;
    colour = mix( colour * ( 1.0 - 0.35 * near * smoothstep( 0.68, 0.87, held ) ), snowColour, snowy );
  }
  #if ROAD > 0
  else if ( surfKind == SURF_ROAD || surfKind == SURF_CROSSING || surfKind == SURF_LINE ) {
    roadSurface( surfKind == SURF_CROSSING, surfKind == SURF_LINE, dFdx( vSurfWorld.xz ), dFdy( vSurfWorld.xz ), px.xz, py.xz, vec4( 1.4 * finish.g - 0.7 ), colour, surfHeight, surfRough );
    surfLean *= 1.0 - smoothstep( 0.0, 0.4, surfWet ); // water and ice are smooth
  } else if ( surfKind == SURF_PAVING && a.y > 0.9 ) {
    // Shovelled paving: damp in places, with a thin film of snow in others, streaked by the shovel.
    float fine = 1.4 * finish.g - 0.7;
    float damp = smoothstep( - 0.05, 0.2, - wide.r - 0.3 * fine );
    float left = smoothstep( 0.08, 0.42, wide.r + 0.1 * fine );
    colour = mix( colour * mix( 1.0, 0.7, damp ), snowColour * 0.94, 0.85 * left );
    surfRough = mix( surfRough - 0.4 * damp, 0.95, left );
    surfWet = 0.4 * damp * ( 1.0 - left );
    snowy = left;
  }
  #endif
  surfLean *= 1.0 - 0.85 * snowy; // snow covers the grain of what it lies on
  diffuseColor.rgb = colour;
}
`;

/** The same right and up as in PALETTE_MAP, now in the camera's space, and the normal leans as the relief does. */
export const PALETTE_NORMAL = /* glsl */ `
{
  vec3 up = viewMatrix[ 1 ].xyz;
  bool above = abs( dot( normal, up ) ) > 0.97;
  vec3 right = above ? viewMatrix[ 0 ].xyz : normalize( cross( up, normal ) );
  up = above ? - viewMatrix[ 2 ].xyz : cross( normal, right );
  normal = normalize( normal - surfLean.x * right - surfLean.y * up );
  #if ROAD > 0
  normal = surfTilt( - vViewPosition, normal, vec2( dFdx( surfHeight ), dFdy( surfHeight ) ), faceDirection );
  #endif
}
`;

/** After the lights: metal and glossy paint mirror the sky and the ground, softly. Wet and icy ground shows the city in it. */
export const MIRROR_LIGHT = /* glsl */ `
#if ROAD > 0 && NIGHT > 0
vec3 wetUp = normalize( mix( vec3( 0.0, 1.0, 0.0 ), inverseTransformDirection( normal, viewMatrix ), 0.35 ) );
vec3 wetLook = normalize( vSurfWorld - cameraPosition );
float wetApart = mirrorApart( vSurfWorld, reflect( wetLook, wetUp ), 5.0 );
if ( surfWet > 0.0 ) {
  vec3 up = wetUp, look = wetLook;
  vec3 way = reflect( look, up );
  way.y = max( way.y, 0.02 );
  float glance = 1.0 - clamp( - dot( look, up ), 0.0, 1.0 );
  float share = surfWet * mix( 0.17, 0.9, glance * glance * glance );
  reflectedLight.directDiffuse *= 1.0 - share;
  reflectedLight.indirectDiffuse *= 1.0 - share;
  totalEmissiveRadiance += share * mirrorSees( vSurfWorld, way, 5.0, max( 5.0 * clamp( material.roughness - 0.12, 0.0, 1.0 ), wetApart ) );
}
#endif
#if NUM_HEMI_LIGHTS > 0
if ( surfMirror > 0.0 ) {
  vec3 bounce = reflect( - geometryViewDir, normal );
  float up = dot( bounce, hemisphereLights[ 0 ].direction );
  vec3 around = mix( hemisphereLights[ 0 ].groundColor, hemisphereLights[ 0 ].skyColor, smoothstep( - 0.25, 0.3, up ) );
  float glance = 1.0 - clamp( dot( geometryViewDir, normal ), 0.0, 1.0 );
  reflectedLight.indirectSpecular += surfMirror * around * RECIPROCAL_PI * mix( diffuseColor.rgb, vec3( 1.0 ), 0.03 + 0.5 * pow( glance, 4.0 ) );
}
#endif
`;

/**
 * What gives light itself: rooms behind glass, the globes of lamps, and bulbs (pattern "none" with a
 * `glow`). A globe is brightest where it faces us; small bulbs shimmer slowly, each in its own time.
 */
export const SHINE = /* glsl */ `
totalEmissiveRadiance += winShine;
if ( surfKind == SURF_NONE && surfProps.g > 0.0 ) {
  float glow = 2.55 * surfProps.g;
  float front = abs( dot( normalize( vSurfNormal ), normalize( vSurfView ) ) );
  vec2 one = floor( vSurfPos.xz * 7.0 ) + floor( vSurfPos.y * 7.0 ) * 1.7;
  float shimmer = glow > 1.5 ? 0.8 + 0.2 * sin( cityTime * mix( 0.6, 1.5, surfHash( one ) ) + 6.2832 * surfHash( one + 4.7 ) ) : 1.0;
  #if MOVING > 0
    shimmer = vMoveGlow; // lamps that go on and off
  #endif
  totalEmissiveRadiance += diffuseColor.rgb * ( 4.6 * glow * shimmer * mix( 0.45, 1.1, front ) * smoothstep( 0.0, 0.3, cityLit ) );
  #if MOVING > 0
    diffuseColor.rgb *= mix( 0.16, 1.0, min( vMoveGlow, 1.0 ) ); // dark glass
  #endif
}
`;
