/**
 * The blur of a tilted lens (docs/SPEC.md 4): the upper and lower part of the picture are out of focus,
 * more so the closer the camera is, which is what makes a real street look like a model of one.
 *
 * It is a real lens blur and not a soft copy laid over the sharp picture: every place spreads into a disc,
 * so that lamps and bulbs turn into the round spots that they are in a photograph. The disc is gathered at
 * half the size, from a copy with smaller levels, so few looks are enough and nothing breaks up into dots:
 * the smaller the disc, the fewer.
 */
import { Effect, EffectAttribute } from 'postprocessing';
import { LinearFilter, LinearMipmapLinearFilter, ShaderMaterial, Uniform, Vector2, Vector3, WebGLRenderTarget, type Texture, type WebGLRenderer } from 'three';
import { drawFull } from './fullScreen';
import { GRAIN, LIGHT } from './layers';

/** The sharp band across the middle: how far it reaches up and down (shares of half the height). */
const SHARP = 0.4;
const TAPS = 26; // for the widest discs
/** Radians from one look to the next: so they lie evenly spread over the disc. */
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

const BLUR = /* glsl */ `
// How wide the disc is at a height of the picture (0 to 1): a share of the picture's height.
float tiltWidth( float y, vec3 tilt ) {
  float off = clamp( ( abs( 2.0 * ( y - tilt.z ) ) - ${SHARP.toFixed(2)} ) / ${(1 - SHARP).toFixed(2)}, 0.0, 1.0 );
  return tilt.x * off * off * ( 1.6 - 0.6 * off );
}
`;

const HALVE = /* glsl */ `
uniform sampler2D picture;
varying vec2 vUv;
${GRAIN}
void main() {
  vec2 texel = 1.0 / vec2( textureSize( picture, 0 ) );
  vec3 sum = vec3( 0.0 );
  for ( int i = 0; i < 4; i ++ ) sum += textureLod( picture, vUv + texel * ( vec2( i & 1, i >> 1 ) - 0.5 ) * 1.5, 0.0 ).rgb;
  gl_FragColor = vec4( lightGrain( min( 0.25 * sum, vec3( 24.0 ) ) ), 1.0 );
}`;

const GATHER = /* glsl */ `
uniform sampler2D small;
uniform vec3 tilt; // widest disc (share of the height), width over height of the picture, the middle of the sharp band
varying vec2 vUv;
${BLUR}
${GRAIN}
void main() {
  float wide = tiltWidth( vUv.y, tilt );
  float pixels = wide * float( textureSize( small, 0 ).y );
  if ( pixels < 0.35 ) { gl_FragColor = textureLod( small, vUv, 0.0 ); return; }
  int taps = int( clamp( 5.0 + 3.0 * pixels * pixels, 6.0, ${TAPS.toFixed(1)} ) );
  float share = 1.0 / float( taps ), level = max( log2( 2.0 * pixels * sqrt( share ) ), 0.0 );
  vec3 sum = textureLod( small, vUv, level ).rgb;
  float weight = 1.0;
  vec2 way = vec2( 1.0, 0.0 );
  for ( int i = 1; i <= taps; i ++ ) {
    way = mat2( ${Math.cos(GOLDEN).toFixed(6)}, ${Math.sin(GOLDEN).toFixed(6)}, ${(-Math.sin(GOLDEN)).toFixed(6)}, ${Math.cos(GOLDEN).toFixed(6)} ) * way;
    float r = sqrt( float( i ) * share );
    vec2 off = wide * r * way / vec2( tilt.y, 1.0 );
    // Sharp things do not spill into the blur beside them.
    float reach = clamp( 1.0 + ( tiltWidth( vUv.y + off.y, tilt ) - wide * r ) * float( textureSize( small, 0 ).y ), 0.0, 1.0 );
    sum += reach * textureLod( small, vUv + off, level ).rgb;
    weight += reach;
  }
  gl_FragColor = vec4( lightGrain( sum / weight ), 1.0 );
}`;

const PUT = /* glsl */ `
uniform sampler2D tiltMap;
uniform vec3 tilt;
${BLUR}
void mainImage( const in vec4 inputColor, const in vec2 uv, out vec4 outputColor ) {
  float pixels = tiltWidth( uv.y, tilt ) * resolution.y;
  outputColor = vec4( mix( inputColor.rgb, texture2D( tiltMap, uv ).rgb, smoothstep( 0.6, 2.4, pixels ) ), 1.0 );
}`;

export class TiltShift extends Effect {
  private readonly tilt = new Vector3(0, 1, 0.5);
  private readonly small = new WebGLRenderTarget(1, 1, { ...LIGHT, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, depthBuffer: false });
  private readonly blurred = new WebGLRenderTarget(1, 1, { ...LIGHT, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  private readonly halve = new ShaderMaterial({ name: 'TiltHalve', fragmentShader: HALVE, uniforms: { picture: { value: null as Texture | null } } });
  private readonly gather = new ShaderMaterial({ name: 'TiltGather', fragmentShader: GATHER, uniforms: { small: { value: this.small.texture }, tilt: { value: this.tilt } } });

  readonly shaders = [this.halve, this.gather];

  constructor() {
    super('TiltShift', PUT, { attributes: EffectAttribute.CONVOLUTION });
    this.uniforms.set('tiltMap', new Uniform(this.blurred.texture));
    this.uniforms.set('tilt', new Uniform(this.tilt));
  }

  /** `tall`: how many metres of the city the picture shows from top to bottom, at the place in focus. */
  setView(tall: number): void {
    this.tilt.x = Math.min(0.0145, Math.max(0.006, 0.011 * (35 / tall) ** 0.6));
  }

  override setSize(width: number, height: number): void {
    const size = new Vector2(Math.max(1, Math.ceil(width / 2)), Math.max(1, Math.ceil(height / 2)));
    this.small.setSize(size.x, size.y);
    this.blurred.setSize(size.x, size.y);
    this.tilt.y = width / Math.max(1, height);
  }

  override update(renderer: WebGLRenderer, from: WebGLRenderTarget): void {
    this.halve.uniforms.picture!.value = from.texture;
    drawFull(renderer, this.halve, this.small);
    drawFull(renderer, this.gather, this.blurred);
  }

  override dispose(): void {
    for (const thing of [this.small, this.blurred, this.halve, this.gather]) thing.dispose();
    super.dispose();
  }
}
