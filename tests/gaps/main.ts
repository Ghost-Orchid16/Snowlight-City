/**
 * Browser half of `npm run check:gaps`. The game draws front faces only, so wherever a camera ray
 * meets the BACK of a face first, the player looks straight through the model: a missing pane edge,
 * an open side, a wall that does not reach its neighbour. This page draws one asset at a time from
 * all round and counts those pixels (red) against the normal ones (shaded grey). Cut-out cards (twigs,
 * needles, railings) are full of holes on purpose, so they are left out: what lies behind them has to be
 * whole without their help.
 */
import {
  Box3,
  Color,
  DoubleSide,
  Mesh,
  NoToneMapping,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Sphere,
  WebGLRenderer,
  type Material,
  type Object3D,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { CUTOUT_MATERIAL } from '../../src/world/masks';

/** Degrees: azimuth 0 looks at the front, elevation is above the horizon. */
interface View {
  readonly azimuth: number;
  readonly elevation: number;
  /** Moves the picture right and up, in fractions of the asset's radius. */
  readonly dx?: number;
  readonly dy?: number;
}

interface AssetResult {
  readonly name: string;
  /** Back-facing pixels per view, in the order of the views. Lone pixels do not count. */
  readonly red: number[];
  /** Front-facing pixels per view. */
  readonly solid: number[];
}

interface GapCheck {
  ready: boolean;
  assets(file: string): Promise<string[]>;
  check(file: string, names: string[], views: View[]): Promise<AssetResult[]>;
  show(file: string, name: string, view: View, zoom: number): Promise<void>;
}

declare global {
  interface Window {
    __gaps?: GapCheck;
  }
}

const canvas = document.getElementById('view') as HTMLCanvasElement;
const renderer = new WebGLRenderer({ canvas, preserveDrawingBuffer: true });
renderer.toneMapping = NoToneMapping;
renderer.setClearColor(new Color(0, 0, 0), 1);

const material = new ShaderMaterial({
  side: DoubleSide,
  vertexShader: /* glsl */ `
    varying vec3 vNormalW;
    void main() {
      vNormalW = normal;
      gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
    }`,
  fragmentShader: /* glsl */ `
    varying vec3 vNormalW;
    void main() {
      float light = 0.35 + 0.3 * dot( normalize( vNormalW ), normalize( vec3( 0.4, 0.8, 0.45 ) ) );
      gl_FragColor = gl_FrontFacing ? vec4( vec3( light ), 1.0 ) : vec4( 1.0, 0.0, 0.0, 1.0 );
    }`,
});
const groundMaterial = new ShaderMaterial({
  side: DoubleSide,
  vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
  fragmentShader: 'void main() { gl_FragColor = vec4( 0.0, 0.0, 0.0, 1.0 ); }',
});

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const files = new Map<string, Promise<Object3D[]>>();

function load(file: string): Promise<Object3D[]> {
  let found = files.get(file);
  if (!found) {
    found = loader.loadAsync(`/models/${file}`).then((gltf) => {
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((object) => {
        const mesh = object as Mesh;
        if (!mesh.isMesh) return;
        if ((mesh.material as Material).name === CUTOUT_MATERIAL) mesh.visible = false;
        mesh.material = material;
      });
      return gltf.scene.children.filter((child) => {
        let solid = false;
        child.traverse((object) => (solid ||= (object as Mesh).isMesh === true));
        return solid;
      });
    });
    files.set(file, found);
  }
  return found;
}

/**
 * The camera is tilted a little, so that upright edges never follow a column of pixels: where two
 * edges meet but do not share their corners, rounding could then open the whole column at once.
 */
const TILT = (4 * Math.PI) / 180;

const scene = new Scene();
const ground = new Mesh(new PlaneGeometry(400, 400), groundMaterial);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);
const camera = new OrthographicCamera();

function place(asset: Object3D): Sphere {
  scene.children.slice(1).forEach((child) => scene.remove(child));
  scene.add(asset);
  const box = new Box3().setFromObject(asset);
  ground.position.y = Math.min(-0.16, box.min.y - 0.002);
  return box.getBoundingSphere(new Sphere());
}

function render(sphere: Sphere, view: View, zoom: number): void {
  const az = (view.azimuth * Math.PI) / 180;
  const el = (view.elevation * Math.PI) / 180;
  const r = (sphere.radius * 1.02) / zoom;
  const x = (view.dx ?? 0) * sphere.radius;
  const y = (view.dy ?? 0) * sphere.radius;
  Object.assign(camera, { left: x - r, right: x + r, top: y + r, bottom: y - r, near: 0, far: sphere.radius * 6 });
  camera.updateProjectionMatrix();
  camera.position
    .set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))
    .multiplyScalar(sphere.radius * 3)
    .add(sphere.center);
  camera.lookAt(sphere.center);
  camera.rotateZ(TILT);
  renderer.render(scene, camera);
}

function count(): { red: number; solid: number } {
  const gl = renderer.getContext();
  const { width, height } = canvas;
  const pixels = new Uint8Array(4 * width * height);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  const isRed = (x: number, y: number): boolean => {
    const i = 4 * (y * width + x);
    return pixels[i]! > 200 && pixels[i + 1]! < 40;
  };
  let red = 0;
  let solid = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      if (!isRed(x, y)) {
        if (pixels[4 * (y * width + x) + 1]! > 0) solid += 1;
        continue;
      }
      let near = 0;
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) if ((dx || dy) && isRed(x + dx, y + dy)) near += 1;
      if (near > 0) red += 1;
    }
  }
  return { red, solid };
}

window.__gaps = {
  ready: true,
  async assets(file) {
    return (await load(file)).map((asset) => asset.name);
  },
  async check(file, names, views) {
    const results: AssetResult[] = [];
    for (const asset of await load(file)) {
      if (!names.includes(asset.name)) continue;
      const sphere = place(asset);
      const red: number[] = [];
      const solid: number[] = [];
      for (const view of views) {
        render(sphere, view, 1);
        const n = count();
        red.push(n.red);
        solid.push(n.solid);
      }
      results.push({ name: asset.name, red, solid });
    }
    return results;
  },
  async show(file, name, view, zoom) {
    const asset = (await load(file)).find((candidate) => candidate.name === name);
    if (!asset) throw new Error(`no asset ${name} in ${file}`);
    renderer.setSize(1000, 1000);
    render(place(asset), view, zoom);
  },
};
