/**
 * All input goes through here (docs/SPEC.md §7): keyboard plus pointer events, so mouse, pen and
 * touch share one code path. Supports drag-to-pan, wheel and pinch zoom, and taps (for markers).
 * Nothing depends on hover, so phones work the same way.
 *
 * Systems read held keys with `isDown()` and pull accumulated gestures once per frame with
 * `consume()`.
 */

export interface GestureFrame {
  /** Drag movement since the last consume, in CSS pixels (one finger or mouse). */
  dragX: number;
  dragY: number;
  /** Wheel movement since the last consume, normalised to pixels (positive = zoom out). */
  wheel: number;
  /** Pinch scale since the last consume (1 = none, >1 = fingers moved apart). */
  pinch: number;
  /** Where the wheel was turned or two fingers met, last: CSS pixels on the target element. */
  x: number;
  y: number;
  /** True while any pointer is held down. */
  active: boolean;
}

export interface TapEvent {
  /** CSS pixel position relative to the target element. */
  x: number;
  y: number;
  pointerType: string;
}

interface PointerState {
  x: number;
  y: number;
  startX: number;
  startY: number;
  travelled: number;
}

/** A press that moves less than this (CSS px) counts as a tap, not a drag. */
const TAP_SLOP = 8;
const WHEEL_LINE_PX = 16;

export class Input {
  private readonly keys = new Set<string>();
  private readonly pointers = new Map<number, PointerState>();
  private readonly keyHandlers = new Map<string, Set<(event: KeyboardEvent) => void>>();
  private readonly tapHandlers = new Set<(tap: TapEvent) => void>();
  private dragX = 0;
  private dragY = 0;
  private wheel = 0;
  private pinch = 1;
  private lastPinchDistance = 0;
  private zoomAt = { x: 0, y: 0 };

  constructor(private readonly target: HTMLElement) {
    target.style.touchAction = 'none';
    target.addEventListener('pointerdown', this.handlePointerDown);
    target.addEventListener('pointermove', this.handlePointerMove);
    target.addEventListener('pointerup', this.handlePointerUp);
    target.addEventListener('pointercancel', this.handlePointerCancel);
    target.addEventListener('wheel', this.handleWheel, { passive: false });
    target.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  /** Is the key (KeyboardEvent.code, e.g. 'KeyW', 'ArrowLeft') held right now? */
  isDown(code: string): boolean {
    return this.keys.has(code);
  }

  /** Run `handler` when any of `codes` is pressed (not on auto-repeat). Returns an unsubscribe. */
  onKey(codes: string | readonly string[], handler: (event: KeyboardEvent) => void): () => void {
    const list = typeof codes === 'string' ? [codes] : codes;
    for (const code of list) {
      let set = this.keyHandlers.get(code);
      if (!set) {
        set = new Set();
        this.keyHandlers.set(code, set);
      }
      set.add(handler);
    }
    return () => {
      for (const code of list) this.keyHandlers.get(code)?.delete(handler);
    };
  }

  /** Taps and clicks that did not turn into drags. */
  onTap(handler: (tap: TapEvent) => void): () => void {
    this.tapHandlers.add(handler);
    return () => this.tapHandlers.delete(handler);
  }

  /** Gestures accumulated since the previous call. Call once per frame. */
  consume(): GestureFrame {
    const frame: GestureFrame = {
      dragX: this.dragX,
      dragY: this.dragY,
      wheel: this.wheel,
      pinch: this.pinch,
      ...this.zoomAt,
      active: this.pointers.size > 0,
    };
    this.dragX = 0;
    this.dragY = 0;
    this.wheel = 0;
    this.pinch = 1;
    return frame;
  }

  dispose(): void {
    const t = this.target;
    t.removeEventListener('pointerdown', this.handlePointerDown);
    t.removeEventListener('pointermove', this.handlePointerMove);
    t.removeEventListener('pointerup', this.handlePointerUp);
    t.removeEventListener('pointercancel', this.handlePointerCancel);
    t.removeEventListener('wheel', this.handleWheel);
    t.removeEventListener('contextmenu', this.handleContextMenu);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
  }

  private local(event: PointerEvent | WheelEvent): { x: number; y: number } {
    const rect = this.target.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  private pinchDistance(): number {
    const [a, b] = [...this.pointers.values()];
    if (!a || !b) return 0;
    this.zoomAt = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const { x, y } = this.local(event);
    this.pointers.set(event.pointerId, { x, y, startX: x, startY: y, travelled: 0 });
    this.target.setPointerCapture?.(event.pointerId);
    if (this.pointers.size === 2) this.lastPinchDistance = this.pinchDistance();
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    const state = this.pointers.get(event.pointerId);
    if (!state) return;
    const { x, y } = this.local(event);
    const dx = x - state.x;
    const dy = y - state.y;
    state.x = x;
    state.y = y;
    state.travelled += Math.hypot(dx, dy);
    if (this.pointers.size === 1) {
      this.dragX += dx;
      this.dragY += dy;
    } else if (this.pointers.size === 2) {
      // Two fingers: midpoint movement pans, distance change zooms.
      this.dragX += dx / 2;
      this.dragY += dy / 2;
      const distance = this.pinchDistance();
      if (this.lastPinchDistance > 0 && distance > 0) this.pinch *= distance / this.lastPinchDistance;
      this.lastPinchDistance = distance;
    }
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    const state = this.pointers.get(event.pointerId);
    if (!state) return;
    const wasSingle = this.pointers.size === 1;
    this.pointers.delete(event.pointerId);
    this.lastPinchDistance = this.pointers.size === 2 ? this.pinchDistance() : 0;
    if (wasSingle && state.travelled < TAP_SLOP) {
      const tap: TapEvent = { x: state.x, y: state.y, pointerType: event.pointerType };
      for (const handler of this.tapHandlers) handler(tap);
    }
  };

  private readonly handlePointerCancel = (event: PointerEvent): void => {
    this.pointers.delete(event.pointerId);
    this.lastPinchDistance = 0;
  };

  private readonly handleWheel = (event: WheelEvent): void => {
    event.preventDefault();
    const scale = event.deltaMode === 1 ? WHEEL_LINE_PX : event.deltaMode === 2 ? this.target.clientHeight : 1;
    this.wheel += event.deltaY * scale;
    this.zoomAt = this.local(event);
  };

  private readonly handleContextMenu = (event: Event): void => {
    // Right-click is a game input (e.g. duck in Snowball Fight), never a browser menu over the canvas.
    event.preventDefault();
  };

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (isTypingTarget(event.target)) return;
    this.keys.add(event.code);
    if (event.repeat) return;
    const handlers = this.keyHandlers.get(event.code);
    if (handlers) for (const handler of [...handlers]) handler(event);
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
  };

  private readonly handleBlur = (): void => {
    // Losing focus would otherwise leave keys "stuck" down.
    this.keys.clear();
    this.pointers.clear();
    this.lastPinchDistance = 0;
  };
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT') return (target as HTMLInputElement).type !== 'radio'; // nobody types into one of those
  return tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}
