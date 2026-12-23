/**
 * Surface relief (look step 2): procedural bricks, stone blocks, clapboard siding, shingles, slate,
 * planks, bark, needles and grain, drawn in the shader from code (no image files), per palette swatch.
 *
 * - `blender/palette.json` "surfaces" says which pattern, relief depth, scale and roughness each
 *   swatch gets. They are packed into a 16x16 texture aligned with the palette atlas, so the same UV
 *   that picks a colour also picks its surface.
 * - Patterns are laid out in the model's own space (they stay put on instanced buildings): along
 *   walls, up the slope of pitched roofs, and from above on flat ones.
 * - The relief bends the normal (bump), darkens joints and grooves (cavity), and on Medium and High
 *   shifts the pattern with the view (parallax: steep parallax on High), so walls read as built from
 *   units with depth. It fades out where the pattern gets too small on screen, so it never shimmers.
 * - Snow gets soft wind-blown undulations the same way, and bark has snow blown onto one side.
 * - Window glass shows the room behind it (windows.ts).
 */
import { DataTexture, NearestFilter, RGBAFormat, UnsignedByteType, type Material, type Mesh, type Object3D } from 'three';
import paletteJson from '../../blender/palette.json';
import { maskSheet } from './masks';
import { swatchColor } from './palette';
import { glassCode, windowTable, WINDOW_MAP, WINDOW_PARS, WINDOW_VERTEX, WINDOW_VERTEX_PARS } from './windows';

interface SurfaceEntry {
  readonly pattern: string;
  readonly relief: number;
  readonly scale?: number;
  readonly roughness?: number;
  /** Glass only: what lies behind it, what a shop shows, and a cafe's cloth. */
  readonly behind?: string;
  readonly goods?: string;
  readonly cloth?: string;
}

const PATTERNS = paletteJson.surfaces.patterns;
const DEFAULT_ROUGHNESS = 0.8;

let propsTexture: DataTexture | null = null;
const patched = new Set<Material>();
let level = 1;

/** The 16x16 surface-properties texture: R pattern x 16, G scale, B relief, A roughness (glass: G and B from glassCode). */
export function surfacePropsTexture(): DataTexture {
  if (propsTexture) return propsTexture;
  const size = paletteJson.size;
  const data = new Uint8Array(size * size * 4);
  const entries = paletteJson.surfaces.swatches as Record<string, SurfaceEntry>;
  paletteJson.swatches.forEach((swatch, index) => {
    const entry = entries[swatch.name];
    const pattern = entry ? Math.max(0, PATTERNS.indexOf(entry.pattern)) : 0;
    const scale = entry?.scale ?? 1;
    const o = 4 * ((Math.floor(index / size)) * size + (index % size)); // data row 0 = atlas top row (flipY off)
    data[o] = pattern * 16;
    data[o + 1] = Math.round(((scale - 0.5) / 1.5) * 255);
    data[o + 2] = Math.round((entry?.relief ?? 0) * 255);
    data[o + 3] = Math.round((entry?.roughness ?? DEFAULT_ROUGHNESS) * 255);
    if (entry?.pattern === 'glass') [data[o + 1], data[o + 2]] = glassCode(entry.behind, entry.goods, entry.cloth);
  });
  propsTexture = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  propsTexture.magFilter = NearestFilter;
  propsTexture.minFilter = NearestFilter;
  propsTexture.generateMipmaps = false;
  propsTexture.flipY = false;
  propsTexture.needsUpdate = true;
  return propsTexture;
}

const VERTEX_PARS = /* glsl */ `
varying vec3 vSurfPos;
varying vec3 vSurfNormal;
varying vec3 vSurfView;
`;

const VERTEX_MAIN = /* glsl */ `
vSurfPos = transformed;
vSurfNormal = objectNormal;
mat4 surfModel = modelMatrix;
#ifdef USE_INSTANCING
  surfModel = modelMatrix * instanceMatrix;
#endif
vSurfView = ( inverse( surfModel ) * vec4( cameraPosition, 1.0 ) ).xyz - transformed;
`;

const FRAGMENT_PARS = /* glsl */ `
varying vec3 vSurfPos;
varying vec3 vSurfNormal;
varying vec3 vSurfView;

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

// 1 on the units, 0 in the joints: joint = half joint width, edge = bevel (metres).
float surfJoints( vec2 cell, vec2 size, float joint, float edge ) {
  vec2 d = min( cell, 1.0 - cell ) * size;
  vec2 h = smoothstep( vec2( joint ), vec2( joint + edge ), d );
  return h.x * h.y;
}

vec3 surfPerturbNormal( vec3 surfPos, vec3 surfNorm, vec2 dHdxy, float faceDir ) {
  vec3 sigmaX = normalize( dFdx( surfPos ) );
  vec3 sigmaY = normalize( dFdy( surfPos ) );
  vec3 r1 = cross( sigmaY, surfNorm );
  vec3 r2 = cross( surfNorm, sigmaX );
  float det = dot( sigmaX, r1 ) * faceDir;
  vec3 grad = sign( det ) * ( dHdxy.x * r1 + dHdxy.y * r2 );
  return normalize( abs( det ) * surfNorm - grad );
}
`;

