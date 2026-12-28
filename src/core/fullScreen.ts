/** Draws a material over a whole picture: one triangle that covers it. */
import { BufferAttribute, BufferGeometry, Camera, Mesh, type ShaderMaterial, type WebGLRenderer, type WebGLRenderTarget } from 'three';

const camera = new Camera();
const mesh = new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)));
mesh.frustumCulled = false;

export const FULL_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = 0.5 * position.xy + 0.5;
  gl_Position = vec4( position.xy, 0.0, 1.0 );
}`;

/** `target` null: the screen. `layer`: of a target that has some. A material without a vertex shader of its own gets the plain one, with `vUv`. */
export function drawFull(renderer: WebGLRenderer, material: ShaderMaterial, target: WebGLRenderTarget | null, layer = 0): void {
  material.vertexShader = FULL_VERTEX;
  material.depthTest = false;
  material.depthWrite = false;
  mesh.material = material;
  const clear = renderer.autoClear;
  renderer.autoClear = false;
  renderer.setRenderTarget(target, layer);
  renderer.render(mesh, camera);
  renderer.autoClear = clear;
}
