// Syntax-check every Blender Python script without Blender (Python's py_compile).
//
//   npm run check:blender
//
// The cloud cannot run Blender, so this is the cloud-side check for blender/**/*.py: it catches
// syntax errors before a laptop round trip. It cannot check bpy calls; the laptop build log does.
// Compiled files go to a temporary folder, never next to the scripts.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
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
const cache = mkdtempSync(join(tmpdir(), 'snowlight-pycheck-'));
let failed = 0;
try {
  for (const file of files) {
    const name = relative(ROOT, file).split('\\').join('/');
    const result = spawnSync(
      python,
      [
        '-c',
        'import ast, py_compile, sys; py_compile.compile(sys.argv[1], cfile=sys.argv[2], doraise=True); ' +
          'ast.parse(open(sys.argv[1], encoding="utf-8").read(), sys.argv[1], feature_version=(int(sys.argv[3]), int(sys.argv[4])))',
        file,
        join(cache, 'out.pyc'),
        String(BLENDER_PYTHON[0]),
        String(BLENDER_PYTHON[1]),
      ],
      { encoding: 'utf8' },
    );
    if (result.status === 0) console.log(`  ok    ${name}`);
    else {
      failed += 1;
      console.log(`  FAIL  ${name}\n${(result.stderr || result.stdout).trim()}`);
    }
  }
} finally {
  rmSync(cache, { recursive: true, force: true });
}
console.log(`check:blender: ${files.length - failed}/${files.length} Blender scripts compile as Python ${BLENDER_PYTHON.join('.')}${failed ? '' : ' (syntax only; bpy is checked by the laptop build)'}`);

// The geometry kit is plain Python, so the cloud can run its unit tests for real.
const tests = spawnSync(python, ['-m', 'unittest', 'discover', '-s', join(ROOT, 'blender', 'kit', 'tests'), '-t', join(ROOT, 'blender')], {
  encoding: 'utf8',
  env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
});
const summary = `${tests.stderr}${tests.stdout}`.trim().split('\n').filter((line) => /^(Ran |OK|FAILED)/.test(line));
console.log(`check:blender: kit unit tests: ${summary.join(', ') || 'no output'}`);
if (tests.status !== 0) console.log(`${tests.stderr}${tests.stdout}`);
process.exit(failed || tests.status !== 0 ? 1 : 0);
