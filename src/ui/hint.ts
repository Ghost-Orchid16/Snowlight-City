/** How to get about, on a street sign at the bottom of the picture. */
const KEYS = [['WASD', 'or drag to look around'], ['Wheel', 'to zoom'], ['Q  E', 'to turn'], ['Home', 'to go back']];
const FINGERS = [['Drag', 'to look around'], ['Pinch', 'to zoom']];
/** Milliseconds that it stays once somebody has found out. */
const STAY = 6000;

/** Returns what to call when somebody does get about. */
export function showHint(ui: HTMLElement): () => void {
  const sign = document.createElement('p');
  sign.className = 'hint';
  for (const [key, what] of window.matchMedia('(pointer: coarse)').matches ? FINGERS : KEYS) {
    const part = document.createElement('span');
    const name = document.createElement('b');
    name.textContent = key!;
    part.append(name, ` ${what}`);
    sign.append(part);
  }
  sign.addEventListener('transitionend', () => sign.remove());
  ui.append(sign);
  let known = false;
  return () => {
    if (known) return;
    known = true;
    window.setTimeout(() => sign.classList.add('done'), STAY);
  };
}
