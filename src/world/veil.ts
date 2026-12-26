/**
 * The veil (look steps 10 and 11): what the air over the city shows by itself. It is worked out at a part
 * of the picture's size, and post.ts lays it over the city.
 *
 * - Low mist, on Medium and High: along every line of sight, how much of it is there between the camera
 *   and the ground? It lies knee-deep in the streets and thicker over the water, in wisps. In the streets
 *   the wind moves them (wind.ts), over a river they go with the water (the flow map of shore.ts).
 * - It takes the light of the moon, and that of lamps and shop windows near it. Their light is drawn once
 *   as a map seen from above, because working it out for every step along every line would take too long.
 * - The light in the air itself comes on top: the bells of the street lamps and the shafts of the windows
 *   (beams.ts), and on High moonbeams between the roofs (moonbeams.ts).
 */
import { Color, HalfFloatType, LinearFilter, Matrix4, NearestFilter, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget, type IUniform, type PerspectiveCamera, type Texture, type Vector4Tuple, type WebGLRenderer } from 'three';
import { drawFull } from '../core/fullScreen';
import { AIR_UNIFORMS } from '../core/layers';
import { DEPTH_PARS } from '../core/occlusion';
import type { AirVeil } from '../core/post';
import { Beams } from './beams';
import { CITY_PARS, eachLamp, LAMP_CELL, LAMP_PARS, LAMP_UNIFORMS, type Lamp } from './lamps';
import { MOON_UNIFORMS } from './moon';
import { Moonbeams } from './moonbeams';
import { MOON_WAY, NIGHT_PARS, NIGHT_UNIFORMS } from './night';
import { WATER_LEVEL } from './shore';
import { followSwitches } from './switches';
import { WATER_UNIFORMS } from './water';

/** The mist reaches this high, in metres. */
const TOP = 2.4;
/** Seconds that a wisp drifts with the river before a new one takes over. A share of the city clock's 4096. */
const DRIFT = 16;

const uniforms = {
  ...AIR_UNIFORMS,
  ...NIGHT_UNIFORMS,
  ...LAMP_UNIFORMS,
  ...WATER_UNIFORMS,
  ...MOON_UNIFORMS,
  /** From the camera's space to the city's. */
  veilEye: { value: new Matrix4() },
  /** One over the size of the whole picture, in pixels. */
  veilTexel: { value: new Vector2(1, 1) },
  /** Where there is mist: x and z of two corners. */
  veilField: { value: new Vector4(-1e4, -1e4, 1e4, 1e4) },
  /** The lamps' light seen from above. */
  veilLamps: { value: null } as IUniform<Texture | null>,
  /** What the mist makes of moon and sky. */
  veilMoon: { value: new Color(0.052, 0.074, 0.118) },
  veilThick: { value: 1 },
  /** Moonbeams: metres of bright haze in front of a texel, and what the moon makes of it. */
  veilBeams: { value: null } as IUniform<Texture | null>,
  veilAcross: { value: new Vector4(1, 0, 0, 70) },
  veilHaze: { value: new Color(0.025, 0.038, 0.062) },
} satisfies Record<string, IUniform>;

