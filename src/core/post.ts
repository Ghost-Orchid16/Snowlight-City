/**
 * From the drawn city to the picture on the screen (docs/SPEC.md 4). In this order:
 *
 * 1. The city, in linear light and without an upper limit, with four samples to a pixel (the cut-out twigs
 *    and railings need them for smooth edges).
 * 2. The fine contact shade on it (occlusion.ts, High only).
 * 3. The look of the photograph: tone mapping that keeps snow white.
 */
import { Effect, EffectComposer, EffectPass, Pass, RenderPass } from 'postprocessing';
import { HalfFloatType, ShaderMaterial, Vector4, type PerspectiveCamera, type Scene, type Texture, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import type { QualityPreset } from '../config/quality';
import { drawFull } from './fullScreen';
import { DEPTH_PARS, lensOf, Occlusion, OCCLUSION_PARS } from './occlusion';

const AIR = /* glsl */ `
${DEPTH_PARS}
${OCCLUSION_PARS}
uniform sampler2D picture;
varying vec2 vUv;
void main() {
  vec3 colour = texelFetch( picture, ivec2( gl_FragCoord.xy ), 0 ).rgb;
  #if CONTACT > 0
    float open = occlusionOpen( vUv, depthMetres( texelFetch( depthMap, ivec2( gl_FragCoord.xy ), 0 ).r ) );
    float bright = dot( colour, vec3( 0.2126, 0.7152, 0.0722 ) );
    // Less of it where moon or lamps shine, and none on what gives light itself.
    colour *= mix( 1.0, open, mix( 0.95, 0.5, smoothstep( 0.03, 0.4, bright ) ) * ( 1.0 - smoothstep( 0.9, 1.3, bright ) ) );
  #endif
  #if CONTACT == 2
    colour = vec3( 0.5 * open * open );
  #endif
  gl_FragColor = vec4( colour, 1.0 );
}`;

/** Everything between the solid city and the lens. */
class AirPass extends Pass {
  private readonly occlusion = new Occlusion();
  private readonly material = new ShaderMaterial({
    name: 'Air',
    fragmentShader: AIR,
    defines: { CONTACT: 0 },
    uniforms: { picture: { value: null }, depthMap: { value: null }, depthLens: { value: new Vector4() }, occlusionMap: { value: this.occlusion.texture } },
  });
  private contact = false;
  private tall = 1;

  constructor(private readonly eye: PerspectiveCamera) {
    super('AirPass');
    this.needsDepthTexture = true;
  }

  /** `alone`: show nothing but the shade (?contact). */
  setContact(on: boolean, alone: boolean): void {
    this.contact = on;
    this.material.defines.CONTACT = on ? (alone ? 2 : 1) : 0;
    this.material.needsUpdate = true;
  }

  override setDepthTexture(depth: Texture | null): void {
    this.material.uniforms.depthMap!.value = depth;
  }

  override setSize(width: number, height: number): void {
    this.tall = height;
    this.occlusion.setSize(width, height);
  }

  override render(renderer: WebGLRenderer, from: WebGLRenderTarget, to: WebGLRenderTarget | null): void {
    const { uniforms } = this.material;
    lensOf(this.eye, uniforms.depthLens!.value as Vector4);
    if (this.contact) this.occlusion.render(renderer, uniforms.depthMap!.value as Texture, this.eye, this.tall);
    uniforms.picture!.value = from.texture;
    drawFull(renderer, this.material, to);
  }

  override dispose(): void {
    this.occlusion.dispose();
    this.material.dispose();
    super.dispose();
  }
}

const GRADE = /* glsl */ `
#include <tonemapping_pars_fragment>
void mainImage( const in vec4 inputColor, const in vec2 uv, out vec4 outputColor ) {
  outputColor = vec4( AgXToneMapping( inputColor.rgb ), 1.0 );
}`;

class Grade extends Effect {
  constructor() {
    super('Grade', GRADE);
  }
}

export class Post {
  private readonly composer: EffectComposer;
  private readonly air: AirPass;

  constructor(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) {
    this.composer = new EffectComposer(renderer, { multisampling: 4, frameBufferType: HalfFloatType });
    this.composer.outputBuffer.samples = 0; // only full-screen pictures go in there
    this.air = new AirPass(camera);
    const look = new EffectPass(camera, new Grade());
    look.dithering = true;
    this.composer.addPass(new RenderPass(scene, camera));
    this.composer.addPass(this.air);
    this.composer.addPass(look);
  }

  applyPreset(preset: QualityPreset, showContact = false): void {
    this.air.setContact(preset.ambientOcclusion || showContact, showContact);
  }

  setSize(width: number, height: number): void {
    this.composer.setSize(width, height, false);
  }

  render(dt: number): void {
    this.composer.render(dt);
  }

  dispose(): void {
    this.composer.dispose();
  }
}
