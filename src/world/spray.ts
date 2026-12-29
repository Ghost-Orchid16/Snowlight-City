/**
 * Powder that gusts blow off high places (look step 10): off the edges of roofs, awnings and tree tops, and
 * in the city off its towers.
 *
 * Nobody has to say where. Once, when the city is built, its snow is laid on a grid from above. Wherever
 * high snow ends and there is a drop behind it, downwind, powder can come loose. While a gust blows
 * (wind.ts), every such place sets some free: a veil of soft puffs and grains that glitter in it. The
 * graphics card works out all of it from the time. Between the gusts nothing is drawn.
 */
import { BufferAttribute, BufferGeometry, Color, CustomBlending, Matrix4, OneFactor, OneMinusSrcAlphaFactor, Points, ShaderMaterial, Triangle, Vector3, type IUniform, type Material, type Mesh, type Object3D, type Texture } from 'three';
import { AIR_UNIFORMS, LAYER } from '../core/layers';
import { DEPTH_PARS } from '../core/occlusion';
import type { Placed } from './stock';
import { LAMP_PARS, LAMP_UNIFORMS } from './lamps';
import { noiseSheet, SHEET_PARS } from './noiseSheet';
import { followSwitches } from './switches';
import { WIND_PARS, WIND_UNIFORMS, WIND_WAY } from './wind';

/** Snow lower than this stays where it is, and the drop behind an edge must be at least so deep (metres). */
const HIGH = 2.6;
const DROP = 0.7;
/** So far (in cells) it must reach back against the wind: the cap on a street lamp has no powder to give. */
const STRETCH = 4;
/** Metres between two places that powder comes from, and what each of them sets free. */
const APART = 0.85;
const PUFFS = 12;
const GRAINS = 16;

export const halton = (n: number, base: number): number => {
  let sum = 0;
  for (let f = 1 / base, i = n; i > 0; i = Math.floor(i / base), f /= base) sum += f * (i % base);
  return sum;
};

/** Places where high snow ends and the wind can take it along. `great`: how much coarser the grid is that finds them, and how much further apart they are. */
export function findEdges(placed: readonly Placed[], great = 1): Vector3[] {
  const cellSize = 0.35 * great; // metres
  const tops = new Map<string, Vector3>();
  const key = (i: number, j: number): string => `${i},${j}`;
  const matrix = new Matrix4();
  const corner = new Triangle();
  const normal = new Vector3();
  const samples = new Map<Object3D, Float32Array>();
  /** Points spread over the snow that lies on a mesh: enough for one in every cell. */
  const spread = (mesh: Mesh): Float32Array => {
    const position = mesh.geometry.getAttribute('position');
    const index = mesh.geometry.getIndex();
    const count = index ? index.count : position.count;
    const out: number[] = [];
    let n = 0;
    for (let i = 0; i < count; i += 3) {
      const at = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k));
      corner.a.fromBufferAttribute(position, at[0]!);
      corner.b.fromBufferAttribute(position, at[1]!);
      corner.c.fromBufferAttribute(position, at[2]!);
      if (corner.getNormal(normal).y < 0.4) continue;
      const many = Math.ceil((2.5 * corner.getArea()) / cellSize ** 2);
      for (let k = 0; k < many; k += 1) {
        n += 1;
        let u = halton(n, 2);
        let v = halton(n, 3);
        if (u + v > 1) [u, v] = [1 - u, 1 - v];
        for (const axis of ['x', 'y', 'z'] as const) out.push(corner.a[axis] + u * (corner.b[axis] - corner.a[axis]) + v * (corner.c[axis] - corner.a[axis]));
      }
    }
    return new Float32Array(out);
  };
  for (const { model, matrix: place } of placed) {
    model.updateMatrixWorld(true);
    model.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh || (mesh.material as Material).name !== 'M_Snow') return;
      matrix.multiplyMatrices(place, mesh.matrixWorld);
      const points = samples.get(mesh) ?? spread(mesh);
      samples.set(mesh, points);
      for (let i = 0; i < points.length; i += 3) {
        const at = new Vector3(points[i], points[i + 1], points[i + 2]).applyMatrix4(matrix);
        if (at.y < HIGH) continue;
        const cell = key(Math.floor(at.x / cellSize), Math.floor(at.z / cellSize));
        if ((tops.get(cell)?.y ?? -Infinity) < at.y) tops.set(cell, at);
      }
    });
  }
  const edges: Vector3[] = [];
  for (const [cell, at] of tops) {
    const [i, j] = cell.split(',').map(Number) as [number, number];
    const behind = [1.6, 2.6, 3.6].map((far) => tops.get(key(Math.round(i + far * WIND_WAY.x), Math.round(j + far * WIND_WAY.z)))?.y ?? -Infinity);
    if (Math.max(...behind) > at.y - DROP) continue;
    const before = tops.get(key(Math.round(i - STRETCH * WIND_WAY.x), Math.round(j - STRETCH * WIND_WAY.z)));
    if (!before || Math.abs(before.y - at.y) > 1) continue;
    if (edges.every((edge) => edge.distanceToSquared(at) > (APART * great) ** 2)) edges.push(at);
  }
  return edges;
}

