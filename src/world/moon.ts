/**
 * The moon (look step 6): the one light that throws shadows. (The studio's key light is one too.)
 *
 * - Its shadow map covers what the camera sees and moves along with it, in whole steps of the map's own
 *   texels, so that no edge crawls while the city slides by.
 * - Shadows are soft. On High they are sharp where a thing touches the ground and blur with the distance
 *   from it, as under the big soft lamp over a model table. On Medium they are evenly soft.
 * - The filter replaces the one in three.js for every material. It follows the slope of the surface that
 *   the shadow falls on, so that folds in the snow and thin cables do not break up into dots.
 */
import { DirectionalLight, Matrix4, ShaderChunk, ShaderLib, Vector3, Vector4, type Box3, type IUniform, type Material, type PerspectiveCamera, type Texture } from 'three';
import type { QualityPreset } from '../config/quality';
import { shaded } from './shade';
import { followSwitches, setSwitches } from './switches';

/** How much a shadow blurs: metres to each side for every metre between a thing and its shadow. */
const SPREAD = 0.028;
/** The blur of a shadow right at the foot of a thing, and the most it can be, in metres. */
const SHARPEST = 0.022;
const SOFTEST = 0.4;
/** The shadow box grows and shrinks in steps of this much, so that a slow zoom does not make edges swim. */
const STEP = 1.1;

const uniforms = {
  /** The shadow map as a picture, read with moonMeets(). */
  moonDepth: { value: null } as IUniform<Texture | null>,
  /** From a place in the city to its place on that map (x, y) and how deep it is (z), all from 0 to 1. */
  moonMatrix: { value: new Matrix4() },
  /** Metres from the front to the back of the shadow box, then blur per metre, least and most (shares of its width). */
  moonSoft: { value: new Vector4(1, 0, 0, 0) },
};

/** Every material that shadows fall on needs these (in onBeforeCompile). */
export const MOON_UNIFORMS: Readonly<Record<string, IUniform>> = uniforms;

/** moonMeets(): how deep in the shadow box (0 to 1) the moonlight meets something. Above 1: it meets nothing. */
export const MOON_DEPTH = /* glsl */ `
float moonMeets( sampler2D map, ivec2 texel ) {
  vec2 seen = texelFetch( map, texel, 0 ).rg;
  float left = seen.r + seen.g / 255.0;
  return left > 1.0 ? 2.0 : 1.0 - left;
}
`;

