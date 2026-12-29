/** How fast the game runs: for the settings (src/ui/settings.ts) and `?fps` (src/ui/fps.ts). */
import type { Loop } from './loop';

export interface Speed {
  /** Frames a second. */
  readonly fps: number;
  /** Milliseconds that our own code takes for a frame. */
  readonly script: number;
  /** Milliseconds that the graphics card takes for one. null: this browser does not say. */
  readonly graphics: number | null;
}

/** Tells the speed once a second. Returns how to end it. */
export function measure(loop: Loop, gl: WebGL2RenderingContext, tell: (speed: Speed) => void): () => void {
  const clock = gl.getExtension('EXT_disjoint_timer_query_webgl2') as { readonly TIME_ELAPSED_EXT: number; readonly GPU_DISJOINT_EXT: number } | null;
  const none = { from: 0, frames: 0, script: 0, graphics: 0, timed: 0 };
  let sum = { ...none };
  let begun = 0;
  /** The card says how long it took a few frames later. Only then the next one is timed. */
  let query: WebGLQuery | null = null;
  let open = false;
  const before = loop.onUpdate(() => {
    begun = performance.now();
    sum.from ||= begun;
    if (!clock || query) return;
    query = gl.createQuery();
    if (!query) return;
    gl.beginQuery(clock.TIME_ELAPSED_EXT, query);
    open = true;
  });
  const after = loop.onAfterRender(() => {
    const now = performance.now();
    sum.frames += 1;
    sum.script += now - begun;
    if (clock && query) {
      if (open) gl.endQuery(clock.TIME_ELAPSED_EXT);
      else if (gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
        if (!gl.getParameter(clock.GPU_DISJOINT_EXT)) {
          sum.graphics += Number(gl.getQueryParameter(query, gl.QUERY_RESULT)) / 1e6;
          sum.timed += 1;
        }
        gl.deleteQuery(query);
        query = null;
      }
      open = false;
    }
    if (now - sum.from < 1000) return;
    const { from, frames, script, graphics, timed } = sum;
    sum = { ...none, from: now };
    tell({ fps: (1000 * frames) / (now - from), script: script / frames, graphics: timed ? graphics / timed : null });
  });
  return () => {
    before();
    after();
    if (query) gl.deleteQuery(query);
  };
}

/** The graphics card that the browser draws with, as short as people call it. */
export function cardName(gl: WebGL2RenderingContext): string {
  const known = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(known ? known.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  return name
    .replace(/^ANGLE \([^,]*, /, '')
    .replace(/^ANGLE Metal Renderer: /, '')
    .replace(/ ?(\(0x|Direct3D|OpenGL|,).*$/, '')
    .replace(/\((R|TM)\)/gi, '');
}
