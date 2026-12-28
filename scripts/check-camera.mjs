// Check the camera (docs/SPEC.md 7) with real keys, a mouse and a wheel in a browser.
//
//   npm run check:camera   how long it takes to cross the town, that nobody gets out of it, how near and far
//                          the zoom goes, quarter turns, that the ground follows a drag, and the way home
//
// Time is simulated, so it takes a few seconds. Cloud-only: needs the pre-installed Playwright.
import { collectProblems, launchChromium } from './lib/browser.mjs';
import { startServer } from './lib/vite-server.mjs';

const problems = [];
const expect = (what, ok, seen) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}: ${seen}`);
  if (!ok) problems.push(what);
};
const near = (a, b, by) => Math.abs(a - b) <= by;

const server = await startServer();
const browser = await launchChromium();
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  const errors = collectProblems(page);
  await page.clock.install({ time: 0 });
  await page.goto(`${server.url}tests/camera/index.html`);
  await page.waitForFunction(() => window.seen);
  await page.clock.pauseAt(60_000); // from here on time only passes in wait()
  const seen = () => page.evaluate(() => window.seen());
  const wait = (seconds) => page.clock.runFor(Math.round(seconds * 1000));
  const hold = async (keys, seconds) => {
    for (const key of keys) await page.keyboard.down(key);
    await wait(seconds);
    for (const key of keys) await page.keyboard.up(key);
    await wait(1.5);
  };
  /** Seconds until the camera comes to rest with these keys held, and all the places on the way. */
  const until = async (keys) => {
    for (const key of keys) await page.keyboard.down(key);
    const way = [await seen()];
    let seconds = 0;
    for (;;) {
      await wait(0.25);
      way.push(await seen());
      const [a, b] = way.slice(-2);
      if (Math.hypot(a.x - b.x, a.z - b.z) < 0.02 && seconds > 1) break;
      seconds += 0.25;
    }
    for (const key of keys) await page.keyboard.up(key);
    return { seconds, way };
  };
  await wait(0.5);
  /** Where a place on the ground is in the picture, in pixels. */
  const onScreen = (at) => page.evaluate(({ x, z }) => window.onScreen(x, z), at);
  const start = await seen();
  const [x0, z0, x1, z1] = await page.evaluate(() => window.roam);
  expect('the game begins at its own angles', near(start.yaw, 45, 0.01) && near(start.pitch, 55, 0.01) && near(start.distance, 100, 0.01), JSON.stringify(start));

  await until(['a']);
  await until(['ArrowLeft', 'ArrowDown']);
  const crossing = await until(['d']);
  const end = crossing.way.at(-1);
  expect('one key crosses the town in 25 to 35 s', near(crossing.seconds, 30, 6) && near(end.x, x1, 0.1) && near(end.z, z0, 0.1), `${crossing.seconds} s`);
  await until(['a']);
  const straight = await until(['s', 'd']);
  expect('two keys do too', near(straight.seconds, 30, 6), `${straight.seconds} s`);
  await until(['w']);
  const outside = [...crossing.way, ...straight.way, await seen()].filter(({ x, z }) => x < x0 - 0.01 || x > x1 + 0.01 || z < z0 - 0.01 || z > z1 + 0.01);
  expect('it stays in the town', outside.length === 0, `${outside.length} places outside`);

  await hold(['-'], 6);
  const far = await seen();
  expect('- goes out over the middle of the town', near(far.distance, 2000, 1) && near(far.x, (x0 + x1) / 2, 80) && near(far.z, (z0 + z1) / 2, 80) && near(far.pitch, 60, 0.1), JSON.stringify(far));
  const hidden = [];
  for (let side = 0; side < 4; side += 1) {
    hidden.push(await page.evaluate(() => window.corners.map(({ x, z }) => window.onScreen(x, z)).filter(([x, y]) => x < 0 || x > innerWidth || y < 0 || y > innerHeight).length));
    await hold(['q'], 0.1);
  }
  expect('and has all of the town in the picture, from every side', hidden.every((count) => count === 0), `${hidden.join(', ')} corners of blocks outside`);
  await hold(['='], 8);
  const close = await seen();
  expect('+ goes in to the street', near(close.distance, 26, 0.1) && near(close.pitch, 50, 0.1), JSON.stringify(close));
  await page.mouse.move(700, 400);
  await page.mouse.wheel(0, 300);
  await wait(1.5);
  const wheeled = await seen();
  expect('the wheel zooms', wheeled.distance > close.distance * 1.2, `${close.distance.toFixed(1)} m -> ${wheeled.distance.toFixed(1)} m`);

  await hold(['a', 'w'], 40);
  const corner = await seen();
  await page.keyboard.press('Home');
  let highest = 0;
  for (let i = 0; i < 50; i += 1) {
    await wait(0.1);
    highest = Math.max(highest, (await seen()).distance);
  }
  const home = await seen();
  expect('Home leads back to the start', near(home.x, start.x, 0.05) && near(home.z, start.z, 0.05) && near(home.distance, 100, 0.1) && near(home.yaw, 45, 0.1), JSON.stringify(home));
  expect('from far away it rises on the way', highest > 200 && Math.hypot(corner.x - home.x, corner.z - home.z) > 400, `${Math.hypot(corner.x - home.x, corner.z - home.z).toFixed(0)} m away, up to ${highest.toFixed(0)} m`);

  const place = { x: start.x + 30, z: start.z - 14 };
  const [wx, wy] = await onScreen(place);
  await page.mouse.move(wx, wy);
  for (const [notches, delta] of [[9, -100], [14, 100]]) {
    for (let i = 0; i < notches; i += 1) {
      await page.mouse.wheel(0, delta);
      await wait(0.05);
    }
    await wait(1.5);
    const [ax, ay] = await onScreen(place);
    expect(`the wheel keeps what is under it (${(await seen()).distance.toFixed(0)} m)`, near(ax, wx, 3) && near(ay, wy, 3), `${(ax - wx).toFixed(1)} x ${(ay - wy).toFixed(1)} pixels off`);
  }
  await page.keyboard.press('Home');
  await wait(3);

  const [px, py] = await onScreen(start);
  await page.mouse.move(px, py);
  await page.mouse.down();
  for (let i = 1; i <= 10; i += 1) {
    await page.mouse.move(px + 20 * i, py + 10 * i);
    await wait(0.03);
  }
  await page.mouse.up();
  await wait(1.5);
  const [qx, qy] = await onScreen(start);
  expect('the ground follows a drag of 200 x 100 pixels', near(qx - px, 200, 20) && near(qy - py, 100, 12), `${(qx - px).toFixed(0)} x ${(qy - py).toFixed(0)}`);

  await page.keyboard.press('e');
  let last = (await seen()).yaw;
  let most = 0;
  for (let i = 0; i < 100; i += 1) {
    await wait(0.016);
    const { yaw } = await seen();
    most = Math.max(most, Math.abs(yaw - last));
    last = yaw;
  }
  expect('E turns the view by a quarter, smoothly', near(last, -45, 0.1) && most < 5, `to ${last.toFixed(1)} degrees, at most ${most.toFixed(1)} a frame`);
  await page.keyboard.press('q');
  await page.keyboard.press('q');
  await wait(2.5);
  expect('Q turns it back, and on', near((await seen()).yaw, 135, 0.1), `${(await seen()).yaw.toFixed(1)} degrees`);
  await page.keyboard.press('Home');
  await wait(0.5);
  await hold(['d'], 1);
  const taken = await seen();
  await wait(2);
  const later = await seen();
  expect('who steers takes over from a flight', near(later.x, taken.x, 0.05) && near(later.yaw, 45, 0.1), JSON.stringify(later));
  for (const { text } of errors) problems.push(text);
} finally {
  await browser.close();
  await server.close();
}
for (const problem of problems) console.error(`check:camera: ${problem}`);
console.log(problems.length ? 'check:camera: FAILED' : 'check:camera: OK');
process.exit(problems.length ? 1 : 0);
