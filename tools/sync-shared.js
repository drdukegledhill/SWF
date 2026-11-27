// Copies the core modules the summary function needs from docs/js/core
// into functions/shared. Firebase deploys only the functions folder, so it
// cannot import from docs/ directly. The copies are committed, and a unit
// test fails if they drift from the originals, so run this after changing
// either module:
//   npm run functions:sync

import { copyFile } from 'node:fs/promises';

export const SHARED = ['entries.js', 'summary.js'];

for (const name of SHARED) {
  await copyFile(new URL(`../docs/js/core/${name}`, import.meta.url), new URL(`../functions/shared/${name}`, import.meta.url));
}
console.log(`Copied ${SHARED.join(', ')} to functions/shared.`);
