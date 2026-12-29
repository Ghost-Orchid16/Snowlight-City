/** What stays from one visit to the next, in the browser (docs/SPEC.md 11). So far that is the settings. */
import { FPS_LIMITS, SAVE_KEY, SAVE_SCHEMA_VERSION } from '../config/game';
import { parseQualitySetting, type QualitySetting } from '../config/quality';

export interface Settings {
  readonly quality: QualitySetting;
  /** Frames a second, at most: one of FPS_LIMITS. */
  readonly maxFps: number;
}

export function loadSettings(): Settings {
  let saved: Partial<Settings> = {};
  try {
    const save = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null');
    if (save?.version === SAVE_SCHEMA_VERSION) saved = save.settings ?? {};
  } catch {
    // The browser keeps nothing for this page, or it is not ours: as on the first visit.
  }
  return { quality: parseQualitySetting(saved.quality) ?? 'auto', maxFps: FPS_LIMITS.find((limit) => limit === saved.maxFps) ?? 0 };
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ version: SAVE_SCHEMA_VERSION, settings }));
  } catch {
    // Then they are forgotten when the page is closed.
  }
}
