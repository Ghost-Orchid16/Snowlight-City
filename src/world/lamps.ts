/**
 * The light of the city itself (look steps 8 to 12): street lamps, lit windows, strings of bulbs.
 *
 * - There is no real lamp in the scene (docs/SPEC.md 12). Every model brings a list of its light sources
 *   (`lights` in its extras, blender/kit/lights.py). The light of all of them is drawn once, into a picture
 *   of the city's air with a depth: metre by metre, and in a few layers from the ground up to TOP. It knows
 *   how bright it is at a place, and from which way most of the light comes. So a pixel looks twice,
 *   however many lamps there are.
 * - A lamp shines all round. A window shines outwards, from all along its width.
 * - Walls, snow and people take the light in lamplit(); falling snow and mist read the same picture.
 * - `litAmount` (0 to 1) switches the city on, one light after the other. Every light has its own turn.
 */
import {
  BufferAttribute,
  Camera,
  Color,
  CustomBlending,
  Data3DTexture,
  DoubleSide,
  GLSL3,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  MathUtils,
  Matrix4,
  Mesh,
  OneFactor,
  RGBFormat,
  ShaderChunk,
  ShaderMaterial,
  UnsignedByteType,
  UnsignedInt101111Type,
  Vector3,
  Vector4,
  WebGL3DRenderTarget,
  WebGLRenderTarget,
  type IUniform,
  type Texture,
  type WebGLProgramParametersWithUniforms,
  type WebGLRenderer,
} from 'three';
import paletteJson from '../../blender/palette.json';
import { drawFull } from '../core/fullScreen';
import type { Placed } from './stock';
import { ROAD_LIGHT_PARS, ROAD_LIGHT_UNIFORMS, roadLit } from './roadLight';

/** What a model brings along (metres, Blender's axes: z up, y away from the viewer). */
interface Source {
  readonly kind: string;
  readonly at: readonly [number, number, number];
  readonly power: number;
  readonly colour?: readonly [number, number, number];
  readonly half?: number;
  readonly tall?: number;
  readonly way?: readonly [number, number, number];
}

/** A light in the city. */
export interface Lamp {
  /** "lamp", "bulbs", "sign" (the slim lamp over a sign board), "board" (one lit from inside), or what lies behind a window: "shop", "home"... */
  readonly kind: string;
  readonly at: Vector3;
  /** How much light it gives, linear, and the same in the fuller colour that it has itself. */
  readonly colour: Color;
  readonly own: Color;
  /** Metres: beyond this it does nothing. */
  readonly reach: number;
  /** Windows, signs and boards: half their width, and windows near the ground also half their height (0: it does not matter). */
  readonly half: number;
  readonly tall: number;
  /** Which way it shines; (0, 0, 0): all round. */
  readonly way: Vector3;
  /** When it goes on, as `litAmount` rises from 0 to 1. */
  readonly turn: number;
}

/** Texels of the picture to a metre, its layers, and how high it reaches in metres. They lie closer together near the ground. */
const FINE = 1;
const LAYERS = 8;
const TOP = 12;
/** Metres above the ground, from a layer's number. */
const heightOf = (layer: number): number => TOP * ((layer + 0.5) / LAYERS) ** 2;

const dark = new Data3DTexture(new Uint8Array(4), 1, 1, 1);
dark.needsUpdate = true;

const uniforms = {
  /** The picture: how bright it is, and which way the lamps are. */
  lampGlow: { value: dark as Texture },
  lampWays: { value: dark as Texture },
  /** Where it lies: its corner (x, z), and one over its size. */
  lampField: { value: new Vector4(0, 0, 0, 0) },
  /** How much of the city's light is on (0 to 1), and the time in seconds, for what flickers. */
  cityLit: { value: 1 },
  cityTime: { value: 0 },
};

/** Whatever shines or is shone on needs these (in onBeforeCompile). */
export const LAMP_UNIFORMS: Readonly<Record<string, IUniform>> = uniforms;

/** From 0, a dark city, to 1. */
export function setLitAmount(amount: number): void {
  uniforms.cityLit.value = amount;
  drawGlow();
}

