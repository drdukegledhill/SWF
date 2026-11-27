// The summary Cloud Function (decisions D17 and D25).
//
// Whenever a queue entry or a contest changes, it recomputes that contest's
// public summary from all its entries and writes public/{contestId}: counts
// and wait only, never anything about a band. It is the only writer of
// public/ and of the audit log; the security rules refuse both to every
// page.
//
// The recompute runs in a transaction, so two triggers running close
// together cannot leave an older result on top of a newer one.

import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { setGlobalOptions } from 'firebase-functions/v2';
import {
  onDocumentWritten,
  onDocumentWrittenWithAuthContext,
} from 'firebase-functions/v2/firestore';
import { buildSummary } from './shared/summary.js';

initializeApp();
const db = getFirestore();

setGlobalOptions({ region: 'europe-west2', maxInstances: 10 });

async function recompute(contestId) {
  const contestRef = db.doc(`contests/${contestId}`);
  const entriesRef = db.collection(`contests/${contestId}/entries`);
  const publicRef = db.doc(`public/${contestId}`);

  await db.runTransaction(async (tx) => {
    const [contestSnap, entriesSnap] = await Promise.all([tx.get(contestRef), tx.get(entriesRef)]);
    if (!contestSnap.exists) {
      tx.delete(publicRef);
      return;
    }
    const entries = Object.fromEntries(entriesSnap.docs.map((d) => [d.id, d.data()]));
    const summary = buildSummary(entries, contestSnap.get('status'));
    tx.set(publicRef, { ...summary, updatedAt: FieldValue.serverTimestamp() });
  });
}

export const onEntryWritten = onDocumentWrittenWithAuthContext(
  'contests/{contestId}/entries/{bandId}',
  async (event) => {
    const { contestId, bandId } = event.params;
    const before = event.data?.before?.exists ? event.data.before.data() : null;
    const after = event.data?.after?.exists ? event.data.after.data() : null;

    await recompute(contestId);

    if (JSON.stringify(before) === JSON.stringify(after)) return;
    // Keyed by the event ID, so a retried trigger cannot log a change twice.
    await db.doc(`audit/${event.id}`).set({
      contestId,
      bandId,
      change: !before ? 'create' : !after ? 'delete' : 'update',
      // For every write from a page, the rules make updatedBy the writer's
      // own login. The raw auth details are kept too: a write by the Admin
      // SDK (a script, or a deletion in the console) shows up there.
      who: after?.updatedBy ?? event.authId ?? null,
      authType: event.authType ?? null,
      authId: event.authId ?? null,
      deviceAt: after?.updatedDeviceAt ?? null,
      when: FieldValue.serverTimestamp(),
      before,
      after,
    });
  },
);

export const onContestWritten = onDocumentWritten('contests/{contestId}', async (event) => {
  await recompute(event.params.contestId);
});
