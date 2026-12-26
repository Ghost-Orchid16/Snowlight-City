/**
 * The light of the city itself (look steps 8 to 12): street lamps, lit windows, strings of bulbs.
 *
 * - There is no real lamp in the scene (docs/SPEC.md 12). Every model brings a list of its light sources
 *   (`lights` in its extras, blender/kit/lights.py). They go on a chart here: a grid of cells four metres
 *   wide, and every cell knows the lamps that reach it, the strongest first. A pixel looks up its own cell
 *   and adds up those few, so a thousand lamps cost no more than a dozen. Every cell has two such lists:
 *   one for the ground and what stands on it, one for walls, signs and trees higher up.
 * - Where a cell knows more lamps than a pixel looks at, the weakest are left out. Their light does not
 *   end at the edge of such a cell: it fades out in the cells beside it.
 * - A lamp shines all round. A window shines outwards, from all along its width.
 * - Walls, snow and people take the light in lamplit(); falling snow and mist read the same chart.
 * - `litAmount` (0 to 1) switches the city on, one light after the other. Every light has its own turn.
 */
import {
  Color,
  DataTexture,
  FloatType,
  MathUtils,
  Matrix4,
  NearestFilter,
  RGBAFormat,
  RGBAIntegerFormat,
  UnsignedIntType,
  Vector3,
  Vector4,
  type IUniform,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import paletteJson from '../../blender/palette.json';
import type { Placed } from './stock';
import { ROAD_LIGHT_PARS, ROAD_LIGHT_UNIFORMS, roadLit } from './roadLight';
import { setSwitches } from './switches';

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

/** Texels of four lamps in every cell, on every quality level; Low reads one, High all three. */
const LAYERS = 3;
const CELL = 4; // metres
export const LAMP_CELL = CELL;
const ROW = 256; // lamps to a row of the list
const HIGH = 2.6; // metres: from here on up the other list counts
const FADE = 0.8; // metres above and below it in which a lamp fades that is on one of the lists only

const list = (data: Float32Array, width: number, height: number): DataTexture => {
  const texture = new DataTexture(data, width, height, RGBAFormat, FloatType);
  texture.name = 'Lamps';
  texture.needsUpdate = true;
  return texture;
};
const chart = (data: Uint32Array, width: number, height: number): DataTexture => {
  const texture = new DataTexture(data, width, height, RGBAIntegerFormat, UnsignedIntType);
  texture.internalFormat = 'RGBA32UI';
  texture.name = 'LampChart';
  texture.minFilter = NearestFilter;
  texture.magFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
};

const uniforms = {
  lampList: { value: list(new Float32Array(12), 3, 1) } as IUniform<DataTexture>,
  lampChart: { value: chart(new Uint32Array(8 * LAYERS), LAYERS, 2) } as IUniform<DataTexture>,
  /** Where the chart lies: its corner (x, z), then how many cells wide and deep it is. */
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
}

/** Seconds. It starts again after more than an hour, at a moment when everything that repeats does. */
export function setCityTime(elapsed: number): void {
  uniforms.cityTime.value = elapsed % 4096;
}

/** From the quality preset: how many lamps a pixel looks at (times four), and whether they glint in what is wet. */
export function setLampLevel(level: number): void {
  setSwitches({ LAMPS: level });
  if (level === looks) return;
  looks = level;
  drawChart();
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

/** The lamps on the chart, and how many a pixel looks at (times four). */
let laid: readonly Lamp[] = [];
let looks = 0;

/** Put the lamps on the chart. */
export function layLamps(lamps: readonly Lamp[]): void {
  laid = lamps;
  uniforms.lampList.value.dispose();
  const rows = Math.max(1, Math.ceil(lamps.length / ROW));
  const data = new Float32Array(3 * ROW * rows * 4);
  lamps.forEach(({ at, colour, reach, half, way, turn }, n) => {
    data.set([at.x, at.y, at.z, reach, colour.r, colour.g, colour.b, half, way.x, way.y, way.z, turn], 12 * n);
  });
  uniforms.lampList.value = list(data, 3 * ROW, rows);

  const edge = (pick: (lamp: Lamp) => number, most: boolean): number =>
    lamps.reduce((best, lamp) => (most ? Math.max(best, pick(lamp)) : Math.min(best, pick(lamp))), most ? -Infinity : Infinity);
  const x0 = lamps.length ? edge((l) => l.at.x - l.reach - l.half, false) : 0;
  const z0 = lamps.length ? edge((l) => l.at.z - l.reach - l.half, false) : 0;
  const wide = lamps.length ? Math.ceil((edge((l) => l.at.x + l.reach + l.half, true) - x0) / CELL) : 1;
  const deep = lamps.length ? Math.ceil((edge((l) => l.at.z + l.reach + l.half, true) - z0) / CELL) : 1;
  uniforms.lampField.value.set(x0, z0, wide, deep);
  drawChart();
}

/** How much light of a lamp gets to a place, as in lampSeen() below. */
function seen({ at, colour, reach, half, way }: Lamp, x: number, y: number, z: number): number {
  let [dx, dz] = [at.x - x, at.z - z];
  const flat = Math.hypot(way.x, way.z);
  if (flat > 0) {
    const [ax, az] = [way.z / flat, -way.x / flat];
    const along = MathUtils.clamp(dx * ax + dz * az, -half, half);
    dx -= along * ax;
    dz -= along * az;
  }
  const far2 = dx * dx + (at.y - y) ** 2 + dz * dz;
  const share = far2 / (reach * reach);
  if (share >= 1) return 0;
  const ahead = way.lengthSq() < 0.5 ? 1 : -(dx * way.x + (at.y - y) * way.y + dz * way.z) / Math.sqrt(far2 + 1e-4);
  return (colour.g * (1 - share) ** 2 * MathUtils.clamp(ahead, 0, 1)) / (far2 + 3);
}

/** How much a lamp matters in a cell, whose corner is at (x, z). */
function weight(lamp: Lamp, x: number, z: number, high: boolean): number {
  let light = 1e-6;
  for (const y of high ? [3.4, 6, 9] : [0.2, 1.6]) {
    for (let k = 0; k < 9; k += 1) light += seen(lamp, x + 0.5 * CELL * (k % 3), y, z + 0.5 * CELL * Math.floor(k / 3));
  }
  // Hardly anything but its own wall is beside a window high up, and that it does not light.
  return high && lamp.half > 0 && lamp.kind !== 'sign' ? 0.15 * light : light;
}

/** Which lamps every cell knows, and where each of them fades because a cell beside this one has no room for it. */
function drawChart(): void {
  if (!looks) return;
  const [x0, z0, wide, deep] = uniforms.lampField.value.toArray();
  const most = 4 * looks;
  const cells = 2 * wide * deep; // first the lists for the ground, then those for higher places
  /** Go to every cell that a lamp reaches. */
  const reached = (visit: (cell: number, n: number) => void): void =>
    laid.forEach(({ at, reach, half, way }, n) => {
      const span = reach + half;
      const last = [Math.min(wide - 1, Math.floor((at.x + span - x0) / CELL)), Math.min(deep - 1, Math.floor((at.z + span - z0) / CELL))] as const;
      for (let j = Math.max(0, Math.floor((at.z - span - z0) / CELL)); j <= last[1]; j += 1) {
        for (let i = Math.max(0, Math.floor((at.x - span - x0) / CELL)); i <= last[0]; i += 1) {
          const [x, z] = [x0 + i * CELL - at.x, z0 + j * CELL - at.z]; // the cell's corner, seen from the lamp
          if (Math.hypot(Math.max(x, -x - CELL, 0), Math.max(z, -z - CELL, 0)) - half >= reach) continue;
          const ahead = Math.max(x * way.x, (x + CELL) * way.x) + Math.max(z * way.z, (z + CELL) * way.z);
          if ((way.x || way.z) && way.y > -0.5 && ahead <= 0) continue; // behind the window
          if (at.y - HIGH < reach) visit(j * wide + i, n);
          if (HIGH - at.y < reach) visit((deep + j) * wide + i, n);
        }
      }
    });
  // The lamps of one cell after the other, the strongest first where a pixel may not look at them all.
  const first = new Uint32Array(cells + 1);
  reached((cell) => (first[cell + 1]! += 1));
  for (let cell = 0; cell < cells; cell += 1) first[cell + 1]! += first[cell]!;
  const known = new Uint32Array(first[cells]!);
  const free = first.slice();
  reached((cell, n) => (known[free[cell]!++] = n));
  for (let cell = 0; cell < cells; cell += 1) {
    const own = known.subarray(first[cell]!, first[cell + 1]!);
    if (own.length <= 4) continue;
    const row = Math.floor(cell / wide);
    const [x, z] = [x0 + (cell % wide) * CELL, z0 + (row % deep) * CELL];
    const sorted = Array.from(own, (n) => [n, weight(laid[n]!, x, z, row >= deep)] as const).sort((a, b) => b[1] - a[1]);
    sorted.forEach(([n], place) => (own[place] = n));
  }

  /** Does a cell know this lamp, but has no room for it? */
  const leftOut = (cell: number, n: number): boolean => {
    for (let k = first[cell]! + most; k < first[cell + 1]!; k += 1) if (known[k] === n) return true;
    return false;
  };
  const ids = new Uint32Array(cells * LAYERS * 4); // 0: none
  for (let cell = 0; cell < cells; cell += 1) {
    const [i, row] = [cell % wide, Math.floor(cell / wide)];
    const [high, j] = [Math.floor(row / deep), row % deep];
    // The cells round about that have too many lamps, and at which corners of this one that shows.
    const full: { cell: number; corners: number }[] = [];
    for (let k = 0; k < 18; k += 1) {
      const [a, b, h] = [(k % 3) - 1, (Math.floor(k / 3) % 3) - 1, Math.floor(k / 9)];
      const other = (h * deep + j + b) * wide + i + a;
      if (i + a < 0 || i + a >= wide || j + b < 0 || j + b >= deep || first[other + 1]! - first[other]! <= most) continue;
      let corners = 0;
      for (let corner = 0; corner < 4; corner += 1) {
        const beside = (corner & 1 ? a >= 0 : a <= 0) && (corner & 2 ? b >= 0 : b <= 0);
        if (beside) corners |= (h === high ? 0x11 : 0x10) << corner; // the last four bits are for the height where the other lists begin
      }
      full.push({ cell: other, corners });
    }
    for (let place = 0; place < Math.min(most, first[cell + 1]! - first[cell]!); place += 1) {
      const n = known[first[cell]! + place]!;
      // One bit for each corner of the cell: do all the cells around it look at this lamp (or are out of its reach)?
      let around = 0xff;
      for (const { cell: other, corners } of full) if (around & corners && leftOut(other, n)) around &= ~corners;
      ids[4 * LAYERS * cell + place] = ((around << 24) | (n + 1)) >>> 0;
    }
  }
  uniforms.lampChart.value.dispose();
  uniforms.lampChart.value = chart(ids, LAYERS * wide, 2 * deep);
}

/** How much of the light is on, and the time. Several pieces of code may ask for them: they are declared only once. */
export const CITY_PARS = /* glsl */ `
#ifndef CITY_LIGHT
  #define CITY_LIGHT
  uniform float cityLit;
  uniform float cityTime;
#endif
`;

/** Declarations for eachLamp(). */
export const LAMP_PARS = /* glsl */ `
${CITY_PARS}
#if LAMPS > 0
uniform highp sampler2D lampList;
uniform highp usampler2D lampChart;
uniform vec4 lampField;

// The cell that a place is in, how near it is to each corner of it, and how near to the height where the other lists begin.
ivec2 lampCell( vec3 place, out vec4 corners, out float edge ) {
  vec2 at = ( place.xz - lampField.xy ) / ${CELL.toFixed(1)}, in01 = fract( at );
  corners = vec4( 1.0 - in01.x, in01.x, 1.0 - in01.x, in01.x ) * vec4( 1.0 - in01.yy, in01.yy );
  edge = max( 1.0 - abs( place.y - ${HIGH.toFixed(1)} ) / ${FADE.toFixed(1)}, 0.0 );
  if ( min( at.x, at.y ) < 0.0 || at.x >= lampField.z || at.y >= lampField.w ) return ivec2( - 1 );
  return ivec2( at ) + ivec2( 0, place.y < ${HIGH.toFixed(1)} ? 0 : int( lampField.w ) );
}

// 1, or less towards a cell that has no room for this lamp.
float lampKnown( uint id, vec4 corners, float edge ) {
  uvec4 bits = uvec4( id );
  return dot( corners, mix( vec4( ( bits >> uvec4( 24, 25, 26, 27 ) ) & 1u ), vec4( ( bits >> uvec4( 28, 29, 30, 31 ) ) & 1u ), edge ) );
}

// The light of lamp id at a place, and the way from there to it in metres. A window is as wide as it is:
// what counts is the part of it that is nearest.
vec3 lampSeen( uint id, vec3 place, out vec3 to ) {
  int n = int( id & 0xFFFFFFu ) - 1;
  ivec2 row = ivec2( 3 * ( n & ${ROW - 1} ), n >> ${Math.log2(ROW)} );
  vec4 at = texelFetch( lampList, row, 0 ), light = texelFetch( lampList, row + ivec2( 1, 0 ), 0 ), way = texelFetch( lampList, row + ivec2( 2, 0 ), 0 );
  to = at.xyz - place;
  vec3 along = vec3( way.z, 0.0, - way.x ) / max( length( way.xz ), 1e-3 );
  to -= along * clamp( dot( to, along ), - light.w, light.w );
  float far2 = dot( to, to );
  float share = far2 / ( at.w * at.w );
  if ( share >= 1.0 ) return vec3( 0.0 );
  float fall = ( 1.0 - share ) * ( 1.0 - share ) / ( far2 + 3.0 );
  if ( dot( way.xyz, way.xyz ) > 0.5 ) {
    float ahead = - dot( to, way.xyz ) * inversesqrt( far2 + 1e-4 );
    fall *= way.y < - 0.5 ? smoothstep( 0.1, 0.6, ahead ) : max( ahead, 0.0 ) * 1.5;
  }
  return light.rgb * ( fall * clamp( ( cityLit - way.w ) * 10.0, 0.0, 1.0 ) );
}
#endif
`;

/**
 * GLSL that runs `body` once for every lamp that reaches `place`, with `lampLight` (its light there) and
 * `lampTo` (the way to it, in metres).
 */
export const eachLamp = (place: string, body: string, layers = 'LAMPS'): string => /* glsl */ `
{
  vec4 lampCorners;
  float lampEdge;
  ivec2 lampAt = lampCell( ${place}, lampCorners, lampEdge );
  if ( lampAt.x >= 0 ) {
    for ( int lampT = 0; lampT < ${layers}; lampT ++ ) {
      uvec4 lampIds = texelFetch( lampChart, ivec2( ${LAYERS} * lampAt.x + lampT, lampAt.y ), 0 );
      for ( int lampK = 0; lampK < 4; lampK ++ ) {
        if ( lampIds[ lampK ] == 0u ) break;
        vec3 lampTo;
        vec3 lampLight = lampSeen( lampIds[ lampK ], ${place}, lampTo );
        if ( lampLight.r > 0.0 ) {
          lampLight *= lampKnown( lampIds[ lampK ], lampCorners, lampEdge );
          ${body}
        }
      }
      if ( lampIds.w == 0u ) break;
    }
  }
}
`;

/** On a surface: soft light, and glints where it is wet or icy. `snow`: how much of the pixel is snow, `glints`: its crystals. */
const ON_SURFACE = (world: string, snow: string, glints: string): string => /* glsl */ `
#if LAMPS > 0
{
  vec3 lampNormal = inverseTransformDirection( normal, viewMatrix ), lampEye = normalize( cameraPosition - ${world} );
  vec3 lampSum = vec3( 0.0 ), lampShine = vec3( 0.0 ), lampBest = lampNormal;
  float lampMost = 0.0;
  float soak = mix( 0.12, 0.3, ${snow} ); // light goes into snow and comes out beside it
  ${eachLamp(
    world,
    /* glsl */ `
    float far = length( lampTo );
    vec3 way = lampTo / max( far, 1e-3 );
    float turned = dot( lampNormal, way );
    vec3 got = lampLight * ( max( turned + soak, 0.0 ) / ( 1.0 + soak ) + 0.05 ); // the last bit comes back from the snow around
    lampSum += got;
    if ( got.r > lampMost ) { lampMost = got.r; lampBest = way; }
    #if LAMPS > 1 || defined( SHINY )
      if ( material.roughness < 0.8 && turned > 0.0 ) {
        // The mirror image of the lamp, spread out by the roughness and by its own size.
        vec3 between = normalize( way + lampEye );
        float a = min( material.roughness * material.roughness + 0.12 / ( far + 0.5 ), 1.0 ), a2 = a * a;
        float nh = max( dot( lampNormal, between ), 0.0 ), lh = max( dot( way, between ), 0.0 );
        float d = nh * nh * ( a2 - 1.0 ) + 1.0;
        float mirrored = 0.04 + 0.96 * pow( 1.0 - lh, 5.0 );
        lampShine += lampLight * ( turned * mirrored * a2 / ( d * d * max( lh * lh, 0.1 ) * ( 4.0 * a + 2.0 ) ) );
      }
    #endif`,
  )}
  ${glints}
  reflectedLight.directDiffuse += lampSum * material.diffuseContribution;
  reflectedLight.directSpecular += lampShine;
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
    ? `if ( ${snow} > 0.0 && lampMost > 0.02 ) lampSum *= 1.0 + 7.0 * ${snow} * snowGlints( normalize( ( viewMatrix * vec4( lampBest, 0.0 ) ).xyz + geometryViewDir ) );`
    : '';
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${LAMP_PARS}\n${ROAD_LIGHT_PARS}`)
    .replace('#include <aomap_fragment>', `${ON_SURFACE(world, snow, glints)}\n#include <aomap_fragment>`);
}