/** For the powder, the smoke of chimneys (smoke.ts) and the snow from a blade (ploughSpray.ts). */
export const PUFF_UNIFORMS = {
  ...AIR_UNIFORMS,
  ...LAMP_UNIFORMS,
  ...WIND_UNIFORMS,
  surfSheet: { value: null } as IUniform<Texture | null>,
  sprayPixels: { value: 1000 },
  spraySky: { value: new Color(0.3, 0.38, 0.52) },
} satisfies Record<string, IUniform>;

const VERTEX = /* glsl */ `
attribute vec4 lot;
attribute float grain; // 1: a grain that glitters, 0: a soft puff
uniform float sprayPixels; // pixels to a metre, one metre from the camera
uniform vec3 spraySky;
varying vec4 vSpray;
varying vec3 vPlace; // metres from the camera, how thick it is, a grain or a puff
varying vec4 vDrawn; // which way it is drawn out on the picture, and where on the noise sheet it is
${WIND_PARS}
${LAMP_PARS}

void main() {
  gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
  gl_PointSize = 1.0;
  float life = 4096.0 / floor( 4096.0 / mix( 1.5, 3.4, lot.x ) + 0.5 );
  float part = fract( cityTime / life + lot.y ), age = part * life;
  // A gust takes its time to cross the city: roof after roof smokes. High up some wind is always left.
  float blow = max( windGust( cityTime - age - dot( position, WIND_WAY ) / 14.0 ), GREAT > 1.0 ? 0.55 * windPower : 0.0 );
  float free = smoothstep( 0.2 + 0.4 * lot.z, 0.95, blow );
  if ( free <= 0.0 ) return;

  float other = fract( 9.7 * lot.z + 3.1 * lot.x ), third = fract( 5.3 * lot.w + 7.9 * lot.y );
  // It jumps up, is carried off, slower and slower, and then sinks behind the edge, curling.
  float carried = GREAT * mix( 2.0, 4.4, lot.w ) * blow * ( 1.0 - exp( - 0.8 * age ) ) / 0.8;
  float up = GREAT * ( mix( 0.1, 0.62, other ) * ( 1.0 - exp( - 3.5 * age ) ) - mix( 0.1, 0.24, third ) * age * age );
  float aside = GREAT * ( third - 0.5 ) * ( 1.1 + 0.4 * age ) + 0.14 * sin( 2.6 * age + 6.2832 * other );
  vec3 place = position + WIND_WAY * carried + vec3( - WIND_WAY.z, 0.0, WIND_WAY.x ) * aside + vec3( 0.0, up + 0.1 * sin( 3.4 * age + 6.2832 * lot.w ), 0.0 );

  vec3 light = spraySky;
  #if LAMPS > 0
    light += 0.4 * lampsAt( place );
  #endif
  vec4 seen = viewMatrix * vec4( place, 1.0 );
  vec2 streak = ( viewMatrix * vec4( WIND_WAY, 0.0 ) ).xy;
  vDrawn = vec4( streak / max( length( streak ), 0.05 ), lot.zw * 7.0 - 0.03 * age );
  float size = ( grain > 0.5 ? mix( 0.035, 0.07, other ) : GREAT * ( 0.7 + mix( 0.8, 1.6, other ) * age ) ) * sprayPixels / - seen.z;
  float drawn = clamp( size, 2.0, 240.0 );
  float solid = free * smoothstep( 0.0, 0.1, part ) * ( 1.0 - part ) * ( grain > 0.5 ? 0.95 : ( GREAT > 1.0 ? 0.6 : 0.3 ) * ( 1.0 - 0.5 * part ) );
  vSpray = vec4( light * ( grain > 0.5 ? 0.8 + 0.5 * sin( 7.0 * age + 6.2832 * lot.w ) : 0.8 ), solid * min( 1.0, size * size / ( drawn * drawn ) ) );
  vPlace = vec3( - seen.z, max( 0.06, 0.5 * drawn / sprayPixels * - seen.z ), grain );
  gl_Position = projectionMatrix * seen;
  gl_PointSize = drawn;
}`;

