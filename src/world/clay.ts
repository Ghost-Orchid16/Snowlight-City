/**
 * Clay view (`?clay`): every model in plain matte clay under neutral studio light, so a form
 * review judges shape, proportion and bevels only. Colour, texture and the night look come in
 * later stages. Window glass stays dark (read from the `_window` attribute) so openings read.
 */
import {
  Color,
  DirectionalLight,
  HemisphereLight,
  type Material,
  type Mesh,
  MeshStandardMaterial,
  type Object3D,
  type Scene,
} from 'three';

const CLAY = new Color('#c8beb1');
const SNOW = new Color('#f3f5f8');
const GLASS = '0.10, 0.115, 0.14';

function clayMaterial(color: Color, name: string): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ color, roughness: 0.86, metalness: 0 });
  material.name = name;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 _window;\nvarying float vGlass;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlass = _window.x;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlass;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(${GLASS}), step(0.5, vGlass));`,
      );
  };
  return material;
}

/** Swap every material under `root` for clay (snow stays near-white). */
export function applyClay(root: Object3D): void {
  const clay = clayMaterial(CLAY, 'clay');
  const snow = clayMaterial(SNOW, 'clay:snow');
  root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    const swap = (material: Material): Material => (/snow/i.test(material.name) ? snow : clay);
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
  });
}

/** Neutral studio light for clay: a soft key from the front left, sky fill and a cool rim. */
export function clayLights(scene: Scene): DirectionalLight {
  scene.background = new Color('#8d949e');
  scene.fog = null;
  scene.add(new HemisphereLight(new Color('#e8edf3'), new Color('#6f675e'), 1.15));
  const key = new DirectionalLight(new Color('#fff6ea'), 2.1);
  key.position.set(-22, 30, 26);
  key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096);
  key.shadow.camera.left = -18;
  key.shadow.camera.right = 18;
  key.shadow.camera.top = 18;
  key.shadow.camera.bottom = -18;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 120;
  key.shadow.bias = -0.0003;
  key.shadow.normalBias = 0.015;
  key.shadow.radius = 2.5;
  const rim = new DirectionalLight(new Color('#c9d8ef'), 0.6);
  rim.position.set(18, 14, -20);
  scene.add(key, key.target, rim);
  return key;
}
