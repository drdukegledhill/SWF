// The admin page. For now: login, and the change log of every entry at
// every contest (A5), read live from the audit records that the summary
// function writes (D25). Import, QR codes and exports come later.

import {
  db, doc, collection, getDoc, getDocs, onSnapshot, query, where, orderBy, limit,
} from './firebase.js';
import { auth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from './auth.js';
import { CONTESTS } from './core/contests.js';
import { toMs } from './core/entries.js';
import { describeChange, ukTime } from './core/audit.js';

const SHOW = 300;
// A change that reached the server this long after the phone made it was
// held on the phone with no signal; the log says so.
const LATE_AFTER_MS = 60_000;

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const contestName = (id) => CONTESTS.find((c) => c.id === id)?.name ?? id;

const state = { bands: new Map(), people: new Map(), unsubscribe: null };

function show(section) {
  for (const id of ['signin', 'audit', 'problem']) $(id).hidden = id !== section;
  $('sign-out').hidden = section === 'signin';
}

function who(record) {
  if (record.who && state.people.has(record.who)) return state.people.get(record.who);
  if (record.who) return `Login ${record.who}`;
  return record.authType === 'service_account' || record.authType === 'system' ? 'Script or Firebase console' : 'Unknown';
}

function renderRows(snap) {
  $('audit-count').textContent = snap.size >= SHOW ? `Showing the latest ${SHOW} changes` : `${snap.size} changes`;
  $('audit-rows').replaceChildren(...snap.docs.map((d) => {
    const r = d.data();
    const whenMs = toMs(r.when);
    const deviceMs = toMs(r.deviceAt);
    const late = whenMs != null && deviceMs != null && whenMs - deviceMs > LATE_AFTER_MS;
    const timeCell = el('td', { className: 'time', textContent: whenMs == null ? 'Arriving' : ukTime(whenMs) });
    if (late) timeCell.append(el('span', { className: 'sub', textContent: `made on the phone at ${ukTime(deviceMs)}` }));
    return el('tr', {},
      timeCell,
      el('td', { textContent: contestName(r.contestId) }),
      el('td', {}, state.bands.get(r.bandId)?.name ?? r.bandId, el('span', { className: 'sub', textContent: r.bandId })),
      el('td', {}, el('ul', {}, ...describeChange(r.before, r.after).map((line) => el('li', { textContent: line })))),
      el('td', { textContent: who(r) }));
  }));
}

function watchAudit() {
  state.unsubscribe?.();
  const contestId = $('contest-filter').value;
  const q = contestId
    ? query(collection(db, 'audit'), where('contestId', '==', contestId), orderBy('when', 'desc'), limit(SHOW))
    : query(collection(db, 'audit'), orderBy('when', 'desc'), limit(SHOW));
  state.unsubscribe = onSnapshot(q, renderRows, (err) => {
    $('problem-text').textContent = `The change log could not be read (${err.code ?? err.message}). Reload the page to try again.`;
    show('problem');
  });
}

async function loadAdmin(user) {
  const adminSnap = await getDoc(doc(db, 'admins', user.uid));
  if (!adminSnap.exists()) {
    $('problem-text').textContent = 'This login is not an admin. Admin logins are set up in the Firebase console.';
    show('problem');
    return;
  }
  const [bands, stewards, admins] = await Promise.all([
    getDocs(collection(db, 'bands')),
    getDocs(collection(db, 'stewards')),
    getDocs(collection(db, 'admins')),
  ]);
  state.bands = new Map(bands.docs.map((d) => [d.id, d.data()]));
  state.people = new Map([
    ...stewards.docs.map((d) => [d.id, `${contestName(d.get('contestId'))} steward`]),
    ...admins.docs.map((d) => [d.id, d.id === user.uid ? 'Admin (you)' : 'Admin']),
  ]);
  show('audit');
  watchAudit();
}

export function init() {
  for (const { id, name } of CONTESTS) $('contest-filter').append(el('option', { value: id, textContent: name }));
  $('contest-filter').addEventListener('change', watchAudit);

  $('signin-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('signin-button').disabled = true;
    $('signin-error').textContent = '';
    try {
      await signInWithEmailAndPassword(auth, $('email').value.trim(), $('password').value);
      $('password').value = '';
    } catch (err) {
      $('signin-error').textContent = ['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email'].includes(err.code)
        ? 'That email and password do not match an admin login.'
        : `Could not log in (${err.code}).`;
    }
    $('signin-button').disabled = false;
  });
  $('sign-out').addEventListener('click', () => signOut(auth));

  onAuthStateChanged(auth, (user) => {
    state.unsubscribe?.();
    state.unsubscribe = null;
    if (!user) {
      show('signin');
      return;
    }
    loadAdmin(user).catch((err) => {
      $('problem-text').textContent = `The admin page could not load (${err.code ?? err.message}).`;
      show('problem');
    });
  });
}
