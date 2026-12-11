// The clearing tool (tools/clear-entries.js), run against the Firestore
// and Functions emulators so that the summary function reacts to the
// deletions as it would on a real project. Started by
// `npm run test:functions`.

import { after, beforeEach, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, Timestamp, FieldValue } from 'firebase-admin/firestore';
import { clearProject } from '../../tools/clear-entries.js';

const PROJECT = process.env.GCLOUD_PROJECT;
if (!process.env.FIRESTORE_EMULATOR_HOST || !PROJECT?.startsWith('demo-')) {
  throw new Error('Run these through npm run test:functions, which starts the emulators.');
}

const app = initializeApp({ projectId: PROJECT }, 'clear-test');
const db = getFirestore(app);
after(async () => { await deleteApp(app); });

const dir = mkdtempSync(join(tmpdir(), 'swf-clear-'));
let run = 0;
const backupFile = () => join(dir, `backup-${++run}.json`);

const T0 = Date.UTC(2027, 4, 21, 15, 0);
const at = (mins) => Timestamp.fromMillis(T0 + mins * 60000);
const bookIn = (mins) => ({
  checkedInAt: FieldValue.serverTimestamp(), checkedInDeviceAt: at(mins), checkedInBy: 'steward',
  queueKey: at(mins), updatedBy: 'steward', updatedDeviceAt: at(mins),
});

async function waitFor(check, what, timeoutMs = 15000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

const count = async (q) => (await q.count().get()).data().count;

beforeEach(async () => {
  for (const name of ['contests', 'public', 'audit', 'bands']) await db.recursiveDelete(db.collection(name));
  await db.doc('bands/B1').set({ name: 'Brindlecombe Brass', section: '1st', youth: false });
  await db.doc('bands/B2').set({ name: 'Netherhey Silver', section: '2nd', youth: false });
  for (const id of ['delph', 'lees']) {
    await db.doc(`contests/${id}`).set({ name: id, status: 'open' });
    await db.doc(`contests/${id}/entries/B1`).set(bookIn(0));
    await db.doc(`contests/${id}/entries/B2`).set(bookIn(5));
  }
  await waitFor(async () => (await count(db.collection('audit'))) === 4, 'the bookings to be logged');
  await waitFor(async () => (await db.doc('public/lees').get()).get('waiting') === 2, 'the public figures');
});

it('clears entries and the change log, resets the contests and public figures, and keeps the bands', async () => {
  const file = backupFile();
  const result = await clearProject(db, { backupFile: file, waitMs: 15000 });
  assert.deepEqual(result, { entries: 4, audit: 4, contests: 2, bands: null });

  assert.equal(await count(db.collectionGroup('entries')), 0);
  assert.equal(await count(db.collection('bands')), 2);
  assert.equal((await db.doc('contests/delph').get()).get('status'), 'not open');

  // Deleting the entries made the function log four deletions; they must
  // have been cleared too, and nothing may arrive afterwards.
  await new Promise((r) => setTimeout(r, 2000));
  assert.equal(await count(db.collection('audit')), 0);

  await waitFor(async () => {
    const pub = (await db.doc('public/delph').get()).data();
    return pub?.waiting === 0 && pub?.status === 'not open';
  }, 'the public figures to reset');

  const backup = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(backup.entries.length, 4);
  assert.equal(backup.audit.length, 4);
  assert.equal(backup.contests.length, 2);
  assert.ok(backup.entries.every((e) => typeof e.data.checkedInDeviceAt === 'string'), 'times are saved as text');
  assert.equal(statSync(file).mode & 0o777, 0o600, 'only the owner can read the backup');
});

it('can delete the band list and leave the contests open', async () => {
  const result = await clearProject(db, { backupFile: backupFile(), bands: true, status: 'open', waitMs: 15000 });
  assert.equal(result.bands, 2);
  assert.equal(await count(db.collection('bands')), 0);
  assert.equal((await db.doc('contests/lees').get()).get('status'), 'open');
});

it('refuses an unknown contest status before changing anything', async () => {
  await assert.rejects(clearProject(db, { backupFile: backupFile(), status: 'ended' }), /must be one of/);
  assert.equal(await count(db.collectionGroup('entries')), 4);
});
