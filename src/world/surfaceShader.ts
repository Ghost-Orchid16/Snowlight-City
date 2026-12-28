/**
 * The surfaces of everything painted from the palette, in GLSL: the relief of bricks, blocks, boards and
 * tiles (look step 2) and the textures on them (look step 5). surfaces.ts gives every colour its recipe
 * and puts these pieces into the material.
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

float surfHash( vec2 p ) {
  p = fract( p * vec2( 123.34, 456.21 ) );
  p += dot( p, p + 45.32 );
  return fract( p.x * p.y );
}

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

export const PALETTE_PARS = /* glsl */ `
uniform sampler2D surfaceProps; // for each colour: its recipe, scale, relief and roughness
uniform sampler2D surfRecipes; // for each recipe: four texels of amounts (surfaces.ts)
// Where the wind came from, in the model's space: front left, a little from above.
const vec3 SURF_WIND = vec3( -0.812, 0.287, 0.507 );

float surfNoise3( vec3 p ) {
  float k = floor( p.y );
  vec2 shift = vec2( 37.0, 17.0 );
  return mix( surfNoise( p.xz + shift * k ), surfNoise( p.xz + shift * ( k + 1.0 ) ), smoothstep( 0.0, 1.0, fract( p.y ) ) );
}

// Bark and needles follow the tree round, so they use the position in space, not a flat pattern.
float surfTree( int kind, vec3 p, float footprint ) {
  if ( kind == SURF_BIRCH ) { // smooth white bark with thin dark dashes in clusters, and a few dark scars
    float close = 1.0 - smoothstep( 0.012, 0.03, footprint ); // the dashes go first with distance, the scars stay
    float dash = surfNoise3( vec3( p.x * 13.0, p.y * 52.0, p.z * 13.0 ) );
    float cluster = surfNoise3( vec3( p.x * 1.5, p.y * 3.1, p.z * 1.5 ) );
    float scar = surfNoise3( vec3( p.x * 6.0, p.y * 7.0, p.z * 6.0 ) ) + ( surfNoise3( p * 27.0 ) - 0.5 ) * 0.3;
    return 1.0 - max( 0.8 * close * smoothstep( 0.56, 0.7, dash + ( cluster - 0.5 ) * 0.5 ), smoothstep( 0.7, 0.78, scar ) );
  }
  if ( kind == SURF_NEEDLES ) { // fine strokes running outward from the trunk
    float around = atan( p.z, p.x );
    float along = length( p.xz ) * 7.0 + p.y * 9.0;
    float stroke = surfNoise( vec2( around * 38.0, along ) ) * 0.6 + surfNoise( vec2( around * 91.0, along * 2.3 ) ) * 0.4;
    return smoothstep( 0.22, 0.7, stroke );
  }
  float ridge = surfNoise3( vec3( p.x * 30.0, p.y * 4.5, p.z * 30.0 ) );
  float fine = surfNoise3( vec3( p.x * 71.0, p.y * 13.0, p.z * 71.0 ) );
  return smoothstep( 0.18, 0.62, ridge * 0.75 + fine * 0.25 );
}

// Which unit (brick, block, board or tile) a point belongs to (xy), and where on it that is (zw, 0 to 1).
vec4 surfUnit( int kind, vec2 p, vec2 size ) {
  if ( kind == SURF_PLANKS ) p = p.yx; // these boards stand up
  vec2 q = p / size;
  float row = floor( q.y );
  if ( kind == SURF_BRICK ) q.x += 0.5 * mod( row, 2.0 );
  else if ( kind == SURF_SHINGLE || kind == SURF_SLATE ) q.x += 0.5 * mod( row, 2.0 ) + 0.27 * surfHash( vec2( row, 3.0 ) );
  else if ( kind == SURF_SIDING || kind == SURF_PLANKS ) q.x += surfHash( vec2( row, 3.0 ) );
  else q.x += 0.37 * mod( row, 3.0 );
  return vec4( floor( q ), fract( q ) );
}

// How high a point of a unit stands: 0 deep in the joint, 1 on top. make: its size, half its joint and its
// bevel. soft: how much of the unit's length and height a pixel covers, to smooth edges over (all in metres).
// ends: how much of the joints at its ends still shows.
float surfUnitHeight( int kind, vec2 p, vec4 make, vec2 soft, float ends ) {
  vec4 unit = surfUnit( kind, p, make.xy );
  vec2 rim = clamp( ( min( unit.zw, 1.0 - unit.zw ) * make.xy - make.z + 0.5 * soft ) / ( make.w + soft + 1e-4 ), 0.0, 1.0 );
  rim *= rim * ( 3.0 - 2.0 * rim );
  rim.x = mix( 1.0, rim.x, ends );
  if ( kind == SURF_BRICK ) return rim.x * rim.y * ( 0.88 + 0.12 * surfHash( unit.xy ) );
  if ( kind == SURF_PLANKS ) return rim.y;
  float lap = smoothstep( 0.0, 0.006 + soft.y, unit.w * make.y ); // boards, shingles and slates lap over the row below
  if ( kind == SURF_SIDING ) return mix( 0.3, 1.0 - 0.7 * unit.w, lap );
  if ( kind == SURF_SHINGLE ) return mix( 0.35, 1.0 - 0.6 * unit.w, lap ) * rim.x * ( 0.86 + 0.14 * surfHash( unit.xy ) );
  if ( kind == SURF_SLATE ) return mix( 0.35, 1.0 - 0.35 * unit.w, lap ) * rim.x * ( 0.86 + 0.14 * surfHash( unit.xy ) );
  return rim.x * rim.y * ( 0.9 + 0.1 * surfNoise( p * 9.0 ) );
}

// Knitting: columns of little Vs round the body. Dark between the loops, light on the yarn.
float surfStitches( vec3 p ) {
  float around = atan( p.x, p.z ) * ( length( p.xz ) > 0.19 ? 27.0 : 15.0 );
  float side = abs( fract( around ) - 0.5 ); // 0 where the legs of a V meet
  float loop = abs( fract( p.y * 88.0 - 1.7 * side ) - 0.5 );
  return smoothstep( 0.0, 0.13, side ) * ( 1.0 - smoothstep( 0.4, 0.5, side ) ) * ( 1.0 - smoothstep( 0.22, 0.5, loop ) );
}
`;

