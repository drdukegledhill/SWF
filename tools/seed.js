// Loads the fictional sample bands and the 11 contests into the Firestore
// emulator, so every page has something to show during development.
//
// Usage, with the emulators running in another terminal:
//   npm run seed
//
// This script uses the Admin SDK, which ignores security rules, so it
// refuses to run unless it is pointed at the emulator and at a demo-
// project. It can never write to a real Firebase project.

import { readFile } from 'node:fs/promises';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { parseCsvWithHeaders } from '../docs/js/core/csv.js';
import { makeBandId } from '../docs/js/core/band-id.js';
import { CONTESTS } from '../docs/js/core/contests.js';

const PROJECT_ID = 'demo-whitfriday';
const YEAR = 2027;

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
if (!PROJECT_ID.startsWith('demo-')) {
  throw new Error('The seed script only runs against a demo- project in the emulator.');
}

const app = initializeApp({ projectId: PROJECT_ID });
const db = getFirestore(app);

const csv = await readFile(new URL('../data/sample/bands-google-sheet.csv', import.meta.url), 'utf8');
const { records } = parseCsvWithHeaders(csv);

// Only the four fields the app is allowed to hold are copied across;
// contact details and BOPA figures in the sample file are left behind.
const bands = records.map((r, i) => ({
  id: makeBandId(YEAR, i + 1),
  name: r['Band name'],
  section: r['Section'],
  youth: r['Youth'].toLowerCase() === 'yes',
  sourceId: r['Ref'],
}));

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
