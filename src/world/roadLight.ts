/**
 * The light that moving things throw on the ground (docs/SPEC.md 6): headlights, tail lamps, the beacons of
 * a plough, the colours of a traffic light. There is no real lamp in the scene. They are painted as soft
 * spots on one picture of the ground from above, which moves along with the camera, and everything low
 * enough takes light from it: road, snow, kerbs, boots and bumpers. Its alpha channel is the other half: the
 * soft shade under cars and people.
 */
import {
  AddEquation,
  Camera,
  CustomBlending,
  DataTexture,
  DoubleSide,
  DynamicDrawUsage,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  BufferAttribute,
  LinearFilter,
  Mesh,
  OneFactor,
  RGBAFormat,
  ShaderMaterial,
  Vector4,
  WebGLRenderTarget,
  type IUniform,
  type Texture,
  type WebGLRenderer,
} from 'three';

const dark = new DataTexture(new Uint8Array(4), 1, 1);
dark.needsUpdate = true;

const uniforms = {
  roadGlow: { value: dark as Texture },
  /** The corner (x, z) of what it shows, and one over its size. */
  roadGlowField: { value: new Vector4(0, 0, 0, 0) },
};
export const ROAD_LIGHT_UNIFORMS: Readonly<Record<string, IUniform>> = uniforms;

export const ROAD_LIGHT_PARS = /* glsl */ `
#if CITY > 0
uniform sampler2D roadGlow;
uniform vec4 roadGlowField;
vec4 roadGlowAt( vec2 at ) {
  vec2 uv = ( at - roadGlowField.xy ) * roadGlowField.zw;
  float rim = min( min( uv.x, uv.y ), min( 1.0 - uv.x, 1.0 - uv.y ) );
  return rim <= 0.0 ? vec4( 0.0 ) : textureLod( roadGlow, uv, 0.0 ) * smoothstep( 0.0, 0.03, rim );
}
#endif
`;

/** On a surface, after the lamps. `world`: its name for the place that a pixel shows, `normal`: which way it faces there. */
export const roadLit = (world: string, normal: string): string => /* glsl */ `
#if CITY > 0
{
  float high = ${world}.y;
  if ( high < 2.2 ) {
    vec4 glow = roadGlowAt( ${world}.xz );
    float shade = 1.0 - min( glow.a, 0.85 ) * ( 1.0 - smoothstep( 0.06, 0.3, high ) );
    reflectedLight.directDiffuse *= shade;
    reflectedLight.indirectDiffuse *= shade;
    reflectedLight.directSpecular *= shade;
    reflectedLight.indirectSpecular *= shade;
    // What stands up gets a little less, and the higher the less.
    reflectedLight.directDiffuse += glow.rgb * ( mix( 0.55, 1.0, max( ${normal}.y, 0.0 ) ) * ( 1.0 - smoothstep( 0.35, 2.2, high ) ) ) * material.diffuseContribution;
  }
}
#endif
`;

/** What a spot looks like. */
export const enum Spot {
  /** Round, brightest in the middle. */
  round,
  /** The two beams of a car, from its lamps on. */
  beams,
  /** A box with soft edges. */
  box,
}

const MOST = 2048;

const VERTEX = /* glsl */ `
attribute vec4 spot; // its middle, and which way it looks
attribute vec4 shape; // half as long, half as wide, kind
attribute vec4 colour; // and shade
uniform vec4 roadGlowField;
varying vec4 vColour;
varying vec2 vAt;
varying vec3 vShape;
void main() {
  vAt = position.xy;
  vShape = shape.xyz;
  vColour = colour;
  vec2 at = spot.xy + spot.zw * position.y * shape.x + vec2( - spot.w, spot.z ) * position.x * shape.y;
  gl_Position = vec4( ( at - roadGlowField.xy ) * roadGlowField.zw * 2.0 - 1.0, 0.0, 1.0 );
}`;

