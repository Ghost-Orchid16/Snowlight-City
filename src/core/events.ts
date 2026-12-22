/**
 * A tiny typed event bus. Systems talk through events instead of importing each other.
 * Add new event names and payload types to `GameEvents`.
 */
import type { QualityLevel, QualitySetting } from '../config/quality';

export interface GameEvents {
  'quality:changed': { setting: QualitySetting; level: QualityLevel };
  'time:changed': { fake: boolean; speed: number };
  'assets:progress': { loaded: number; total: number; url: string };
  /** A model fell back to its in-code placeholder. */
  'assets:fallback': { name: string; reason: 'not-built' | 'load-failed' };
}

type Handler<T> = (payload: T) => void;

export class EventBus<Events extends object> {
  private readonly handlers = new Map<keyof Events, Set<Handler<never>>>();

  /** Subscribe; returns an unsubscribe function. */
  on<K extends keyof Events>(type: K, handler: Handler<Events[K]>): () => void {
    let set = this.handlers.get(type);
    if (!set) {
      set = new Set();
      this.handlers.set(type, set);
    }
    set.add(handler as Handler<never>);
    return () => this.off(type, handler);
  }

  off<K extends keyof Events>(type: K, handler: Handler<Events[K]>): void {
    this.handlers.get(type)?.delete(handler as Handler<never>);
  }

  emit<K extends keyof Events>(type: K, payload: Events[K]): void {
    const set = this.handlers.get(type);
    if (!set) return;
    for (const handler of [...set]) (handler as Handler<Events[K]>)(payload);
  }
}

/** The shared bus for the whole game. */
export const events = new EventBus<GameEvents>();
