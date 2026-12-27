/**
 * The camera of the game (docs/SPEC.md 7): a narrow lens that looks down on one place, its target. Keys, mouse
 * and fingers say where it should be, and it follows softly. It never leaves the town, and the more of the
 * town there is to see, the closer to the middle it stays.
 *
 *   WASD, arrow keys, dragging   look around
 *   wheel, pinching              nearer to what is under the pointer, and further away; + and - keep to the middle
 *   Q and E                      a quarter turn
 *   Home                         back to where the game began (to the tree, once it stands: Phase 3)
 */
import { gsap } from 'gsap';
import { MathUtils, type PerspectiveCamera, type Vector3 } from 'three';
import { CAMERA, CITY } from '../config/game';
import type { Input } from './input';

/** Metres from the target: near enough to see faces, and far enough to see the whole town. */
const NEAREST = 26;
const FARTHEST = 2000;
/** Metres by which it then aims nearer than the middle of the town: what is near looks larger, and all of it has to fit. */
const LEAN = 80;
/** Degrees that it looks down at these two distances. At its usual distance: CAMERA.pitchDeg. */
const FLATTEST = 50;
const STEEPEST = 60;
/** What a second of + or -, and a pixel of the wheel, do to the logarithm of the distance. */
const KEY_ZOOM = 1.1;
const WHEEL_ZOOM = 0.0018;
/** How eagerly it follows (shares of what is left, a second). */
const FOLLOW = 8;

export function placeCamera(camera: PerspectiveCamera, target: Vector3, yawDeg: number, pitchDeg: number, distance: number): void {
  const yaw = MathUtils.degToRad(yawDeg);
  const pitch = MathUtils.degToRad(pitchDeg);
  const horizontal = Math.cos(pitch) * distance;
  camera.position.set(
    target.x + Math.sin(yaw) * horizontal,
    target.y + Math.sin(pitch) * distance,
    target.z + Math.cos(yaw) * horizontal,
  );
  camera.lookAt(target);
}

export class CameraRig {
  private readonly home: { x: number; z: number; zoom: number };
  /** Where it should be, and where it is. `zoom`: the logarithm of the distance; `yaw`: degrees. */
  private readonly goal: { x: number; z: number; zoom: number; yaw: number };
  private readonly now: CameraRig['goal'];
  private turns = 0;

  /** It begins where `target` is. `limits`: x and z of two corners of the town. `calm`: no long flights. */
  constructor(
    private readonly camera: PerspectiveCamera,
    private readonly target: Vector3,
    private readonly input: Input,
    private readonly limits: readonly [number, number, number, number],
    private readonly calm: boolean,
  ) {
    this.home = { x: target.x, z: target.z, zoom: Math.log(CAMERA.defaultDistance) };
    this.goal = { ...this.home, yaw: CAMERA.yawDeg };
    this.now = { ...this.goal };
    input.onKey('KeyQ', () => this.turn(1));
    input.onKey('KeyE', () => this.turn(-1));
    input.onKey('Home', () => {
      this.turn(4 * Math.round(this.turns / 4) - this.turns); // the short way round
      const { x, z, zoom } = this.home;
      const way = Math.hypot(this.goal.x - x, this.goal.z - z);
      if (calm || way < 2 * Math.exp(this.goal.zoom)) return this.fly(this.home, 1.6);
      // A long way: it rises first, so that the town passes by far below and does not rush past.
      this.fly({ x, z }, 2.6);
      this.fly({ zoom: Math.log(0.6 * way) }, 1.3);
      this.fly({ zoom }, 1.3, 1.3);
    });
  }

  private turn(quarters: number): void {
    this.turns += quarters;
    this.fly({ yaw: CAMERA.yawDeg + 90 * this.turns }, 0.8);
  }

  private fly(to: Partial<CameraRig['goal']>, seconds: number, delay = 0): void {
    gsap.to(this.goal, { ...to, duration: this.calm ? 0.1 : seconds, delay, ease: 'power2.inOut', overwrite: 'auto' });
  }