const FRAGMENT = /* glsl */ `
varying vec4 vColour;
varying vec2 vAt;
varying vec3 vShape;
float beam( float off, float far ) {
  float wide = 0.36 + 0.17 * far;
  float a = off / wide;
  return exp( - a * a );
}
void main() {
  float light;
  if ( vShape.z < 0.5 ) {
    light = max( 1.0 - dot( vAt, vAt ), 0.0 );
    light *= light;
  } else if ( vShape.z < 1.5 ) {
    float far = ( 0.5 + 0.5 * vAt.y ) * 2.0 * vShape.x, off = vAt.x * vShape.y;
    light = 0.5 * ( beam( off - 0.62, far ) + beam( off + 0.62, far ) );
    light *= smoothstep( 0.0, 1.8, far ) / ( 1.0 + far * far / 30.0 ) * ( 1.0 - smoothstep( 0.6, 1.0, 0.5 + 0.5 * vAt.y ) );
    light *= 1.0 - smoothstep( 0.8, 1.0, abs( vAt.x ) );
  } else {
    vec2 rim = 1.0 - smoothstep( vec2( 0.55, 0.78 ), vec2( 1.0 ), abs( vAt ) );
    light = rim.x * rim.y;
  }
  gl_FragColor = vColour * light;
}`;

export class RoadLight {
  private target: WebGLRenderTarget;
  private readonly shape = new InstancedBufferGeometry();
  private readonly spots = new InstancedBufferAttribute(new Float32Array(4 * MOST), 4).setUsage(DynamicDrawUsage);
  private readonly shapes = new InstancedBufferAttribute(new Float32Array(4 * MOST), 4).setUsage(DynamicDrawUsage);
  private readonly colours = new InstancedBufferAttribute(new Float32Array(4 * MOST), 4).setUsage(DynamicDrawUsage);
  private readonly mesh: Mesh;
  private readonly camera = new Camera();
  private count = 0;

  constructor(private readonly renderer: WebGLRenderer, size: number) {
    this.shape.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    this.shape.setIndex([0, 1, 2, 0, 2, 3]);
    this.shape.setAttribute('spot', this.spots);
    this.shape.setAttribute('shape', this.shapes);
    this.shape.setAttribute('colour', this.colours);
    this.mesh = new Mesh(
      this.shape,
      new ShaderMaterial({ name: 'RoadLight', uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneFactor, depthTest: false, depthWrite: false, transparent: true, side: DoubleSide }),
    );
    this.mesh.frustumCulled = false;
    this.target = this.make(size);
  }

  private make(size: number): WebGLRenderTarget {
    const target = new WebGLRenderTarget(size, size, { format: RGBAFormat, type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
    target.texture.name = 'RoadLight';
    uniforms.roadGlow.value = target.texture;
    return target;
  }

  setSize(size: number): void {
    if (this.target.width === size) return;
    this.target.dispose();
    this.target = this.make(size);
  }

  /** Look at the ground round (x, z), so many metres across: before any spots are added. */
  look(x: number, z: number, wide: number): void {
    const texel = wide / this.target.width;
    const snap = (v: number): number => Math.round(v / texel) * texel;
    uniforms.roadGlowField.value.set(snap(x) - 0.5 * wide, snap(z) - 0.5 * wide, 1 / wide, 1 / wide);
  }

  /** One spot of light or shade: its middle, the turn it looks to, half its length and width, colour and shade. */
  add(kind: Spot, x: number, z: number, turn: number, long: number, wide: number, r: number, g: number, b: number, shade = 0): void {
    const field = uniforms.roadGlowField.value;
    const [u, v, rim] = [(x - field.x) * field.z, (z - field.y) * field.w, (long + wide) * field.z];
    if (this.count === MOST || u < -rim || v < -rim || u > 1 + rim || v > 1 + rim) return;
    const at = 4 * this.count;
    this.spots.array.set([x, z, Math.sin(turn), Math.cos(turn)], at);
    this.shapes.array.set([long, wide, kind, 0], at);
    this.colours.array.set([r, g, b, shade], at);
    this.count += 1;
  }

  /** Paint all of them. */
  draw(): void {
    const { renderer, target } = this;
    this.shape.instanceCount = this.count;
    for (const attribute of [this.spots, this.shapes, this.colours]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, 4 * this.count);
      attribute.needsUpdate = true;
    }
    const before = renderer.getRenderTarget();
    const { autoClear } = renderer;
    const alpha = renderer.getClearAlpha();
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    renderer.setClearAlpha(0);
    renderer.clear(true, false, false);
    renderer.render(this.mesh, this.camera);
    renderer.setClearAlpha(alpha);
    renderer.autoClear = autoClear;
    renderer.setRenderTarget(before);
    this.count = 0;
  }
}
