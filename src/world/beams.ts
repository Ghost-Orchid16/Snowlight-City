/**
 * Light that shows in the air (look step 11). Frosty air is full of tiny crystals: every street lamp has a
 * soft bell of light under it, and a shop window throws a shaft on to the pavement.
 *
 * - Each of them is a simple body, a ball round the lamp or a slanted box before the window, drawn into the
 *   small picture of veil.ts. A pixel on it follows its line of sight through the body, as far as the first
 *   solid thing, and adds up the light that it meets on the way. So no glow shines through a wall, and a
 *   post in front of it stays dark.
 * - All lamps are one draw call, and all windows another. Only those in view are in it: the city is parted
 *   into squares, and the lists are filled anew when others come into view.
 */
import {
  BackSide,
  BoxGeometry,
  CustomBlending,
  Frustum,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  MathUtils,
  Matrix4,
  Mesh,
  OneFactor,
  Scene,
  ShaderMaterial,
  Sphere,
  Vector3,
  ZeroFactor,
  type BufferGeometry,
  type IUniform,
  type PerspectiveCamera,
} from 'three';
import { CITY_PARS, type Lamp } from './lamps';

/** How much of a light a metre of air sends to the eye. */
const THICK = 0.0046;
/** A shaft goes down by so much for every metre out, and gets so much wider on every side. */
const FALL = 0.5;
const SPREAD = 0.16;
/** Metres: shafts are too small to be seen from further away than this. */
const SHAFTS_END = 300;
/** Metres: the side of a square whose lights are looked at as one. */
const CELL = 40;

/** The line of sight of a texel of the veil, in the city's space. */
const SIGHT = /* glsl */ `
  ivec2 texel = ivec2( gl_FragCoord.xy ) * STEP + STEP / 2;
  float solid = depthMetres( texelFetch( depthMap, min( texel, textureSize( depthMap, 0 ) - 1 ), 0 ).r );
  vec3 way = mat3( veilEye ) * depthPlace( ( vec2( texel ) + 0.5 ) * veilTexel, 1.0 );
  float longer = length( way );
  way /= longer;
  solid *= longer; // metres to the first solid thing
`;

const DECLARED = /* glsl */ `
uniform mat4 veilEye;
uniform vec2 veilTexel;
varying vec4 vAt;
varying vec3 vLight;
varying vec4 vWay;
`;

const VERTEX = (night: string, body: string): string => /* glsl */ `
${CITY_PARS}
${night}
attribute vec4 beamAt;
attribute vec4 beamLight; // the light, and its turn to go on
attribute vec4 beamWay;
varying vec4 vAt;
varying vec3 vLight;
varying vec4 vWay;
void main() {
  float on = clamp( ( cityLit - beamLight.w ) * 10.0, 0.0, 1.0 );
  vAt = beamAt;
  vLight = ${THICK.toFixed(5)} * on * nightClear( distance( beamAt.xyz, cameraPosition ) ) * beamLight.rgb;
  vWay = beamWay;
  ${body}
  gl_Position = on > 0.0 ? projectionMatrix * viewMatrix * vec4( place, 1.0 ) : vec4( 2.0, 2.0, 2.0, 1.0 );
}`;

/** beamAt: the lamp, and how far its glow shows. beamWay: which way it shines, and how much of a cone that makes (0 to 1). */
const BELL_VERTEX = 'vec3 place = beamAt.xyz + position * beamAt.w;';

const BELL = (depth: string, night: string): string => /* glsl */ `
precision highp float;
${depth}
${night}
${DECLARED}
void main() {
  ${SIGHT}
  vec3 to = vAt.xyz - veilEye[ 3 ].xyz;
  float mid = dot( to, way ); // where the line of sight is nearest to the lamp
  vec3 off = way * mid - to;
  float off2 = dot( off, off ), reach2 = vAt.w * vAt.w;
  if ( off2 >= reach2 ) discard;
  float half_ = sqrt( reach2 - off2 );
  float start = max( - half_, - mid ), end = min( half_, solid - mid );
  if ( end <= start ) discard;
  // The looks lie closer together near the lamp, where most of the light is.
  float near = sqrt( off2 + 0.12 );
  float a = atan( start / near ), b = atan( end / near ), sum = 0.0;
  for ( int i = 0; i < LOOKS; i ++ ) {
    vec3 from = off + way * ( near * tan( mix( a, b, ( float( i ) + 0.5 ) / float( LOOKS ) ) ) );
    float d2 = dot( from, from ), share = d2 / reach2;
    float ahead = dot( from, vWay.xyz ) * inversesqrt( d2 + 0.03 );
    float bell = 0.12 + 2.5 * smoothstep( 0.5, 0.94, ahead );
    sum += mix( 1.0, bell, vWay.w ) * ( 1.0 - share ) * ( 1.0 - share );
  }
  sum *= ( b - a ) / ( near * float( LOOKS ) );
  // Mist drifts through it.
  vec3 here = off + vAt.xyz;
  sum *= 0.55 + 0.9 * textureLod( surfSheet, ( here.xz - vec2( 0.8, - 0.6 ) * nightMist.w + 0.8 * here.y ) / 13.0, 2.5 ).r;
  gl_FragColor = vec4( vLight * sum, 0.0 );
}`;

