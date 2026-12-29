/**
 * The map of the snow on the ground (docs/SPEC.md 6): one picture of the whole town from above, on the
 * graphics card. The road shader (roads.ts), the snow (snow.ts) and the banks along the kerbs (banks.ts)
 * read from it how deep the snow lies, so a road that is cleared looks cleared, everywhere at once.
 *
 *   red    how deep the snow lies on the road: 0 bare, 1 untouched
 *   green  tracks: of tyres on the road, of boots in the parks
 *   blue   how high the bank along the kerb is that ploughs have thrown up
 *   alpha  salt: what is left melts, and the road is wet
 *
 * Whatever moves draws into it with soft strokes (stroke(), called by clearing.ts): first what they take
 * away, then what they leave. And all the time a little snow falls back: a cleared road is white again after
 * SNOW.regrowSeconds.
 */
import {
  AddEquation,
  MaxEquation,
  CustomBlending,
  DataTexture,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  BufferAttribute,
  LinearFilter,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  OneMinusSrcColorFactor,
  Camera,
  ReverseSubtractEquation,
  RGBAFormat,
  ShaderMaterial,
  UnsignedByteType,
  Vector4,
  WebGLRenderTarget,
  ZeroFactor,
  type BlendingDstFactor,
  type BlendingSrcFactor,
  type IUniform,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { SNOW } from '../config/game';
import { drawFull, prepareFull } from '../core/fullScreen';
import { TOWN } from './land';
import { CROSSINGS, RIVER_ROW, STREETS_X, STREETS_Z } from './layout';
import { noiseSheet, SHEET_PARS } from './noiseSheet';

/** The part of the world that it shows: x, z, width, depth. The town with its pavements, and nothing else. */
const SNOW_FIELD = [TOWN[0], TOWN[1], TOWN[2] - TOWN[0], TOWN[3] - TOWN[1]] as const;
/** Where a road bends: how far from the middle of its curve the middle of the road is. */
const BEND = 7.6;

/** The plan of the streets for shaders: which ways out every crossing has, four bits each (1 east, 2 north, 4 west, 8 south), row by row. */
const plan = new Uint32Array(Math.ceil((STREETS_X.length * STREETS_Z.length) / 8));
for (const { i, j, arms } of CROSSINGS) {
  const n = STREETS_X.length * j + i;
  for (const arm of arms) plan[n >> 3]! += 2 ** (arm / 90 + 4 * (n & 7));
}

const nothing = new DataTexture(new Uint8Array([255, 0, 0, 0]), 1, 1, RGBAFormat, UnsignedByteType);
nothing.needsUpdate = true;

const uniforms = {
  snowMap: { value: nothing as Texture },
  /** Its corner (x, z), and one over its size. */
  snowField: { value: new Vector4(SNOW_FIELD[0], SNOW_FIELD[1], 1 / SNOW_FIELD[2], 1 / SNOW_FIELD[3]) },
  streetPlan: { value: plan },
};

export const SNOWMAP_UNIFORMS: Readonly<Record<string, IUniform>> = uniforms;

const f = (v: number): string => v.toFixed(2);
const [X0, Z0] = [STREETS_X[0]!, STREETS_Z[0]!];
const PITCH = [STREETS_X[1]! - X0, STREETS_Z[1]! - Z0] as const;
/** One row is deeper than the others: the one with the river. */
const RIVER = 0.5 * (STREETS_Z[RIVER_ROW]! + STREETS_Z[RIVER_ROW + 1]!);
const DEEPER = STREETS_Z[RIVER_ROW + 1]! - STREETS_Z[RIVER_ROW]! - PITCH[1];

/** Declares the map, and the plan of the streets for shaders. */
export const SNOWMAP_PARS = /* glsl */ `
#if CITY > 0
uniform sampler2D snowMap;
uniform vec4 snowField;

vec4 snowOnGround( vec2 at ) { return textureLod( snowMap, ( at - snowField.xy ) * snowField.zw, 0.0 ); }

uniform uint streetPlan[ ${plan.length} ];

// The street that a place is on: how far along it, how far from its middle, and how far from the middle of the
// nearest crossing. way: which way it runs there. Where there is no street, all of that is far.
vec3 cityStreet( vec2 at, out vec2 way ) {
  const vec2 PITCH = vec2( ${f(PITCH[0])}, ${f(PITCH[1])} );
  bool south = at.y > ${f(RIVER)};
  vec2 from = at - vec2( ${f(X0)}, south ? ${f(Z0 + DEEPER)} : ${f(Z0)} ), line = floor( from / PITCH + 0.5 );
  line.y = south ? max( line.y, ${f(RIVER_ROW + 1)} ) : min( line.y, ${f(RIVER_ROW)} );
  vec2 off = from - line * PITCH;
  int n = ${STREETS_X.length} * int( line.y ) + int( line.x );
  bool none = min( line.x, line.y ) < 0.0 || line.x > ${f(STREETS_X.length - 1)} || line.y > ${f(STREETS_Z.length - 1)};
  int arms = none ? 0 : int( ( streetPlan[ n >> 3 ] >> uint( 4 * ( n & 7 ) ) ) & 15u );
  bool runs = arms == 5 || arms == 10; // straight on: there is no crossing
  if ( arms == 3 || arms == 6 || arms == 12 || arms == 9 ) { // the road bends
    vec2 out_ = vec2( ( arms & 1 ) != 0 ? - 1.0 : 1.0, ( arms & 8 ) != 0 ? - 1.0 : 1.0 ), round_ = off * out_ + ${f(BEND)};
    if ( min( round_.x, round_.y ) > 0.0 ) {
      float far = length( round_ );
      way = vec2( - round_.y, round_.x ) * out_ / max( far, 0.1 );
      return vec3( atan( round_.y, round_.x ) * ${f(BEND)}, far - ${f(BEND)}, 40.0 );
    }
  }
  bool ew = ( arms & ( off.x > 0.0 ? 1 : 4 ) ) != 0, ns = ( arms & ( off.y > 0.0 ? 8 : 2 ) ) != 0;
  way = vec2( 1.0, 0.0 );
  if ( ew && ( ! ns || abs( off.y ) < abs( off.x ) ) ) return vec3( at.x, off.y, runs ? 40.0 : abs( off.x ) );
  way = vec2( 0.0, 1.0 );
  return ns ? vec3( at.y, off.x, runs ? 40.0 : abs( off.y ) ) : vec3( at.y, 40.0, 40.0 );
}
#endif
`;

/** What a stroke does to red, green, blue and alpha: the share that it takes away, and then how much there is at least. */
export type Amounts = readonly [depth: number, tracks: number, bank: number, salt: number];
const NONE: Amounts = [0, 0, 0, 0];

/** Strokes that one draw call takes. */
const MOST = 1536;
/** The map is refilled in so many strips, one after the other, and each of them so many times a second. */
const STRIPS = 10;
const ROUNDS = 1;

const VERTEX = /* glsl */ `
attribute vec4 span; // from here to there
attribute vec4 brush; // half as wide as the stroke, how soft its edge is, both in metres
attribute vec4 amount;
uniform vec4 snowField;
varying vec4 vAmount;
varying vec3 vBrush;
varying vec2 vAlong;
void main() {
  vec2 way = span.zw - span.xy;
  float far = length( way );
  way = far > 1e-4 ? way / far : vec2( 1.0, 0.0 );
  float rim = brush.x + brush.y;
  float t = position.x * ( 0.5 * far + rim ), s = position.y * rim;
  vec2 at = 0.5 * ( span.xy + span.zw ) + way * t + vec2( - way.y, way.x ) * s;
  vAlong = vec2( t, s );
  vBrush = vec3( brush.xy, 0.5 * far );
  vAmount = amount;
  gl_Position = vec4( ( at - snowField.xy ) * snowField.zw * 2.0 - 1.0, 0.0, 1.0 );
}`;

const FRAGMENT = /* glsl */ `
varying vec4 vAmount;
varying vec3 vBrush;
varying vec2 vAlong;
void main() {
  float off = length( vec2( max( abs( vAlong.x ) - vBrush.z, 0.0 ), vAlong.y ) );
  gl_FragColor = vAmount * ( 1.0 - smoothstep( vBrush.x - vBrush.y, vBrush.x + vBrush.y, off ) );
}`;

const FILL = /* glsl */ `
${SHEET_PARS}
#define CITY 1
${SNOWMAP_PARS}
varying vec2 vUv;
void main() {
  vec2 at = snowField.xy + vUv / snowField.zw, way;
  vec3 street = cityStreet( at, way );
  vec4 wide = texture2D( surfSheet, at / 37.0 ) - 0.5, small = texture2D( surfSheet, at / 9.0 ) - 0.5;
  // Between the lanes and beside them it has lain for a while; nobody drives where cars park.
  float across = abs( street.y );
  float deep = mix( 0.62, 0.95, smoothstep( 3.0, 3.9, across ) ) + 0.5 * wide.r + 0.35 * small.r;
  float bank = smoothstep( 3.0, 3.6, across ) * ( 1.0 - smoothstep( 4.0, 5.2, across ) ) * smoothstep( 9.0, 12.0, street.z ) * clamp( 0.42 + 1.1 * wide.r + 0.8 * small.r, 0.0, 1.0 );
  gl_FragColor = vec4( across < 6.0 || street.z < 6.0 ? clamp( deep, 0.0, 1.0 ) : 1.0, 0.0, bank, 0.0 );
}`;

/** A little of everything comes and goes: whole steps of the 255 there are, for some of the texels each time. */
const REGROW = /* glsl */ `
#define CITY 1
${SNOWMAP_PARS}
uniform vec4 rate; // steps
uniform float seed;
varying vec2 vUv;
float lot( vec2 p ) {
  p = fract( p * vec2( 123.34, 456.21 ) );
  p += dot( p, p + 45.32 );
  return fract( p.x * p.y );
}
void main() {
  vec2 at = snowField.xy + vUv / snowField.zw, way;
  vec3 street = cityStreet( at, way );
  if ( abs( street.y ) > 6.1 && street.z > 6.1 ) discard; // the paths in the parks stay
  vec4 dice = vec4( lot( gl_FragCoord.xy + seed ), lot( gl_FragCoord.yx + seed + 0.37 ), lot( gl_FragCoord.xy - seed + 7.1 ), lot( gl_FragCoord.yx - seed + 3.9 ) );
  gl_FragColor = floor( rate + dice ) / 255.0;
}`;

const blending = (src: BlendingSrcFactor, dst: BlendingDstFactor, srcAlpha: BlendingSrcFactor, dstAlpha: BlendingDstFactor, equation: typeof AddEquation | typeof ReverseSubtractEquation | typeof MaxEquation = AddEquation) =>
  ({ blending: CustomBlending, blendEquation: equation, blendSrc: src, blendDst: dst, blendSrcAlpha: srcAlpha, blendDstAlpha: dstAlpha, transparent: true, depthTest: false, depthWrite: false }) as const;

export class SnowMap {
  private target: WebGLRenderTarget;
  private readonly fill = new ShaderMaterial({ name: 'SnowFill', uniforms: { ...uniforms, surfSheet: { value: null } }, fragmentShader: FILL });
  private readonly more = new ShaderMaterial({ name: 'SnowReturns', uniforms: { ...uniforms, rate: { value: new Vector4() }, seed: { value: 0 } }, fragmentShader: REGROW, ...blending(OneFactor, OneFactor, OneFactor, OneFactor) });
  private readonly less = new ShaderMaterial({ name: 'TracksVanish', uniforms: { ...uniforms, rate: { value: new Vector4() }, seed: { value: 0 } }, fragmentShader: REGROW, ...blending(OneFactor, OneFactor, OneFactor, OneFactor, ReverseSubtractEquation) });
  private readonly wipe = new ShaderMaterial({ name: 'SnowTaken', uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, ...blending(ZeroFactor, OneMinusSrcColorFactor, ZeroFactor, OneMinusSrcAlphaFactor) });
  private readonly heap = new ShaderMaterial({ name: 'SnowAdded', uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, ...blending(OneFactor, OneFactor, OneFactor, OneFactor, MaxEquation) });
  private readonly shape = new InstancedBufferGeometry();
  private readonly spans = new InstancedBufferAttribute(new Float32Array(4 * MOST), 4).setUsage(DynamicDrawUsage);
  private readonly brushes = new InstancedBufferAttribute(new Float32Array(4 * MOST), 4).setUsage(DynamicDrawUsage);
  private readonly amounts = new InstancedBufferAttribute(new Float32Array(4 * MOST), 4).setUsage(DynamicDrawUsage);
  private readonly mesh = new Mesh(this.shape, this.wipe);
  private readonly camera = new Camera();
  private readonly taken = new Float32Array(4 * MOST);
  private readonly added = new Float32Array(4 * MOST);
  private count = 0;
  private strip = 0;
  private due = 0;
  /** Draws once more what the map began with, after it has changed its size. */
  private begin: (() => void) | null = null;

  constructor(private readonly renderer: WebGLRenderer, size: number) {
    this.fill.uniforms.surfSheet!.value = noiseSheet();
    this.shape.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    this.shape.setIndex([0, 1, 2, 0, 2, 3]);
    this.shape.setAttribute('span', this.spans);
    this.shape.setAttribute('brush', this.brushes);
    this.shape.setAttribute('amount', this.amounts);
    this.mesh.frustumCulled = false;
    this.target = this.make(size);
  }

  private make(size: number): WebGLRenderTarget {
    const target = new WebGLRenderTarget(size, Math.round((size * SNOW_FIELD[3]) / SNOW_FIELD[2]), { format: RGBAFormat, type: UnsignedByteType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
    target.texture.name = 'SnowMap';
    uniforms.snowMap.value = target.texture;
    return target;
  }

  /** Snow as it lies some time after the last plough, and then whatever `draw` adds with stroke(). */
  start(draw: () => void): void {
    this.begin = draw;
    const before = this.renderer.getRenderTarget();
    drawFull(this.renderer, this.fill, this.target);
    this.renderer.setRenderTarget(before);
    void prepareFull(this.renderer, [this.more, this.less]); // for later on
    this.count = 0;
    draw();
    this.flush();
  }

  /** From the quality preset: texels along its long side. */
  setSize(size: number): void {
    if (this.target.width === size) return;
    this.target.dispose();
    this.target = this.make(size);
    if (this.begin) this.start(this.begin);
  }

  /** A soft stroke from one place to another, `half` metres to each side. */
  stroke(x0: number, z0: number, x1: number, z1: number, half: number, soft: number, take: Amounts, add: Amounts = NONE): void {
    if (this.count === MOST) this.flush();
    const at = 4 * this.count;
    this.spans.array.set([x0, z0, x1, z1], at);
    this.brushes.array.set([half, soft, 0, 0], at);
    this.taken.set(take, at);
    this.added.set(add, at);
    this.count += 1;
  }

  /** Let the snow come back for so many seconds. */
  settle(dt: number): void {
    this.due += dt * STRIPS * ROUNDS;
    const before = this.renderer.getRenderTarget();
    const { width, height } = this.target;
    for (let n = 0; this.due >= 1; n += 1, this.due -= 1) {
      if (n >= 4 * STRIPS) {
        this.due = 0; // it stood still for a long time: that much is enough
        break;
      }
      const steps = 255 / ROUNDS; // the steps in one round for something that takes a second
      const low = Math.floor((height * this.strip) / STRIPS);
      this.target.scissorTest = true;
      this.target.scissor.set(0, low, width, Math.floor((height * (this.strip + 1)) / STRIPS) - low);
      this.more.uniforms.rate!.value.set(steps / SNOW.regrowSeconds, 0, 0, 0);
      this.less.uniforms.rate!.value.set(0, steps / (0.7 * SNOW.regrowSeconds), steps / (3 * SNOW.regrowSeconds), steps / 75);
      for (const material of [this.more, this.less]) {
        material.uniforms.seed!.value = Math.random();
        drawFull(this.renderer, material, this.target);
      }
      this.strip = (this.strip + 1) % STRIPS;
    }
    this.target.scissorTest = false;
    this.renderer.setRenderTarget(before);
  }

  /** Draw all strokes since the last time. */
  flush(): void {
    if (this.count === 0) return;
    this.shape.instanceCount = this.count;
    const { renderer } = this;
    const before = renderer.getRenderTarget();
    const { autoClear } = renderer;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.target);
    for (const attribute of [this.spans, this.brushes]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, 4 * this.count);
      attribute.needsUpdate = true;
    }
    for (const [material, values] of [[this.wipe, this.taken], [this.heap, this.added]] as const) {
      this.amounts.array.set(values.subarray(0, 4 * this.count));
      this.amounts.clearUpdateRanges();
      this.amounts.addUpdateRange(0, 4 * this.count);
      this.amounts.needsUpdate = true;
      this.mesh.material = material;
      renderer.render(this.mesh, this.camera);
    }
    renderer.autoClear = autoClear;
    renderer.setRenderTarget(before);
    this.count = 0;
  }
}