/**
 * The colour, relief and shine of the surface. Ends with these set: `surfKind`, `surfRough`, `surfMirror`,
 * the snow variables of snow.ts, and the relief in metres: `surfHeight` where it is smooth, and
 * `surfClimb`, its rise to the next pixels, where it has edges.
 */
export const PALETTE_MAP = /* glsl */ `
vec4 surfProps = texture2D( surfaceProps, vMapUv );
int surfKind = int( surfProps.r * 255.0 + 0.5 );
float surfHeight = 0.0;
vec2 surfClimb = vec2( 0.0 );
float surfRough = surfProps.a;
float surfMirror = 0.0;
{
  vec3 n = normalize( vSurfNormal );
  float ay = abs( n.y );
  vec3 px = dFdx( vSurfPos ), py = dFdy( vSurfPos );
  vec2 cityX = dFdx( vSurfWorld.xz ), cityY = dFdy( vSurfWorld.xz );
  float reachAll = length( abs( px ) + abs( py ) ); // metres to a pixel, whichever way the surface faces
  float curvature = length( fwidth( n ) ) / max( reachAll, 1e-4 );
  bool isRound = curvature > 0.6;

  // The surface's own right and up: along a wall and up it, along a ridge and up the slope, or from above.
  // Rounded things (columns, people) take them from the side that they face most, T and B. Where they turn
  // to the next side, T2 and B2, the pattern of the one runs into that of the other.
  vec3 T = vec3( 1.0, 0.0, 0.0 ), B = vec3( 0.0, 0.0, -1.0 );
  vec3 T2 = T, B2 = B;
  float turned = 0.0;
  if ( isRound ) {
    vec3 a = abs( n ), upright = vec3( 0.0, 1.0, 0.0 );
    vec3 sideX = vec3( 0.0, 0.0, - sign( n.x ) ), sideZ = vec3( sign( n.z ), 0.0, 0.0 );
    float most = max( a.x, a.z ), least = min( a.x, a.z );
    vec3 side = a.x > a.z ? sideX : sideZ;
    if ( a.y > most ) { T2 = side; B2 = upright; }
    else {
      T = side;
      B = upright;
      if ( a.y < least ) { T2 = a.x > a.z ? sideZ : sideX; B2 = upright; }
    }
    vec2 facing = max( vec2( max( most, a.y ), min( most, max( least, a.y ) ) ) - 0.5773, 0.0 );
    turned = facing.y / max( facing.x + facing.y, 1e-4 );
  } else if ( ay < 0.5 ) {
    T = normalize( vec3( n.z, 0.0, - n.x ) );
    B = vec3( 0.0, 1.0, 0.0 );
  } else if ( ay < 0.97 ) {
    vec2 d = normalize( n.xz );
    T = vec3( d.y, 0.0, - d.x );
    B = normalize( cross( n, T ) );
  }
  vec2 uv = vec2( dot( vSurfPos, T ), dot( vSurfPos, B ) );
  vec2 dx = vec2( dot( px, T ), dot( px, B ) ), dy = vec2( dot( py, T ), dot( py, B ) );
  float footprint = length( abs( dx ) + abs( dy ) ); // metres to a pixel

  // The recipe.
  vec4 mixes = texelFetch( surfRecipes, ivec2( 0, surfKind ), 0 ); // clouds, grain, fibres, chips
  vec4 drifts = texelFetch( surfRecipes, ivec2( 1, surfKind ), 0 ); // sheets to a metre (below 0: fibres along), tones, warm, depth
  vec4 wear = texelFetch( surfRecipes, ivec2( 2, surfKind ), 0 ); // worn, gloss, bump, sheen (below 0: mirror)
  vec4 make = drifts.w > 0.0 ? texelFetch( surfRecipes, ivec2( 3, surfKind ), 0 ) : vec4( 0.0 ); // a unit's width and height, half its joint, its bevel
  surfMirror = max( - wear.w, 0.0 );

  // Bricks, blocks, boards and tiles: how high this point stands, and which one it is.
  float scale = mix( 0.5, 2.0, surfProps.g );
  float high = 1.0, fade = 0.0, seen = 0.0;
  vec2 unit = vec2( 0.0 );
  if ( isRound && curvature < 12.0 && surfKind >= SURF_LIMESTONE && surfKind <= SURF_GRANITE ) make.y *= 3.0; // the drums of a column
  if ( make.x > 0.0 ) {
    vec2 at = uv / scale;
    if ( isRound ) at.x = surfKind == SURF_PLANKS ? 1.25 * atan( n.x, n.z ) : 0.31; // round a tank; elsewhere only the courses
    vec2 soft = sqrt( dx * dx + dy * dy ) / scale;
    if ( surfKind == SURF_PLANKS ) soft = soft.yx;
    vec2 share = soft / make.xy; // of a unit to a pixel: joints fade out before they are too thin to draw, then tones
    fade = ( 1.0 - smoothstep( 0.1, 0.3, share.y ) ) * surfProps.b;
    seen = ( 1.0 - smoothstep( 0.25, 0.7, share.y ) ) * ( 1.0 - smoothstep( 0.25, 0.7, share.x ) );
    if ( fade > 0.0 ) {
      float ends = 1.0 - smoothstep( 0.1, 0.3, share.x );
      float depth = drifts.w * surfProps.b * scale;
      #if SURF_STEPS > 0
        vec3 V = normalize( vSurfView );
        vec2 dir = - vec2( dot( V, T ), dot( V, B ) ) / max( dot( V, n ), 0.3 ) * depth * 2.5 * fade / scale;
        float stepH = 1.0 / float( SURF_STEPS );
        float levelH = 1.0;
        vec2 off = vec2( 0.0 );
        for ( int i = 0; i < SURF_STEPS; i ++ ) {
          if ( surfUnitHeight( surfKind, at + off, make, soft, ends ) >= levelH ) break;
          levelH -= stepH;
          off += dir * stepH;
        }
        at += off;
        uv += off * scale;
      #endif
      high = surfUnitHeight( surfKind, at, make, soft, ends );
      #if SURF_BUMP > 0
        vec2 right = dx / scale, up = dy / scale;
        if ( isRound ) { right.x = 0.0; up.x = 0.0; }
        vec2 next = vec2( surfUnitHeight( surfKind, at + right, make, soft, ends ), surfUnitHeight( surfKind, at + up, make, soft, ends ) );
        surfClimb = ( next - high ) * depth * fade;
      #endif
    }
    unit = surfUnit( surfKind, at, make.xy ).xy + 0.5;
  }

  // The noise sheet, laid on large for soft patches (9 metres wide; paving takes them from the city, as its
  // pieces repeat) and small for the grain (every unit has its own piece of it), but only from near by:
  // grain that is finer than a pixel evens out.
  vec2 stain = isRound ? vec2( vSurfPos.x + 0.35 * vSurfPos.y - vSurfPos.z, vSurfPos.y ) : uv + 3.7 * dot( vSurfPos, n );
  if ( surfKind == SURF_PAVING ) stain = vSurfWorld.xz;
  vec4 wide = textureGrad( surfSheet, 0.11 * stain, 0.11 * dx, 0.11 * dy ) - 0.5;
  float sheets = abs( drifts.x );
  vec2 piece = uv * sheets + ( make.x > 0.0 ? vec2( surfHash( unit ), surfHash( unit + 9.7 ) ) : vec2( 0.0 ) );
  if ( drifts.x < 0.0 ) piece = piece.yx;
  vec2 pieceX = sheets * ( drifts.x < 0.0 ? dx.yx : dx ), pieceY = sheets * ( drifts.x < 0.0 ? dy.yx : dy );
  float reach = footprint * sheets; // how much of the sheet a pixel covers
  float close = 1.0 - smoothstep( 0.02, 0.04, reach );
  vec4 fine = close > 0.0 ? textureGrad( surfSheet, piece, pieceX, pieceY ) - 0.5 : vec4( 0.0 );
  vec2 piece2 = vec2( 0.0 ), pieceX2 = vec2( 0.0 ), pieceY2 = vec2( 0.0 );
  vec2 blend = vec2( 1.0 - turned, turned ) / length( vec2( 1.0 - turned, turned ) ); // keeps the contrast
  bool turning = turned > 0.0 && make.x == 0.0 && close > 0.0;
  if ( turning ) {
    piece2 = sheets * vec2( dot( vSurfPos, T2 ), dot( vSurfPos, B2 ) );
    pieceX2 = sheets * vec2( dot( px, T2 ), dot( px, B2 ) );
    pieceY2 = sheets * vec2( dot( py, T2 ), dot( py, B2 ) );
    if ( drifts.x < 0.0 ) { piece2 = piece2.yx; pieceX2 = pieceX2.yx; pieceY2 = pieceY2.yx; }
    fine = blend.x * fine + blend.y * ( textureGrad( surfSheet, piece2, pieceX2, pieceY2 ) - 0.5 );
  }
  fine *= close;

  vec3 colour = diffuseColor.rgb;
  vec3 plain = colour;
  float cloud = wide.r + 0.5 * fine.r;
  float detail = dot( mixes.yzw, fine.gba );
  float tone = 2.0 * ( mixes.x * cloud + detail );
  float hue = 2.0 * drifts.z * ( fine.r + 0.5 * wide.r );
  if ( make.x > 0.0 ) { // no two alike, and one in seven stands out
    float odd = surfHash( unit + 17.3 ) > 0.86 ? 1.7 : 0.75;
    tone += drifts.y * ( 2.0 * surfHash( unit + 3.1 ) - 1.0 ) * odd * seen;
    hue += drifts.z * ( 2.0 * surfHash( unit + 5.9 ) - 1.0 ) * seen;
  }
  colour *= exp2( tone ) * vec3( 1.0 + hue, 1.0, 1.0 - hue );

  if ( surfKind == SURF_BRICK ) {
    // Mortar: greyer than the brick. The bricks make up for it, so a wall keeps its colour from afar.
    vec3 mortar = mix( plain, vec3( 0.23, 0.2, 0.17 ), 0.55 );
    vec3 made = max( colour + ( plain - mortar ) * 0.2, vec3( 0.0 ) );
    colour = mix( colour, mix( mortar * ( 1.0 + 1.2 * fine.g ), made, smoothstep( 0.15, 0.75, high ) ), fade );
  } else if ( surfKind == SURF_SIDING ) { // where one board ends and the next begins
    vec4 board = surfUnit( surfKind, uv / scale, make.xy );
    float butt = min( board.z, 1.0 - board.z ) * make.x * scale;
    float across = length( vec2( dx.x, dy.x ) );
    colour *= 1.0 - 0.45 * fade * ( isRound ? 0.0 : ( 1.0 - smoothstep( 0.0015, 0.004 + across, butt ) ) * ( 1.0 - smoothstep( 0.008, 0.03, across ) ) );
  } else if ( surfKind >= SURF_BARK && surfKind <= SURF_NEEDLES ) {
    footprint = reachAll;
    float feature = surfKind == SURF_BARK ? 0.05 : ( surfKind == SURF_BIRCH ? 0.2 : 0.035 );
    fade = ( 1.0 - smoothstep( feature * 0.1, feature * 0.32, footprint ) ) * surfProps.b;
    high = surfTree( surfKind, vSurfPos, footprint );
    surfHeight = high * fade * ( surfKind == SURF_BARK ? 0.012 : ( surfKind == SURF_BIRCH ? 0.003 : 0.008 ) );
  } else if ( surfKind == SURF_KNIT ) {
    float near = 1.0 - smoothstep( 0.003, 0.007, footprint );
    float stitch = surfStitches( vSurfPos );
    colour *= mix( 1.0, 0.76 + 0.32 * stitch, near );
    surfHeight += 0.0012 * stitch * near;
  }

  // Joints and grooves lie in shadow.
  float cavity = surfKind == SURF_BIRCH ? 0.2 : ( surfKind == SURF_BARK || surfKind == SURF_NEEDLES ? 0.5 : ( surfKind == SURF_BRICK ? 0.8 : 0.66 ) );
  colour *= mix( 1.0, mix( cavity, 1.0, high ), fade );

  // Edges are worn a little lighter, as on a painted model.
  float edge = wear.x * smoothstep( 10.0, 45.0, curvature ) * ( 1.0 - smoothstep( 0.004, 0.014, footprint ) ) * clamp( 0.8 + 1.6 * fine.r, 0.0, 1.0 );
  colour += edge * ( 0.6 * colour + 0.03 );

  // Wool catches the light round its outline.
  float rim = 1.0 - clamp( dot( n, normalize( vSurfView ) ), 0.0, 1.0 );
  colour *= 1.0 + max( wear.w, 0.0 ) * rim * rim * rim;

  surfRough = clamp( surfRough + 2.0 * wear.y * ( fine.r + 0.6 * wide.r ), 0.08, 1.0 );
  #if SURF_BUMP > 0
  if ( wear.z > 0.0 && reach < 0.016 ) {
    vec4 right = textureGrad( surfSheet, piece + pieceX, pieceX, pieceY ) - 0.5, up = textureGrad( surfSheet, piece + pieceY, pieceX, pieceY ) - 0.5;
    if ( turning ) {
      right = blend.x * right + blend.y * ( textureGrad( surfSheet, piece2 + pieceX2, pieceX2, pieceY2 ) - 0.5 );
      up = blend.x * up + blend.y * ( textureGrad( surfSheet, piece2 + pieceY2, pieceX2, pieceY2 ) - 0.5 );
    }
    vec2 next = vec2( dot( mixes.yzw, right.gba ), dot( mixes.yzw, up.gba ) );
    surfClimb += 2.0 * wear.z * ( 1.0 - smoothstep( 0.008, 0.016, reach ) ) * ( next - detail );
  }
  #endif

  if ( surfKind == SURF_BARK ) { // snow blown in patches onto one side of trunks and thick limbs
    float ragged = surfNoise3( vSurfPos * vec3( 8.0, 5.0, 8.0 ) ) * 0.55 + surfNoise3( vSurfPos * vec3( 31.0, 21.0, 31.0 ) ) * 0.45;
    float held = 0.9 * dot( n, SURF_WIND ) + ( ragged - 0.5 ) * 2.4;
    float near = ( 1.0 - smoothstep( 0.015, 0.05, footprint ) ) * ( 1.0 - smoothstep( 10.0, 17.0, curvature ) );
    float blown = smoothstep( 0.86, 0.94, held ) * near;
    colour = mix( colour * ( 1.0 - 0.35 * near * smoothstep( 0.68, 0.87, held ) ), snowColour, blown );
    surfHeight = mix( surfHeight, 0.024, blown );
    snowy = blown;
  } else if ( surfKind == SURF_ROAD || surfKind == SURF_CROSSING || surfKind == SURF_LINE ) {
    roadSurface( surfKind == SURF_CROSSING, surfKind == SURF_LINE, cityX, cityY, px.xz, py.xz, fine, colour, surfHeight, surfRough );
  } else if ( surfKind == SURF_PAVING && ay > 0.9 ) {
    // Shovelled paving: damp in places, with a thin film of snow in others, streaked by the shovel.
    float damp = smoothstep( - 0.05, 0.2, - wide.r - 0.3 * fine.r );
    float left = smoothstep( 0.08, 0.42, wide.r + 0.4 * fine.r + 0.4 * fine.b );
    colour = mix( colour * mix( 1.0, 0.7, damp ), snowColour * 0.94, 0.85 * left );
    surfRough = mix( surfRough - 0.4 * damp, 0.95, left );
    surfWet = 0.4 * damp * ( 1.0 - left );
    snowy = left;
  }
  surfClimb *= 1.0 - 0.85 * snowy; // snow covers the grain of what it lies on
  diffuseColor.rgb = colour;
}
`;

/** After the lights: metal and glossy paint mirror the sky and the ground, softly. Wet and icy ground shows the city in it. */
export const MIRROR_LIGHT = /* glsl */ `
#if NIGHT > 0 && LAMPS > 1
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