/** beamAt: the middle of the window, and half its width. beamWay: where it looks (x, z), half its height, and how far its shaft shows. */
const SHAFT_VERTEX = /* glsl */ `
  vec3 n = vec3( beamWay.x, 0.0, beamWay.y ), u = vec3( n.z, 0.0, - n.x );
  float ahead = ( position.z + 0.5 ) * beamWay.w;
  vec2 rim = 2.0 * position.xy * ( vec2( beamAt.w, beamWay.z ) + ${SPREAD.toFixed(2)} * beamWay.w );
  vec3 place = beamAt.xyz + u * rim.x + vec3( 0.0, rim.y - ${FALL.toFixed(2)} * ahead, 0.0 ) + n * ahead;
  vLight *= 1.0 - smoothstep( ${(0.7 * SHAFTS_END).toFixed(1)}, ${SHAFTS_END.toFixed(1)}, distance( beamAt.xyz, cameraPosition ) );`;

const SHAFT = (depth: string, night: string): string => /* glsl */ `
precision highp float;
${depth}
${night}
${DECLARED}
void main() {
  ${SIGHT}
  // In the window's own space: x along it, y up, z away from it. The shaft sinks; here it is straightened out.
  vec3 n = vec3( vWay.x, 0.0, vWay.y ), u = vec3( n.z, 0.0, - n.x ), eye = veilEye[ 3 ].xyz - vAt.xyz;
  vec3 o = vec3( dot( eye, u ), eye.y, dot( eye, n ) ), d = vec3( dot( way, u ), way.y, dot( way, n ) );
  o.y += ${FALL.toFixed(2)} * o.z;
  d.y += ${FALL.toFixed(2)} * d.z;
  d = mix( d, vec3( 1e-4 ), lessThan( abs( d ), vec3( 1e-4 ) ) );
  vec3 rim = vec3( vec2( vAt.w, vWay.z ) + ${SPREAD.toFixed(2)} * vWay.w, vWay.w );
  vec3 a = ( vec3( - rim.xy, 0.0 ) - o ) / d, b = ( rim - o ) / d;
  vec3 low = min( a, b ), high = max( a, b );
  float start = max( max( low.x, max( low.y, low.z ) ), 0.0 ), end = min( min( high.x, min( high.y, high.z ) ), solid );
  if ( end <= start ) discard;
  float part = ( end - start ) / float( LOOKS ), sum = 0.0;
  for ( int i = 0; i < LOOKS; i ++ ) {
    vec3 p = o + d * ( start + part * ( float( i ) + 0.5 ) );
    float soft = 0.05 + ${SPREAD.toFixed(2)} * p.z; // its edges blur on the way
    vec2 inside = smoothstep( vec2( - soft ), vec2( soft ), vec2( vAt.w, vWay.z ) - abs( p.xy ) );
    // What stands in the window parts the light into rays.
    float ray = textureLod( surfSheet, vec2( 0.085 * p.x / ( 1.0 + 0.3 * p.z / vAt.w ) + 0.13 * vAt.x, 0.7 * vAt.z ), 1.0 ).r;
    float fade = 1.0 - p.z / vWay.w;
    sum += inside.x * inside.y * fade * fade / ( 1.0 + 0.7 * p.z ) * clamp( 1.0 + 2.6 * ( ray - 0.5 ), 0.35, 1.8 );
  }
  gl_FragColor = vec4( vLight * ( sum * part ), 0.0 );
}`;

const PARTS = ['beamAt', 'beamLight', 'beamWay'] as const;
const seen = new Matrix4();
const frustum = new Frustum();

/** Many copies of a body, of which those in view are drawn. */
class Bodies extends Mesh<InstancedBufferGeometry, ShaderMaterial> {
  private readonly cells = new Map<string, { readonly ball: Sphere; readonly rows: number[]; on: boolean }>();

  /** `rows`: three times four numbers for each copy, that go to its PARTS. */
  constructor(body: BufferGeometry, material: ShaderMaterial, private readonly rows: readonly (readonly number[])[], private readonly end = Infinity) {
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(body.getIndex());
    geometry.setAttribute('position', body.getAttribute('position'));
    for (const name of PARTS) geometry.setAttribute(name, new InstancedBufferAttribute(new Float32Array(4 * rows.length), 4));
    geometry.instanceCount = 0;
    super(geometry, material);
    this.name = material.name;
    this.frustumCulled = false;
    rows.forEach(([x, y, z], n) => {
      const key = `${Math.floor(x! / CELL)},${Math.floor(z! / CELL)}`;
      const cell = this.cells.get(key) ?? { ball: new Sphere(new Vector3(), -1), rows: [], on: false };
      this.cells.set(key, cell);
      cell.ball.expandByPoint(new Vector3(x, y, z));
      cell.rows.push(n);
    });
    for (const { ball } of this.cells.values()) ball.radius += 6; // as far as a light shows
  }