const VEIL = /* glsl */ `
precision highp float;
${DEPTH_PARS}
${NIGHT_PARS}
${CITY_PARS}
uniform mat4 veilEye;
uniform vec2 veilTexel;
uniform vec4 veilField;
uniform sampler2D veilLamps;
uniform vec4 lampField;
uniform vec3 veilMoon;
uniform float veilThick;
uniform sampler2D veilBeams;
uniform vec3 veilHaze;
uniform sampler2D waterChart;
uniform vec4 waterRect;

// How thick the mist is at a place (a share of the light that it takes away in a metre).
float mistAt( vec3 place ) {
  vec2 rim = min( place.xz - veilField.xy, veilField.zw - place.xz );
  float here = smoothstep( 0.0, 2.5, min( rim.x, rim.y ) );
  if ( here <= 0.0 ) return 0.0;
  vec4 shore = textureLod( waterChart, ( place.xz - waterRect.xy ) * waterRect.zw, 0.0 );
  float water = smoothstep( - 2.2, 1.2, shore.b );
  float up = max( place.y - mix( 0.0, ${WATER_LEVEL.toFixed(2)}, water ), 0.0 );
  // Its wisps lean over as they rise.
  vec2 at = place.xz - 0.7 * up * vec2( 0.8, - 0.6 );
  float sum = 0.0;
  if ( water < 1.0 ) {
    vec2 blown = at - vec2( 0.8, - 0.6 ) * nightMist.w;
    float cloud = textureLod( surfSheet, blown / 31.0, 3.0 ).r + 0.55 * textureLod( surfSheet, blown.yx / 11.0 + 0.3, 3.0 ).b - 0.775;
    sum += ( 1.0 - water ) * 0.15 * smoothstep( 0.0, 0.3, cloud ) * exp( - 1.7 * up );
  }
  if ( water > 0.0 ) {
    float beat = cityTime / ${DRIFT.toFixed(1)}, a = fract( beat ), b = fract( beat + 0.5 );
    vec2 one = at - shore.rg * ( ${(1.4 * DRIFT).toFixed(1)} * ( a - 0.5 ) ), two = at - shore.rg * ( ${(1.4 * DRIFT).toFixed(1)} * ( b - 0.5 ) );
    vec2 jump = vec2( 0.31, 0.67 ) * floor( beat ), jump2 = vec2( 0.31, 0.67 ) * floor( beat + 0.5 ) + 0.5;
    float cloud = mix(
      textureLod( surfSheet, one / 17.0 + jump, 2.0 ).r + 0.6 * textureLod( surfSheet, one.yx / 6.5 + jump, 2.5 ).r,
      textureLod( surfSheet, two / 17.0 + jump2, 2.0 ).r + 0.6 * textureLod( surfSheet, two.yx / 6.5 + jump2, 2.5 ).r,
      abs( 2.0 * a - 1.0 ) ) - 0.8;
    sum += water * 0.26 * smoothstep( - 0.06, 0.34, cloud ) * exp( - 1.35 * up );
  }
  return veilThick * here * sum;
}

void main() {
  ivec2 at = ivec2( gl_FragCoord.xy ) * STEP + STEP / 2;
  vec2 uv = ( vec2( at ) + 0.5 ) * veilTexel;
  float metres = depthMetres( texelFetch( depthMap, min( at, textureSize( depthMap, 0 ) - 1 ), 0 ).r );
  vec3 from = veilEye[ 3 ].xyz, ray = mat3( veilEye ) * depthPlace( uv, 1.0 ); // for every metre of depth
  float longer = length( ray );
  vec3 light = vec3( 0.0 ), way = ray / longer;
  float left = 1.0, toMoon = max( dot( way, nightMoon ), 0.0 );

  // The part of the way that lies in the mist.
  float steep = abs( ray.y ) < 1e-3 ? 1e-3 : ray.y;
  float a = ( ${TOP.toFixed(1)} - from.y ) / steep, b = ( ${(WATER_LEVEL - 0.05).toFixed(2)} - from.y ) / steep;
  float start = max( min( a, b ), 0.0 ), end = min( min( max( a, b ), metres ), start + 45.0 / longer );
  if ( end > start ) {
    float part = ( end - start ) / float( LOOKS );
    vec3 moon = veilMoon * ( 1.0 + 1.8 * toMoon * toMoon * toMoon );
    for ( int i = 0; i < LOOKS; i ++ ) {
      vec3 place = from + ray * ( start + part * ( float( i ) + 0.5 ) );
      float taken = 1.0 - exp( - mistAt( place ) * part * longer );
      vec3 lamps = textureLod( veilLamps, ( place.xz - lampField.xy ) / ( ${LAMP_CELL.toFixed(1)} * lampField.zw ), 0.0 ).rgb;
      light += left * taken * nightClear( longer * ( start + part * ( float( i ) + 0.5 ) ) ) * ( moon + 0.26 * lamps );
      left *= 1.0 - taken;
    }
  }
  #if BEAMS > 0
    float bright = texelFetch( veilBeams, ivec2( gl_FragCoord.xy ), 0 ).r;
    light += veilHaze * ( ( 1.0 + 2.5 * toMoon * toMoon * toMoon ) * ( 1.0 - exp( - 0.22 * bright ) ) );
  #endif
  gl_FragColor = vec4( light, left );
}`;

const LAMPS_FROM_ABOVE = /* glsl */ `
precision highp float;
${LAMP_PARS}
varying vec2 vUv;
void main() {
  vec3 sum = vec3( 0.0 );
  #if LAMPS > 0
    vec3 place = vec3( lampField.x + vUv.x * lampField.z * ${LAMP_CELL.toFixed(1)}, 0.4, lampField.y + vUv.y * lampField.w * ${LAMP_CELL.toFixed(1)} );
    ${eachLamp('place', 'sum += lampLight;', '3')}
  #endif
  gl_FragColor = vec4( sum, 1.0 );
}`;

