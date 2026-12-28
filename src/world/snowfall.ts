/**
 * The snow that keeps falling (look step 10, docs/SPEC.md 6): light and slow, and never in the way.
 *
 * - Three layers, one behind the other, make its depth: fine flakes all over the city, larger ones half
 *   way up to the camera, and a few big soft ones right in front of the lens, out of focus.
 * - All of them are points in one draw call. The graphics card works out where each one is: a layer is a
 *   box round a place on the line of sight, and a flake that leaves it on one side comes back on the other.
 *   The boxes grow with the distance of the camera, so zooming never makes flakes jump or crowd.
 * - A flake has no colour of its own. Moon and sky make it a pale blue, and it lights up gold where it
 *   falls past a lamp or a shop window (lamps.ts).
 */
import { BufferAttribute, BufferGeometry, Color, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, Points, ShaderMaterial, Vector3, Vector4, type IUniform, type PerspectiveCamera } from 'three';
import { AIR_UNIFORMS, LAYER } from '../core/layers';
import { DEPTH_PARS } from '../core/occlusion';
import { eachLamp, LAMP_PARS, LAMP_UNIFORMS } from './lamps';
import { followSwitches } from './switches';
import { WIND_PARS, WIND_UNIFORMS, WIND_WAY, windRun } from './wind';

interface Layer {
  /** Its share of all the flakes. */
  readonly share: number;
  /** Where its middle is on the way from the place in focus (0) to the camera (1), and how much higher. */
  readonly near: number;
  readonly up: number;
  /** The size of its box: across and up. This and the last two times the distance of the camera. */
  readonly wide: number;
  readonly tall: number;
  /** How fast it falls, in metres a second (seen from the usual distance). */
  readonly speed: number;
  /** The size of a flake (a share of the picture's height), how solid it is, and how soft its edge (0 to 1). */
  readonly size: number;
  readonly solid: number;
  readonly soft: number;
}

const LAYERS: readonly Layer[] = [
  { share: 0.78, near: 0, up: 0.28, wide: 1.35, tall: 0.6, speed: 0.95, size: 0.0026, solid: 0.95, soft: 0.8 },
  { share: 0.19, near: 0.45, up: 0, wide: 0.72, tall: 0.72, speed: 0.8, size: 0.0044, solid: 0.62, soft: 0.9 },
  { share: 0.03, near: 0.86, up: 0, wide: 0.18, tall: 0.18, speed: 0.3, size: 0.021, solid: 0.13, soft: 0.55 },
];
const USUAL = 70; // metres: the usual distance of the camera
const N = LAYERS.length;

const uniforms = {
  ...AIR_UNIFORMS,
  ...LAMP_UNIFORMS,
  ...WIND_UNIFORMS,
  /** For each layer: the size of its box (w: of a flake), its middle (w: how solid flakes are), and how far they have moved in it (w: fallen). */
  snowBox: { value: LAYERS.map(({ size }) => new Vector4(1, 1, 1, size)) },
  snowAt: { value: LAYERS.map(({ solid }) => new Vector4(0, 0, 0, solid)) },
  snowMoved: { value: LAYERS.map(() => new Vector4()) },
  snowSoft: { value: LAYERS.map(({ soft }) => soft) },
  /** How many of the flakes are there (0 to 1), and the height of the picture in pixels. */
  snowAmount: { value: 1 },
  snowPixels: { value: 1080 },
  /** What moon and sky make of a flake. */
  snowSky: { value: new Color(0.2, 0.255, 0.36) },
} satisfies Record<string, IUniform>;

const VERTEX = /* glsl */ `
attribute vec4 lot; // random numbers: where it is, and how it is
attribute vec2 kind; // its layer, and its turn to stay away when there are fewer
uniform vec4 snowBox[ ${N} ];
uniform vec4 snowAt[ ${N} ];
uniform vec4 snowMoved[ ${N} ];
uniform float snowSoft[ ${N} ];
uniform float snowAmount;
uniform float snowPixels;
uniform vec3 snowSky;
varying vec4 vFlake; // its light, and how solid it is
varying vec2 vPlace; // metres from the camera, and how soft its edge is
${WIND_PARS}
${LAMP_PARS}

void main() {
  int layer = int( kind.x + 0.5 );
  vec4 box = snowBox[ layer ], at = snowAt[ layer ], moved = snowMoved[ layer ];
  float other = fract( 7.13 * lot.w );
  vec3 p = fract( lot.xyz + moved.xyz - vec3( 0.0, moved.w * mix( 0.75, 1.3, lot.w ), 0.0 ) );
  vec3 rim = min( p, 1.0 - p );
  float here = clamp( ( snowAmount - kind.y ) * 16.0, 0.0, 1.0 ) * smoothstep( 0.0, 0.06, min( rim.x, rim.z ) ) * smoothstep( 0.0, layer == 0 ? 0.45 : 0.08, 1.0 - p.y );

  vec3 place = at.xyz + ( p - 0.5 ) * box.xyz;
  // It does not fall straight: it sways, each flake in its own time.
  vec2 sway = 6.2832 * vec2( lot.w, other ) + cityTime * vec2( windWhole( mix( 0.7, 1.5, other ) ), windWhole( mix( 0.6, 1.3, lot.w ) ) );
  place.xz += 0.0035 * box.x * vec2( sin( sway.x ) + 0.4 * sin( 2.0 * sway.y ), cos( sway.y ) );

  vec3 light = snowSky;
  #if LAMPS > 0
    if ( layer < ${N - 1} ) ${eachLamp('place', 'light += 0.42 * lampLight;', '1')}
  #endif
  light *= 0.82 + 0.3 * sin( cityTime * windWhole( mix( 1.1, 2.3, other ) ) + 6.2832 * lot.w ); // it turns over as it falls

  vec4 seen = viewMatrix * vec4( place, 1.0 );
  float size = box.w * snowPixels * mix( 0.7, 1.45, other * other );
  float drawn = max( size, 2.2 );
  vFlake = vec4( light, at.w * here * ( size / drawn ) * ( size / drawn ) );
  vPlace = vec2( - seen.z, snowSoft[ layer ] );
  gl_Position = here > 0.0 ? projectionMatrix * seen : vec4( 2.0, 2.0, 2.0, 1.0 );
  gl_PointSize = drawn;
}`;

