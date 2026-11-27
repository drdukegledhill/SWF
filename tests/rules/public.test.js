// What someone who is not signed in, or signed in with no role, can do.
// The public side may read the public summaries and nothing else.

import { before, beforeEach, after, describe, it } from 'node:test';
import {
  collection, collectionGroup, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
} from 'firebase/firestore';
import { setUp, seedBase, as, assertFails, assertSucceeds, BAND_IDS, USERS, bookingIn } from './setup.js';

let testEnv;
before(async () => { testEnv = await setUp('public'); });
beforeEach(async () => { await seedBase(testEnv); });
after(async () => { await testEnv?.cleanup(); });

const PRIVATE_DOCS = [
  ['bands', BAND_IDS[0]],
  ['contests', 'delph'],
  ['contests/delph/entries', BAND_IDS[0]],
  ['contests/dobcross/entries', BAND_IDS[1]],
  ['stewards', USERS.delph],
  ['admins', USERS.admin],
  ['audit', 'a1'],
];

const PRIVATE_COLLECTIONS = [
  'bands', 'contests', 'contests/delph/entries', 'contests/dobcross/entries',
  'stewards', 'admins', 'audit',
];

for (const who of ['anon', 'stranger']) {
  const label = who === 'anon' ? 'Someone not signed in' : 'A signed-in user with no role';

  describe(label, () => {
    it('can read a public summary', async () => {
      await assertSucceeds(getDoc(doc(as(testEnv, who), 'public', 'delph')));
    });

    it('can list all the public summaries', async () => {
      await assertSucceeds(getDocs(collection(as(testEnv, who), 'public')));
    });

    for (const [path, id] of PRIVATE_DOCS) {
      it(`cannot read ${path}/${id}`, async () => {
        await assertFails(getDoc(doc(as(testEnv, who), path, id)));
      });
    }

    for (const path of PRIVATE_COLLECTIONS) {
      it(`cannot list ${path}`, async () => {
        await assertFails(getDocs(collection(as(testEnv, who), path)));
      });
    }

    it('cannot query entries across all contests', async () => {
      await assertFails(getDocs(collectionGroup(as(testEnv, who), 'entries')));
    });

    it('cannot write a public summary', async () => {
      const db = as(testEnv, who);
      await assertFails(setDoc(doc(db, 'public', 'delph'), { waiting: 99 }));
      await assertFails(updateDoc(doc(db, 'public', 'delph'), { waiting: 99 }));
      await assertFails(setDoc(doc(db, 'public', 'newcontest'), { waiting: 0 }));
      await assertFails(deleteDoc(doc(db, 'public', 'delph')));
    });

    it('cannot book a band in', async () => {
      const uid = who === 'anon' ? 'nobody' : USERS.stranger;
      await assertFails(setDoc(doc(as(testEnv, who), 'contests/delph/entries', BAND_IDS[2]), bookingIn(uid)));
    });

    it('cannot make itself a steward or an admin', async () => {
      const db = as(testEnv, who);
      await assertFails(setDoc(doc(db, 'stewards', USERS.stranger), { contestId: 'delph' }));
      await assertFails(setDoc(doc(db, 'admins', USERS.stranger), {}));
    });

    it('cannot add or change bands', async () => {
      const db = as(testEnv, who);
      await assertFails(setDoc(doc(db, 'bands', BAND_IDS[0]), { name: 'Renamed' }, { merge: true }));
    });

    it('cannot write to a collection the rules do not mention', async () => {
      await assertFails(setDoc(doc(as(testEnv, who), 'scratch', 'x'), { note: 'hello' }));
    });
  });
}
