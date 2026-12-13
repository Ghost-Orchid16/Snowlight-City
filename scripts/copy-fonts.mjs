// Copies the self-hosted fonts (Fraunces + Nunito, SIL Open Font License 1.1)
// from the @fontsource-variable packages into public/fonts, with their licences.
// The copied files are committed; run this only after updating either package:
//   npm run fonts
import { copyFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const outDir = join(root, 'public', 'fonts');

/** [package, file inside the package, name in public/fonts] */
const FILES = [
  ['@fontsource-variable/fraunces', 'files/fraunces-latin-full-normal.woff2', 'fraunces-latin-full-normal.woff2'],
  ['@fontsource-variable/fraunces', 'files/fraunces-latin-ext-full-normal.woff2', 'fraunces-latin-ext-full-normal.woff2'],
  ['@fontsource-variable/fraunces', 'LICENSE', 'OFL-Fraunces.txt'],
  ['@fontsource-variable/nunito', 'files/nunito-latin-wght-normal.woff2', 'nunito-latin-wght-normal.woff2'],
  ['@fontsource-variable/nunito', 'files/nunito-latin-ext-wght-normal.woff2', 'nunito-latin-ext-wght-normal.woff2'],
  ['@fontsource-variable/nunito', 'LICENSE', 'OFL-Nunito.txt'],
];

mkdirSync(outDir, { recursive: true });
for (const [pkg, file, name] of FILES) {
  const pkgDir = dirname(require.resolve(`${pkg}/package.json`));
  copyFileSync(join(pkgDir, file), join(outDir, name));
  console.log(`fonts: ${pkg}/${file} -> public/fonts/${name}`);
}
