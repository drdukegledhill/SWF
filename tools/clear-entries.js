// Clears a project's queue data so it can be used again: before a hall
// trial, or once a year after Whit Friday when the exports have been
// downloaded and checked.
//
// It deletes every contest's entries and the whole change log, and sets
// every contest back to a fresh status (so the summary function resets
// the public figures to zero). With --bands it deletes the band list too,
// for a new year's import. Logins (stewards/ and admins/) are kept.
//
// Before deleting anything it saves a copy of everything it will delete
// to a backup file outside the repository, readable only by you. For the
// live project that file holds real band data: keep it private and delete
// it when the agreed period is over.
//
// Usage:
//   npm run trial:clear                    the trial project, contests left open
//   node tools/clear-entries.js --key <service-account.json> [--status "not open"|open] [--bands]
//
// It shows what it will delete and asks you to type the project ID before
// going ahead.

import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline/promises';
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, Timestamp, FieldValue } from 'firebase-admin/firestore';

export const STATUSES = ['not open', 'open'];

// Timestamps become ISO strings in the backup, so it reads as plain JSON.
function plain(value) {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]));
  }
  return value;
}

const docsOf = (snap) => snap.docs.map((d) => ({ path: d.ref.path, data: plain(d.data()) }));

/** Counts what a clear would delete, without changing anything. */
export async function surveyProject(db, { bands = false } = {}) {
  const [entries, audit, contests, bandDocs] = await Promise.all([
    db.collectionGroup('entries').count().get(),
    db.collection('audit').count().get(),
    db.collection('contests').count().get(),
    bands ? db.collection('bands').count().get() : null,
  ]);
  return {
    entries: entries.data().count,
    audit: audit.data().count,
    contests: contests.data().count,
    bands: bandDocs ? bandDocs.data().count : null,
  };
}

async function waitFor(check, timeoutMs) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (await check()) return true;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

/**
 * Backs up, then clears. Each deleted entry fires the summary function,
 * which logs the deletion in audit/; the clear waits for those records to
 * arrive and then deletes the change log, so the new year starts with an
 * empty log rather than hundreds of "Entry deleted" lines.
 *
 * @param {import('firebase-admin/firestore').Firestore} db
 * @param {{ status?: string, bands?: boolean, backupFile: string, waitMs?: number, log?: (line: string) => void }} options
 */
export async function clearProject(db, { status = 'not open', bands = false, backupFile, waitMs = 120_000, log = () => {} }) {
  if (!STATUSES.includes(status)) throw new Error(`The contest status must be one of: ${STATUSES.join(', ')}.`);

  const [entries, audit, contests, bandDocs] = await Promise.all([
    db.collectionGroup('entries').get(),
    db.collection('audit').get(),
    db.collection('contests').get(),
    bands ? db.collection('bands').get() : null,
  ]);
  const backup = {
    madeAt: new Date().toISOString(),
    projectId: db.projectId ?? null,
    contests: docsOf(contests),
    entries: docsOf(entries),
    audit: docsOf(audit),
    ...(bandDocs ? { bands: docsOf(bandDocs) } : {}),
  };
  writeFileSync(backupFile, `${JSON.stringify(backup, null, 1)}\n`, { mode: 0o600 });
  chmodSync(backupFile, 0o600);
  log(`Saved a backup of everything to be deleted in ${backupFile}.`);

  const startedAt = Timestamp.now();
  const writer = db.bulkWriter();
  for (const d of entries.docs) writer.delete(d.ref);
  await writer.close();
  log(`Deleted ${entries.size} entries.`);

  // Wait for the summary function to log each deletion, so those records
  // can be cleared too. If the function is not running, carry on.
  if (entries.size) {
    const logged = await waitFor(async () => {
      const n = (await db.collection('audit').where('when', '>=', startedAt).count().get()).data().count;
      return n >= entries.size;
    }, waitMs);
    if (!logged) log('The summary function did not log every deletion in time. Carrying on; run the clear again if old change log lines remain.');
  }

  await db.recursiveDelete(db.collection('audit'));
  log('Deleted the change log.');

  const reset = db.bulkWriter();
  for (const d of contests.docs) {
    reset.update(d.ref, { status, statusAt: FieldValue.serverTimestamp(), statusBy: FieldValue.delete() });
  }
  await reset.close();
  log(`Set ${contests.size} contests to "${status}".`);

  if (bandDocs) {
    const del = db.bulkWriter();
    for (const d of bandDocs.docs) del.delete(d.ref);
    await del.close();
    log(`Deleted ${bandDocs.size} bands.`);
  }

  return { entries: entries.size, audit: audit.size, contests: contests.size, bands: bandDocs?.size ?? null };
}

async function main() {
  const { values } = parseArgs({
    options: {
      key: { type: 'string' },
      status: { type: 'string', default: 'not open' },
      bands: { type: 'boolean', default: false },
    },
  });
  if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    throw new Error('An emulator host is set. To start the emulators afresh, use npm run emulators:fresh instead.');
  }
  if (!values.key) throw new Error('Give the project\'s service-account key with --key <file>.');
  const keyFile = resolve(values.key.replace(/^~(?=\/)/, homedir()));
  if (!existsSync(keyFile)) throw new Error(`There is no key file at ${keyFile}.`);
  const key = JSON.parse(readFileSync(keyFile, 'utf8'));
  const projectId = key.project_id;

  const app = initializeApp({ credential: cert(key), projectId });
  const db = getFirestore(app);

  const counts = await surveyProject(db, { bands: values.bands });
  console.log(`Project ${projectId} holds:`);
  console.log(`  ${counts.entries} entries at contests (will be deleted)`);
  console.log(`  ${counts.audit} change log records (will be deleted)`);
  console.log(`  ${counts.contests} contests (kept, set to "${values.status}")`);
  if (values.bands) console.log(`  ${counts.bands} bands (will be deleted)`);
  else console.log('  the band list (kept; add --bands to delete it)');
  console.log('  steward and admin logins (kept)');

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const typed = (await rl.question(`\nType the project ID (${projectId}) to go ahead, or anything else to stop: `)).trim();
  rl.close();
  if (typed !== projectId) {
    console.log('Stopped. Nothing has been changed.');
    return;
  }

  const dir = join(homedir(), '.config', 'swf', 'backups');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupFile = join(dir, `${projectId}-${stamp}.json`);
  await clearProject(db, { status: values.status, bands: values.bands, backupFile, log: (line) => console.log(line) });
  console.log('Done.');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