const PALETTE_PARS = /* glsl */ `
uniform sampler2D surfaceProps;
uniform vec3 surfSnow;
// Where the wind came from, in the model's space: front left, a little from above.
const vec3 SURF_WIND = vec3( -0.812, 0.287, 0.507 );

float surfNoise3( vec3 p ) {
  float k = floor( p.y );
  vec2 shift = vec2( 37.0, 17.0 );
  return mix( surfNoise( p.xz + shift * k ), surfNoise( p.xz + shift * ( k + 1.0 ) ), smoothstep( 0.0, 1.0, fract( p.y ) ) );
}

// Bark and needles follow the tree round, so they use the position in space, not a flat pattern.
float surfTree( int pattern, vec3 p, float footprint ) {
  if ( pattern == 9 ) { // birch: smooth white bark with thin dark dashes in clusters, and a few dark scars
    float close = 1.0 - smoothstep( 0.012, 0.03, footprint ); // the dashes go first with distance, the scars stay
    float dash = surfNoise3( vec3( p.x * 13.0, p.y * 52.0, p.z * 13.0 ) );
    float cluster = surfNoise3( vec3( p.x * 1.5, p.y * 3.1, p.z * 1.5 ) );
    float scar = surfNoise3( vec3( p.x * 6.0, p.y * 7.0, p.z * 6.0 ) ) + ( surfNoise3( p * 27.0 ) - 0.5 ) * 0.3;
    return 1.0 - max( 0.8 * close * smoothstep( 0.56, 0.7, dash + ( cluster - 0.5 ) * 0.5 ), smoothstep( 0.7, 0.78, scar ) );
  }
  if ( pattern == 10 ) { // needles: fine strokes running outward from the trunk
    float around = atan( p.z, p.x );
    float along = length( p.xz ) * 7.0 + p.y * 9.0;
    float stroke = surfNoise( vec2( around * 38.0, along ) ) * 0.6 + surfNoise( vec2( around * 91.0, along * 2.3 ) ) * 0.4;
    return smoothstep( 0.22, 0.7, stroke );
  }
  float ridge = surfNoise3( vec3( p.x * 30.0, p.y * 4.5, p.z * 30.0 ) );
  float fine = surfNoise3( vec3( p.x * 71.0, p.y * 13.0, p.z * 71.0 ) );
  return smoothstep( 0.18, 0.62, ridge * 0.75 + fine * 0.25 );
}

float surfHeight( int pattern, vec2 p ) {
  if ( pattern == 1 ) { // running-bond brick, 215 x 65 mm with 10 mm joints
    vec2 size = vec2( 0.225, 0.075 );
    vec2 q = p / size;
    q.x += 0.5 * mod( floor( q.y ), 2.0 );
    return surfJoints( fract( q ), size, 0.005, 0.006 ) * ( 0.88 + 0.12 * surfHash( floor( q ) ) );
  }
  if ( pattern == 2 ) { // dressed stone in courses
    vec2 size = vec2( 0.62, 0.32 );
    vec2 q = p / size;
    q.x += 0.37 * mod( floor( q.y ), 3.0 );
    return surfJoints( fract( q ), size, 0.006, 0.022 ) * ( 0.9 + 0.1 * surfNoise( p * 9.0 ) );
  }
  if ( pattern == 3 ) { // clapboard siding: each board laps over the one below
    float f = fract( p.y / 0.18 );
    return mix( 0.3, 1.0 - 0.7 * f, smoothstep( 0.0, 0.035, f ) );
  }
  if ( pattern == 4 || pattern == 5 ) { // shingles (4) and slate (5), staggered rows up the slope
    float rowH = pattern == 4 ? 0.2 : 0.25;
    float tabW = pattern == 4 ? 0.33 : 0.36;
    float r = floor( p.y / rowH );
    float f = fract( p.y / rowH );
    float x = p.x / tabW + 0.5 * mod( r, 2.0 ) + 0.27 * surfHash( vec2( r, 3.0 ) );
    float slot = smoothstep( 0.005, 0.012, min( fract( x ), 1.0 - fract( x ) ) * tabW );
    float taper = pattern == 4 ? 0.6 : 0.35;
    float h = mix( 0.35, 1.0 - taper * f, smoothstep( 0.0, 0.05, f ) );
    return h * slot * ( 0.86 + 0.14 * surfHash( vec2( floor( x ), r ) ) );
  }
  if ( pattern == 6 ) { // vertical boards
    float x = p.x / 0.15;
    float groove = smoothstep( 0.004, 0.012, min( fract( x ), 1.0 - fract( x ) ) * 0.15 );
    return groove * ( 0.9 + 0.1 * surfNoise( vec2( p.x * 40.0, p.y * 3.0 ) ) );
  }
  if ( pattern == 7 ) { // fine grain (concrete, asphalt, paint)
    return 0.55 + 0.3 * surfNoise( p * 33.0 ) + 0.15 * surfNoise( p * 91.0 );
  }
  return 1.0;
}

float surfFeature( int pattern ) { // smallest feature in metres: the relief fades out below it
  if ( pattern == 1 ) return 0.075;
  if ( pattern == 2 ) return 0.32;
  if ( pattern == 3 ) return 0.18;
  if ( pattern == 4 ) return 0.2;
  if ( pattern == 5 ) return 0.25;
  if ( pattern == 6 ) return 0.15;
  if ( pattern == 8 ) return 0.05;
  if ( pattern == 9 ) return 0.2;
  if ( pattern == 10 ) return 0.035;
  return 0.03;
}

float surfDepthOf( int pattern ) { // relief depth in metres at relief = 1
  if ( pattern == 1 ) return 0.012;
  if ( pattern == 2 ) return 0.016;
  if ( pattern == 3 ) return 0.022;
  if ( pattern == 4 ) return 0.022;
  if ( pattern == 5 ) return 0.016;
  if ( pattern == 6 ) return 0.008;
  if ( pattern == 8 ) return 0.012;
  if ( pattern == 9 ) return 0.003;
  if ( pattern == 10 ) return 0.008;
  return 0.0025;
}
`;

