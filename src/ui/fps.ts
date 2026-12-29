/** For testers (`?fps`): how fast the game runs. Returns what to call after every picture. `about`: what else to show. */
export function showFps(ui: HTMLElement, about: () => string): () => void {
  const sign = document.createElement('p');
  sign.className = 'fps';
  ui.append(sign);
  let started = 0; // milliseconds from the call of the page to the first picture
  let from = 0;
  let pictures = 0;
  return () => {
    if (!started) started = from = performance.now();
    else pictures += 1;
    const time = performance.now() - from;
    if (time < 1000) return;
    sign.textContent = `${Math.round((1000 * pictures) / time)} fps, ${about()}, loaded in ${(started / 1000).toFixed(1)} s`;
    from += time;
    pictures = 0;
  };
}
