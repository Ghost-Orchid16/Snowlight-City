/**
 * The game clock (docs/SPEC.md §8, §10, §12).
 * Real local time by default. For testing, a fake clock can start at any moment and run faster:
 *   ?now=2026-12-24T23:55:00          (local time, no timezone suffix)
 *   ?now=2026-12-31T23:59:30&speed=10
 * The dev panel can change both while the game runs.
 */
import { events } from './events';

export class GameClock {
  /** Epoch ms of the fake clock at the moment it was set, or null for real time. */
  private fakeStartMs: number | null = null;
  /** performance.now() when the fake clock was set. */
  private realStartPerf = 0;
  private speed = 1;

  /** Current game time as epoch milliseconds. */
  nowMs(): number {
    if (this.fakeStartMs === null) return Date.now();
    return this.fakeStartMs + (performance.now() - this.realStartPerf) * this.speed;
  }

  now(): Date {
    return new Date(this.nowMs());
  }

  isFake(): boolean {
    return this.fakeStartMs !== null;
  }

  getSpeed(): number {
    return this.speed;
  }

  /** Start a fake clock at `start` running `speed` times real time. Pass null to return to real time. */
  setFake(start: Date | null, speed = 1): void {
    if (start === null) {
      this.fakeStartMs = null;
      this.speed = 1;
    } else {
      this.fakeStartMs = start.getTime();
      this.realStartPerf = performance.now();
      this.speed = speed > 0 ? speed : 1;
    }
    events.emit('time:changed', { fake: this.isFake(), speed: this.speed });
  }

  /** Change the speed without jumping the clock. */
  setSpeed(speed: number): void {
    const current = this.now();
    this.setFake(current, speed);
  }

  /** Build a clock from ?now= and ?speed= (both optional). Invalid values are ignored. */
  static fromParams(params: URLSearchParams): GameClock {
    const clock = new GameClock();
    const nowParam = params.get('now');
    const speedParam = Number(params.get('speed'));
    const speed = Number.isFinite(speedParam) && speedParam > 0 ? speedParam : 1;
    const start = nowParam ? parseLocalDateTime(nowParam) : null;
    if (start) clock.setFake(start, speed);
    else if (speed !== 1) clock.setFake(new Date(), speed);
    return clock;
  }
}

/** Parse "YYYY-MM-DDTHH:mm[:ss]" as local time. Returns null if invalid. */
export function parseLocalDateTime(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(value.trim());
  if (!match) return null;
  const [, y, mo, d, h = '0', mi = '0', s = '0'] = match;
  const date = new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s), 0);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Local midnight at the start of Christmas Day in `year`. */
export function christmasMidnight(year: number): Date {
  return new Date(year, 11, 25, 0, 0, 0, 0);
}

/** Local midnight at the start of 1 January of `year + 1`. */
export function newYearMidnight(year: number): Date {
  return new Date(year + 1, 0, 1, 0, 0, 0, 0);
}

export interface DurationParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

/** Split a non-negative duration into whole days, hours, minutes and seconds. */
export function splitDuration(ms: number): DurationParts {
  const total = Math.max(0, Math.floor(ms / 1000));
  return {
    days: Math.floor(total / 86400),
    hours: Math.floor((total % 86400) / 3600),
    minutes: Math.floor((total % 3600) / 60),
    seconds: total % 60,
  };
}
