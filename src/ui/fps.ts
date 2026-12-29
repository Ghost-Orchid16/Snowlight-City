import type { Loop } from '../core/loop';
import { measure } from '../core/meter';

/** For testers (`?fps`): how fast the game runs. `about`: what else to show. */
export function showFps(ui: HTMLElement, loop: Loop, gl: WebGL2RenderingContext, about: () => string): void {
  const sign = document.createElement('p');
  sign.className = 'fps';
  ui.append(sign);
  let loaded = 0; // milliseconds from the call of the page to the first picture
  const first = loop.onAfterRender(() => {
    loaded = performance.now();
    first();
  });
  measure(loop, gl, ({ fps }) => (sign.textContent = `${Math.round(fps)} fps, ${about()}, loaded in ${(loaded / 1000).toFixed(1)} s`));
}
