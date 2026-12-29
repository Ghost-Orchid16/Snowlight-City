/** Has shaders made before anything is drawn with them: side by side and in the background, while the page goes on with other things. */
import type { Camera, Object3D, Scene, WebGLRenderer, WebGLRenderTarget } from 'three';

/** The shaders of everything under `root`, for drawing it to `target`. `lights`: the scene that lights it. */
export async function compile(renderer: WebGLRenderer, root: Object3D, camera: Camera, target: WebGLRenderTarget | null, lights?: Scene): Promise<void> {
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(target); // for the screen itself they would be others
  // Without that extension nobody can tell when they are ready.
  const made = renderer.extensions.has('KHR_parallel_shader_compile') ? renderer.compileAsync(root, camera, lights) : renderer.compile(root, camera, lights);
  renderer.setRenderTarget(before);
  await made;
}