const FRAGMENT = /* glsl */ `
${DEPTH_PARS}
varying vec4 vFlake;
varying vec2 vPlace;
void main() {
  float far = length( 2.0 * gl_PointCoord - 1.0 );
  float behind = depthMetres( texelFetch( depthMap, ivec2( gl_FragCoord.xy ), 0 ).r ) - vPlace.x;
  float solid = vFlake.a * ( 1.0 - smoothstep( 1.0 - vPlace.y, 1.0, far ) ) * clamp( behind * 5.0, 0.0, 1.0 );
  if ( solid <= 0.0 ) discard;
  gl_FragColor = vec4( vFlake.rgb * solid, solid );
}`;

/** Random numbers from 0 to 1, the same ones every time. */
const lots = (seed: number): (() => number) => {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
};

export class Snowfall {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private most = 0;
  private amount = 1;
  private last = 0;
  private readonly focus = new Vector3();
  private readonly way = new Vector3();
  private began = false;

  constructor() {
    const material = new ShaderMaterial({
      name: 'Snowfall',
      uniforms,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    });
    followSwitches(material);
    this.points = new Points(new BufferGeometry(), material);
    this.points.name = 'Snowfall';
    this.points.frustumCulled = false;
    this.points.layers.set(LAYER.air);
    this.points.renderOrder = 20;
  }

  /** `most`: how many flakes there are at most (from the quality preset). `amount`: how many of them fall (0 to 1). */
  setCount(most: number, amount = 1): void {
    this.amount = amount;
    if (most === this.most) return;
    this.most = most;
    const lot = new Float32Array(4 * most);
    const kind = new Float32Array(2 * most);
    const random = lots(20261224);
    for (let i = 0; i < most; i += 1) {
      for (let k = 0; k < 4; k += 1) lot[4 * i + k] = random();
      let of = random();
      let layer = 0;
      while (layer < N - 1 && of >= LAYERS[layer]!.share) of -= LAYERS[layer++]!.share;
      kind.set([layer, i / most], 2 * i);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(3 * most), 3)); // three wants one; the shader does without
    geometry.setAttribute('lot', new BufferAttribute(lot, 4));
    geometry.setAttribute('kind', new BufferAttribute(kind, 2));
    this.points.geometry.dispose();
    this.points.geometry = geometry;
  }

  /** `focus`: the place that the camera looks at, `away`: how far that is. `time`: seconds. `pixels`: how tall the picture is. */
  update(camera: PerspectiveCamera, focus: Vector3, away: number, time: number, pixels: number): void {
    const way = camera.position.clone().sub(focus).divideScalar(away);
    if (!this.began) {
      this.focus.copy(focus);
      this.way.copy(way);
      this.began = true;
    }
    const seconds = Math.max(0, time - this.last);
    const wind = Math.max(0, windRun(time) - windRun(this.last));
    this.last = time;
    const pan = focus.clone().sub(this.focus);
    const turn = way.clone().sub(this.way);
    this.focus.copy(focus);
    this.way.copy(way);

    const pace = (away / USUAL) ** 0.4; // from near by, snow at its true speed would rush past
    LAYERS.forEach(({ near, up, wide, tall, speed }, n) => {
      const across = wide * away;
      const high = tall * away;
      const moved = uniforms.snowMoved.value[n]!;
      uniforms.snowBox.value[n]!.set(across, high, across, uniforms.snowBox.value[n]!.w);
      uniforms.snowAt.value[n]!.set(focus.x + near * away * way.x, focus.y + (near * way.y + up) * away, focus.z + near * away * way.z, uniforms.snowAt.value[n]!.w);
      // What stands still in the city stays where it is when the camera moves; zooming takes the snow along.
      const still = pan.clone().addScaledVector(turn, near * away);
      const blown = (wind * pace * speed) / LAYERS[0]!.speed;
      moved.x += (blown * WIND_WAY.x - still.x) / across;
      moved.y -= still.y / high;
      moved.z += (blown * WIND_WAY.z - still.z) / across;
      moved.w += (speed * pace * seconds) / high;
    });
    // From further away the city itself gets finer: fewer flakes, so that they do not veil it.
    uniforms.snowAmount.value = this.amount * Math.min(1, Math.max(0.35, 1.3 - (0.3 * away) / USUAL));
    uniforms.snowPixels.value = pixels;
  }
}
