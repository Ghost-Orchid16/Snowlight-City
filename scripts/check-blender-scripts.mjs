// Syntax-check every Blender Python script without Blender (Python's py_compile).
//
//   npm run check:blender
//
// The cloud cannot run Blender, so this is the cloud-side check for blender/**/*.py: it catches
// syntax errors before a laptop round trip. It cannot check bpy calls; the laptop build log does.
// Compiled files go to a temporary folder, never next to the scripts.
import { execFile, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';
import { findPython } from './lib/python.mjs';
import { ROOT } from './lib/vite-server.mjs';

/** Blender's bundled Python may be older than the cloud's: the kit must parse as Python 3.11. */
const BLENDER_PYTHON = [3, 11];

function listPython(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === '__pycache__') return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return listPython(path);
    return entry.name.endsWith('.py') ? [path] : [];
  });
}

const python = findPython();
if (!python) {
  console.error('check:blender: Python 3 was not found (needed only for this syntax check).');
  process.exit(1);
}

const files = listPython(join(ROOT, 'blender')).sort();
const name = (file) => relative(ROOT, file).split('\\').join('/');
const cache = mkdtempSync(join(tmpdir(), 'snowlight-pycheck-'));
const COMPILE = `
import ast, py_compile, sys
version, out = (int(sys.argv[1]), int(sys.argv[2])), sys.argv[3]
for path in sys.argv[4:]:
    try:
        py_compile.compile(path, cfile=out, doraise=True)
        ast.parse(open(path, encoding="utf-8").read(), path, feature_version=version)
        print("ok " + path)
    except Exception as error:
        print("FAIL " + path + " " + " ".join(str(error).split()))
`;
let compiled = '';
try {
  compiled = spawnSync(python, ['-c', COMPILE, ...BLENDER_PYTHON.map(String), join(cache, 'out.pyc'), ...files], { encoding: 'utf8' }).stdout;
} finally {
  rmSync(cache, { recursive: true, force: true });
}
const good = new Set(compiled.split('\n').filter((line) => line.startsWith('ok ')).map((line) => line.slice(3).trim()));
const failed = files.length - good.size;
for (const file of files) if (!good.has(file)) console.log(`  FAIL  ${compiled.split('\n').find((line) => line.startsWith(`FAIL ${file} `))?.slice(5) ?? name(file)}`);
console.log(`check:blender: ${good.size}/${files.length} Blender scripts compile as Python ${BLENDER_PYTHON.join('.')}${failed ? '' : ' (syntax only; bpy is checked by the laptop build)'}`);

// The geometry kit is plain Python, so the cloud can run its unit tests for real: every test file in a
// process of its own, as many at a time as there are processors.
const run = promisify(execFile);
const waiting = files.map(name).filter((file) => /kit\/tests\/test_\w+\.py$/.test(file)).map((file) => file.replace(/^blender\//, '').replace(/\.py$/, '').replaceAll('/', '.'));
const results = [];
await Promise.all(
  Array.from({ length: Math.min(4, availableParallelism()) }, async () => {
    while (waiting.length) {
      const module = waiting.shift();
      const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1' };
      const { stdout, stderr, code = 0 } = await run(python, ['-m', 'unittest', module], { cwd: join(ROOT, 'blender'), env, maxBuffer: 1 << 26 }).catch((error) => error);
      const text = `${stderr}${stdout}`.trim();
      results.push({ module, ok: code === 0, count: Number(/^Ran (\d+) test/m.exec(text)?.[1] ?? 0), text });
    }
  }),
);
const bad = results.filter((result) => !result.ok);
console.log(`check:blender: kit unit tests: ${results.reduce((sum, { count }) => sum + count, 0)} in ${results.length} files, ${bad.length ? `FAILED in ${bad.map(({ module }) => module).join(', ')}` : 'all passed'}`);
for (const { text } of bad) console.log(text);
process.exit(failed || bad.length ? 1 : 0);
