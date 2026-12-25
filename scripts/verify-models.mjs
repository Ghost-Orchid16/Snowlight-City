// Check the Blender -> GLB -> three.js pipeline (plan, Phase 0 step 8).
//
//   npm run verify-models                     every model: raw export, optimised copy, browser
//   npm run verify-models -- --self-test      the same checks on a synthetic stand-in, plus a
//                                             deliberately broken copy that must fail
//   npm run verify-models -- --draft          all that the kit has built (`npm run draft` first): general static checks
//   npm run verify-models -- --skip-browser   static checks only
//   npm run verify-models -- --only name      one model
//
// (a) The raw GLB in blender/export, or .cache/draft/export if the laptop has built nothing, read with
//     gltf-transform: validator, _WINDOW and _PART types, counts, values and placement, the marker node, the
//     palette texture and UVs.
// (b) The same after `npm run models` (public/models), plus meshopt and float positions. The
//     manifest must match the raw file, or it is stale.
// (c, d) pipeline_test in Chromium: GLTFLoader must see _window and _part with the right values,
//     and a test shader must light the windows and swing one part (screenshots in .cache/verify/).
// Exits 1 if any check fails. The browser part is cloud-only (it needs the pre-installed Playwright).
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { collectProblems, launchChromium, loadPlaywright } from './lib/browser.mjs';
import { buildModels, createIO, KIT_EXPORT, listGlbs, modelSource, readManifest, repoRelative, sha256, validateGlb } from './lib/gltf.mjs';
import { Report, checkGeneral, checkPipeline } from './lib/model-checks.mjs';
import {
  PALETTE_PATH,
  PIPELINE_ASSET,
  PaletteInfo,
  SPEC_PATH,
  buildSyntheticPipelineGlb,
  expectations,
  loadJson,
} from './lib/pipeline-spec.mjs';
import { ROOT, startServer } from './lib/vite-server.mjs';

const MOVED_ANGLE = 1.2;