const PALETTE_MAP = /* glsl */ `
vec4 surfProps = texture2D( surfaceProps, vMapUv );
float surfH = 1.0;
float surfDepth = 0.0;
float surfFade = 0.0;
#if SURF_RELIEF > 0
{
  int pattern = int( floor( surfProps.r * 255.0 / 16.0 + 0.5 ) );
  float scale = mix( 0.5, 2.0, surfProps.g );
  vec3 n = normalize( vSurfNormal );
  float ay = abs( n.y );
  vec3 T = vec3( 1.0, 0.0, 0.0 );
  vec3 B = vec3( 0.0, 0.0, -1.0 );
  if ( ay < 0.5 ) { // walls: along the wall and up
    T = normalize( vec3( n.z, 0.0, -n.x ) );
    B = vec3( 0.0, 1.0, 0.0 );
  } else if ( ay < 0.97 ) { // pitched roofs: rows along the ridge, up the slope
    vec2 d = normalize( n.xz );
    T = vec3( d.y, 0.0, -d.x );
    B = normalize( cross( n, T ) );
  }
  vec2 uv = vec2( dot( vSurfPos, T ), dot( vSurfPos, B ) ) / scale;
  float footprint = length( fwidth( uv ) ) * scale;
  // On curved surfaces (columns, tanks) the along-wall coordinate is meaningless: keep the
  // courses and drop the vertical joints.
  float curvature = length( fwidth( n ) ) / max( length( fwidth( vSurfPos ) ), 1e-4 );
  if ( curvature > 0.6 ) uv.x = 0.31;
  if ( pattern >= 8 ) footprint = length( fwidth( vSurfPos ) ); // trees use the position in space
  if ( pattern > 0 && pattern < 11 ) {
    float feature = surfFeature( pattern ) * scale;
    surfFade = ( 1.0 - smoothstep( feature * 0.1, feature * 0.32, footprint ) ) * surfProps.b;
    surfDepth = surfDepthOf( pattern ) * surfProps.b * scale;
    #if SURF_STEPS > 0
    if ( surfFade > 0.02 && pattern < 8 ) {
      vec3 V = normalize( vSurfView );
      float vn = max( dot( V, n ), 0.3 );
      vec2 dir = - vec2( dot( V, T ), dot( V, B ) ) / vn * surfDepth * 2.5 * surfFade / scale;
      float stepH = 1.0 / float( SURF_STEPS );
      float levelH = 1.0;
      vec2 off = vec2( 0.0 );
      for ( int i = 0; i < SURF_STEPS; i ++ ) {
        if ( surfHeight( pattern, uv + off ) >= levelH ) break;
        levelH -= stepH;
        off += dir * stepH;
      }
      uv += off;
    }
    #endif
    surfH = pattern < 8 ? surfHeight( pattern, uv ) : surfTree( pattern, vSurfPos, footprint );
    float cavity = pattern == 9 ? 0.2 : ( pattern >= 8 ? 0.5 : 0.66 ); // how dark the deepest parts get
    diffuseColor.rgb *= mix( 1.0, mix( cavity, 1.0, surfH ), surfFade );
    if ( pattern == 8 ) { // snow blown in patches onto one side of trunks and thick limbs
      float ragged = surfNoise3( vSurfPos * vec3( 8.0, 5.0, 8.0 ) ) * 0.55 + surfNoise3( vSurfPos * vec3( 31.0, 21.0, 31.0 ) ) * 0.45;
      float held = 0.9 * dot( n, SURF_WIND ) + ( ragged - 0.5 ) * 2.4;
      float near = ( 1.0 - smoothstep( 0.015, 0.05, footprint ) ) * ( 1.0 - smoothstep( 10.0, 17.0, curvature ) );
      float blown = smoothstep( 0.86, 0.94, held ) * near;
      diffuseColor.rgb *= 1.0 - 0.35 * near * smoothstep( 0.68, 0.87, held );
      diffuseColor.rgb = mix( diffuseColor.rgb, surfSnow, blown );
      surfH = mix( surfH, 1.0 + 0.012 / max( surfDepth, 1e-4 ), blown );
      surfFade = max( surfFade, near * surfProps.b );
    }
  }
}
#endif
`;

