// Loads the fictional sample bands, the 11 contests and test logins into
// the emulators, so every page has something to show during development.
//
// Usage, with the emulators running in another terminal:
//   npm run seed
//
// Test logins (emulator only, never used anywhere real):
//   <contest ID>@stewards.test, for example delph@stewards.test, is a
//   steward for that contest; admin@stewards.test is the admin. Every test
//   login uses the password in TEST_PASSWORD below.
//
// This script uses the Admin SDK, which ignores security rules, so it
// refuses to run unless it is pointed at the emulators and at a demo-
// project. It can never write to a real Firebase project.

import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { CONTESTS } from '../docs/js/core/contests.js';
import { loadSampleBands } from './sample-bands.js';

const PROJECT_ID = 'demo-whitfriday';
export const TEST_PASSWORD = 'whitfriday-test';

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= '127.0.0.1:9099';
if (!PROJECT_ID.startsWith('demo-')) {
  throw new Error('The seed script only runs against a demo- project in the emulators.');
}

const app = initializeApp({ projectId: PROJECT_ID });
const db = getFirestore(app);
const auth = getAuth(app);

const bands = await loadSampleBands();

// Contests go in first and open, as on the evening, so the summary
// function has a status to publish once bands are booked in.
const batch = db.batch();
for (const { id, ...band } of bands) {
  batch.set(db.doc(`bands/${id}`), band);
}
for (const { id, name, eligibleSections } of CONTESTS) {
  batch.set(db.doc(`contests/${id}`), { name, status: 'open', eligibleSections });
}
await batch.commit();

// Fixed user IDs, so a browser that stays logged in across an emulator
// restart (as in an offline test) is still the same steward afterwards.
async function ensureUser(email, displayName) {
  try {
    return await auth.getUserByEmail(email);
  } catch {
    const uid = `test-${email.split('@')[0]}`;
    return auth.createUser({ uid, email, password: TEST_PASSWORD, displayName });
  }
}

const roles = db.batch();
for (const { id, name } of CONTESTS) {
  const user = await ensureUser(`${id}@stewards.test`, `${name} steward`);
  roles.set(db.doc(`stewards/${user.uid}`), { contestId: id });
}
const admin = await ensureUser('admin@stewards.test', 'Admin');
roles.set(db.doc(`admins/${admin.uid}`), {});
await roles.commit();

console.log(`Seeded ${bands.length} bands, ${CONTESTS.length} open contests and ${CONTESTS.length + 1} test logins into ${PROJECT_ID}.`);
console.log('  Steward logins: <contest ID>@stewards.test, such as delph@stewards.test');
console.log('  Admin login:    admin@stewards.test');
console.log('  Password:       see TEST_PASSWORD in tools/seed.js');
