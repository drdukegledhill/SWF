// Checks that the service worker keeps every file the steward page needs,
// so a new module cannot be added to the page and silently missing when a
// steward reloads with no signal.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

const DOCS = new URL('../../docs/', import.meta.url);

async function swLists() {
  const context = createContext({ self: { addEventListener() {}, location: { origin: 'https://example.test' } } });
  runInContext(await readFile(new URL('sw.js', DOCS), 'utf8'), context);
  return {
    shell: runInContext('SHELL_FILES', context),
    cdn: runInContext('CDN_FILES', context),
    prefixes: runInContext('CDN_PREFIXES', context),
  };
}

// Follows static imports from a module, returning local paths (relative to
// docs/) and remote URLs.
async function importGraph(start) {
  const local = new Set();
  const remote = new Set();
  const visit = async (path) => {
    if (local.has(path)) return;
    local.add(path);
    const source = await readFile(new URL(path, DOCS), 'utf8');
    for (const [, spec] of source.matchAll(/(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]/g)) {
      if (/^https?:/.test(spec)) remote.add(spec);
      else await visit(new URL(spec, new URL(path, 'file:///')).pathname.slice(1));
    }
    for (const [, spec] of source.matchAll(/const \w+_URL = ['"](https:[^'"]+)['"]/g)) remote.add(spec);
  };
  await visit(start);
  return { local, remote };
}

test('every file the steward page imports is kept for offline use', async () => {
  const { shell, cdn } = await swLists();
  const html = await readFile(new URL('steward.html', DOCS), 'utf8');
  const [, entry] = html.match(/import .* from '\.\/(js\/[^']+)'/);
  const { local, remote } = await importGraph(entry);

  for (const path of local) assert.ok(shell.includes(path), `${path} is missing from SHELL_FILES`);
  for (const url of remote) assert.ok(cdn.includes(url), `${url} is missing from CDN_FILES`);
  for (const link of html.matchAll(/href="([^"#:]+\.css)"/g)) assert.ok(shell.includes(link[1]), `${link[1]} is missing`);
  assert.ok(shell.includes('steward.html'));
});

test('every kept file exists, and every CDN file is under a pinned prefix', async () => {
  const { shell, cdn, prefixes } = await swLists();
  for (const path of shell) assert.ok(existsSync(new URL(path, DOCS)), `${path} does not exist`);
  for (const url of cdn) assert.ok(prefixes.some((p) => url.startsWith(p)), `${url} is not under a pinned prefix`);
  for (const p of prefixes) assert.match(p, /@?\d+\.\d+\.\d+\/$/, `${p} is not a pinned version`);
});