/** Seconds. It starts again after more than an hour, at a moment when everything that repeats does. */
export function setCityTime(elapsed: number): void {
  uniforms.cityTime.value = elapsed % 4096;
}

const LIGHT = paletteJson.surfaces.light as Record<string, string>;

/** How strongly each kind shines and how far that reaches, by its power. */
function strength(kind: string, power: number): [gain: number, reach: number] {
  if (kind === 'lamp') return [17 * power, MathUtils.clamp(9.8 * Math.sqrt(power), 3.6, 9.5)];
  if (kind === 'bulbs') return [1.8 * power, MathUtils.clamp(4 * Math.sqrt(power), 1.8, 5)];
  if (kind === 'upstairs') return [3 * power, 11];
  if (kind === 'sign') return [3.4, 2.6];
  return [2.4 * Math.min(power, 7), MathUtils.clamp(3.4 + 1.5 * Math.sqrt(power), 3.4, 7.5)];
}

/** A number from 0 to 1 that belongs to a place: the same one every time. */
const lot = ({ x, y, z }: Vector3): number => {
  const v = Math.sin(x * 12.9898 + y * 37.719 + z * 78.233) * 43758.5453;
  return v - Math.floor(v);
};

/** All the lights of the models that stand somewhere. */
export function gatherLamps(placed: readonly Placed[]): Lamp[] {
  const lamps: Lamp[] = [];
  const matrix = new Matrix4();
  for (const { model, matrix: place } of placed) {
    model.updateMatrixWorld(true);
    model.traverse((object) => {
      const sources = object.userData.lights as readonly Source[] | undefined;
      if (!sources) return;
      matrix.multiplyMatrices(place, object.matrixWorld);
      for (const { kind, at, power, colour, half = 0, tall = 0, way } of sources) {
        const [gain, reach] = strength(kind, power);
        const spot = new Vector3(at[0], at[2], -at[1]).applyMatrix4(matrix);
        const tone = colour ? new Color().fromArray([...colour]) : new Color(LIGHT[kind] ?? LIGHT.home);
        if (kind === 'lamp') tone.multiply(AMBER);
        const aim = way ? new Vector3(way[0], way[2], -way[1]).transformDirection(matrix) : new Vector3();
        if (kind === 'sign') spot.add(new Vector3(aim.x, 0, aim.z).setLength(-0.25)); // out over the letters, or it would only graze them
        lamps.push({
          kind,
          at: spot,
          colour: tone.clone().lerp(WHITE, kind === 'bulbs' ? 0 : PALER).multiplyScalar(gain), // snow in dim lamplight would turn brown
          own: tone.multiplyScalar(gain),
          reach,
          half,
          tall,
          way: aim,
          turn: 0.9 * lot(spot),
        });
      }
    });
  }
  return lamps;
}

const WHITE = new Color(1, 1, 1);
/** How much paler a lamp or window shines on things than it looks itself. */
const PALER = 0.12;
/** Lamplight is a little redder than the globe it comes from: dim yellow light would look green. */
const AMBER = new Color(1, 0.9, 0.86);

/** All lamps in one layer of the picture: how much light of each gets there, and the way to it. */
const LAMP_VERTEX = /* glsl */ `
attribute vec4 lampAt; // its place and reach
attribute vec4 lampLight; // its colour, and half its width
attribute vec4 lampWay; // which way it shines, and its turn to go on
uniform vec4 lampField;
uniform float cityLit;
uniform float layerHeight;
flat varying vec4 vAt;
flat varying vec4 vLight;
flat varying vec3 vWay;
varying vec2 vPlace;
void main() {
  float on = clamp( ( cityLit - lampWay.w ) * 10.0, 0.0, 1.0 ), up = lampAt.y - layerHeight;
  float wide = lampAt.w * lampAt.w - up * up;
  vAt = lampAt;
  vLight = vec4( lampLight.rgb * on, lampLight.w );
  vWay = lampWay.xyz;
  vPlace = lampAt.xz + position.xy * ( sqrt( max( wide, 0.0 ) ) + lampLight.w + ${(1 / FINE).toFixed(1)} );
  gl_Position = on > 0.0 && wide > 0.0 ? vec4( ( vPlace - lampField.xy ) * lampField.zw * 2.0 - 1.0, 0.0, 1.0 ) : vec4( 2.0, 2.0, 2.0, 1.0 );
}`;