function parseArgs(argv) {
  const args = { selfTest: false, draft: false, skipBrowser: false, only: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--self-test') args.selfTest = true;
    else if (argv[i] === '--draft') args.draft = args.skipBrowser = true;
    else if (argv[i] === '--skip-browser') args.skipBrowser = true;
    else if (argv[i] === '--only') args.only = argv[++i];
    else throw new Error(`Unknown option ${argv[i]}`);
  }
  return args;
}

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} kB`;
const args = parseArgs(process.argv.slice(2));
const spec = loadJson(SPEC_PATH);
const paletteData = loadJson(PALETTE_PATH);
const palette = new PaletteInfo(paletteData);
const exp = expectations(spec);
const io = await createIO();
const reports = [];

let { dir: rawDir, kit } = modelSource();
let optDir = join(ROOT, 'public', 'models');
if (args.draft) {
  [rawDir, kit] = [KIT_EXPORT, true];
  optDir = join(ROOT, '.cache', 'draft', 'models');
}
if (args.selfTest) {
  const base = join(ROOT, '.cache', 'selftest');
  rmSync(base, { recursive: true, force: true });
  [rawDir, kit] = [join(base, 'export'), false];
  optDir = join(base, 'models');
  mkdirSync(rawDir, { recursive: true });
  const synthetic = await buildSyntheticPipelineGlb(io, spec, paletteData);
  writeFileSync(join(rawDir, `${PIPELINE_ASSET}.glb`), synthetic);
  console.log(`self-test: synthetic ${PIPELINE_ASSET}.glb (${kb(synthetic.byteLength)}) in ${repoRelative(rawDir)}/, built to the Blender conventions`);
  await buildModels({ srcDir: rawDir, outDir: optDir, log: (line) => console.log(`self-test: models${line}`) });
  reports.push(await brokenCopyMustFail(synthetic));
}

const manifestPath = join(optDir, 'manifest.json');
const manifest = readManifest(manifestPath);
/** The kit's test model is not part of the game (`npm run models`), so it is only among all that the kit has built. */
const shipped = (name) => !kit || args.draft || name !== PIPELINE_ASSET;
const raws = listGlbs(rawDir).filter((path) => shipped(basename(path, '.glb')) && (!args.only || basename(path, '.glb') === args.only));
if (!raws.length) {
  console.log(`verify-models: no models in ${repoRelative(rawDir)}/ yet, so there is nothing to verify.`);
  console.log('verify-models: run `npm run draft` first, or try `npm run verify-models -- --self-test`.');
  process.exit(0);
}

// --- (a) raw and (b) optimised: static checks ----------------------------------------------------------

async function staticChecks(report, bytes, name, optimised) {
  let document;
  try {
    document = await io.readBinary(new Uint8Array(bytes));
  } catch (error) {
    report.fail('read GLB', error.message);
    return;
  }
  let validation;
  try {
    validation = await validateGlb(io, bytes, `${name}.glb`);
  } catch (error) {
    report.warn('glTF validator', `could not run: ${error.message}`);
    validation = false;
  }
  checkGeneral(report, { document, validation, palette, optimised, kit });
  if (name === PIPELINE_ASSET && !kit) checkPipeline(report, document, exp, palette);
}

const rawNames = new Set();
for (const raw of raws) {
  const name = basename(raw, '.glb');
  rawNames.add(name);
  const bytes = readFileSync(raw);
  const rawReport = new Report(`${name}: raw export (${repoRelative(raw)}, ${kb(bytes.length)})`);
  await staticChecks(rawReport, bytes, name, false);
  reports.push(rawReport);

  const entry = manifest.models?.[name];
  const optPath = entry ? join(optDir, basename(entry.file)) : null;
  if (!entry || !existsSync(optPath)) {
    const missing = new Report(`${name}: optimised copy`);
    missing.fail('optimised copy', `missing from ${repoRelative(manifestPath)}: run npm run models`);
    reports.push(missing);
    continue;
  }
  const optBytes = readFileSync(optPath);
  const share = ((100 * optBytes.length) / bytes.length).toFixed(0);
  const optReport = new Report(`${name}: optimised (${repoRelative(optPath)}, ${kb(optBytes.length)}, ${share}% of raw)`);
  optReport.check(
    entry.sourceSha256 === sha256(bytes),
    'up to date',
    'built from the current raw export',
    'stale: the raw export changed since `npm run models`; run it again',
  );
  optReport.check(entry.bytes === optBytes.length, 'manifest entry', `${entry.file}, ${entry.bytes} bytes`, `manifest says ${entry.bytes} bytes, file has ${optBytes.length}`);
  await staticChecks(optReport, optBytes, name, true);
  reports.push(optReport);
}
const orphans = Object.keys(manifest.models ?? {}).filter((name) => !rawNames.has(name) && (!args.only || name === args.only));
if (orphans.length) {
  const report = new Report('manifest');
  report.fail('orphaned entries', `${orphans.join(', ')} have no raw export: run npm run models`);
  reports.push(report);
}

// --- (c, d) browser ------------------------------------------------------------------------------------

/** Serves the GLBs under test at /__verify__/<kind>/<file>.glb from the dev server. */
function verifyFilesPlugin(dirs) {
  return {
    name: 'snowlight:verify-files',
    configureServer(server) {
      server.middlewares.use('/__verify__', (req, res) => {
        const [kind, file] = decodeURIComponent((req.url ?? '').split('?')[0]).replace(/^\/+/, '').split('/');
        const dir = Object.hasOwn(dirs, kind) ? dirs[kind] : null;
        const path = dir && file && /^[\w.-]+\.glb$/i.test(file) ? join(dir, file) : null;
        if (!path || !existsSync(path)) {
          res.statusCode = 404;
          res.end('not found');
          return;
        }
        res.setHeader('Content-Type', 'model/gltf-binary');
        res.setHeader('Cache-Control', 'no-store');
        res.end(readFileSync(path));
      });
    },
  };
}

async function browserChecks() {
  const targets = [['raw', `${PIPELINE_ASSET}.glb`]];
  const optimised = manifest.models?.[PIPELINE_ASSET];
  if (optimised) targets.push(['optimised', basename(optimised.file)]);
  const server = await startServer({ mode: 'dev', plugins: [verifyFilesPlugin({ raw: rawDir, optimised: optDir })] });
  const browser = await launchChromium();
  const shotsDir = join(ROOT, '.cache', 'verify');
  mkdirSync(shotsDir, { recursive: true });
  try {
    for (const [kind, file] of targets) {
      const report = new Report(`${PIPELINE_ASSET} in Chromium (${kind}, three.js GLTFLoader + test shader)`);
      const context = await browser.newContext({ viewport: { width: 960, height: 720 }, deviceScaleFactor: 1 });
      const page = await context.newPage();
      const problems = collectProblems(page);
      const model = `/__verify__/${kind}/${file}`;
      await page.goto(`${server.url}tests/pipeline/index.html?model=${encodeURIComponent(model)}`, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__verify?.done === true, null, { timeout: 90_000 });
      const result = await page.evaluate(() => {
        const state = window.__verify;
        return { checks: state.checks, info: state.info, error: state.error ?? null };
      });
      for (const item of result.checks) report.check(item.ok, item.name, item.detail);
      if (result.error) report.fail('test page', result.error.split('\n')[0]);
      for (const mesh of result.info.meshes ?? []) {
        const attributes = Object.entries(mesh.attributes)
          .map(([name, shape]) => `${name} (${shape})`)
          .join(', ');
        report.info(`three.js mesh ${mesh.name}`, attributes);
      }
      report.info('probes seen by three.js', JSON.stringify(result.info.probes ?? {}));
      const label = `${args.selfTest ? 'selftest-' : ''}${kind}`;
      if (!result.error) {
        await page.evaluate(() => window.__verify.show(0));
        await page.screenshot({ path: join(shotsDir, `${label}-rest.png`) });
        await page.evaluate((angle) => window.__verify.show(angle), MOVED_ANGLE);
        await page.screenshot({ path: join(shotsDir, `${label}-moved.png`) });
        report.info('screenshots', `.cache/verify/${label}-rest.png and ${label}-moved.png`);
      }
      const ignored = problems.ignored.length ? ` (${problems.ignored.length} known container messages ignored)` : '';
      report.check(
        problems.length === 0,
        'browser console',
        `clean${ignored}`,
        problems
          .slice(0, 5)
          .map((p) => `${p.kind}: ${p.text}`)
          .join(' | '),
      );
      await context.close();
      reports.push(report);
    }
  } finally {
    await browser.close();
    await server.close();
  }
}

if (rawNames.has(PIPELINE_ASSET) && !args.skipBrowser) {
  if (loadPlaywright()) await browserChecks();
  else {
    const report = new Report('browser checks');
    report.warn('skipped', 'Playwright is not installed on this machine (the cloud has it)');
    reports.push(report);
  }
}

// --- self-test: the checks must catch a broken file ----------------------------------------------------

async function brokenCopyMustFail(bytes) {
  const document = await io.readBinary(new Uint8Array(bytes));
  const nodes = document.getRoot().listNodes();
  const byName = (name) => nodes.find((node) => node.getName() === name);
  const [a, b] = [exp.windows[0].seed, exp.windows[1].seed];
  for (const primitive of byName(exp.objects.block).getMesh().listPrimitives()) {
    const accessor = primitive.getAttribute('_WINDOW');
    for (let i = 0, el = [0, 0]; i < accessor.getCount(); i += 1) {
      accessor.getElement(i, el);
      if (Math.abs(el[1] - a) < 1e-6) el[1] = b;
      else if (Math.abs(el[1] - b) < 1e-6) el[1] = a;
      accessor.setElement(i, el);
    }
  }
  for (const primitive of byName(exp.objects.figure).getMesh().listPrimitives()) {
    const accessor = primitive.getAttribute('_PART');
    for (let i = 0, el = [0, 0, 0, 0]; i < accessor.getCount(); i += 1) {
      accessor.getElement(i, el);
      accessor.setElement(i, [el[0], ...exp.parts.get(Math.round(el[0])).blenderPivot]);
    }
  }
  byName(exp.markers[0].name).setExtras({});

  const broken = new Report('broken copy');
  checkGeneral(broken, { document, validation: false, palette, optimised: false });
  checkPipeline(broken, document, exp, palette);
  const failed = new Set(broken.items.filter((item) => item.status === 'fail').map((item) => item.name));
  const mustFail = ['_WINDOW on the right geometry', '_PART pivots', `marker ${exp.markers[0].name}`, 'marker nodes'];
  const report = new Report('self-test: a deliberately broken copy (seeds swapped, pivots in Blender space, marker extras removed)');
  for (const name of mustFail) report.check(failed.has(name), `catches: ${name}`, 'failed, as it should', 'was NOT caught');
  const surprise = [...failed].filter((name) => !mustFail.includes(name));
  report.check(surprise.length === 0, 'nothing else fails', 'only the broken parts fail', `unexpected failures: ${surprise.join(', ')}`);
  return report;
}

// --- report --------------------------------------------------------------------------------------------

const LABEL = { pass: 'PASS', fail: 'FAIL', warn: 'WARN', info: 'info' };
for (const report of reports) {
  console.log(`\n${report.title}`);
  for (const item of report.items) console.log(`  ${LABEL[item.status]}  ${item.name}${item.detail ? `: ${item.detail}` : ''}`);
}
const failed = reports.reduce((n, r) => n + r.count('fail'), 0);
const warned = reports.reduce((n, r) => n + r.count('warn'), 0);
const passed = reports.reduce((n, r) => n + r.count('pass'), 0);
mkdirSync(join(ROOT, '.cache', 'verify'), { recursive: true });
const reportPath = join(ROOT, '.cache', 'verify', args.selfTest ? 'selftest-report.json' : 'report.json');
writeFileSync(reportPath, `${JSON.stringify({ selfTest: args.selfTest, passed, failed, warned, reports }, null, 2)}\n`);
console.log(`\nverify-models${args.selfTest ? ' --self-test' : ''}: ${passed} passed, ${failed} failed, ${warned} warnings (${repoRelative(reportPath)})`);
process.exit(failed ? 1 : 0);
