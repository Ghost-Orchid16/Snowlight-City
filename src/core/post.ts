/**
 * From the drawn city to the picture on the screen (docs/SPEC.md 4). In this order:
 *
 * 1. The city, in linear light and without an upper limit, with four samples to a pixel (the cut-out twigs
 *    and railings need them for smooth edges).
 * 2. The fine contact shade on it (occlusion.ts, High only), and then what hangs in the air (layers.ts).
 * 3. The lens: a glow round what is brighter than snow can be, and the tilted focus (tiltShift.ts).
 * 4. The look of the photograph (grade.ts).
 */
import { BlendFunction, BloomEffect, EffectComposer, EffectPass, Pass, RenderPass, type Effect } from 'postprocessing';
import { HalfFloatType, MathUtils, ShaderMaterial, type PerspectiveCamera, type Scene, type Texture, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import type { QualityPreset } from '../config/quality';
import { drawFull } from './fullScreen';
import { Grade } from './grade';
import { AIR_UNIFORMS, LAYER } from './layers';
import { DEPTH_PARS, lensOf, Occlusion, OCCLUSION_PARS } from './occlusion';
import { TiltShift } from './tiltShift';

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
    uniforms: { ...AIR_UNIFORMS, picture: { value: null }, occlusionMap: { value: this.occlusion.texture } },
  });
  private contact = false;
  private tall = 1;

  constructor(private readonly city: Scene, private readonly eye: PerspectiveCamera) {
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
    AIR_UNIFORMS.depthMap.value = depth;
  }

  override setSize(width: number, height: number): void {
    this.tall = height;
    this.occlusion.setSize(width, height);
  }

  override render(renderer: WebGLRenderer, from: WebGLRenderTarget, to: WebGLRenderTarget | null): void {
    const { eye } = this;
    lensOf(eye, AIR_UNIFORMS.depthLens.value);
    if (this.contact) this.occlusion.render(renderer, AIR_UNIFORMS.depthMap.value!, eye, this.tall);
    this.material.uniforms.picture!.value = from.texture;
    drawFull(renderer, this.material, to);
    // Now the air itself, straight onto that picture.
    const { autoClear, shadowMap } = renderer;
    const { mask } = eye.layers;
    const { autoUpdate } = shadowMap;
    renderer.autoClear = false;
    shadowMap.autoUpdate = false;
    eye.layers.set(LAYER.air);
    renderer.setRenderTarget(to);
    renderer.render(this.city, eye);
    eye.layers.mask = mask;
    shadowMap.autoUpdate = autoUpdate;
    renderer.autoClear = autoClear;
  }

  override dispose(): void {
    this.occlusion.dispose();
    this.material.dispose();
    super.dispose();
  }
}

export class Post {
  private readonly composer: EffectComposer;
  private readonly air: AirPass;
  private readonly tilt = new TiltShift();
  /** Snow under a lamp stays below the threshold: only what gives light itself is brighter. */
  private readonly bloom = new BloomEffect({ blendFunction: BlendFunction.ADD, mipmapBlur: true, luminanceThreshold: 1.25, luminanceSmoothing: 1.4, intensity: 0.62, radius: 0.72, levels: 7 });
  private readonly grade = new Grade();
  private look: EffectPass | null = null;
  private parts = '';

  constructor(renderer: WebGLRenderer, scene: Scene, private readonly camera: PerspectiveCamera) {
    this.composer = new EffectComposer(renderer, { multisampling: 4, frameBufferType: HalfFloatType });
    this.composer.outputBuffer.samples = 0; // only full-screen pictures go in there
    this.air = new AirPass(scene, camera);
    camera.layers.enable(LAYER.water);
    this.composer.addPass(new RenderPass(scene, camera));
    this.composer.addPass(this.air);
  }

  applyPreset(preset: QualityPreset, showContact = false): void {
    this.air.setContact(preset.ambientOcclusion || showContact, showContact);
    const parts = `${preset.tiltShift},${preset.bloom}`;
    if (parts === this.parts) return;
    this.parts = parts;
    if (this.look) this.composer.removePass(this.look);
    const effects: Effect[] = [this.grade];
    if (preset.bloom) effects.unshift(this.bloom);
    if (preset.tiltShift) effects.unshift(this.tilt);
    this.look = new EffectPass(this.camera, ...effects);
    this.look.dithering = true;
    this.composer.addPass(this.look);
  }

  /** `focus`: how far away the place is that the camera looks at, in metres. */
  setFocus(focus: number): void {
    this.tilt.setView(2 * focus * Math.tan(MathUtils.degToRad(this.camera.fov / 2)));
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
