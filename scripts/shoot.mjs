// Screenshots + console + draw-call check (SPEC §12 "before calling any phase done").
//
//   npm run shoot                       dev server, default view
//   npm run shoot -- --prod             production build (run `npm run build` first)
//   npm run shoot -- --label phase0 --query "quality=high"
//   npm run shoot -- --draft --views hero,game --query clay   the kit's cloud drafts (`npm run draft`)
//   npm run shoot -- --sizes 1920x1080 --jobs 4   one size only (quick looks); pages at once (default 3)
//   npm run shoot -- --settle 600   let the scene run for so many milliseconds before its picture
//
// Writes PNGs and report.json to shots/<label>/ (git-ignored). Exits 1 if the console shows any
// error or warning, or a request fails. Cloud-only: needs the pre-installed Playwright.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { collectInfo, collectProblems, launchChromium } from './lib/browser.mjs';
import { draftModelsPlugin } from './lib/draft-models.mjs';
import { ROOT, startServer } from './lib/vite-server.mjs';

const DEFAULT_SIZES = '1366x768,1920x1080';
const DRAW_CALL_BUDGET = 300;

/**
 * Most laptops let a shader read no more textures than WebGL 2 promises: 16 in the half that colours the pixels, 32 in
 * all. This machine allows twice as many, so it has to pretend, or a shader that fails there would pass here.
 */
function laptopLimits() {
  const gl = WebGL2RenderingContext.prototype;
  const { getParameter, linkProgram } = gl;
  const most = { [gl.MAX_TEXTURE_IMAGE_UNITS]: 16, [gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS]: 16, [gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS]: 32 };
  gl.getParameter = function (name) {
    return most[name] ?? getParameter.call(this, name);
  };
  gl.linkProgram = function (program) {
    linkProgram.call(this, program);
    const shader = this.getAttachedShaders(program).find((s) => this.getShaderParameter(s, gl.SHADER_TYPE) === gl.FRAGMENT_SHADER);
    const names = [...this.getShaderSource(shader).matchAll(/uniform\s+(?:\w+\s+)?[iu]?sampler\w+\s+(\w+)/g)].map((found) => found[1]);
    const read = new Set(names.filter((name) => this.getUniformLocation(program, name)));
    if (read.size > 16) console.error(`A shader reads ${read.size} textures (${[...read].join(', ')}): most laptops allow 16.`);
  };
}

function parseArgs(argv) {
  const args = { prod: false, draft: false, scale: 1, label: 'latest', query: '', views: ['default'], settleMs: 0, jobs: 3, sizes: DEFAULT_SIZES };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--prod') args.prod = true;
    else if (arg === '--draft') args.draft = true;
    else if (arg === '--scale') args.scale = Number(argv[++i]);
    else if (arg === '--label') args.label = argv[++i];
    else if (arg === '--query') args.query = argv[++i];
    else if (arg === '--views') args.views = argv[++i].split(',');
    else if (arg === '--settle') args.settleMs = Number(argv[++i]);
    else if (arg === '--jobs') args.jobs = Math.max(1, Number(argv[++i]));
    else if (arg === '--sizes') args.sizes = argv[++i];
    else throw new Error(`Unknown option ${arg}`);
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
const outDir = join(ROOT, 'shots', args.label);
mkdirSync(outDir, { recursive: true });

const server = await startServer({ mode: args.prod ? 'preview' : 'dev', plugins: args.draft ? [draftModelsPlugin()] : [] });
const browser = await launchChromium();
const report = { mode: args.prod ? 'prod' : 'dev', draft: args.draft, url: server.url, shots: [], ok: true };

/** One view at every size. The page is loaded once: most of the time goes into compiling its shaders. */
async function shoot(view, viewports) {
  const context = await browser.newContext({ viewport: viewports[0], deviceScaleFactor: args.scale });
  const page = await context.newPage();
  await page.addInitScript(laptopLimits);
  const problems = collectProblems(page);
  const info = collectInfo(page);
  const query = ['shoot', view !== 'default' ? `view=${view}` : '', args.query].filter(Boolean).join('&');
  await page.goto(`${server.url}?${query}`, { waitUntil: 'load', timeout: 60_000 });
  // If the game cannot start (such as a view that does not exist) it says so on the page: stop at once.
  await page.waitForFunction(() => window.__snowlight?.ready === true || document.querySelector('.boot-error'), null, { timeout: 90_000 });
  if (await page.$('.boot-error')) throw new Error(`${view}: ${problems.map((p) => p.text).join('\n')}`);
  await page.evaluate(() => document.fonts.ready);
  if (args.settleMs) { // let things move for a while first
    await page.evaluate(() => window.__snowlight.hold(false));
    await page.waitForTimeout(args.settleMs);
  }
  const shots = [];
  for (const viewport of viewports) {
    if (shots.length) {
      await page.setViewportSize(viewport);
      const seen = await page.evaluate(() => window.__snowlight.frames);
      await page.evaluate(() => window.__snowlight.hold(false));
      await page.waitForFunction((n) => window.__snowlight.frames >= n + 2, seen, { timeout: 60_000 });
    }
    const stats = await page.evaluate(() => window.__snowlight.stats());
    const models = await page.evaluate(() => window.__snowlight.models());
    // Software WebGL needs most of a second per frame: without this the page would keep drawing all along.
    await page.evaluate(() => window.__snowlight.hold(true));
    const name = `${viewport.width}x${viewport.height}${view === 'default' ? '' : `-${view}`}.png`;
    await page.screenshot({ path: join(outDir, name) });
    const found = shots.flatMap((shot) => shot.problems).length;
    if (problems.length || stats.drawCalls > DRAW_CALL_BUDGET) report.ok = false;
    shots.push({
      file: `shots/${args.label}/${name}`,
      viewport,
      view,
      stats,
      models,
      problems: problems.slice(found),
      ignoredEnvironmentNoise: problems.ignored.length,
      info,
    });
  }
  await context.close();
  return shots;
}

try {
  const viewports = args.sizes.split(',').map((size) => {
    const [width, height] = size.split('x').map(Number);
    return { width, height };
  });
  const done = new Array(args.views.length);
  let next = 0;
  const worker = async () => {
    while (next < args.views.length) {
      const index = next;
      next += 1;
      done[index] = await shoot(args.views[index], viewports);
    }
  };
  // Vite's first page load compiles the modules; let one page do that before the others join.
  done[0] = await shoot(args.views[0], viewports);
  next = 1;
  await Promise.all(Array.from({ length: Math.min(args.jobs, args.views.length) }, worker));
  report.shots = done.flat();
} finally {
  await browser.close();
  await server.close();
}

writeFileSync(join(outDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);

console.log(`\nshoot (${report.mode}) -> shots/${args.label}/`);
for (const shot of report.shots) {
  const s = shot.stats;
  console.log(
    `  ${shot.file}: ${s.drawCalls} draw calls, ${s.triangles} triangles, ${s.programs} programs, ` +
      `models ${JSON.stringify(shot.models)}, console problems: ${shot.problems.length}` +
      (shot.ignoredEnvironmentNoise ? ` (ignored ${shot.ignoredEnvironmentNoise} known container messages)` : ''),
  );
  for (const p of shot.problems) console.log(`    ! ${p.kind}: ${p.text}`);
}
console.log(report.ok ? 'shoot: OK\n' : 'shoot: FAILED (see problems above)\n');
process.exit(report.ok ? 0 : 1);
