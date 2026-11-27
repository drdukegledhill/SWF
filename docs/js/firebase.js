// Connects a page to Firebase: the Emulator Suite on localhost, otherwise
// the trial project (see env.js). The SDK is loaded from Google's CDN at a
// pinned version, so no build step is needed. For offline working (M5)
// the steward page will cache it with a service worker.

import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.3.0/firebase-app.js';
import {
  getFirestore,
  connectFirestoreEmulator,
} from 'https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js';
import { backend } from './env.js';

export const app = initializeApp(backend.firebaseConfig);
export const db = getFirestore(app);

if (backend.useEmulators) {
  // The emulators listen on 127.0.0.1 only (firebase.json).
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

export * from 'https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js';
