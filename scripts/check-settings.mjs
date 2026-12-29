// Check the settings (docs/SPEC.md 11): the sign with a real mouse and real keys, what is kept from one visit to
// the next, how evenly the limit for the frames a second works, and the real game changing its quality.
//
//   npm run check:settings
//
// A minute or two: the game is drawn in software here. Cloud-only: needs the pre-installed Playwright.
import { collectProblems, launchChromium } from './lib/browser.mjs';
import { startServer } from './lib/vite-server.mjs';

const problems = [];
const expect = (what, ok, seen) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}: ${seen}`);
  if (!ok) problems.push(what);
};

const server = await startServer();
const browser = await launchChromium();
try {
  // --- The limit, on screens of many speeds (frames that come up to 1 ms early or late) ------
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = collectProblems(page);
  const open = async () => {
    await page.goto(`${server.url}tests/settings/index.html`);
    await page.waitForFunction(() => window.seen);
    await page.evaluate(() => document.fonts.ready);
  };
  await open();
  const rates = await page.evaluate(async () => {
    const { Loop } = await import('/src/core/loop.ts');
    const { FPS_LIMITS } = await import('/src/config/game.ts');
    const found = [];
    for (const screen of [59.94, 60, 75, 90, 119.88, 120, 144, 165, 240]) {
      for (const limit of FPS_LIMITS) {
        let tick;
        let now = 0;
        let seed = 7;
        const drawn = [];
        const loop = new Loop({ three: { setAnimationLoop: (fn) => (tick = fn) }, beginFrame() {}, endFrame() {} });
        loop.setLimit(limit);
        loop.onRender(() => drawn.push(now));
        loop.start();
        for (let i = 0; i < 20 * screen; i += 1) {
          seed = (seed * 48271) % 2147483647;
          now = 5000 + (1000 * i) / screen + 2 * (seed / 2147483647 - 0.5);
          tick(now);
        }
        const gaps = drawn.filter((time) => time > 5500).map((time, i, all) => time - all[i - 1]).slice(1);
        found.push({ screen, limit, fps: (1000 * gaps.length) / gaps.reduce((a, b) => a + b, 0), longest: Math.max(...gaps) });
      }
    }
    return found;
  });
  const wrong = rates.filter(({ screen, limit, fps, longest }) => {
    const aim = Math.min(screen, limit || Infinity);
    return Math.abs(fps - aim) > 0.03 * aim || longest > 1000 / aim + 1000 / screen + 3;
  });
  expect('every limit holds on every screen, without a jerk', wrong.length === 0, wrong.length ? JSON.stringify(wrong) : `${rates.length} pairs, at most 3 % off`);

  // --- The sign --------------------------------------------------------------------------------
  const sees = () =>
    page.evaluate(() => {
      const sign = document.querySelector('.settings');
      const { quality, maxFps } = window.seen.settings;
      return {
        open: getComputedStyle(sign).visibility === 'visible',
        chosen: [...sign.querySelectorAll('input:checked')].map(({ value }) => value).join(' '),
        put: `${quality} ${maxFps}`,
        says: sign.querySelector('.what').textContent,
        watching: window.seen.watching,
        focus: document.activeElement.value ?? document.activeElement.tagName,
      };
    });
  const steers = async (key) => {
    await page.keyboard.down(key);
    const moves = await page.evaluate((code) => window.seen.steers(code), key);
    await page.keyboard.up(key);
    return moves;
  };
  const settled = () => page.waitForTimeout(600);
  let now = await sees();
  expect('it is away at first, and the first visit has Auto and no limit', !now.open && now.chosen === 'auto 0' && now.watching === 0, JSON.stringify(now));

  await page.click('.cog');
  await settled();
  await page.click('text=High');
  now = await sees();
  expect('the button opens it, and a click chooses', now.open && now.chosen === 'high 0' && now.put === 'high 0' && now.watching === 1, JSON.stringify(now));
  expect('it says that it takes a moment', now.says.startsWith('One moment'), now.says);
  await page.evaluate(() => window.seen.done());
  now = await sees();
  expect('and then what the level is for', !now.says.startsWith('One moment'), now.says);
  await page.click('text=60');
  expect('after a click the arrows still move the city', (await steers('ArrowRight')) && (await sees()).chosen === 'high 60', JSON.stringify(await sees()));
  await page.keyboard.press('Escape');
  await settled();
  now = await sees();
  expect('Esc puts it away', !now.open && now.watching === 0 && now.focus === 'BODY', JSON.stringify(now));

  await page.keyboard.press('Escape');
  await settled();
  now = await sees();
  expect('Esc brings it back, at the level that is on', now.open && now.focus === 'high', JSON.stringify(now));
  const moved = await steers('ArrowRight');
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowLeft');
  now = await sees();
  expect('with the keys, the arrows choose and the city stays', !moved && now.put === 'extreme 30', JSON.stringify(now));
  await page.keyboard.press('Escape');
  await settled();
  expect('and move it again when the sign is away', (await steers('ArrowRight')) && (await sees()).put === 'extreme 30', JSON.stringify(await sees()));

  await open();
  expect('the next visit has the same', (await sees()).chosen === 'extreme 30', (await sees()).chosen);
  const odd = await page.evaluate(async () => {
    const { SAVE_KEY } = await import('/src/config/game.ts');
    const found = [];
    for (const kept of ['{', 'null', '7', '{"version":0,"settings":{"quality":"low","maxFps":30}}', '{"version":1}', '{"version":1,"settings":{"quality":"best","maxFps":31}}']) {
      localStorage.setItem(SAVE_KEY, kept);
      found.push(window.seen.loadSettings());
    }
    localStorage.clear();
    Object.defineProperty(window, 'localStorage', { get: () => { throw new Error('blocked'); } });
    found.push(window.seen.loadSettings());
    return found;
  });
  expect('whatever is not a save counts as a first visit', odd.every(({ quality, maxFps }) => quality === 'auto' && maxFps === 0), `${odd.length} kinds`);

  for (const [width, height] of [[1366, 768], [390, 844], [844, 390], [320, 568]]) {
    await page.setViewportSize({ width, height });
    await open();
    await page.click('.cog');
    await settled();
    const bad = await page.evaluate(() => {
      const box = (node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        return range.getBoundingClientRect();
      };
      const sign = document.querySelector('.settings');
      const { left, right, bottom } = sign.getBoundingClientRect();
      const found = left < 0 || right > innerWidth || bottom > innerHeight ? ['the sign'] : [];
      if (sign.scrollWidth > sign.clientWidth) found.push('its width');
      for (const wire of sign.querySelectorAll('.wire')) {
        const names = [...wire.children].map((label) => box(label.lastChild));
        names.forEach((name, i) => (name.left < left || name.right > right || (i > 0 && name.left < names[i - 1].right + 3)) && found.push(wire.children[i].textContent.trim()));
      }
      return found;
    });
    expect(`everything has room at ${width} x ${height}`, bad.length === 0, bad.join(', ') || 'yes');
  }

  // --- The real game ---------------------------------------------------------------------------
  const game = await browser.newPage({ viewport: { width: 640, height: 480 } });
  errors.push(...collectProblems(game));
  const start = async () => {
    await game.goto(server.url);
    await game.click('.cog', { timeout: 120_000 });
  };
  const level = (name) => game.waitForFunction((name) => document.querySelector('.settings dd:nth-of-type(3)').textContent.startsWith(name), name, { timeout: 120_000 });
  const line = () => game.evaluate(() => document.querySelector('.settings dl').innerText.replaceAll('\n', ' '));
  await start();
  await level('medium');
  expect('the game starts with Medium', true, await line());
  await game.click('text=High');
  await level('high');
  expect('and changes to High', true, await line());
  await game.click('text=Low');
  await game.click('text=Medium');
  await game.click('text=Low');
  await level('low');
  await game.waitForTimeout(3000);
  expect('who cannot decide gets the last choice', (await line()).includes('Picture Low'), await line());
  await start();
  await level('low');
  expect('the next visit starts with that', true, await line());
  expect('the console stays clean', errors.length === 0, errors.map(({ text }) => text).join('; ') || 'yes');
} finally {
  await browser.close();
  await server.close();
}
for (const problem of problems) console.error(`check:settings: ${problem}`);
console.log(problems.length ? 'check:settings: FAILED' : 'check:settings: OK');
process.exit(problems.length ? 1 : 0);
