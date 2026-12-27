/** Browser half of `npm run check:camera`: the camera of the game with real input, but nothing to draw. */
import { PerspectiveCamera, Vector3 } from 'three';
import { CAMERA } from '../../src/config/game';
import { CameraRig } from '../../src/core/camera';
import { Input } from '../../src/core/input';
import { ROAM } from '../../src/world/land';
import { CROSSINGS, START } from '../../src/world/layout';

const camera = new PerspectiveCamera(CAMERA.fovDeg, window.innerWidth / window.innerHeight, 0.5, 6000);
const target = new Vector3(START[0], 0, START[1]);
const rig = new CameraRig(camera, target, new Input(document.querySelector<HTMLElement>('#view')!), ROAM, false);

let last = performance.now();
const tick = (time: number): void => {
  rig.update(Math.min((time - last) / 1000, 0.1));
  last = time;
  requestAnimationFrame(tick);
};
requestAnimationFrame(tick);

Object.assign(window, {
  roam: ROAM,
  /** The corners of all blocks. */
  corners: CROSSINGS.map(({ x, z }) => ({ x, z })),
  seen: () => {
    const { x, y, z } = camera.position.clone().sub(target);
    return { x: target.x, z: target.z, distance: Math.hypot(x, y, z), yaw: (Math.atan2(x, z) * 180) / Math.PI, pitch: (Math.atan2(y, Math.hypot(x, z)) * 180) / Math.PI };
  },
  /** Where a place on the ground is in the picture, in pixels. */
  onScreen: (x: number, z: number) => {
    camera.updateMatrixWorld();
    const at = new Vector3(x, 0, z).project(camera);
    return [((at.x + 1) / 2) * window.innerWidth, ((1 - at.y) / 2) * window.innerHeight];
  },
});
