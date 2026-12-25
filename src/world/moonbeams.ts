/**
 * Moonbeams (look step 11), High only. The moon shines through gaps in the clouds: beams slant down into the
 * haze over the streets, and they end where a house stands in their way.
 *
 * A line of sight that crossed several beams would only see their average. So the gaps lie in line with the
 * view: every pixel looks along one beam, or along the dark between two.
 *
 * Along every line of sight through the haze, a few places ask the shadow map of moon.ts whether the moon
 * shines there. Neighbouring texels ask at different places, 4 by 4 of them; then it is smoothed, but never
 * across an edge. The result is one number: how many metres of bright haze there are in front of a pixel.
 *
 * Only the haze shows the beams. The ground under them is lit evenly: no spots wander over the snow. Against black
 * water they would look like scratches, so there are none above it, and from high above they fade.
 */
import { HalfFloatType, NearestFilter, RGFormat, ShaderMaterial, WebGLRenderTarget, type IUniform, type Texture, type WebGLRenderer } from 'three';
import { drawFull } from '../core/fullScreen';
import { DEPTH_PARS, DepthSmoother } from '../core/occlusion';
import { MOON_DEPTH } from './moon';
import { NIGHT_PARS } from './night';

/** The haze gets half as thick every so many metres up, and nothing of it shows above the top. */
const THIN = 7;
const TOP = 24;
/** Metres from one gap in the clouds to the next, about. */
const APART = 19;
/** They are all there up to so many metres from the camera, and gone beyond. */
const SEEN = [150, 300] as const;

