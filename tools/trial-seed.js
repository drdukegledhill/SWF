// Loads the trial Firebase project for phone testing: the fictional sample
// bands, the 11 contests (open), a steward login for each contest and one
// admin login. Nothing real goes into the trial project.
//
// Usage:
//   npm run trial:seed
//
// Logins are created only if missing, so phones that are already logged
// in stay logged in. New passwords are written to
// ~/.config/swf/trial-logins.txt (readable only by you), never to the
// repository or the terminal.
//
// Needs the trial project's service-account key (see README), and refuses
// a key for any other project.

import { existsSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { randomInt } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { CONTESTS } from '../docs/js/core/contests.js';
import { loadSampleBands } from './sample-bands.js';

const TRIAL_PROJECT = 'swftrial-f8d9c';
const DIR = join(homedir(), '.config', 'swf');
const KEY = join(DIR, 'swftrial-admin.json');
const LOGINS = join(DIR, 'trial-logins.txt');

if (process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error('An emulator host is set. This script is for the trial project; use npm run seed for the emulators.');
}
if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  if (!existsSync(KEY)) throw new Error(`No credentials. Save the trial project's service-account key as ${KEY}.`);
  process.env.GOOGLE_APPLICATION_CREDENTIALS = KEY;
}
const keyProject = JSON.parse(readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8')).project_id;
if (keyProject !== TRIAL_PROJECT) {
  throw new Error(`The credentials are for ${keyProject}, not the trial project ${TRIAL_PROJECT}.`);
}

const app = initializeApp({ credential: applicationDefault(), projectId: TRIAL_PROJECT });
const db = getFirestore(app);
const auth = getAuth(app);

// Easy to read out and type on a phone: two words and four digits.
const WORDS = ['brass', 'cornet', 'tenor', 'baritone', 'euph', 'tuba', 'drum', 'march', 'banner', 'moor', 'valley', 'chapel', 'mill', 'reed', 'hymn', 'tempo'];
const newPassword = () => `${WORDS[randomInt(WORDS.length)]}-${WORDS[randomInt(WORDS.length)]}-${String(randomInt(10000)).padStart(4, '0')}`;

const existing = existsSync(LOGINS) ? readFileSync(LOGINS, 'utf8') : '';
const added = [];

async function ensureUser(email, displayName) {
  try {
    return await auth.getUserByEmail(email);
  } catch (err) {
    if (err.code !== 'auth/user-not-found') throw err;
    const password = newPassword();
    added.push(`${email}  ${password}`);
    return auth.createUser({ email, password, displayName });
  }
}

const bands = await loadSampleBands();
const batch = db.batch();
for (const { id, ...band } of bands) batch.set(db.doc(`bands/${id}`), band);
for (const { id, name, eligibleSections } of CONTESTS) {
  batch.set(db.doc(`contests/${id}`), { name, status: 'open', eligibleSections }, { merge: true });
}
await batch.commit();

const roles = db.batch();
for (const { id, name } of CONTESTS) {
  const user = await ensureUser(`${id}@stewards.test`, `${name} steward`);
  roles.set(db.doc(`stewards/${user.uid}`), { contestId: id });
}
const admin = await ensureUser('admin@stewards.test', 'Admin');
roles.set(db.doc(`admins/${admin.uid}`), {});
await roles.commit();

if (added.length) {
  const header = existing ? '' : '# Trial project logins (fictional data only). Keep this file private.\n';
  writeFileSync(LOGINS, `${existing}${header}${added.join('\n')}\n`);
  chmodSync(LOGINS, 0o600);
}

console.log(`Loaded ${bands.length} bands and ${CONTESTS.length} open contests into ${TRIAL_PROJECT}.`);
console.log(added.length
  ? `Created ${added.length} logins. Their passwords are in ${LOGINS}.`
  : `All logins already existed. Their passwords are in ${LOGINS}.`);
