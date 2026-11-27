// End-to-end leak check (P6). After a simulated evening of scans, gather
// everything that someone outside the system can read, by every route the
// client SDK offers, and search it for anything that identifies a band.

import { before, after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  collection, collectionGroup, doc, getDoc, getDocs, setDoc,
} from 'firebase/firestore';
import {
  setUp, seedBase, as, BANDS, BAND_IDS, USERS, bookingIn, stageScan, deviceTime,
} from './setup.js';

// The only fields a public summary may hold.
const PUBLIC_FIELDS = new Set(['waiting', 'turnaroundMins', 'estWaitMins', 'status', 'updatedAt']);

const COLLECTIONS = ['public', 'bands', 'contests', 'stewards', 'admins', 'audit', 'entries'];
const GROUPS = ['entries', 'bands', 'contests', 'audit'];
const CONTESTS = ['delph', 'dobcross'];

let testEnv;

before(async () => {
  testEnv = await setUp('leak');
  await seedBase(testEnv);

  // A short evening: stewards scan through the steward rules, as phones would.
  for (const [i, bandId] of BAND_IDS.entries()) {
    for (const contest of CONTESTS) {
      const db = as(testEnv, contest);
      await setDoc(doc(db, `contests/${contest}/entries`, bandId), bookingIn(USERS[contest], i), { merge: true });
    }
  }
  for (const contest of CONTESTS) {
    const db = as(testEnv, contest);
    await setDoc(doc(db, `contests/${contest}/entries`, BAND_IDS[0]), stageScan(USERS[contest], 10), { merge: true });
  }

  // The summary function's output, written as the function would (bypassing rules).
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    for (const contest of CONTESTS) {
      await setDoc(doc(ctx.firestore(), 'public', contest), {
        waiting: BAND_IDS.length - 1, turnaroundMins: 6, estWaitMins: 18, status: 'open', updatedAt: deviceTime(10),
      });
    }
  });
});

after(async () => { await testEnv?.cleanup(); });

// Tries every read and returns whatever succeeded.
async function everythingReadableBy(who) {
  const db = as(testEnv, who);
  const found = [];
  const attempt = async (label, fn) => {
    try {
      const result = await fn();
      if (result.docs) found.push(...result.docs.map((d) => ({ label, path: d.ref.path, data: d.data() })));
      else if (result.exists()) found.push({ label, path: result.ref.path, data: result.data() });
    } catch {
      // Refused, as expected for everything outside public/.
    }
  };

  for (const name of COLLECTIONS) await attempt(`list ${name}`, () => getDocs(collection(db, name)));
  for (const name of GROUPS) await attempt(`group ${name}`, () => getDocs(collectionGroup(db, name)));
  for (const contest of CONTESTS) {
    await attempt(`contest ${contest}`, () => getDoc(doc(db, 'contests', contest)));
    await attempt(`queue ${contest}`, () => getDocs(collection(db, `contests/${contest}/entries`)));
    for (const bandId of BAND_IDS) {
      await attempt(`entry ${contest}/${bandId}`, () => getDoc(doc(db, `contests/${contest}/entries`, bandId)));
    }
  }
  for (const bandId of BAND_IDS) await attempt(`band ${bandId}`, () => getDoc(doc(db, 'bands', bandId)));
  for (const uid of Object.values(USERS)) {
    await attempt(`steward ${uid}`, () => getDoc(doc(db, 'stewards', uid)));
    await attempt(`admin ${uid}`, () => getDoc(doc(db, 'admins', uid)));
  }
  return found;
}

for (const who of ['anon', 'stranger']) {
  describe(`Everything readable by ${who === 'anon' ? 'someone not signed in' : 'a signed-in user with no role'}`, () => {
    let found;
    before(async () => { found = await everythingReadableBy(who); });

    it('comes only from public/', () => {
      const outside = found.filter((f) => !f.path.startsWith('public/'));
      assert.deepEqual(outside.map((f) => `${f.label}: ${f.path}`), []);
    });

    it('includes the public summaries', () => {
      assert.ok(found.some((f) => f.path === 'public/delph'));
    });

    it('holds only the agreed public fields', () => {
      for (const f of found) {
        const extra = Object.keys(f.data).filter((k) => !PUBLIC_FIELDS.has(k));
        assert.deepEqual(extra, [], `${f.path} has extra fields`);
      }
    });

    it('contains no band name, band ID or steward ID anywhere', () => {
      const text = JSON.stringify(found.map((f) => f.data));
      const secrets = [
        ...Object.values(BANDS).map((b) => b.name),
        ...BAND_IDS,
        ...BAND_IDS.map((id) => id.replaceAll('-', '')),
        ...Object.values(USERS),
      ];
      const leaked = secrets.filter((s) => text.toLowerCase().includes(s.toLowerCase()));
      assert.deepEqual(leaked, []);
    });
  });
}
