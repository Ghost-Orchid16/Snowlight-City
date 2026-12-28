/**
 * One wind for the whole city (look step 10): it leans on the falling snow, moves the mist along and blows
 * powder off the roofs. Mostly it only breathes. Once every sixteen seconds a gust gets up, holds for a
 * moment and dies away again.
 *
 * All of it follows from the time alone, so shaders can work out for themselves how hard it blew when a
 * particle was set free. It repeats together with the city's clock (setCityTime of lamps.ts).
 */
import { Vector3, type IUniform } from 'three';

/** Where it blows to: from the front left to the back right. (Snow lies on the other side of trunks, SURF_WIND.) */
export const WIND_WAY = new Vector3(0.8, 0, -0.6);

/** Seconds: from one gust to the next, and how long each takes to rise, to hold and to fall. */
const EVERY = 16;
const RISE = 1.6;
const HOLD = 1.2;
const FALL = 4;
const COUNT = 256; // gusts until the city's clock starts again
/** Metres a second: what always moves, and what a full gust adds. */
const BREEZE = 0.3;
const GUST = 2.3;

const uniforms = { windPower: { value: 1 } };

export const WIND_UNIFORMS: Readonly<Record<string, IUniform>> = uniforms;

/** No gusts, only the breeze: for people who prefer less motion. */
export function setCalm(calm: boolean): void {
  uniforms.windPower.value = calm ? 0 : 1;
}

const part = (n: number): number => n - Math.floor(n);
/** When gust number k begins in its sixteen seconds, and how strong it is. Shaders need the same numbers, so no sines. */
const begins = (k: number): number => 1 + 6 * part((k + 4) * 0.618034);
const strength = (k: number): number => 0.6 + 0.4 * part((k + 4) * 0.754878);

/** The area under an eased step that begins at 0 and ends at 1. */
const under = (t: number): number => (t <= 0 ? 0 : t < 1 ? t * t * t - 0.5 * t ** 4 : t - 0.5);

/** Metres that the wind has carried the air since the start. */
export function windRun(time: number): number {
  const k = Math.floor(time / EVERY);
  const since = time - k * EVERY - begins(k % COUNT);
  let gusts = strength(k % COUNT) * (RISE * under(since / RISE) - FALL * under((since - RISE - HOLD) / FALL));
  const whole = RISE / 2 + HOLD + FALL / 2;
  for (let i = 0; i < k; i += 1) gusts += strength(i % COUNT) * whole;
  return BREEZE * time + GUST * uniforms.windPower.value * gusts;
}

/** windGust(): how hard it blew at a time, from 0 (only the breeze) to 1. windWhole(): the nearest speed (radians a second) that repeats with the clock. */
export const WIND_PARS = /* glsl */ `
#ifndef WIND
#define WIND
uniform float windPower;
const vec3 WIND_WAY = vec3( ${WIND_WAY.x.toFixed(1)}, 0.0, ${WIND_WAY.z.toFixed(1)} );
float windGust( float time ) {
  float k = floor( time / ${EVERY.toFixed(1)} );
  float turn = mod( k, ${COUNT.toFixed(1)} ) + 4.0;
  float since = time - k * ${EVERY.toFixed(1)} - 1.0 - 6.0 * fract( turn * 0.618034 );
  float blow = smoothstep( 0.0, ${RISE.toFixed(1)}, since ) - smoothstep( ${(RISE + HOLD).toFixed(1)}, ${(RISE + HOLD + FALL).toFixed(1)}, since );
  return windPower * blow * ( 0.6 + 0.4 * fract( turn * 0.754878 ) );
}
float windWhole( float speed ) { return floor( speed * 651.8986 + 0.5 ) / 651.8986; }
#endif
`;
