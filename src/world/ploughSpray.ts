/**
 * What a snowplough throws about (docs/SPEC.md 6): snow that sprays off the end of its blade onto the bank,
 * and salt that its spinner strews behind it. Every speck lives for less than a second, so its place follows
 * from where the plough is now, and the graphics card works it out.
 */
import { BufferAttribute, BufferGeometry, Vector4, type Points } from 'three';
import { eachLamp, LAMP_PARS } from './lamps';
import { ROAD_LEVEL } from './layout';
import { halton, makePuffs, PUFF_FRAGMENT, PUFF_UNIFORMS } from './spray';

/** For each plough: soft puffs of snow, grains of snow, grains of salt. */
const EACH = [70, 60, 70] as const;

const vertex = (ploughs: number): string => /* glsl */ `
attribute vec4 lot;
attribute vec2 kind; // which plough, and which of the three it is
uniform vec4 ploughAt[ ${ploughs} ]; // x, z, its turn, metres a second
uniform float ploughWave[ ${ploughs} ]; // how much snow lies before its blade
uniform float sprayPixels;
uniform vec3 spraySky;
varying vec4 vSpray;
varying vec3 vPlace;
varying vec4 vDrawn;
${LAMP_PARS}
void main() {
  gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
  gl_PointSize = 1.0;
  vec4 at = ploughAt[ int( kind.x + 0.5 ) ];
  bool puff = kind.y < 0.5, salt = kind.y > 1.5;
  float free = salt ? smoothstep( 0.2, 1.5, at.w ) : ploughWave[ int( kind.x + 0.5 ) ] * smoothstep( 0.4, 3.0, at.w );
  if ( free < 0.02 ) return;
  float life = 4096.0 / floor( 4096.0 / ( puff ? 0.95 : 0.7 ) + 0.5 );
  float part = fract( cityTime / life + lot.y ), age = part * life;
  // In the plough's own space: it looks along z, and its right is at -x.
  vec3 from, speed;
  if ( salt ) {
    float way = 2.8 * ( lot.x - 0.5 );
    from = vec3( 0.2 * way, 0.5, - 3.5 );
    speed = mix( 1.2, 4.2, lot.w ) * vec3( sin( way ), 0.2, - cos( way ) );
  } else {
    float end = sqrt( lot.x );
    from = vec3( mix( 1.5, - 1.8, end ), 0.2 + 0.35 * lot.z, 4.1 - 0.35 * end );
    speed = vec3( - mix( 0.7, 2.6, lot.w ), mix( 1.0, 2.7, lot.z ), mix( 0.1, 1.3, fract( 7.3 * lot.w ) ) );
  }
  vec3 p = from + speed * age - vec3( 0.0, ( salt ? 3.4 : puff ? 1.5 : 2.6 ) * age * age, ( salt ? 1.0 : 0.45 ) * at.w * age );
  float s = sin( at.z ), c = cos( at.z );
  vec3 place = vec3( at.x + s * p.z + c * p.x, ${ROAD_LEVEL} + max( p.y, 0.04 ), at.y + c * p.z - s * p.x );
  vec3 light = spraySky;
  #if LAMPS > 0
    ${eachLamp('place', 'light += 0.4 * lampLight;', '1')}
  #endif
  vec4 seen = viewMatrix * vec4( place, 1.0 );
  vec2 streak = ( viewMatrix * vec4( - c, 0.6, s, 0.0 ) ).xy;
  vDrawn = vec4( streak / max( length( streak ), 0.05 ), lot.zw * 7.0 );
  float size = ( puff ? 0.45 + 1.1 * age : salt ? 0.045 : 0.06 ) * sprayPixels / - seen.z, drawn = clamp( size, 1.5, 200.0 );
  vSpray = vec4( light * ( salt ? 1.25 : 1.05 ), free * ( puff ? 0.55 * ( 1.0 - part ) : 0.9 ) * smoothstep( 0.0, 0.08, part ) * min( 1.0, size * size / ( drawn * drawn ) ) );
  vPlace = vec3( - seen.z, max( 0.06, 0.5 * drawn / sprayPixels * - seen.z ), puff ? 0.0 : 1.0 );
  gl_Position = projectionMatrix * seen;
  gl_PointSize = drawn;
}`;

export class PloughSpray {
  readonly points: Points;
  private readonly at: Vector4[];
  private readonly wave: number[];

  constructor(ploughs: number) {
    this.at = Array.from({ length: ploughs }, () => new Vector4());
    this.wave = this.at.map(() => 0);
    const each = EACH[0] + EACH[1] + EACH[2];
    const lot = new Float32Array(4 * each * ploughs);
    const kind = new Float32Array(2 * each * ploughs);
    for (let i = 0; i < each * ploughs; i += 1) {
      const k = i % each;
      lot.set([2, 3, 5, 7].map((base) => halton(i + 1, base)), 4 * i);
      kind.set([Math.floor(i / each), k < EACH[0] ? 0 : k < EACH[0] + EACH[1] ? 1 : 2], 2 * i);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(3 * each * ploughs), 3)); // three counts the points by it
    geometry.setAttribute('lot', new BufferAttribute(lot, 4));
    geometry.setAttribute('kind', new BufferAttribute(kind, 2));
    this.points = makePuffs('PloughSpray', geometry, { ...PUFF_UNIFORMS, ploughAt: { value: this.at }, ploughWave: { value: this.wave } }, vertex(ploughs), PUFF_FRAGMENT);
  }

  set(plough: number, x: number, z: number, turn: number, speed: number, wave: number): void {
    this.at[plough]!.set(x, z, turn, speed);
    this.wave[plough] = wave;
  }
}