const LAMP_FRAGMENT = /* glsl */ `
layout( location = 0 ) out vec4 glow;
layout( location = 1 ) out vec4 ways;
uniform float layerHeight;
flat varying vec4 vAt;
flat varying vec4 vLight;
flat varying vec3 vWay;
varying vec2 vPlace;

// How much light gets from the lamp to a place, and the way from there to it. A window is as wide as it is:
// what counts is the part of it that is nearest.
vec4 seen( vec3 place ) {
  vec3 to = vAt.xyz - place, along = vec3( vWay.z, 0.0, - vWay.x ) / max( length( vWay.xz ), 1e-3 );
  to -= along * clamp( dot( to, along ), - vLight.w, vLight.w );
  float far2 = dot( to, to ), share = far2 / ( vAt.w * vAt.w );
  if ( share >= 1.0 ) return vec4( 0.0 );
  to *= inversesqrt( far2 + 1e-4 );
  float fall = ( 1.0 - share ) * ( 1.0 - share ) / ( far2 + 3.0 );
  if ( dot( vWay, vWay ) > 0.5 ) {
    float ahead = - dot( to, vWay );
    fall *= vWay.y < - 0.5 ? smoothstep( 0.1, 0.6, ahead ) : max( ahead, 0.0 ) * 1.5;
  }
  return vec4( to * fall, fall );
}

void main() {
  vec4 sum = vec4( 0.0 );
  for ( int i = 0; i < 4; i ++ ) {
    vec2 at = vPlace + ( vec2( i & 1, i >> 1 ) - 0.5 ) * ${(0.5 / FINE).toFixed(2)};
    sum += 0.25 * seen( vec3( at.x, layerHeight, at.y ) );
  }
  glow = vec4( vLight.rgb * sum.w, 1.0 );
  ways = sum * dot( vLight.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
}`;

/** From the sums to what is kept of them: the way to the lamps is a mean, and shorter the more they are spread around. */
const KEPT = /* glsl */ `
layout( location = 0 ) out vec4 glow;
layout( location = 1 ) out vec4 ways;
uniform sampler2D glows;
uniform sampler2D sums;
void main() {
  vec4 sum = texelFetch( sums, ivec2( gl_FragCoord.xy ), 0 );
  glow = texelFetch( glows, ivec2( gl_FragCoord.xy ), 0 );
  ways = vec4( 0.5 + 0.5 * sum.xyz / max( sum.w, 1e-4 ), 1.0 );
}`;

/** Draws the picture anew, when there is one and the light changes. */
let drawGlow = (): void => {};

