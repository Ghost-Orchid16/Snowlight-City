/** The loading screen of index.html: a string of lights, as many of them on as there is of the city (0 to 1). */
const screen = document.querySelector<HTMLElement>('#loading')!;
const bulbs = [...screen.querySelectorAll('ellipse')];

export function showLoaded(share: number): void {
  bulbs.forEach((bulb, i) => bulb.classList.toggle('lit', i < share * bulbs.length));
  screen.setAttribute('aria-valuenow', String(Math.round(100 * share)));
}

/** `fade`: let the city appear slowly behind it. */
export function endLoading(fade: boolean): void {
  if (!fade) return screen.remove();
  screen.addEventListener('transitionend', ({ target }) => target === screen && screen.remove());
  screen.classList.add('done');
}
