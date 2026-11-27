// Loads the fictional sample bands and the 11 contests into the Firestore
// emulator, so every page has something to show during development.
//
// Usage, with the emulators running in another terminal:
//   npm run seed
//
// This script uses the Admin SDK, which ignores security rules, so it
// refuses to run unless it is pointed at the emulator and at a demo-
// project. It can never write to a real Firebase project.

import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { CONTESTS } from '../docs/js/core/contests.js';
import { loadSampleBands } from './sample-bands.js';

const PROJECT_ID = 'demo-whitfriday';

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
if (!PROJECT_ID.startsWith('demo-')) {
  throw new Error('The seed script only runs against a demo- project in the emulator.');
}

const app = initializeApp({ projectId: PROJECT_ID });
const db = getFirestore(app);

const bands = await loadSampleBands();

const batch = db.batch();
for (const { id, ...band } of bands) {
  batch.set(db.doc(`bands/${id}`), band);
}
for (const { id, name, eligibleSections } of CONTESTS) {
  batch.set(db.doc(`contests/${id}`), { name, status: 'not open', eligibleSections });
  batch.set(db.doc(`public/${id}`), {
    waiting: 0,
    turnaroundMins: 7,
    estWaitMins: 0,
    status: 'not open',
    updatedAt: new Date(),
  });
}
await batch.commit();

console.log(`Seeded ${bands.length} bands and ${CONTESTS.length} contests into ${PROJECT_ID}.`);
for (const b of bands.slice(0, 3)) console.log(`  ${b.id}  ${b.name}`);
console.log('  ...');
