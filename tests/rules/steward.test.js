// What a steward can do: work their own contest's queue, read the band
// list, and nothing at any other contest.

import { before, beforeEach, after, describe, it } from 'node:test';
import {
  collection, collectionGroup, deleteField, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  setUp, seedBase, as, assertFails, assertSucceeds, BAND_IDS, USERS, bookingIn, stageScan, deviceTime,
} from './setup.js';

let testEnv;
before(async () => { testEnv = await setUp('steward'); });
beforeEach(async () => { await seedBase(testEnv); });
after(async () => { await testEnv?.cleanup(); });

const delph = () => as(testEnv, 'delph');
const entry = (db, contest, bandId) => doc(db, `contests/${contest}/entries`, bandId);
const merge = { merge: true };

describe('A steward reading', () => {
  it('can read and list their own contest\'s queue', async () => {
    await assertSucceeds(getDoc(entry(delph(), 'delph', BAND_IDS[0])));
    await assertSucceeds(getDocs(collection(delph(), 'contests/delph/entries')));
  });

  it('cannot read or list another contest\'s queue', async () => {
    await assertFails(getDoc(entry(delph(), 'dobcross', BAND_IDS[1])));
    await assertFails(getDocs(collection(delph(), 'contests/dobcross/entries')));
  });

  it('cannot query entries across all contests', async () => {
    await assertFails(getDocs(collectionGroup(delph(), 'entries')));
  });

  it('can read their own contest but not another', async () => {
    await assertSucceeds(getDoc(doc(delph(), 'contests', 'delph')));
    await assertFails(getDoc(doc(delph(), 'contests', 'dobcross')));
    await assertFails(getDocs(collection(delph(), 'contests')));
  });

  it('can read and list every band, for manual search', async () => {
    await assertSucceeds(getDoc(doc(delph(), 'bands', BAND_IDS[3])));
    await assertSucceeds(getDocs(collection(delph(), 'bands')));
  });

  it('can read their own steward record but no one else\'s', async () => {
    await assertSucceeds(getDoc(doc(delph(), 'stewards', USERS.delph)));
    await assertFails(getDoc(doc(delph(), 'stewards', USERS.dobcross)));
    await assertFails(getDocs(collection(delph(), 'stewards')));
  });

  it('cannot read the admin list or the audit log', async () => {
    await assertFails(getDoc(doc(delph(), 'admins', USERS.admin)));
    await assertFails(getDocs(collection(delph(), 'audit')));
  });

  it('can check that they are not an admin', async () => {
    await assertSucceeds(getDoc(doc(delph(), 'admins', USERS.delph)));
  });
});

