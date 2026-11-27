// Decides which Firebase backend a page talks to (decision D23).
//
// On localhost the pages use the Emulator Suite. Anywhere else, such as the
// GitHub Pages build tested on phones, they use the trial Firebase project.
// The live project will be added before the live night.
//
// Firebase web config is public by design: it only says which project to
// talk to. The security rules in firestore.rules are what protect the data.

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export const isLocal = LOCAL_HOSTS.has(location.hostname);

const EMULATOR = {
  name: 'Emulator Suite on this computer',
  useEmulators: true,
  firebaseConfig: { projectId: 'demo-whitfriday', apiKey: 'demo-key', appId: 'demo-app' },
};

const TRIAL = {
  name: 'Trial Firebase project',
  useEmulators: false,
  firebaseConfig: {
    apiKey: 'AIzaSyApm_YdJBY899G8WDVoko8-r0Eb_cGcvVA',
    authDomain: 'swftrial-f8d9c.firebaseapp.com',
    projectId: 'swftrial-f8d9c',
    storageBucket: 'swftrial-f8d9c.firebasestorage.app',
    messagingSenderId: '461644648282',
    appId: '1:461644648282:web:348cd13f9c146ed6356d63',
  },
};

export const backend = isLocal ? EMULATOR : TRIAL;