const FILTER = /* glsl */ `
#ifndef MOON_TAPS
  #define MOON_TAPS 0 // 0: the same blur everywhere
#endif
#if MOON_TAPS > 0
  uniform sampler2D moonDepth;
  uniform vec4 moonSoft;
  ${MOON_DEPTH}
#endif

float getShadow( sampler2DShadow shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
  vec3 at = shadowCoord.xyz / shadowCoord.w;
  // How the surface itself falls away from the moon, so that the blur never reaches into it.
  vec3 ax = dFdx( at ), ay = dFdy( at );
  float det = ax.x * ay.y - ax.y * ay.x;
  vec2 slope = vec2( ay.y * ax.z - ax.y * ay.z, ax.x * ay.z - ay.x * ax.z ) / ( abs( det ) > 1e-16 ? det : 1e-16 );
  slope *= min( 1.0, 3.0 / max( length( slope ), 1e-4 ) );
  at.z += shadowBias;

  float rim = smoothstep( 0.0, 0.05, min( min( at.x, 1.0 - at.x ), min( at.y, 1.0 - at.y ) ) );
  if ( rim <= 0.0 || at.z >= 1.0 || at.z <= 0.0 ) return 1.0;

  float lit = 0.0;
  #if MOON_TAPS > 0
    float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
    // How far above this place is what stands in the light?
    float found = 0.0, above = 0.0, spare = 0.03 / moonSoft.x + 1.5 * ( abs( slope.x ) + abs( slope.y ) ) / shadowMapSize.x;
    for ( int i = 0; i < 9; i ++ ) {
      vec2 off = vogelDiskSample( i, 9, phi ) * sqrt( float( i ) / 8.0 ) * moonSoft.w * 0.8; // the first one right here, or a thin post would slip through
      float gap = at.z + dot( off, slope ) - spare - moonMeets( moonDepth, ivec2( clamp( ( at.xy + off ) * shadowMapSize, vec2( 0.0 ), shadowMapSize - 1.0 ) ) );
      if ( gap > 0.0 ) { found += 1.0; above += gap; }
    }
    float blur = clamp( above / max( found, 1.0 ) * moonSoft.x * moonSoft.y, moonSoft.z, moonSoft.w );
    for ( int i = 0; i < MOON_TAPS; i ++ ) {
      vec2 off = vogelDiskSample( i, MOON_TAPS, phi ) * blur;
      lit += texture( shadowMap, vec3( at.xy + off, at.z + dot( off, slope ) ) );
    }
    lit /= float( MOON_TAPS );
  #else
    // A smooth tent over 5 by 5 texels in nine looks (after Ignacio Castano's shadow filter).
    vec2 texel = 1.0 / shadowMapSize;
    vec2 uv = at.xy * shadowMapSize + 0.5;
    vec2 base = floor( uv ), s = uv - base;
    base = ( base - 0.5 ) * texel;
    vec3 wx = vec3( 4.0 - 3.0 * s.x, 7.0, 1.0 + 3.0 * s.x ), wy = vec3( 4.0 - 3.0 * s.y, 7.0, 1.0 + 3.0 * s.y );
    vec3 px = vec3( ( 3.0 - 2.0 * s.x ) / wx.x - 2.0, ( 3.0 + s.x ) / 7.0, s.x / wx.z + 2.0 ) * texel.x;
    vec3 py = vec3( ( 3.0 - 2.0 * s.y ) / wy.x - 2.0, ( 3.0 + s.y ) / 7.0, s.y / wy.z + 2.0 ) * texel.y;
    for ( int j = 0; j < 3; j ++ ) {
      for ( int i = 0; i < 3; i ++ ) {
        vec2 spot = base + vec2( px[ i ], py[ j ] );
        lit += wx[ i ] * wy[ j ] * texture( shadowMap, vec3( spot, at.z + dot( spot - at.xy, slope ) ) );
      }
    }
    lit /= 144.0;
  #endif
  return mix( 1.0, lit, shadowIntensity * rim );
}

`;

{
  const chunk = ShaderChunk.shadowmap_pars_fragment;
  const start = chunk.indexOf('float getShadow( sampler2DShadow');
  const end = chunk.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )', start);
  if (start < 0 || end < 0) throw new Error('three.js changed its shadow filter: see src/world/moon.ts');
  ShaderChunk.shadowmap_pars_fragment = chunk.slice(0, start) + FILTER + chunk.slice(end);

  // three.js writes the depth into the map's picture in 256 steps, a hand's breadth each: the blur would
  // jump from one to the next. The second colour channel takes what is left over.
  const line = 'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );';
  const { depth } = ShaderLib;
  if (!depth.fragmentShader.includes(line)) throw new Error('three.js changed its depth material: see src/world/moon.ts');
  depth.fragmentShader = depth.fragmentShader.replace(line, 'float left = 255.0 * ( 1.0 - fragCoordZ ); gl_FragColor = vec4( floor( left ) / 255.0, fract( left ), 0.0, opacity );');
}

export class Moon {
  readonly light: DirectionalLight;
  /** From the city to the moon. */
  private readonly toward: Vector3;
  private readonly right: Vector3;
  private readonly up: Vector3;
  private shadows = true;

  constructor(light: DirectionalLight, toward: Vector3, private readonly spread = 1) {
    this.light = light;
    this.toward = toward.clone().normalize();
    this.right = new Vector3().crossVectors(new Vector3(0, 1, 0), this.toward).normalize(); // as the shadow camera has them
    this.up = new Vector3().crossVectors(this.toward, this.right);
    light.castShadow = true;
    light.position.copy(this.toward); // without shadows it stays there: only the direction counts
    uniforms.moonMatrix.value = light.shadow.matrix; // three keeps it up to date
  }