describe('A steward scanning', () => {
  it('can book a band in at their own contest', async () => {
    await assertSucceeds(setDoc(entry(delph(), 'delph', BAND_IDS[2]), bookingIn(USERS.delph), merge));
  });

  it('can start a band, and mark the previous one played', async () => {
    const db = delph();
    await assertSucceeds(setDoc(entry(db, 'delph', BAND_IDS[0]), stageScan(USERS.delph, 5), merge));
    await assertSucceeds(setDoc(entry(db, 'delph', BAND_IDS[0]), {
      playedAt: serverTimestamp(), playedDeviceAt: deviceTime(11), playedBy: USERS.delph,
      updatedBy: USERS.delph, updatedDeviceAt: deviceTime(11),
    }, merge));
  });

  it('can start a band that this phone has not seen booked in (S7)', async () => {
    await assertSucceeds(setDoc(entry(delph(), 'delph', BAND_IDS[3]), stageScan(USERS.delph), merge));
  });

  it('can undo a scan by clearing its fields', async () => {
    const db = delph();
    await assertSucceeds(setDoc(entry(db, 'delph', BAND_IDS[0]), {
      checkedInAt: null, checkedInDeviceAt: null, checkedInBy: null, queueKey: null,
      updatedBy: USERS.delph, updatedDeviceAt: deviceTime(3),
    }, merge));
  });

  it('can send a band to the back and withdraw a band', async () => {
    const db = delph();
    await assertSucceeds(setDoc(entry(db, 'delph', BAND_IDS[0]), {
      queueKey: deviceTime(20), updatedBy: USERS.delph, updatedDeviceAt: deviceTime(20),
    }, merge));
    await assertSucceeds(setDoc(entry(db, 'delph', BAND_IDS[0]), {
      withdrawnAt: serverTimestamp(), withdrawnDeviceAt: deviceTime(21), withdrawnBy: USERS.delph,
      updatedBy: USERS.delph, updatedDeviceAt: deviceTime(21),
    }, merge));
  });

  it('cannot write to another contest\'s queue', async () => {
    await assertFails(setDoc(entry(delph(), 'dobcross', BAND_IDS[2]), bookingIn(USERS.delph), merge));
    await assertFails(setDoc(entry(delph(), 'dobcross', BAND_IDS[1]), stageScan(USERS.delph), merge));
  });

  it('cannot book in a band that is not registered', async () => {
    await assertFails(setDoc(entry(delph(), 'delph', 'WF27-999-X'), bookingIn(USERS.delph), merge));
  });

  it('cannot record a scan in someone else\'s name', async () => {
    await assertFails(setDoc(entry(delph(), 'delph', BAND_IDS[2]), bookingIn(USERS.dobcross), merge));
    await assertFails(setDoc(entry(delph(), 'delph', BAND_IDS[2]), {
      ...bookingIn(USERS.delph), checkedInBy: USERS.dobcross,
    }, merge));
  });

  it('cannot write without saying who and when', async () => {
    const { updatedBy, ...noWho } = bookingIn(USERS.delph);
    const { updatedDeviceAt, ...noWhen } = bookingIn(USERS.delph);
    await assertFails(setDoc(entry(delph(), 'delph', BAND_IDS[2]), noWho, merge));
    await assertFails(setDoc(entry(delph(), 'delph', BAND_IDS[2]), noWhen, merge));
  });

  it('cannot put a band name or any other extra field in an entry', async () => {
    await assertFails(setDoc(entry(delph(), 'delph', BAND_IDS[2]), {
      ...bookingIn(USERS.delph), name: 'Kettlebeck Youth Band',
    }, merge));
    await assertFails(setDoc(entry(delph(), 'delph', BAND_IDS[2]), {
      ...bookingIn(USERS.delph), status: 'waiting',
    }, merge));
  });

  it('cannot store a time as anything but a timestamp', async () => {
    await assertFails(setDoc(entry(delph(), 'delph', BAND_IDS[2]), {
      ...bookingIn(USERS.delph), checkedInDeviceAt: '16:05',
    }, merge));
  });

  it('cannot remove the who and when from an entry', async () => {
    await assertFails(updateDoc(entry(delph(), 'delph', BAND_IDS[0]), { updatedBy: deleteField() }));
  });

  it('cannot delete an entry', async () => {
    await assertFails(deleteDoc(entry(delph(), 'delph', BAND_IDS[0])));
  });
});

describe('A steward running the contest', () => {
  const statusChange = (status, uid = USERS.delph) => ({
    status, statusAt: serverTimestamp(), statusBy: uid,
  });

  for (const status of ['open', 'closed', 'ended', 'not open']) {
    it(`can set their contest to ${status}`, async () => {
      await assertSucceeds(updateDoc(doc(delph(), 'contests', 'delph'), statusChange(status)));
    });
  }

  it('cannot set a status that does not exist', async () => {
    await assertFails(updateDoc(doc(delph(), 'contests', 'delph'), statusChange('paused')));
  });

  it('cannot change anything else about the contest', async () => {
    await assertFails(updateDoc(doc(delph(), 'contests', 'delph'), {
      ...statusChange('open'), eligibleSections: ['Championship'],
    }));
    await assertFails(updateDoc(doc(delph(), 'contests', 'delph'), { name: 'Renamed' }));
  });

  it('cannot change another contest', async () => {
    await assertFails(updateDoc(doc(delph(), 'contests', 'dobcross'), statusChange('ended')));
  });

  it('cannot create or delete contests', async () => {
    await assertFails(setDoc(doc(delph(), 'contests', 'newtown'), { name: 'Newtown', status: 'open' }));
    await assertFails(deleteDoc(doc(delph(), 'contests', 'delph')));
  });
});

describe('A steward and protected data', () => {
  it('cannot write a public summary', async () => {
    await assertFails(setDoc(doc(delph(), 'public', 'delph'), { waiting: 3 }, merge));
    await assertFails(setDoc(doc(delph(), 'public', 'dobcross'), { waiting: 30 }, merge));
  });

  it('cannot add, change or delete bands', async () => {
    await assertFails(setDoc(doc(delph(), 'bands', 'WF27-999-X'), { name: 'New Band' }));
    await assertFails(updateDoc(doc(delph(), 'bands', BAND_IDS[0]), { name: 'Renamed' }));
    await assertFails(deleteDoc(doc(delph(), 'bands', BAND_IDS[0])));
  });

  it('cannot move themselves to another contest', async () => {
    await assertFails(updateDoc(doc(delph(), 'stewards', USERS.delph), { contestId: 'dobcross' }));
  });

  it('cannot make themselves an admin', async () => {
    await assertFails(setDoc(doc(delph(), 'admins', USERS.delph), {}));
  });

  it('cannot write to the audit log', async () => {
    await assertFails(setDoc(doc(delph(), 'audit', 'forged'), { who: USERS.dobcross }));
  });
});
