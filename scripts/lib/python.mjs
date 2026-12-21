// Find a Python 3 interpreter for the cloud-side Blender script checks and kit drafts.
import { spawnSync } from 'node:child_process';

export function findPython() {
  for (const candidate of ['python3', 'python', 'py']) {
    const probe = spawnSync(candidate, ['--version'], { encoding: 'utf8' });
    if (probe.status === 0 && /Python 3\./.test(`${probe.stdout}${probe.stderr}`)) return candidate;
  }
  return null;
}