export const PUFF_FRAGMENT = /* glsl */ `
${DEPTH_PARS}
${SHEET_PARS}
varying vec4 vSpray;
varying vec3 vPlace;
varying vec4 vDrawn;
void main() {
  vec2 at = 2.0 * gl_PointCoord - 1.0;
  float shape;
  if ( vPlace.z > 0.5 ) shape = min( 1.6 * max( 1.0 - dot( at, at ), 0.0 ), 1.0 );
  else { // a torn wisp, drawn out along the wind
    at.y = - at.y;
    at = vec2( dot( at, vDrawn.xy ), dot( at, vec2( - vDrawn.y, vDrawn.x ) ) );
    float tail = 0.5 + 0.5 * at.x; // it thins out downwind
    float body = max( 1.0 - at.x * at.x - mix( 9.0, 3.6, tail ) * at.y * at.y, 0.0 );
    float torn = textureLod( surfSheet, vDrawn.zw + vec2( 0.07, 0.13 ) * at, 2.0 ).r + 0.45 * textureLod( surfSheet, vDrawn.wz + vec2( 0.16, 0.3 ) * at, 1.5 ).r - 0.725;
    shape = body * ( 1.25 - 0.8 * tail ) * smoothstep( - 0.24, 0.36, torn );
  }
  float behind = depthMetres( texelFetch( depthMap, ivec2( gl_FragCoord.xy ), 0 ).r ) - vPlace.x;
  float solid = vSpray.a * shape * clamp( behind / vPlace.y + 0.3, 0.0, 1.0 );
  if ( solid <= 0.0 ) discard;
  gl_FragColor = vec4( vSpray.rgb * solid, solid );
}`;

/** Points that hang in the air, drawn over the finished city. */
export function makePuffs(name: string, geometry: BufferGeometry, uniforms: Record<string, IUniform>, vertexShader: string, fragmentShader: string): Points {
  PUFF_UNIFORMS.surfSheet.value = noiseSheet();
  const material = new ShaderMaterial({
    name,
    uniforms,
    vertexShader,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });
  followSwitches(material);
  const points = new Points(geometry, material);
  points.name = name;
  points.frustumCulled = false;
  points.layers.set(LAYER.air);
  points.renderOrder = 10;
  return points;
}

/** `tall`: the picture's height in pixels, `fov`: the lens, in degrees. */
export function setPuffView(tall: number, fov: number): void {
  PUFF_UNIFORMS.sprayPixels.value = tall / (2 * Math.tan((fov * Math.PI) / 360));
}

/** `great`: how much larger its clouds are than off a house. */
export function makeSpray(edges: readonly Vector3[], great = 1): Points {
  const each = PUFFS + GRAINS;
  const count = edges.length * each;
  const position = new Float32Array(3 * count);
  const lot = new Float32Array(4 * count);
  const grain = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const { x, y, z } = edges[Math.floor(i / each)]!;
    position.set([x, y, z], 3 * i);
    lot.set([halton(i + 1, 2), halton(i + 1, 3), halton(i + 1, 5), halton(i + 1, 7)], 4 * i);
    grain[i] = i % each < PUFFS ? 0 : 1;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('lot', new BufferAttribute(lot, 4));
  geometry.setAttribute('grain', new BufferAttribute(grain, 1));
  return makePuffs('Spray', geometry, PUFF_UNIFORMS, `#define GREAT ${great.toFixed(1)}\n${VERTEX}`, PUFF_FRAGMENT);
}
