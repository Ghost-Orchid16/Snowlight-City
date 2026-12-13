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
import { ROOT } from './lib/vite-server.mjs';

function findPython() {
  for (const candidate of ['python3', 'python', 'py']) {
    const probe = spawnSync(candidate, ['--version'], { encoding: 'utf8' });
    if (probe.status === 0 && /Python 3\./.test(`${probe.stdout}${probe.stderr}`)) return candidate;
  }
  return null;
}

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
      ['-c', 'import py_compile, sys; py_compile.compile(sys.argv[1], cfile=sys.argv[2], doraise=True)', file, join(cache, 'out.pyc')],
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
console.log(`check:blender: ${files.length - failed}/${files.length} Blender scripts compile${failed ? '' : ' (syntax only; bpy is checked by the laptop build)'}`);
process.exit(failed ? 1 : 0);
