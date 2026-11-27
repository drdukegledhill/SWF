// The summary function deploys from functions/ alone, so it carries copies
// of two core modules. This fails if a copy drifts from its original; run
// `npm run functions:sync` to fix it.

import { it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

for (const name of ['entries.js', 'summary.js']) {
  it(`functions/shared/${name} matches docs/js/core/${name}`, async () => {
    const original = await readFile(new URL(`../../docs/js/core/${name}`, import.meta.url), 'utf8');
    const copy = await readFile(new URL(`../../functions/shared/${name}`, import.meta.url), 'utf8');
    assert.ok(copy === original, `functions/shared/${name} is out of date: run npm run functions:sync`);
  });
}
