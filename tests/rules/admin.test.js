// What the admin (the Area organiser) can do: read everything and manage
// bands, contests and stewards, but still not write the public summaries,
// the audit log or the admin list.

import { before, beforeEach, after, describe, it } from 'node:test';
import {
  collection, collectionGroup, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, serverTimestamp,
} from 'firebase/firestore';
import {
  setUp, seedBase, as, assertFails, assertSucceeds, BAND_IDS, USERS, deviceTime,
} from './setup.js';

let testEnv;
before(async () => { testEnv = await setUp('admin'); });
beforeEach(async () => { await seedBase(testEnv); });
after(async () => { await testEnv?.cleanup(); });

const admin = () => as(testEnv, 'admin');

describe('The admin', () => {
  it('can read every collection', async () => {
    for (const path of ['bands', 'contests', 'contests/delph/entries', 'contests/dobcross/entries',
      'stewards', 'admins', 'audit', 'public']) {
      await assertSucceeds(getDocs(collection(admin(), path)));
    }
  });

  it('can query entries across all contests for the overview (A4)', async () => {
    await assertSucceeds(getDocs(collectionGroup(admin(), 'entries')));
  });

  it('can import and correct bands (A1)', async () => {
    await assertSucceeds(setDoc(doc(admin(), 'bands', 'WF27-010-X'), {
      name: 'New Band', section: '3rd', youth: false, sourceId: 'T-10',
    }));
    await assertSucceeds(updateDoc(doc(admin(), 'bands', BAND_IDS[0]), { section: '1st' }));
  });

  it('can create and manage contests and stewards (A3)', async () => {
    await assertSucceeds(setDoc(doc(admin(), 'contests', 'newtown'), { name: 'Newtown', status: 'not open' }));
    await assertSucceeds(updateDoc(doc(admin(), 'contests', 'delph'), { eligibleSections: ['4th'] }));
    await assertSucceeds(setDoc(doc(admin(), 'stewards', 'steward-new'), { contestId: 'delph' }));
    await assertSucceeds(deleteDoc(doc(admin(), 'stewards', USERS.dobcross)));
  });

  it('can correct any entry, in their own name (A5, S12)', async () => {
    await assertSucceeds(setDoc(doc(admin(), 'contests/dobcross/entries', BAND_IDS[1]), {
      startedAt: deviceTime(9), startedDeviceAt: deviceTime(9), startedBy: USERS.admin,
      updatedBy: USERS.admin, updatedDeviceAt: deviceTime(60),
    }, { merge: true }));
  });

  it('cannot record a correction in a steward\'s name', async () => {
    await assertFails(setDoc(doc(admin(), 'contests/dobcross/entries', BAND_IDS[1]), {
      startedAt: serverTimestamp(), startedBy: USERS.dobcross,
      updatedBy: USERS.admin, updatedDeviceAt: deviceTime(60),
    }, { merge: true }));
  });

  it('can delete an entry entered by mistake', async () => {
    await assertSucceeds(deleteDoc(doc(admin(), 'contests/delph/entries', BAND_IDS[0])));
  });

  it('cannot write a public summary', async () => {
    await assertFails(setDoc(doc(admin(), 'public', 'delph'), { waiting: 0 }, { merge: true }));
  });

  it('cannot write to the audit log', async () => {
    await assertFails(setDoc(doc(admin(), 'audit', 'forged'), { who: USERS.delph }));
    await assertFails(deleteDoc(doc(admin(), 'audit', 'a1')));
  });

  it('cannot add admins from a page', async () => {
    await assertFails(setDoc(doc(admin(), 'admins', USERS.delph), {}));
  });

  it('is refused like anyone else once removed as an admin', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await deleteDoc(doc(ctx.firestore(), 'admins', USERS.admin));
    });
    await assertFails(getDoc(doc(admin(), 'bands', BAND_IDS[0])));
  });
});