/** Take these lamps for the city. setLitAmount() switches them on. */
export function layLamps(renderer: WebGLRenderer, lamps: readonly Lamp[]): void {
  if (!lamps.length) return;
  const rim = new Vector4(Infinity, Infinity, -Infinity, -Infinity);
  const [places, lights, ways] = [0, 1, 2].map(() => new InstancedBufferAttribute(new Float32Array(4 * lamps.length), 4)) as [InstancedBufferAttribute, InstancedBufferAttribute, InstancedBufferAttribute];
  lamps.forEach(({ at, colour, reach, half, way, turn }, n) => {
    places.setXYZW(n, at.x, at.y, at.z, reach);
    lights.setXYZW(n, colour.r, colour.g, colour.b, half);
    ways.setXYZW(n, way.x, way.y, way.z, turn);
    const far = reach + half + 2 / FINE; // its rim stays dark: that is what all the land beyond it gets
    rim.set(Math.min(rim.x, at.x - far), Math.min(rim.y, at.z - far), Math.max(rim.z, at.x + far), Math.max(rim.w, at.z + far));
  });
  const [wide, deep] = [Math.ceil((rim.z - rim.x) * FINE), Math.ceil((rim.w - rim.y) * FINE)];
  uniforms.lampField.value.set(rim.x, rim.y, FINE / wide, FINE / deep);

  const linear = { format: RGBFormat, type: UnsignedInt101111Type, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false } as const;
  const kept = new WebGL3DRenderTarget(wide, deep, LAYERS, linear);
  const second = new Data3DTexture(null, wide, deep, LAYERS);
  Object.assign(second, { type: UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter, isRenderTargetTexture: true });
  kept.textures.push(second);
  kept.texture.name = 'LampGlow';
  second.name = 'LampWays';

  const shape = new InstancedBufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  shape.setIndex([0, 1, 2, 0, 2, 3]);
  shape.setAttribute('lampAt', places);
  shape.setAttribute('lampLight', lights);
  shape.setAttribute('lampWay', ways);
  shape.instanceCount = lamps.length;
  const height = { value: 0 };
  const mesh = new Mesh(shape, new ShaderMaterial({
    name: 'LampGlow', glslVersion: GLSL3, vertexShader: LAMP_VERTEX, fragmentShader: LAMP_FRAGMENT, side: DoubleSide,
    uniforms: { lampField: uniforms.lampField, cityLit: uniforms.cityLit, layerHeight: height },
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, depthTest: false, depthWrite: false, transparent: true,
  }));
  mesh.frustumCulled = false;
  const keep = new ShaderMaterial({ name: 'LampKept', glslVersion: GLSL3, fragmentShader: KEPT, uniforms: { glows: { value: null }, sums: { value: null } } });
  const camera = new Camera();

  drawGlow = () => {
    const sums = new WebGLRenderTarget(wide, deep, { count: 2, type: HalfFloatType, depthBuffer: false });
    keep.uniforms.glows!.value = sums.textures[0];
    keep.uniforms.sums!.value = sums.textures[1];
    const before = renderer.getRenderTarget();
    const { autoClear } = renderer;
    const alpha = renderer.getClearAlpha();
    renderer.autoClear = true;
    renderer.setClearAlpha(0);
    for (let layer = 0; layer < LAYERS; layer += 1) {
      height.value = heightOf(layer);
      renderer.setRenderTarget(sums);
      renderer.render(mesh, camera);
      drawFull(renderer, keep, kept, layer);
    }
    renderer.setClearAlpha(alpha);
    renderer.autoClear = autoClear;
    renderer.setRenderTarget(before);
    sums.dispose();
    uniforms.lampGlow.value = kept.texture;
    uniforms.lampWays.value = second;
  };
}

/** How much of the light is on, and the time. Several pieces of code may ask for them: they are declared only once. */
export const CITY_PARS = /* glsl */ `
#ifndef CITY_LIGHT
  #define CITY_LIGHT
  uniform float cityLit;
  uniform float cityTime;
#endif
`;

/** Declarations: `lampsAt( place )`, the light of the lamps at a place, and `lampsFrom( place )`, the way to them (shorter the more they are spread around). */
export const LAMP_PARS = /* glsl */ `
${CITY_PARS}
#if LAMPS > 0
uniform highp sampler3D lampGlow;
uniform highp sampler3D lampWays;
uniform vec4 lampField;
vec3 lampPlace( vec3 place ) { return vec3( ( place.xz - lampField.xy ) * lampField.zw, sqrt( max( place.y, 0.0 ) * ${(1 / TOP).toFixed(5)} ) ); }
vec3 lampsAt( vec3 place ) { return textureLod( lampGlow, lampPlace( place ), 0.0 ).rgb * clamp( ${(0.5 * TOP).toFixed(1)} - 0.5 * place.y, 0.0, 1.0 ); }
vec3 lampsFrom( vec3 place ) { return 2.0 * textureLod( lampWays, lampPlace( place ), 0.0 ).xyz - 1.0; }
#endif
`;

/**
 * How a surface takes light, in place of what three.js has for it: matt, with a glint where it is smooth.
 * What nobody would see here is left out (light that bounces about inside a rough surface, coats, sheen).
 */
