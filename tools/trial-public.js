// Writes made-up figures into the trial project's public summaries, so
// the public table and contest screen have something to show on phones
// before the summary function exists (M3). Writes counts only: nothing
// about any band, real or fictional, goes near the trial project here.
//
// Usage (needs the trial project's service-account key: see README):
//   npm run trial:public             a spread of plausible figures
//   npm run trial:public -- bump     change two contests, to watch phones update
//   npm run trial:public -- reset    every contest back to "not open"
//
// The Admin SDK ignores security rules, so this refuses to run against any
// project but the trial one.

import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { CONTESTS } from '../docs/js/core/contests.js';

const TRIAL_PROJECT = 'swftrial-f8d9c';

if (process.env.FIRESTORE_EMULATOR_HOST) {
  throw new Error('FIRESTORE_EMULATOR_HOST is set. This script is for the trial project; use npm run seed for the emulator.');
}

// The trial project's service-account key lives outside the repository.
const KEY = join(homedir(), '.config', 'swf', 'swftrial-admin.json');
if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  if (!existsSync(KEY)) {
    throw new Error(`No credentials. Save the trial project's service-account key as ${KEY} (see README).`);
  }
  process.env.GOOGLE_APPLICATION_CREDENTIALS = KEY;
}
const keyProject = JSON.parse(readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8')).project_id;
if (keyProject !== TRIAL_PROJECT) {
  throw new Error(`The credentials are for ${keyProject}, not the trial project ${TRIAL_PROJECT}.`);
}

const app = initializeApp({ credential: applicationDefault(), projectId: TRIAL_PROJECT });
const db = getFirestore(app);
const mode = process.argv[2] ?? 'spread';

const minutesAgo = (m) => Timestamp.fromMillis(Date.now() - m * 60000);

function summary(status, waiting = 0, turnaroundMins = 7, ageMins = 0) {
  return {
    status,
    waiting,
    turnaroundMins,
    estWaitMins: waiting * turnaroundMins,
    updatedAt: minutesAgo(ageMins),
  };
}

// [status, waiting, turnaround, minutes since update]
const SPREAD = {
  delph: ['open', 4, 6, 1],
  denshaw: ['open', 1, 7, 3],
  diggle: ['open', 0, 7, 2],
  dobcross: ['open', 9, 6, 22], // stale, to show the P4 flag
  friezland: ['closed', 2, 6, 4],
  greenfield: ['open', 6, 5, 0],
  grotton: ['not open', 0, 7, 0],
  lees: ['open', 3, 7, 5],
  lydgate: ['open', 12, 7, 1],
  scouthead: ['not open', 0, 7, 0],
  uppermill: ['ended', 0, 6, 30],
};

const batch = db.batch();
if (mode === 'reset') {
  for (const { id } of CONTESTS) batch.set(db.doc(`public/${id}`), summary('not open'));
} else if (mode === 'bump') {
  const pick = () => Math.floor(Math.random() * 10) + 1;
  for (const id of ['delph', 'lydgate']) {
    const [, , turnaround] = SPREAD[id];
    batch.set(db.doc(`public/${id}`), summary('open', pick(), turnaround, 0));
  }
} else if (mode === 'spread') {
  for (const { id } of CONTESTS) batch.set(db.doc(`public/${id}`), summary(...SPREAD[id]));
} else {
  throw new Error(`Unknown mode "${mode}". Use spread, bump or reset.`);
}
await batch.commit();
console.log(`Wrote public summaries (${mode}) to ${TRIAL_PROJECT}.`);
