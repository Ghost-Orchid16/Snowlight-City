/**
 * The settings (docs/SPEC.md 11): an enamel sign that hangs from the button at the top right, or from Esc. The city
 * goes on behind it, so everybody sees at once what a choice does. So far: how fine the picture is, and how many
 * frames a second there may be. Sound, motion and the rest come with what they belong to.
 */
import { FPS_LIMITS } from '../config/game';
import type { QualitySetting } from '../config/quality';
import type { Input } from '../core/input';
import type { Speed } from '../core/meter';
import type { Settings } from '../core/save';

const QUALITIES: Record<QualitySetting, readonly [name: string, what: string]> = {
  auto: ['Auto', 'Starts with Medium, and goes down by itself where that is too slow.'],
  low: ['Low', 'For older computers: a smaller picture, and less detail further away.'],
  medium: ['Medium', 'The whole look of the city, for most laptops.'],
  high: ['High', 'Softer shadows, moonlight in the mist, more detail. For a good graphics card.'],
  extreme: ['Extreme', 'High, but finer in everything and sharper. For a strong graphics card.'],
};

const COG = `<svg viewBox="0 0 24 24" aria-hidden="true">
  <circle cx="12" cy="12" r="8.9" stroke-width="3.4" stroke-dasharray="3.6 3.39" />
  <circle cx="12" cy="12" r="5.4" stroke-width="3.6" />
</svg>`;

/** Bulbs on a wire, one to choose. The one that is on has rays: nobody has to tell it by its colour alone. */
function wire(name: string, title: string, choices: readonly (readonly [value: string | number, text: string])[], chosen: string | number): string {
  const half = 150 / choices.length;
  const bulbs = choices.map(
    ([value, text]) => `<label>
      <input type="radio" name="${name}" value="${value}"${value === chosen ? ' checked' : ''} />
      <svg viewBox="0 0 ${2 * half} 36" aria-hidden="true">
        <path d="M0 4q${half} 14 ${2 * half} 0" />
        <path class="rays" d="M${half - 9.5} 21h-4M${half + 9.5} 21h4M${half - 7} 28l-3 3M${half + 7} 28l3 3M${half} 31v4" />
        <ellipse cx="${half}" cy="19.5" rx="5.2" ry="7.4" />
      </svg>
      ${text}
    </label>`,
  );
  return `<fieldset><legend>${title}</legend><div class="wire">${bulbs.join('')}</div></fieldset>`;
}

/**
 * `change`: puts a choice into effect, and is done when it shows. `watch`: tells the speed and what the picture is
 * like now and then while the sign hangs there, and returns how to stop that. `card`: the graphics card.
 */
export function addSettings(
  ui: HTMLElement,
  input: Input,
  settings: Settings,
  { change, watch, card }: { change: (next: Settings) => Promise<void>; watch: (tell: (speed: Speed, picture: string) => void) => () => void; card: string },
): void {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'cog';
  button.title = 'Settings (Esc)';
  button.setAttribute('aria-label', 'Settings');
  button.setAttribute('aria-expanded', 'false');
  button.innerHTML = COG;
  const sign = document.createElement('section');
  sign.className = 'settings';
  sign.setAttribute('aria-label', 'Settings');
  sign.innerHTML = `<h2>Settings</h2>
    ${wire('quality', 'Quality', Object.entries(QUALITIES).map(([value, [name]]) => [value, name]), settings.quality)}
    <p class="what" role="status"></p>
    ${wire('maxFps', 'Max FPS', FPS_LIMITS.map((limit) => [limit, limit ? String(limit) : 'No limit']), settings.maxFps)}
    <dl><dt>Speed</dt><dd></dd><dt>One frame</dt><dd></dd><dt>Picture</dt><dd></dd><dt>Graphics card</dt><dd></dd></dl>`;
  ui.append(button, sign);

  const what = sign.querySelector('.what')!;
  what.textContent = QUALITIES[settings.quality][1];
  const [speed, frame, picture, graphics] = sign.querySelectorAll('dd');
  graphics!.textContent = card;

  let unwatch: (() => void) | null = null;
  const toggle = (): void => {
    const open = sign.classList.toggle('open');
    button.setAttribute('aria-expanded', String(open));
    unwatch?.();
    unwatch = open
      ? watch((now, seen) => {
          speed!.textContent = `${Math.round(now.fps)} FPS`;
          frame!.textContent = `${now.script.toFixed(1)} ms script${now.graphics === null ? '' : `, ${now.graphics.toFixed(1)} ms graphics`}`;
          picture!.textContent = seen;
        })
      : null;
    if (!open && sign.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  };
  button.addEventListener('click', toggle);
  input.onKey('Escape', () => {
    toggle();
    sign.querySelector<HTMLInputElement>('input:checked')!.focus(); // does nothing while the sign is away
  });

  sign.addEventListener('change', async ({ target }) => {
    const { name, value } = target as HTMLInputElement;
    if (name === 'quality') {
      settings = { ...settings, quality: value as QualitySetting };
      what.textContent = `One moment, getting ${QUALITIES[settings.quality][0]} ready ...`;
    } else settings = { ...settings, maxFps: Number(value) };
    await change(settings);
    what.textContent = QUALITIES[settings.quality][1];
  });
  // With the keys, the arrows choose here instead of moving the city. After a click they move the city at once again.
  sign.addEventListener('keydown', (event) => event.key.startsWith('Arrow') && event.stopPropagation());
  for (const part of [button, sign]) {
    part.addEventListener('focusin', ({ target }) => !(target as HTMLElement).matches(':focus-visible') && (target as HTMLElement).blur());
  }
}
