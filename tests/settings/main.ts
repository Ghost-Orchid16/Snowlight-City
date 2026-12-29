/** Browser half of `npm run check:settings`: the sign with the settings and real input, but no city behind it. */
import '../../src/ui/fonts.css';
import '../../src/ui/base.css';
import { Input } from '../../src/core/input';
import { loadSettings, saveSettings } from '../../src/core/save';
import { addSettings } from '../../src/ui/settings';

const input = new Input(document.querySelector<HTMLElement>('#game')!);
const seen = {
  /** What came of the last choice. */
  settings: loadSettings(),
  /** How many are being told the speed. */
  watching: 0,
  /** Lets a choice take effect. */
  done: () => {},
  /** Does this key move the city? */
  steers: (code: string) => input.isDown(code),
  loadSettings,
};
addSettings(document.querySelector<HTMLElement>('#ui')!, input, seen.settings, {
  change: (next) => {
    saveSettings((seen.settings = next));
    return new Promise((done) => (seen.done = done));
  },
  watch: (tell) => {
    seen.watching += 1;
    tell({ fps: 71.6, script: 2.44, graphics: 9.87 }, 'medium 100 %, 1920 x 912');
    return () => (seen.watching -= 1);
  },
  card: 'NVIDIA GeForce RTX 4060 Laptop GPU',
});
Object.assign(window, { seen });