export class Veil implements AirVeil {
  /** One of its texels stands for so many pixels each way. 0: no veil. */
  step = 0;
  private readonly target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });
  private readonly above = new WebGLRenderTarget(1, 1, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  private readonly look = new ShaderMaterial({ name: 'Veil', fragmentShader: VEIL, uniforms, defines: { STEP: 2, LOOKS: 6, BEAMS: 0 } });
  private readonly lamps = new ShaderMaterial({ name: 'LampsFromAbove', fragmentShader: LAMPS_FROM_ABOVE, uniforms });
  private width = 1;
  private height = 1;
  private drawn: { list: unknown; lit: number } | null = null;
  private beams: Beams | null = null;
  private readonly moonbeams = new Moonbeams(uniforms);
  private looks = 6;
  private level = 0;

  constructor() {
    this.target.texture.name = 'Veil';
    uniforms.veilLamps.value = this.above.texture;
    uniforms.veilBeams.value = this.moonbeams.texture;
    followSwitches(this.look);
    followSwitches(this.lamps);
  }

  get texture(): Texture {
    return this.target.texture;
  }

  /** From the quality preset. `looks`: how many places along a line of sight it looks at, `moon`: and for moonbeams (0: none). */
  setLevel(step: number, looks: number, moon: number): void {
    this.step = step;
    this.looks = looks;
    this.level = moon;
    Object.assign(this.look.defines, { STEP: Math.max(1, step), LOOKS: looks, BEAMS: moon > 0 ? 1 : 0 });
    this.look.needsUpdate = true;
    this.moonbeams.setLevel(step, moon);
    this.beams?.setLevel(step, looks);
    this.fit();
  }

  /** The lights of the city that show in the air. */
  setLamps(lamps: readonly Lamp[]): void {
    this.beams?.dispose();
    this.beams = new Beams(lamps, { depth: DEPTH_PARS, night: NIGHT_PARS }, uniforms);
    this.beams.setLevel(this.step, this.looks);
  }

  /** Where there is mist (x, z, width, depth), and how thick it is (1: as usual). */
  setMist([x, z, wide, deep]: Vector4Tuple, thick = 1): void {
    uniforms.veilField.value.set(x, z, x + wide, z + deep);
    uniforms.veilThick.value = thick;
  }

  /** How far away the place in focus is, in metres. */
  setFocus(metres: number): void {
    uniforms.veilAcross.value.w = metres;
  }

  setSize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    uniforms.veilTexel.value.set(1 / width, 1 / height);
    this.fit();
  }

  private fit(): void {
    const [wide, high] = this.step > 0 ? [Math.ceil(this.width / this.step), Math.ceil(this.height / this.step)] : [1, 1];
    this.target.setSize(wide, high);
    this.moonbeams.setSize(...(this.level > 0 ? ([wide, high] as const) : ([1, 1] as const)));
  }

  /** Draw it, from the depth of the finished city. */
  render(renderer: WebGLRenderer, eye: PerspectiveCamera): void {
    if (this.step <= 0) return;
    const list = LAMP_UNIFORMS.lampList!.value as unknown;
    const lit = LAMP_UNIFORMS.cityLit!.value as number;
    if (this.drawn?.list !== list || this.drawn?.lit !== lit) {
      const field = LAMP_UNIFORMS.lampField!.value as Vector4;
      const fine = Math.min(3 * LAMP_CELL, 2048 / Math.max(field.z, field.w));
      this.above.setSize(Math.ceil(field.z * fine), Math.ceil(field.w * fine));
      drawFull(renderer, this.lamps, this.above);
      this.drawn = { list, lit };
    }
    uniforms.veilEye.value.copy(eye.matrixWorld);
    const across = eye.getWorldDirection(new Vector3()).cross(MOON_WAY);
    if (across.lengthSq() > 1e-4) uniforms.veilAcross.value.set(...across.normalize().toArray(), uniforms.veilAcross.value.w);
    if (this.level > 0) this.moonbeams.render(renderer);
    drawFull(renderer, this.look, this.target);
    if (!this.beams) return;
    this.beams.look(eye);
    const { autoClear } = renderer;
    renderer.autoClear = false;
    renderer.render(this.beams.scene, eye); // on top of the mist, in the same small picture
    renderer.autoClear = autoClear;
  }

  dispose(): void {
    for (const thing of [this.target, this.above, this.look, this.lamps, this.moonbeams, this.beams]) thing?.dispose();
  }
}