  /** Choose what is in view of a camera, before drawing. */
  look(eye: PerspectiveCamera): void {
    frustum.setFromProjectionMatrix(seen.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse));
    let news = false;
    for (const cell of this.cells.values()) {
      const on = frustum.intersectsSphere(cell.ball) && cell.ball.distanceToPoint(eye.position) < this.end;
      news ||= on !== cell.on;
      cell.on = on;
    }
    if (!news) return;
    const parts = PARTS.map((name) => this.geometry.getAttribute(name) as InstancedBufferAttribute);
    let at = 0;
    for (const { on, rows } of this.cells.values()) {
      if (!on) continue;
      for (const n of rows) {
        const row = this.rows[n]!;
        for (let k = 0; k < 12; k += 1) parts[k >> 2]!.array[4 * at + (k & 3)] = row[k]!;
        at += 1;
      }
    }
    for (const part of parts) {
      part.clearUpdateRanges();
      part.addUpdateRange(0, 4 * at);
      part.needsUpdate = true;
    }
    this.geometry.instanceCount = at;
    this.visible = at > 0;
  }
}

/** How far a window's shaft shows, in metres. */
const throwOf = ({ kind, colour, tall }: Lamp): number =>
  kind === 'stained' ? 5.5 : kind === 'home' || kind === 'plain' ? 1.7 : MathUtils.clamp(1.4 + 0.13 * colour.r + 0.5 * tall, 2, 4.2);

export class Beams {
  readonly scene = new Scene();
  private readonly bodies: readonly Bodies[];

  /** `pars`: GLSL that reads the depth and the night (occlusion.ts, night.ts), and `uniforms` for it and for the veil. */
  constructor(lamps: readonly Lamp[], pars: { depth: string; night: string }, uniforms: Record<string, IUniform>) {
    const bells = lamps.filter(({ half }) => half === 0);
    const shafts = lamps.filter(({ half, tall }) => half > 0 && tall > 0);
    const light = ({ own, turn }: Lamp, share: number): number[] => [own.r * share, own.g * share, own.b * share, turn];
    const material = (name: string, vertex: string, fragmentShader: string): ShaderMaterial =>
      new ShaderMaterial({
        name,
        uniforms,
        vertexShader: VERTEX(pars.night, vertex),
        fragmentShader,
        defines: { STEP: 2, LOOKS: 6 },
        side: BackSide, // so that it still shows when the camera is inside
        depthTest: false,
        depthWrite: false,
        transparent: true,
        blending: CustomBlending, // adds its light, and leaves alone how much the mist lets through
        blendSrc: OneFactor,
        blendDst: OneFactor,
        blendSrcAlpha: ZeroFactor,
        blendDstAlpha: OneFactor,
      });
    const ball = new IcosahedronGeometry(1.12, 1); // its faces, too, are outside the ball that the glow fills
    this.bodies = [
      new Bodies(ball, material('LampBells', BELL_VERTEX, BELL(pars.depth, pars.night)), bells.map((lamp) => {
        const { at, kind, way, reach } = lamp;
        const cone = way.y < -0.5 ? 1 : kind === 'bulbs' ? 0 : MathUtils.clamp((reach - 4) / 5, 0.3, 0.92);
        return [at.x, at.y, at.z, MathUtils.clamp(0.55 * reach, 1.4, 5.4), ...light(lamp, kind === 'bulbs' ? 1.9 : 1), 0, -1, 0, cone];
      })),
      new Bodies(new BoxGeometry(1, 1, 1), material('WindowShafts', SHAFT_VERTEX, SHAFT(pars.depth, pars.night)), shafts.map((lamp) => {
        const { at, half, way, tall } = lamp;
        return [at.x, at.y, at.z, half, ...light(lamp, 1.35), way.x, way.z, tall, throwOf(lamp)];
      }), SHAFTS_END),
    ];
    this.scene.add(...this.bodies);
  }

  /** Before drawing: choose the lights in view of a camera. */
  look(eye: PerspectiveCamera): void {
    for (const body of this.bodies) body.look(eye);
  }

  /** As in veil.ts: a texel for so many pixels each way, and looks along a line of sight. */
  setLevel(step: number, looks: number): void {
    for (const { material } of this.bodies) {
      Object.assign(material.defines, { STEP: Math.max(1, step), LOOKS: looks });
      material.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const { geometry, material } of this.bodies) for (const thing of [geometry, material]) thing.dispose();
  }
}