  /** The ground at x, y in the picture (CSS pixels): metres to the right of the target, and nearer than it. */
  private under(x: number, y: number, zoom: number): [number, number] {
    const distance = Math.exp(zoom);
    const pitch = MathUtils.degToRad(pitchAt(distance));
    const [cos, sin, tan] = [Math.cos(pitch), Math.sin(pitch), Math.tan(MathUtils.degToRad(this.camera.fov / 2))];
    const right = ((2 * x) / window.innerWidth - 1) * tan * this.camera.aspect;
    const up = (1 - (2 * y) / window.innerHeight) * tan;
    const ray = (distance * sin) / (sin - up * cos);
    return [right * ray, distance * cos - (cos + up * sin) * ray];
  }

  /** `dt`: seconds. True: somebody is steering. */
  update(dt: number): boolean {
    const { camera, target, input, goal, now } = this;
    const { dragX, dragY, wheel, pinch, x, y } = input.consume();
    const held = (...codes: string[]): number => Number(codes.some((code) => input.isDown(code)));
    const right = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft');
    const down = held('KeyS', 'ArrowDown') - held('KeyW', 'ArrowUp');
    const out = held('Minus', 'NumpadSubtract') - held('Equal', 'NumpadAdd');

    const [x0, z0, x1, z1] = this.limits;
    const distance = Math.exp(now.zoom);
    const pace = ((x1 - x0) / CITY.crossTimeSeconds.min) * (distance / CAMERA.defaultDistance);
    const step = (pace * dt) / Math.max(1, Math.hypot(right, down));
    const pixel = (2 * distance * Math.tan(MathUtils.degToRad(camera.fov / 2))) / window.innerHeight; // in metres, at the target
    let aside = right * step - dragX * pixel;
    let back = down * step - (dragY * pixel) / Math.sin(MathUtils.degToRad(pitchAt(distance)));
    const zoom = KEY_ZOOM * dt * out + WHEEL_ZOOM * wheel - Math.log(pinch);
    const steered = aside !== 0 || back !== 0 || zoom !== 0;
    if (steered) gsap.killTweensOf(goal, 'x,z,zoom'); // whoever steers takes over from a flight

    const yaw = MathUtils.degToRad(now.yaw);
    const before = this.under(x, y, goal.zoom);
    goal.zoom = MathUtils.clamp(goal.zoom + zoom, Math.log(NEAREST), Math.log(FARTHEST));
    if (wheel !== 0 || pinch !== 1) { // what is under the pointer stays there
      const after = this.under(x, y, goal.zoom);
      aside += before[0] - after[0];
      back += before[1] - after[1];
    }
    const free = Math.min(1, (FARTHEST - Math.exp(goal.zoom)) / (FARTHEST - CAMERA.defaultDistance)) / 2;
    const lean = LEAN * (1 - 2 * free);
    const within = (at: number, low: number, high: number): number => MathUtils.clamp(at, (low + high) / 2 - free * (high - low), (low + high) / 2 + free * (high - low));
    goal.x = within(goal.x + aside * Math.cos(yaw) + back * Math.sin(yaw), x0 + lean * Math.sin(yaw), x1 + lean * Math.sin(yaw));
    goal.z = within(goal.z - aside * Math.sin(yaw) + back * Math.cos(yaw), z0 + lean * Math.cos(yaw), z1 + lean * Math.cos(yaw));

    const nearer = 1 - Math.exp(-FOLLOW * dt);
    for (const key of ['x', 'z', 'zoom', 'yaw'] as const) now[key] += (goal[key] - now[key]) * nearer;
    target.set(now.x, 0, now.z);
    placeCamera(camera, target, now.yaw, pitchAt(Math.exp(now.zoom)), Math.exp(now.zoom));
    return steered;
  }
}

function pitchAt(distance: number): number {
  const { defaultDistance: usual, pitchDeg: pitch } = CAMERA;
  return distance < usual ? MathUtils.mapLinear(distance, NEAREST, usual, FLATTEST, pitch) : MathUtils.mapLinear(distance, usual, FARTHEST, pitch, STEEPEST);
}
