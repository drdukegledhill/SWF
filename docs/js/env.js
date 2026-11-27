// Decides which Firebase backend a page talks to (decision D23).
//
// On localhost the pages use the Emulator Suite. Anywhere else, such as the
// GitHub Pages build tested on phones, they use the trial Firebase project.
// The live project will be added before the live night.

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

export const isLocal = LOCAL_HOSTS.has(location.hostname);

export const backend = isLocal
  ? { name: 'Emulator Suite on this computer', projectId: 'demo-whitfriday' }
  : { name: 'Trial Firebase project', projectId: null }; // set once the trial project exists