  applyPreset(preset: QualityPreset): void {
    this.shadows = preset.shadows;
    this.light.castShadow = preset.shadows;
    const { shadow } = this.light;
    if (shadow.mapSize.x !== preset.shadowMapSize) {
      shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
      shadow.map?.dispose();
      shadow.map = null;
    }
    setSwitches({ MOON_TAPS: preset.softShadows ? 20 : 0 });
  }

  /**
   * Cover what the camera sees of the world. `world` is all there is of it, from its lowest ground to the
   * highest thing that throws a shadow. `top`: the highest thing in view, if that is lower: a tight box makes
   * finer shadows. Call it whenever the camera has moved, before drawing.
   */
  follow(camera: PerspectiveCamera, world: Box3, top = world.max.y): void {
    if (!this.shadows) return;
    camera.updateMatrixWorld();
    const points: Vector3[] = [];
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const ray = new Vector3(x, y, 0.5).unproject(camera).sub(camera.position).normalize();
      // Places above the camera are out of sight, and high ones are near to it.
      for (const height of [world.min.y, Math.min(top, camera.position.y - 0.5)]) {
        const far = (height - camera.position.y) / ray.y;
        const point = camera.position.clone().addScaledVector(ray, far > 0 ? far : camera.far);
        points.push(world.clampPoint(point.setY(height), point));
      }
    }
    this.fit(points, world);
  }

  /** Cover everything there is. */
  cover(world: Box3): void {
    const { min, max } = world;
    this.fit([...Array(8).keys()].map((i) => new Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z)), world);
  }

  /** Fit the shadow box round places where shadows fall. */
  private fit(points: readonly Vector3[], { min: { y: ground }, max: { y: top } }: Box3): void {
    const { light, right, up, toward } = this;
    const low = new Vector3(Infinity, Infinity, Infinity);
    const high = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const point of points) {
      const at = new Vector3(point.dot(right), point.dot(up), point.dot(toward));
      high.max(at.setZ(at.z + (top - point.y) / toward.y)); // from the highest thing that can stand in the light on its way here
      low.min(at.setZ(at.z - (top - ground) / toward.y)); // to where the shadow ends on the ground
    }
    const { shadow } = light;
    const wide = STEP ** Math.ceil(Math.log(Math.max(high.x - low.x, high.y - low.y) * 1.06) / Math.log(STEP));
    const texel = wide / shadow.mapSize.x;
    const snap = (v: number): number => Math.round(v / texel) * texel;
    const front = high.z + 1;
    const deep = front - low.z + 2;
    light.target.position
      .set(0, 0, 0)
      .addScaledVector(right, snap((low.x + high.x) / 2))
      .addScaledVector(up, snap((low.y + high.y) / 2))
      .addScaledVector(toward, low.z);
    light.position.copy(light.target.position).addScaledVector(toward, front - low.z);
    Object.assign(shadow.camera, { left: -wide / 2, right: wide / 2, top: wide / 2, bottom: -wide / 2, near: 0, far: deep });
    shadow.camera.updateProjectionMatrix();
    shadow.normalBias = 0.6 * texel;
    shadow.bias = (-0.6 * texel) / deep;
    uniforms.moonDepth.value = shadow.map?.texture ?? null;
    uniforms.moonSoft.value.set(
      deep,
      (this.spread * SPREAD) / wide,
      Math.max(SHARPEST, 1.2 * texel) / wide,
      Math.max(SOFTEST * this.spread, 2 * texel) / wide,
    );
  }
}

/** Let shadows fall on a material that has no shader code of its own. */
export function moonlit<M extends Material>(material: M): M {
  followSwitches(material);
  material.onBeforeCompile = (shader) => {
    shaded(shader);
    Object.assign(shader.uniforms, uniforms);
  };
  return material;
}
