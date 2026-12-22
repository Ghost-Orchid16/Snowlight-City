// Shared Playwright helpers for the cloud tooling (shoot, verify-models).
// Playwright is NOT a project dependency: the cloud environment has it pre-installed globally
// (with its Chromium). On a machine without it, these scripts say so and stop.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

/** Returns the playwright module, or null if it is not installed on this machine. */
export function loadPlaywright() {
  try {
    return require('playwright');
  } catch {
    return null;
  }
}

/**
 * Launch headless Chromium. SwiftShader (software WebGL) is selected explicitly, which also avoids
 * Chrome's "automatic fallback to software WebGL" console warning in GPU-less containers.
 */
export async function launchChromium() {
  const playwright = loadPlaywright();
  if (!playwright) {
    throw new Error(
      'Playwright is not installed here. Screenshots and browser checks are cloud-only tools ' +
        '(the cloud environment provides Playwright and Chromium).',
    );
  }
  return playwright.chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
}

/**
 * Console messages caused by the cloud container itself, not by our code. Each entry needs proof.
 *
 * - "GPU stall due to ReadPixels": headless Chrome with software WebGL (SwiftShader) reads every
 *   presented frame back to the CPU to composite it. Verified 13 Dec 2026: a bare page that only
 *   calls gl.clear() in a requestAnimationFrame loop logs the same 4 warnings. It never appears
 *   in a browser with a GPU.
 */
export const ENVIRONMENT_NOISE = [/GL Driver Message \(OpenGL, Performance, [A-Z_]+, High\): GPU stall due to ReadPixels/];

/**
 * Collect console errors and warnings, page errors, failed requests and HTTP errors.
 * Returns the live array; inspect it after the page has settled. Known container noise
 * (ENVIRONMENT_NOISE) goes to `problems.ignored` instead, so reports can still show it.
 */
export function collectProblems(page) {
  const problems = [];
  problems.ignored = [];
  page.on('console', (message) => {
    const type = message.type();
    if (type === 'error' || type === 'warning') {
      const location = message.location();
      const where = location?.url ? ` (${location.url}:${location.lineNumber ?? 0})` : '';
      const entry = { kind: `console.${type}`, text: `${message.text()}${where}` };
      if (ENVIRONMENT_NOISE.some((pattern) => pattern.test(entry.text))) problems.ignored.push(entry);
      else problems.push(entry);
    }
  });
  page.on('pageerror', (error) => problems.push({ kind: 'pageerror', text: String(error?.stack ?? error) }));
  page.on('requestfailed', (request) =>
    problems.push({ kind: 'requestfailed', text: `${request.url()} ${request.failure()?.errorText ?? ''}`.trim() }),
  );
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push({ kind: `http.${response.status()}`, text: response.url() });
  });
  return problems;
}

/** Console info/log lines, useful context in reports (e.g. which models used placeholders). */
export function collectInfo(page) {
  const lines = [];
  page.on('console', (message) => {
    const type = message.type();
    if (type === 'info' || type === 'log') lines.push(message.text());
  });
  return lines;
}
