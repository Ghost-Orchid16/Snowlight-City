/**
 * Smoke from the chimneys (docs/SPEC.md 6): where somebody has a fire going, a chain of soft puffs rises,
 * widens and leans with the wind (wind.ts). Models list their chimneys in the `smoke` extra (kit/roofs.py).
 */
import { BufferAttribute, BufferGeometry, Matrix4, Vector3, type Points } from 'three';
import { DEPTH_PARS } from '../core/occlusion';
import type { Placed } from './stock';
import { LAMP_PARS } from './lamps';
import { chance } from './layout';
import { SHEET_PARS } from './noiseSheet';
import { makePuffs, PUFF_UNIFORMS } from './spray';
import { WIND_PARS } from './wind';

/** The share of the chimneys that smoke, how many puffs hang over each, and for how many seconds. */
const LIT = 0.55;
const PUFFS = 24;
const LIFE = 8; // the city's clock starts again after a multiple of it

const VERTEX = /* glsl */ `
attribute vec2 lot; // its turn in the chain, and a number that belongs to its chimney
uniform float sprayPixels;
uniform vec3 spraySky;
varying vec4 vPuff;
varying vec2 vPlace; // metres from the camera, and how thick it is
varying vec2 vTorn; // where on the noise sheet it is
${WIND_PARS}
${LAMP_PARS}
void main() {
  float turns = cityTime / ${LIFE.toFixed(1)} + lot.x, part = fract( turns ), age = part * ${LIFE.toFixed(1)};
  float carried = ( 0.04 + 0.07 * windGust( cityTime - age ) ) * age * age;
  float aside = 0.07 * age * sin( 0.8 * age + 6.2832 * lot.y + windWhole( 0.4 ) * cityTime );
  vec3 place = position + WIND_WAY * carried + vec3( - WIND_WAY.z, 0.0, WIND_WAY.x ) * aside;
  place.y += 2.6 * ( 1.0 - exp( - 0.36 * age ) ) + 0.4 * age;
  vec3 light = 1.35 * spraySky;
  #if LAMPS > 0
    light += 0.35 * lampsAt( place );
  #endif
  vec4 seen = viewMatrix * vec4( place, 1.0 );
  float size = ( 0.6 + 0.36 * age ) * sprayPixels / - seen.z, drawn = clamp( size, 2.0, 300.0 );
  vPuff = vec4( light, 0.7 * smoothstep( 0.0, 0.05, part ) * pow( 1.0 - part, 1.4 ) * min( 1.0, size * size / ( drawn * drawn ) ) );
  vPlace = vec2( - seen.z, 0.5 * drawn / sprayPixels * - seen.z );
  vTorn = vec2( fract( 0.618 * floor( turns ) + 7.3 * lot.x ), lot.y ) + 0.012 * age;
  gl_Position = projectionMatrix * seen;
  gl_PointSize = drawn;
}`;

const FRAGMENT = /* glsl */ `
${DEPTH_PARS}
${SHEET_PARS}
varying vec4 vPuff;
varying vec2 vPlace;
varying vec2 vTorn;
void main() {
  vec2 at = vec2( 2.0, - 2.0 ) * ( gl_PointCoord - 0.5 );
  float torn = textureLod( surfSheet, vTorn + 0.1 * at, 2.0 ).r + 0.5 * textureLod( surfSheet, vTorn.yx + 0.24 * at, 1.5 ).r - 0.75;
  float behind = depthMetres( texelFetch( depthMap, ivec2( gl_FragCoord.xy ), 0 ).r ) - vPlace.x;
  float solid = vPuff.a * max( 1.0 - dot( at, at ), 0.0 ) * smoothstep( - 0.3, 0.3, torn ) * clamp( behind / vPlace.y + 0.4, 0.0, 1.0 );
  if ( solid <= 0.0 ) discard;
  gl_FragColor = vec4( vPuff.rgb * ( 0.8 + 0.35 * at.y ) * solid, solid ); // the moon shines on it from above
}`;

/** Where smoke rises over all these models, and out of which of them. */
function fires(placed: readonly Placed[]): { readonly at: Vector3; readonly from: number }[] {
  const out: { at: Vector3; from: number }[] = [];
  placed.forEach(({ model, matrix }, from) => {
    model.updateMatrixWorld(true);
    model.traverse((object) => {
      const own = object.userData.smoke as readonly (readonly [number, number, number])[] | undefined;
      const place = new Matrix4().multiplyMatrices(matrix, object.matrixWorld);
      for (const [x, y, z] of own ?? []) {
        const at = new Vector3(x, z, -y).applyMatrix4(place);
        if (object.name === 'shop_bakery' || chance(at.x, at.z, 21) < LIT) out.push({ at, from }); // the baker is always up
      }
    });
  });
  return out;
}

/** `lower`: a house sinks so many metres (chunks.ts), and its smoke goes with it. */
export function makeSmoke(placed: readonly Placed[]): { points: Points; lower: (house: number, by: number) => void } {
  const lit = fires(placed);
  const position = new Float32Array(3 * PUFFS * lit.length);
  const lot = new Float32Array(2 * PUFFS * lit.length);
  lit.forEach(({ at: { x, y, z } }, n) => {
    for (let i = 0; i < PUFFS; i += 1) {
      position.set([x, y, z], 3 * (n * PUFFS + i));
      lot.set([(i + chance(x, z)) / PUFFS, chance(x, z, 22)], 2 * (n * PUFFS + i));
    }
  });
  const geometry = new BufferGeometry();
  const places = new BufferAttribute(position, 3);
  geometry.setAttribute('position', places);
  geometry.setAttribute('lot', new BufferAttribute(lot, 2));
  const lower = (house: number, by: number): void => lit.forEach(({ at, from }, n) => {
    if (from !== house) return;
    for (let i = 0; i < PUFFS; i += 1) places.setY(n * PUFFS + i, at.y - 1.4 * by); // out of sight under the snow
    places.addUpdateRange(3 * PUFFS * n, 3 * PUFFS);
    places.needsUpdate = true;
  });
  return { points: makePuffs('Smoke', geometry, PUFF_UNIFORMS, VERTEX, FRAGMENT), lower };
}