const PLAIN = /* glsl */ `
#undef RE_Direct
#undef RE_IndirectDiffuse
#undef RE_IndirectSpecular
#define RE_Direct( light, at, normal, view, coat, material, sum ) plainLight( light, normal, view, material, sum )
#define RE_IndirectDiffuse( light, at, normal, view, coat, material, sum ) sum.indirectDiffuse += ( light ) * BRDF_Lambert( material.diffuseColor )
// The mirror image of a light on a surface: the wider, the rougher that is (a: its roughness, squared).
float plainGlint( vec3 facing, vec3 light, vec3 view, float a ) {
  vec3 between = normalize( light + view );
  float a2 = a * a, nh = max( dot( facing, between ), 0.0 ), lh = max( dot( light, between ), 0.0 ), d = nh * nh * ( a2 - 1.0 ) + 1.0;
  return ( 0.04 + 0.96 * pow( 1.0 - lh, 5.0 ) ) * a2 / ( d * d * max( lh * lh, 0.1 ) * ( 4.0 * a + 2.0 ) );
}
void plainLight( IncidentLight light, vec3 facing, vec3 view, PhysicalMaterial material, inout ReflectedLight sum ) {
  vec3 falls = light.color * ( RECIPROCAL_PI * max( dot( facing, light.direction ), 0.0 ) );
  sum.directDiffuse += falls * material.diffuseColor;
  sum.directSpecular += falls * plainGlint( facing, light.direction, view, material.roughness * material.roughness );
}
`;

/** The loop over the lights, without a look into a table that only the formula of three.js needs. */
const LIGHT_LOOP = ShaderChunk.lights_fragment_begin.replace(/#ifdef STANDARD[^]*?#endif\s*#endif/, '');

/** On a surface: soft light, and glints where it is wet or icy. `snow`: how much of the pixel is snow, `glints`: its crystals. */
const ON_SURFACE = (world: string, snow: string, glints: string): string => /* glsl */ `
#if LAMPS > 0
{
  vec3 lampNormal = inverseTransformDirection( normal, viewMatrix );
  if ( ${world}.y < ${TOP.toFixed(1)} ) {
    vec3 lampLight = lampsAt( ${world} ), lampWay = lampsFrom( ${world} );
    float lampSure = length( lampWay ); // 1: all of it comes from one side
    vec3 lampBest = lampWay / max( lampSure, 0.02 );
    float turned = dot( lampNormal, lampBest );
    float soak = mix( 0.12, 0.3, ${snow} ); // light goes into snow and comes out beside it
    // The last bit comes back from the snow around.
    vec3 lampSum = lampLight * ( lampSure * max( turned + soak, 0.0 ) / ( 1.0 + soak ) + 0.3 * ( 1.0 - lampSure ) + 0.05 );
    if ( material.roughness < 0.8 && turned > 0.0 ) {
      // The farther the lamps are apart, the more their mirror image is spread out.
      float a = min( material.roughness * material.roughness + 0.05 + 0.4 * ( 1.0 - lampSure ), 1.0 );
      reflectedLight.directSpecular += lampLight * ( lampSure * turned * plainGlint( lampNormal, lampBest, normalize( cameraPosition - ${world} ), a ) );
    }
    ${glints}
    reflectedLight.directDiffuse += lampSum * material.diffuseColor;
  }
  ${roadLit(world, 'lampNormal')}
}
#endif
`;

/**
 * Put the city's light into a material's shader. `world`: its name for the place that a pixel shows,
 * `snow`: for how much of it is snow. Runs before the soft shade of shade.ts, which then dims it in corners.
 */
export function lamplit(shader: WebGLProgramParametersWithUniforms, world: string, snow: string, crystals = false): void {
  Object.assign(shader.uniforms, uniforms, ROAD_LIGHT_UNIFORMS);
  const glints = crystals
    ? `if ( ${snow} > 0.0 && lampLight.r > 0.05 ) lampSum *= 1.0 + 7.0 * ${snow} * snowGlints( normalize( ( viewMatrix * vec4( lampBest, 0.0 ) ).xyz + geometryViewDir ) );`
    : '';
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${LAMP_PARS}\n${ROAD_LIGHT_PARS}`)
    .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${PLAIN}`)
    .replace('#include <lights_fragment_begin>', LIGHT_LOOP)
    .replace('#include <aomap_fragment>', `${ON_SURFACE(world, snow, glints)}\n#include <aomap_fragment>`);
}
