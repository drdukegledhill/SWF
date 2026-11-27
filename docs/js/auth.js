// Firebase Authentication for the steward and admin pages. Kept apart from
// firebase.js so the public pages never load the Auth SDK.
//
// The login persists on the device (browser local storage), so a steward
// logs in once and stays logged in all evening (S1).

import {
  getAuth,
  connectAuthEmulator,
} from 'https://www.gstatic.com/firebasejs/13.3.0/firebase-auth.js';
import { app } from './firebase.js';
import { backend } from './env.js';

export const auth = getAuth(app);

if (backend.useEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
}

export {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
} from 'https://www.gstatic.com/firebasejs/13.3.0/firebase-auth.js';
