/**
 * The water of the city (look steps 8 and 9): one flat sheet for all of it, at WATER_LEVEL. Snowy banks
 * and quays rise out of it and hide the rest. waterShader.ts draws ice and river on it from the chart of
 * their shores.
 */
import { DataTexture, DataUtils, Mesh, MeshStandardMaterial, PlaneGeometry, RGBAFormat, HalfFloatType, Vector4, type IUniform, type Texture, type Vector4Tuple, type WebGLRenderer } from 'three';
import { LAYER } from '../core/layers';
import { rippleSheet } from './ripples';
import { WATER_LEVEL, type Shore } from './shore';

/** Without a chart it is a long way to any water. */
const dry = new DataTexture(new Uint16Array([0, 0, DataUtils.toHalfFloat(-100), 0]), 1, 1, RGBAFormat, HalfFloatType);
dry.needsUpdate = true;

const uniforms = {
  waterChart: { value: dry as Texture },
  waterRect: { value: new Vector4() },
  waterRipples: { value: null } as IUniform<Texture | null>,
  /** 1: the river runs; 0: it lies still, without its flow map (for pictures with and without). */
  waterRuns: { value: 1 },
};

export const WATER_UNIFORMS: Readonly<Record<string, IUniform>> = uniforms;

/** Let the river run (1), or not (0). */
export function setFlow(share: number): void {
  uniforms.waterRuns.value = share;
}

/** All the water inside a rectangle (x, z, width, depth). `texels`: to a metre of its chart. The material gets its look in surfaces.ts. */
export function makeWater(renderer: WebGLRenderer, shore: Shore, rect: Vector4Tuple, texels?: number): Mesh {
  const [x, z, wide, deep] = rect;
  uniforms.waterChart.value.dispose();
  uniforms.waterChart.value = shore.chart(rect, texels);
  uniforms.waterRect.value.set(x, z, 1 / wide, 1 / deep);
  uniforms.waterRipples.value = rippleSheet(renderer);
  const geometry = new PlaneGeometry(wide, deep).rotateX(-Math.PI / 2).translate(x + wide / 2, WATER_LEVEL, z + deep / 2);
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ name: 'M_Water', color: 0xffffff, roughness: 0.5, metalness: 0 }));
  mesh.name = 'Water';
  mesh.layers.set(LAYER.water);
  mesh.renderOrder = 10; // after the city, which hides most of it
  mesh.receiveShadow = true;
  return mesh;
}
