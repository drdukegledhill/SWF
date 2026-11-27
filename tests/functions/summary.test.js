// The summary function, running in the Functions emulator against the
// Firestore emulator. Started by `npm run test:functions`.
//
// Writes go in through the Admin SDK (the rules are tested separately), and
// each test waits for the function to update public/ and audit/.

import { before, after, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore, Timestamp, FieldValue } from 'firebase-admin/firestore';

const PROJECT = process.env.GCLOUD_PROJECT;
if (!process.env.FIRESTORE_EMULATOR_HOST || !PROJECT?.startsWith('demo-')) {
  throw new Error('Run these through npm run test:functions, which starts the emulators.');
}

const app = initializeApp({ projectId: PROJECT }, 'functions-test');
const db = getFirestore(app);
after(async () => { await deleteApp(app); });

const T0 = Date.UTC(2027, 4, 21, 15, 0);
const at = (mins) => Timestamp.fromMillis(T0 + mins * 60000);
const STEWARD = 'steward-delph';

const bookIn = (mins) => ({
  checkedInAt: FieldValue.serverTimestamp(), checkedInDeviceAt: at(mins), checkedInBy: STEWARD,
  queueKey: at(mins), updatedBy: STEWARD, updatedDeviceAt: at(mins),
});
const start = (mins) => ({
  startedAt: FieldValue.serverTimestamp(), startedDeviceAt: at(mins), startedBy: STEWARD,
  updatedBy: STEWARD, updatedDeviceAt: at(mins),
});

async function waitFor(check, what, timeoutMs = 15000) {
  const until = Date.now() + timeoutMs;
  let last;
  while (Date.now() < until) {
    last = await check();
    if (last) return last;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

async function publicWhere(contestId, predicate, what) {
  return waitFor(async () => {
    const snap = await db.doc(`public/${contestId}`).get();
    return snap.exists && predicate(snap.data()) ? snap.data() : null;
  }, what);
}

async function clearAll() {
  for (const name of ['contests', 'public', 'audit']) {
    await db.recursiveDelete(db.collection(name));
  }
}

let contest = 0;
let contestId;
beforeEach(async () => {
  // A fresh contest per test, so late triggers from one test cannot
  // disturb the next.
  contest += 1;
  contestId = `test${contest}`;
  await db.doc(`contests/${contestId}`).set({ name: 'Test', status: 'open', eligibleSections: [] });
  await publicWhere(contestId, (p) => p.status === 'open', 'the first summary');
});

before(clearAll);

describe('The summary function', () => {
  it('counts bands booked in, with the default 7 minute turnaround', async () => {
    const entries = db.collection(`contests/${contestId}/entries`);
    await entries.doc('WF27-001-D').set(bookIn(1));
    await entries.doc('WF27-002-B').set(bookIn(2));
    await entries.doc('WF27-003-9').set(bookIn(3));
    const summary = await publicWhere(contestId, (p) => p.waiting === 3, '3 waiting');
    assert.equal(summary.turnaroundMins, 7);
    assert.equal(summary.estWaitMins, 21);
    assert.equal(summary.status, 'open');
    assert.ok(summary.updatedAt instanceof Timestamp);
  });

  it('writes only the agreed public fields (P6)', async () => {
    await db.doc(`contests/${contestId}/entries/WF27-001-D`).set(bookIn(1));
    const summary = await publicWhere(contestId, (p) => p.waiting === 1, '1 waiting');
    assert.deepEqual(Object.keys(summary).sort(), ['estWaitMins', 'status', 'turnaroundMins', 'updatedAt', 'waiting']);
  });

  it('takes a band off the count when its booking-in is undone', async () => {
    const ref = db.doc(`contests/${contestId}/entries/WF27-001-D`);
    await ref.set(bookIn(1));
    await publicWhere(contestId, (p) => p.waiting === 1, '1 waiting');
    await ref.set({
      checkedInAt: null, checkedInDeviceAt: null, checkedInBy: null, queueKey: null,
      updatedBy: STEWARD, updatedDeviceAt: at(2),
    }, { merge: true });
    await publicWhere(contestId, (p) => p.waiting === 0, '0 waiting after undo');
  });

  it('measures turnaround from stage scans', async () => {
    const entries = db.collection(`contests/${contestId}/entries`);
    // Four bands start 6 minutes apart (3 intervals), two still waiting.
    for (const [i, id] of ['A', 'B', 'C', 'D'].entries()) {
      await entries.doc(id).set({ ...bookIn(i), ...start(10 + i * 6) });
    }
    await entries.doc('E').set(bookIn(5));
    await entries.doc('F').set(bookIn(6));
    const summary = await publicWhere(contestId, (p) => p.turnaroundMins === 6 && p.waiting === 2, 'turnaround of 6');
    assert.equal(summary.estWaitMins, 12);
  });

  it('follows the contest status', async () => {
    await db.doc(`contests/${contestId}`).update({ status: 'closed' });
    await publicWhere(contestId, (p) => p.status === 'closed', 'status closed');
    await db.doc(`contests/${contestId}`).update({ status: 'ended' });
    await publicWhere(contestId, (p) => p.status === 'ended', 'status ended');
  });

  it('logs each change to an entry, with who, before and after (D25)', async () => {
    const ref = db.doc(`contests/${contestId}/entries/WF27-004-7`);
    await ref.set(bookIn(1));
    await ref.set(start(9), { merge: true });
    const logs = await waitFor(async () => {
      const snap = await db.collection('audit').where('contestId', '==', contestId).where('bandId', '==', 'WF27-004-7').get();
      return snap.size >= 2 ? snap.docs.map((d) => d.data()) : null;
    }, 'two audit records');
    const created = logs.find((l) => l.change === 'create');
    const updated = logs.find((l) => l.change === 'update');
    assert.ok(created && updated);
    assert.equal(created.before, null);
    assert.equal(created.who, STEWARD);
    assert.equal(updated.before.startedDeviceAt, undefined);
    assert.ok(updated.after.startedDeviceAt);
  });
});
