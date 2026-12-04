// Connects a page to Firebase: the Emulator Suite on localhost, otherwise
// the trial project (see env.js). The SDK is loaded from Google's CDN at a
// pinned version, so no build step is needed, and the service worker
// (sw.js) caches it so the steward page loads with no signal.
//
// A page whose <html> element has a data-offline attribute (the steward
// page) keeps Firestore's data and unsent writes on the device, so scans
// survive a reload or a flat battery and sync when signal returns. The
// public pages do not: the embedded table runs in an iframe on another
// site, where browsers may refuse it storage, and it has nothing to keep.

import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.3.0/firebase-app.js';
import {
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  memoryLocalCache,
  connectFirestoreEmulator,
} from 'https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js';
import { backend } from './env.js';

export const keepsDataOffline = document.documentElement.hasAttribute('data-offline');

export const app = initializeApp(backend.firebaseConfig);
export const db = initializeFirestore(app, {
  localCache: keepsDataOffline
    // Several tabs may be open on one phone; they share the one store.
    ? persistentLocalCache({ tabManager: persistentMultipleTabManager() })
    : memoryLocalCache(),
});

if (backend.useEmulators) {
  // The emulators listen on 127.0.0.1 only (firebase.json).
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

export * from 'https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js';
