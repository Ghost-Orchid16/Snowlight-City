// Screenshots + console + draw-call check (SPEC §12 "before calling any phase done").
//
//   npm run shoot                       dev server, default view
//   npm run shoot -- --prod             production build (run `npm run build` first)
//   npm run shoot -- --label phase0 --query "quality=high"
//   npm run shoot -- --draft --views hero,game --query clay   the kit's cloud drafts (`npm run draft`)
//
// Writes PNGs and report.json to shots/<label>/ (git-ignored). Exits 1 if the console shows any
// error or warning, or a request fails. Cloud-only: needs the pre-installed Playwright.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { collectInfo, collectProblems, launchChromium } from './lib/browser.mjs';
import { draftModelsPlugin } from './lib/draft-models.mjs';
import { ROOT, startServer } from './lib/vite-server.mjs';

const VIEWPORTS = [
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
];
const DRAW_CALL_BUDGET = 300;

function parseArgs(argv) {
  const args = { prod: false, draft: false, scale: 1, label: 'latest', query: '', views: ['default'], settleMs: 1500 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--prod') args.prod = true;
    else if (arg === '--draft') args.draft = true;
    else if (arg === '--scale') args.scale = Number(argv[++i]);
    else if (arg === '--label') args.label = argv[++i];
    else if (arg === '--query') args.query = argv[++i];
    else if (arg === '--views') args.views = argv[++i].split(',');
    else if (arg === '--settle') args.settleMs = Number(argv[++i]);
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

try {
  for (const viewport of VIEWPORTS) {
    for (const view of args.views) {
      const context = await browser.newContext({ viewport, deviceScaleFactor: args.scale });
      const page = await context.newPage();
      const problems = collectProblems(page);
      const info = collectInfo(page);
      const query = ['shoot', view !== 'default' ? `view=${view}` : '', args.query].filter(Boolean).join('&');
      await page.goto(`${server.url}?${query}`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__snowlight?.ready === true, null, { timeout: 60_000 });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(args.settleMs);
      const stats = await page.evaluate(() => window.__snowlight.stats());
      const models = await page.evaluate(() => window.__snowlight.models());
      const name = `${viewport.width}x${viewport.height}${view === 'default' ? '' : `-${view}`}.png`;
      const file = join(outDir, name);
      await page.screenshot({ path: file });
      const shot = {
        file: `shots/${args.label}/${name}`,
        viewport,
        view,
        stats,
        models,
        problems: [...problems],
        ignoredEnvironmentNoise: problems.ignored.length,
        info,
      };
      if (problems.length || stats.drawCalls > DRAW_CALL_BUDGET) report.ok = false;
      report.shots.push(shot);
      await context.close();
    }
  }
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
