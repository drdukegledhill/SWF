// Shared setup for the security rules tests.
//
// These tests run against a Firestore emulator started by
// `npm run test:rules`, which uses firebase.test.json (port 8180) so they
// never touch the development emulators or their seeded data. Each test
// file uses its own demo- project, so files can run in parallel.

import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, setLogLevel, Timestamp, serverTimestamp } from 'firebase/firestore';
import { makeBandId } from '../../docs/js/core/band-id.js';

export { assertFails, assertSucceeds } from '@firebase/rules-unit-testing';

// Refused writes are expected here; without this the SDK logs each one.
setLogLevel('silent');

// Fictional bands. Names include the awkward characters real names have.
export const BANDS = {
  [makeBandId(2027, 1)]: { name: 'Brindlecombe Brass', section: 'Championship', youth: false, sourceId: 'T-1' },
  [makeBandId(2027, 2)]: { name: 'Ashworth Moor Silver Band', section: '1st', youth: false, sourceId: 'T-2' },
  [makeBandId(2027, 3)]: { name: 'Kettlebeck Youth Band', section: 'Youth', youth: true, sourceId: 'T-3' },
  [makeBandId(2027, 4)]: { name: "Brüggen Boys' Band", section: '2nd', youth: false, sourceId: 'T-4' },
};
export const BAND_IDS = Object.keys(BANDS);

// The users each test can act as.
export const USERS = {
  delph: 'steward-delph',
  dobcross: 'steward-dobcross',
  admin: 'admin-1',
  stranger: 'signed-in-stranger', // has a login but no role
};

export const deviceTime = (minutesAfterFour = 0) =>
  Timestamp.fromDate(new Date(Date.UTC(2027, 4, 21, 15, minutesAfterFour)));

// The fields a booking-in scan writes, as the steward page will.
export function bookingIn(uid, minutes = 0) {
  return {
    checkedInAt: serverTimestamp(),
    checkedInDeviceAt: deviceTime(minutes),
    checkedInBy: uid,
    queueKey: deviceTime(minutes),
    updatedBy: uid,
    updatedDeviceAt: deviceTime(minutes),
  };
}

export function stageScan(uid, minutes = 0) {
  return {
    startedAt: serverTimestamp(),
    startedDeviceAt: deviceTime(minutes),
    startedBy: uid,
    updatedBy: uid,
    updatedDeviceAt: deviceTime(minutes),
  };
}

/**
 * Starts a test environment with the real rules file and a fresh set of
 * base documents: four bands, two contests with their public summaries,
 * a steward for each contest, an admin, and a band booked in at each.
 * @param {string} name Used to give each test file its own project.
 */
export async function setUp(name) {
  const rules = await readFile(new URL('../../firestore.rules', import.meta.url), 'utf8');
  const testEnv = await initializeTestEnvironment({
    projectId: `demo-rules-${name}`,
    firestore: { rules },
  });
  return testEnv;
}

export async function seedBase(testEnv) {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [id, band] of Object.entries(BANDS)) {
      await setDoc(doc(db, 'bands', id), band);
    }
    for (const id of ['delph', 'dobcross']) {
      await setDoc(doc(db, 'contests', id), { name: id, status: 'open', eligibleSections: [] });
      await setDoc(doc(db, 'public', id), {
        waiting: 1, turnaroundMins: 7, estWaitMins: 7, status: 'open', updatedAt: deviceTime(0),
      });
    }
    await setDoc(doc(db, 'stewards', USERS.delph), { contestId: 'delph' });
    await setDoc(doc(db, 'stewards', USERS.dobcross), { contestId: 'dobcross' });
    await setDoc(doc(db, 'admins', USERS.admin), {});
    await setDoc(doc(db, 'contests/delph/entries', BAND_IDS[0]), {
      ...bookingIn(USERS.delph, 1), checkedInAt: deviceTime(1),
    });
    await setDoc(doc(db, 'contests/dobcross/entries', BAND_IDS[1]), {
      ...bookingIn(USERS.dobcross, 2), checkedInAt: deviceTime(2),
    });
    await setDoc(doc(db, 'audit', 'a1'), { who: USERS.delph, what: 'checkedIn', bandId: BAND_IDS[0] });
  });
}

// Firestore handles for each kind of user.
export function as(testEnv, who) {
  if (who === 'anon') return testEnv.unauthenticatedContext().firestore();
  return testEnv.authenticatedContext(USERS[who]).firestore();
}