const SNOW_PARS = /* glsl */ `
float snowHeight( vec2 p ) {
  return 0.65 * surfNoise( p * 1.7 ) + 0.25 * surfNoise( p * 6.3 + 7.1 ) + 0.1 * surfNoise( p * 23.0 );
}
`;

const SNOW_MAP = /* glsl */ `
float surfH = 1.0;
float surfDepth = 0.0;
float surfFade = 0.0;
#if SURF_RELIEF > 0
{
  vec2 uv = vSurfPos.xz;
  float footprint = length( fwidth( uv ) );
  surfFade = 1.0 - smoothstep( 0.05, 0.25, footprint );
  surfDepth = 0.05;
  surfH = snowHeight( uv );
}
#endif
`;

const NORMAL = /* glsl */ `
#if SURF_RELIEF > 0
  normal = surfPerturbNormal( - vViewPosition, normal, vec2( dFdx( surfH ), dFdy( surfH ) ) * surfDepth * surfFade, faceDirection );
#endif
`;

function defines(): Record<string, number> {
  return { SURF_RELIEF: level > 0 ? 1 : 0, SURF_STEPS: level >= 2 ? 8 : level === 1 ? 1 : 0 };
}

function patch(material: Material, kind: 'palette' | 'snow'): void {
  if (patched.has(material)) return;
  patched.add(material);
  const props = surfacePropsTexture();
  material.defines = { ...(material.defines ?? {}), ...defines() };
  material.customProgramCacheKey = () => `snowlight-surfaces-4-${kind}`;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_PARS}${kind === 'palette' ? WINDOW_VERTEX_PARS : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_MAIN}${kind === 'palette' ? WINDOW_VERTEX : ''}`);
    let fragment = shader.fragmentShader.replace('#include <common>', `#include <common>\n${FRAGMENT_PARS}${kind === 'palette' ? PALETTE_PARS + WINDOW_PARS : SNOW_PARS}`);
    if (kind === 'palette') {
      shader.uniforms.surfaceProps = { value: props };
      shader.uniforms.surfSnow = { value: swatchColor('snow') };
      shader.uniforms.winMask = { value: maskSheet() };
      shader.uniforms.winTable = { value: windowTable() };
      fragment = fragment
        .replace('#include <map_fragment>', `#include <map_fragment>\n${PALETTE_MAP}${WINDOW_MAP}`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = surfProps.a;');
    } else {
      fragment = fragment.replace('#include <map_fragment>', `#include <map_fragment>\n${SNOW_MAP}`);
    }
    shader.fragmentShader = fragment.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${NORMAL}`);
  };
  material.needsUpdate = true;
}

/** Give every palette and snow material under `root` its procedural surface relief. */
export function applySurfaces(root: Object3D): void {
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      if (material.name === 'M_Palette' && 'map' in material && material.map) patch(material, 'palette');
      else if (material.name === 'M_Snow') patch(material, 'snow');
    }
  });
}

/** Relief level from the quality preset: 0 off (Low), 1 bump and simple parallax (Medium), 2 steep parallax (High). */
export function setSurfaceLevel(next: number): void {
  if (next === level) return;
  level = next;
  for (const material of patched) {
    material.defines = { ...(material.defines ?? {}), ...defines() };
    material.needsUpdate = true;
  }
}
