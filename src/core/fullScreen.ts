/** Draws a material over a whole picture: one triangle that covers it. */
import { BufferAttribute, BufferGeometry, Camera, Group, Mesh, ShaderMaterial, WebGLRenderTarget, type WebGLRenderer } from 'three';
import { compile } from './compile';

const camera = new Camera();
const mesh = new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)));
mesh.frustumCulled = false;
const aside = new WebGLRenderTarget(1, 1);

export const FULL_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = 0.5 * position.xy + 0.5;
  gl_Position = vec4( position.xy, 0.0, 1.0 );
}`;

const { vertexShader: NONE } = new ShaderMaterial();
const complete = (material: ShaderMaterial): ShaderMaterial =>
  Object.assign(material, { depthTest: false, depthWrite: false, vertexShader: material.vertexShader === NONE ? FULL_VERTEX : material.vertexShader });

/** Have the shaders of such materials made before they are drawn (compile.ts). `target` null: for the screen. */
export async function prepareFull(renderer: WebGLRenderer, materials: readonly ShaderMaterial[], target: WebGLRenderTarget | null = aside): Promise<void> {
  const all = new Group();
  for (const material of materials) all.add(new Mesh(mesh.geometry, complete(material)));
  await compile(renderer, all, camera, target);
}

/** `target` null: the screen. `layer`: of a target that has some. A material without a vertex shader of its own gets the plain one, with `vUv`. */
export function drawFull(renderer: WebGLRenderer, material: ShaderMaterial, target: WebGLRenderTarget | null, layer = 0): void {
  mesh.material = complete(material);
  const clear = renderer.autoClear;
  renderer.autoClear = false;
  renderer.setRenderTarget(target, layer);
  renderer.render(mesh, camera);
  renderer.autoClear = clear;
}
