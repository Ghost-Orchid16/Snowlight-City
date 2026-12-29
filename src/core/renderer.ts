/**
 * The shared WebGL renderer (docs/SPEC.md §3, §12).
 * WebGLRenderer (not WebGPU) for older laptops and phones. AgX tone mapping keeps snow white
 * instead of grey. Frame stats are accumulated across all passes of a frame, so that draw-call
 * counts include the shadow map, reflections and the effects of post.ts.
 */
import { AgXToneMapping, PCFShadowMap, SRGBColorSpace, WebGLRenderer } from 'three';
import { pixelRatioFor, type QualityPreset } from '../config/quality';

export interface FrameStats {
  drawCalls: number;
  triangles: number;
  points: number;
  lines: number;
  geometries: number;
  textures: number;
  programs: number;
}

export class Renderer {
  readonly three: WebGLRenderer;
  private preset: QualityPreset;
  private last: FrameStats = { drawCalls: 0, triangles: 0, points: 0, lines: 0, geometries: 0, textures: 0, programs: 0 };
  private readonly resizeListeners = new Set<(width: number, height: number) => void>();

  /** `smooth`: smooth the edges on the screen itself. Not needed when post.ts puts the picture there. */
  constructor(readonly canvas: HTMLCanvasElement, preset: QualityPreset, smooth: boolean) {
    this.preset = preset;
    this.three = new WebGLRenderer({
      canvas,
      antialias: smooth,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    this.three.outputColorSpace = SRGBColorSpace;
    this.three.toneMapping = AgXToneMapping;
    this.three.toneMappingExposure = 1;
    this.three.shadowMap.enabled = true;
    this.three.shadowMap.type = PCFShadowMap;
    this.three.info.autoReset = false;
    // three adds up the textures of both halves of a shader, and warns every frame when the sum is above the limit of
    // one half. The limit of the sum is the combined one.
    const gl = this.three.getContext();
    this.three.capabilities.maxTextures = gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS);
    this.applyPreset(preset);
    this.resize();
    window.addEventListener('resize', this.resize);
  }

  get quality(): QualityPreset {
    return this.preset;
  }

  /** How far things are drawn in full detail, and in the light version, on a picture of this size (src/world/chunks.ts). */
  get reach(): QualityPreset['reach'] {
    const [full, light] = this.preset.reach;
    const tall = this.canvas.height / 1000;
    return [full * tall, light * tall];
  }

  /** `scale`: draw the picture smaller than the preset says (1: as it says). */
  applyPreset(preset: QualityPreset, scale = 1): void {
    this.preset = preset;
    this.three.setPixelRatio(pixelRatioFor(preset, scale));
    this.resize();
  }

  onResize(listener: (width: number, height: number) => void): () => void {
    this.resizeListeners.add(listener);
    listener(this.width, this.height);
    return () => this.resizeListeners.delete(listener);
  }

  get width(): number {
    return this.canvas.clientWidth || window.innerWidth;
  }

  get height(): number {
    return this.canvas.clientHeight || window.innerHeight;
  }

  readonly resize = (): void => {
    const w = this.width;
    const h = this.height;
    this.three.setSize(w, h, false);
    for (const listener of this.resizeListeners) listener(w, h);
  };

  /** Call once at the start of each frame, before any render pass. */
  beginFrame(): void {
    this.three.info.reset();
  }

  /** Call once after the last render pass of the frame. */
  endFrame(): void {
    const info = this.three.info;
    this.last = {
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      points: info.render.points,
      lines: info.render.lines,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      programs: info.programs?.length ?? 0,
    };
  }

  /** Stats of the last completed frame. */
  stats(): FrameStats {
    return { ...this.last };
  }

  dispose(): void {
    window.removeEventListener('resize', this.resize);
    this.three.dispose();
  }
}