const LOOK = /* glsl */ `
precision highp float;
${DEPTH_PARS}
${MOON_DEPTH}
${NIGHT_PARS}
uniform mat4 veilEye;
uniform vec2 veilTexel;
uniform sampler2D moonDepth;
uniform mat4 moonMatrix;
uniform vec4 veilField; // where there is haze: x and z of two corners
uniform vec4 veilAcross; // the way across the beams, square to the view; w: how far away the place in focus is
uniform sampler2D waterChart;
uniform vec4 waterRect;
void main() {
  ivec2 at = ivec2( gl_FragCoord.xy ) * STEP + STEP / 2;
  float metres = depthMetres( texelFetch( depthMap, min( at, textureSize( depthMap, 0 ) - 1 ), 0 ).r );
  vec3 from = veilEye[ 3 ].xyz, ray = mat3( veilEye ) * depthPlace( ( vec2( at ) + 0.5 ) * veilTexel, 1.0 );
  float longer = length( ray );
  float steep = abs( ray.y ) < 1e-3 ? 1e-3 : ray.y;
  float a = ( ${TOP.toFixed(1)} - from.y ) / steep, b = - from.y / steep;
  vec2 flat_ = mix( ray.xz, vec2( 1e-4 ), lessThan( abs( ray.xz ), vec2( 1e-4 ) ) );
  vec2 one = ( veilField.xy - from.xz ) / flat_, two = ( veilField.zw - from.xz ) / flat_;
  vec2 into = min( one, two ), out_ = max( one, two );
  float start = max( max( min( a, b ), 0.0 ), max( into.x, into.y ) ), end = min( min( max( a, b ), metres ), min( out_.x, out_.y ) );
  end = min( end, start + 110.0 / longer );
  float sum = 0.0;
  if ( end > start && start * longer < ${SEEN[1].toFixed(1)} ) {
    ivec2 cell = ivec2( gl_FragCoord.xy ) & 3, size = textureSize( moonDepth, 0 );
    float first = ( float( ( cell.x * 5 + cell.y * 4 ) & 15 ) + 0.5 ) / 16.0, part = ( end - start ) / float( BEAM_LOOKS );
    for ( int i = 0; i < BEAM_LOOKS; i ++ ) {
      vec3 place = from + ray * ( start + part * ( float( i ) + first ) );
      vec3 spot = ( moonMatrix * vec4( place, 1.0 ) ).xyz;
      bool outside = min( min( spot.x, spot.y ), 1.0 - max( spot.x, spot.y ) ) <= 0.0;
      if ( outside || spot.z < moonMeets( moonDepth, ivec2( spot.xy * vec2( size ) ) ) ) {
        vec2 rim = min( place.xz - veilField.xy, veilField.zw - place.xz );
        float land = 1.0 - smoothstep( - 4.0, 4.0, textureLod( waterChart, ( place.xz - waterRect.xy ) * waterRect.zw, 0.0 ).b );
        sum += land * smoothstep( 0.0, 8.0, min( rim.x, rim.y ) ) * exp2( - max( place.y, 0.0 ) / ${THIN.toFixed(1)} );
      }
    }
    // Where along that way are the gaps? They stay with the city when the camera moves, and drift slowly.
    float s = dot( from + ray * veilAcross.w, veilAcross.xyz ) + 0.02 * nightMist.w;
    // Every beam is a bundle of rays.
    float rays = textureLod( surfSheet, vec2( s / 43.0, 0.43 ), 3.0 ).r + 0.6 * textureLod( surfSheet, vec2( s / 17.0, 0.81 ), 3.0 ).b - 0.8;
    s /= ${APART.toFixed(1)};
    float beam = 0.0;
    for ( int i = 0; i < 2; i ++ ) {
      float id = floor( s - 0.5 ) + float( i );
      vec3 lot = fract( ( id + 71.0 ) * vec3( 0.7549, 0.5698, 0.4302 ) );
      float off = ( s - id - 0.5 - 0.4 * ( lot.x - 0.5 ) ) / mix( 0.1, 0.2, lot.y );
      beam += mix( 0.45, 1.0, lot.z ) * exp( - off * off );
    }
    // And the haze is thicker here and thinner there, so that no beam runs all across the picture.
    float mid = mix( start, end, 0.6 );
    vec3 half_ = from + ray * mid;
    float haze = textureLod( surfSheet, ( half_.xz - vec2( 0.8, - 0.6 ) * 0.3 * nightMist.w ) / 83.0, 3.0 ).r + 0.5 * textureLod( surfSheet, half_.zx / 37.0, 2.5 ).b - 0.75;
    sum *= part * longer * nightClear( longer * mid ) * ( 1.0 - smoothstep( ${SEEN[0].toFixed(1)}, ${SEEN[1].toFixed(1)}, longer * mid ) ) * beam * smoothstep( - 0.3, 0.26, haze ) * smoothstep( - 0.1, 0.16, rays );
  }
  gl_FragColor = vec4( sum, metres, 0.0, 1.0 );
}`;

const target = (): WebGLRenderTarget => new WebGLRenderTarget(1, 1, { type: HalfFloatType, format: RGFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false });

export class Moonbeams {
  private readonly rough = target();
  private readonly spare = target();
  private readonly smoother = new DepthSmoother();
  private readonly look: ShaderMaterial;

  constructor(uniforms: Record<string, IUniform>) {
    this.look = new ShaderMaterial({ name: 'Moonbeams', fragmentShader: LOOK, uniforms, defines: { STEP: 2, BEAM_LOOKS: 12 } });
  }

  /** R: metres of bright haze. */
  get texture(): Texture {
    return this.rough.texture;
  }

  setLevel(step: number, looks: number): void {
    Object.assign(this.look.defines, { STEP: Math.max(1, step), BEAM_LOOKS: Math.max(1, looks) });
    this.look.needsUpdate = true;
  }

  setSize(width: number, height: number): void {
    this.rough.setSize(width, height);
    this.spare.setSize(width, height);
  }

  render(renderer: WebGLRenderer): void {
    drawFull(renderer, this.look, this.rough);
    this.smoother.run(renderer, this.rough, this.spare);
  }

  dispose(): void {
    for (const thing of [this.rough, this.spare, this.smoother, this.look]) thing.dispose();
  }
}
