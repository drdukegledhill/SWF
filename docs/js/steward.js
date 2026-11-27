// The steward page: login (S1), device role (S2), booking-in by scan or
// search (S3, S4, S8), the large confirmation with undo (S5), and the
// sense checks that change nothing (S7). Stage scanning arrives in M4.
//
// Every scan is a plain merge write that is not awaited, so the page keeps
// working with no signal: Firestore applies the write locally at once and
// syncs it later (offline first). No transactions on the scan path.

import { db, doc, collection, getDoc, getDocs, onSnapshot, setDoc, Timestamp, serverTimestamp } from './firebase.js';
import { auth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from './auth.js';
import { startScanner } from './scanner.js';
import { normaliseBandId } from './core/band-id.js';
import { entryStatus, queuePosition, waitingOrder } from './core/entries.js';
import { bookingInOutcome } from './core/booking.js';
import { searchBands } from './core/search.js';

const UNDO_SECONDS = 30;
const ROLE_KEY = 'swf.deviceRole';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

const state = {
  uid: null,
  contestId: null,
  contest: null,
  bands: new Map(),
  entries: {},
  scanner: null,
  torchOn: false,
  undo: null, // { bandId, timer, endsAt }
  unsubscribe: [],
};

// ---- Small helpers -------------------------------------------------------

function show(section) {
  for (const id of ['signin', 'role', 'work', 'problem']) $(id).hidden = id !== section;
}

function readRole() {
  try { return localStorage.getItem(ROLE_KEY); } catch { return null; }
}

function saveRole(role) {
  try { localStorage.setItem(ROLE_KEY, role); } catch { /* private mode: ask again next time */ }
}

const ROLE_NAMES = { booking: 'Booking-in', stage: 'Stage', both: 'Booking-in and stage' };

function deviceNow() {
  return Timestamp.fromDate(new Date());
}

function entryRef(bandId) {
  return doc(db, `contests/${state.contestId}/entries`, bandId);
}

// Writes are not awaited, so they work offline. A refusal from the server
// (which should only happen with a bug or a removed login) is shown.
function write(bandId, fields) {
  setDoc(entryRef(bandId), fields, { merge: true }).catch((err) => {
    showResult({
      kind: 'bad',
      title: 'Not saved',
      detail: `This change was refused (${err.code}). Write it on the paper sheet and tell the organiser.`,
    });
  });
}

// ---- The result panel (S5) ----------------------------------------------

function clearUndo() {
  if (state.undo) clearInterval(state.undo.timer);
  state.undo = null;
}

/**
 * @param {{ kind: 'ok' | 'info' | 'bad' | 'warn', title: string, name?: string, detail?: string,
 *           actions?: { label: string, onClick: () => void, primary?: boolean }[] }} r
 */
function showResult(r) {
  const panel = $('result');
  const icons = { ok: '✓', info: 'i', bad: '✕', warn: '!' };
  panel.className = `result ${r.kind}`;
  panel.replaceChildren(
    el('p', { className: 'result-title' }, el('span', { className: 'icon', ariaHidden: 'true', textContent: icons[r.kind] }), r.title),
  );
  if (r.name) panel.append(el('p', { className: 'result-name', textContent: r.name }));
  if (r.detail) panel.append(el('p', { className: 'result-detail', textContent: r.detail }));
  if (r.actions?.length) {
    panel.append(el('div', { className: 'result-actions' }, ...r.actions.map((a) => {
      const b = el('button', { type: 'button', textContent: a.label, className: a.primary ? '' : 'secondary' });
      b.addEventListener('click', a.onClick);
      return b;
    })));
  }
  panel.hidden = false;
  navigator.vibrate?.(r.kind === 'ok' ? 80 : [60, 60, 60]);
}

function showUndoCountdown(bandId, band, position) {
  clearUndo();
  const endsAt = Date.now() + UNDO_SECONDS * 1000;
  const render = () => {
    const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
    showResult({
      kind: 'ok',
      title: 'Booked in',
      name: band.name,
      detail: `Number ${position} in the queue.`,
      actions: left > 0 ? [{ label: `Undo (${left})`, onClick: () => undoBookingIn(bandId, band) }] : [],
    });
    if (left === 0) clearUndo();
  };
  state.undo = { bandId, endsAt, timer: setInterval(render, 1000) };
  render();
}

// ---- Booking in -------------------------------------------------------------

function bookIn(bandId, band) {
  const now = deviceNow();
  const fields = {
    checkedInAt: serverTimestamp(),
    checkedInDeviceAt: now,
    checkedInBy: state.uid,
    queueKey: now,
    updatedBy: state.uid,
    updatedDeviceAt: now,
  };
  write(bandId, fields);
  // Work out the position from this phone's view, including this booking,
  // rather than waiting for the write to come back.
  const entries = { ...state.entries, [bandId]: { ...state.entries[bandId], ...fields } };
  showUndoCountdown(bandId, band, queuePosition(entries, bandId));
}

function undoBookingIn(bandId, band) {
  clearUndo();
  const now = deviceNow();
  write(bandId, {
    checkedInAt: null,
    checkedInDeviceAt: null,
    checkedInBy: null,
    queueKey: null,
    updatedBy: state.uid,
    updatedDeviceAt: now,
  });
  showResult({ kind: 'info', title: 'Booking-in undone', name: band.name, detail: 'The band is no longer in the queue.' });
}

const STATUS_WORDS = { waiting: 'Waiting', playing: 'Playing now', played: 'Played', withdrawn: 'Withdrawn' };

function handleBand(bandId) {
  const band = state.bands.get(bandId);
  if (!band) {
    showResult({
      kind: 'bad',
      title: 'Not a registered band',
      name: bandId,
      detail: 'This code is not on the band list. Check the band’s name and use Search, or write it on the paper sheet.',
    });
    return;
  }
  if (state.undo && state.undo.bandId !== bandId) clearUndo();

  const entry = state.entries[bandId];
  const status = entryStatus(entry);
  const outcome = bookingInOutcome(status, band.section, state.contest?.eligibleSections);

  if (outcome.kind === 'info') {
    const position = queuePosition(state.entries, bandId);
    showResult({
      kind: 'info',
      title: STATUS_WORDS[status] ?? 'No change',
      name: band.name,
      detail: position ? `Number ${position} in the queue. ${outcome.message}` : outcome.message,
    });
    return;
  }
  if (outcome.kind === 'confirm') {
    showResult({
      kind: 'warn',
      title: 'Check before booking in',
      name: band.name,
      detail: outcome.reason,
      actions: [
        { label: 'Book in anyway', primary: true, onClick: () => bookIn(bandId, band) },
        { label: 'Cancel', onClick: () => showResult({ kind: 'info', title: 'Not booked in', name: band.name }) },
      ],
    });
    return;
  }
  bookIn(bandId, band);
}

function handleScan(text) {
  const id = normaliseBandId(text);
  if (!id) {
    showResult({
      kind: 'bad',
      title: 'Not a band code',
      detail: 'This QR code is not a Whit Friday band code. Use Search to find the band by name.',
    });
    return;
  }
  handleBand(id);
}

// ---- Camera and torch (S3) ------------------------------------------------

async function startCamera() {
  const btn = $('camera');
  btn.disabled = true;
  btn.textContent = 'Starting camera…';
  try {
    state.scanner = await startScanner($('video'), handleScan);
    $('viewer').classList.add('on');
    btn.textContent = 'Stop camera';
    $('torch').hidden = !state.scanner.torchAvailable;
  } catch (err) {
    btn.textContent = 'Start camera';
    showResult({
      kind: 'bad',
      title: 'The camera did not start',
      detail: err.name === 'NotAllowedError'
        ? 'Allow camera access for this site in the browser settings, then try again. You can still use Search.'
        : `${err.name}: ${err.message}. You can still use Search.`,
    });
  }
  btn.disabled = false;
}

function stopCamera() {
  state.scanner?.stop();
  state.scanner = null;
  state.torchOn = false;
  $('viewer').classList.remove('on');
  $('camera').textContent = 'Start camera';
  $('torch').hidden = true;
  $('torch').textContent = 'Torch: off';
  $('torch').setAttribute('aria-pressed', 'false');
}

async function toggleTorch() {
  if (!state.scanner) return;
  const want = !state.torchOn;
  if (await state.scanner.setTorch(want)) state.torchOn = want;
  $('torch').textContent = `Torch: ${state.torchOn ? 'on' : 'off'}`;
  $('torch').setAttribute('aria-pressed', String(state.torchOn));
}

// ---- Search (S8) --------------------------------------------------------------

function renderSearch() {
  const results = searchBands([...state.bands.values()], $('search-input').value);
  $('search-results').replaceChildren(...results.map((band) => {
    const status = entryStatus(state.entries[band.id]);
    const b = el('button', { type: 'button', className: 'search-hit' },
      el('span', { className: 'hit-name', textContent: band.name }),
      el('span', { className: 'hit-meta', textContent: `${band.id} · ${band.section}${status !== 'none' ? ` · ${STATUS_WORDS[status]}` : ''}` }));
    b.addEventListener('click', () => {
      closeSearch();
      handleBand(band.id);
    });
    return b;
  }));
  $('search-empty').hidden = results.length > 0 || !$('search-input').value.trim();
}

function openSearch() {
  $('search').hidden = false;
  $('search-input').value = '';
  renderSearch();
  $('search-input').focus();
}

function closeSearch() {
  $('search').hidden = true;
}

// ---- Queue count ----------------------------------------------------------------

function renderQueue() {
  const n = waitingOrder(state.entries).length;
  $('queue-count').textContent = n === 1 ? '1 band waiting here' : `${n} bands waiting here`;
}

// ---- Connection ---------------------------------------------------------------------

function renderConnection() {
  const online = navigator.onLine;
  $('conn').textContent = online ? 'Online' : 'No signal: scans are saved on this phone';
  $('conn').className = `conn ${online ? 'live' : 'offline'}`;
}

// ---- Start-up -----------------------------------------------------------------------

async function loadSteward(user) {
  state.uid = user.uid;
  const stewardSnap = await getDoc(doc(db, 'stewards', user.uid));
  if (!stewardSnap.exists()) {
    $('problem-text').textContent = 'This login is not set up as a steward for any contest. Ask the organiser to check it.';
    show('problem');
    return;
  }
  state.contestId = stewardSnap.get('contestId');

  const [contestSnap, bandsSnap] = await Promise.all([
    getDoc(doc(db, 'contests', state.contestId)),
    getDocs(collection(db, 'bands')),
  ]);
  state.contest = contestSnap.data() ?? {};
  state.bands = new Map(bandsSnap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
  $('contest-name').textContent = state.contest.name ?? state.contestId;

  state.unsubscribe.push(onSnapshot(collection(db, `contests/${state.contestId}/entries`), (snap) => {
    state.entries = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
    renderQueue();
    if (!$('search').hidden) renderSearch();
  }));
  state.unsubscribe.push(onSnapshot(doc(db, 'contests', state.contestId), (snap) => {
    state.contest = snap.data() ?? state.contest;
  }));

  const role = readRole();
  if (role === 'booking') startWork(role);
  else show('role');
}

function startWork(role) {
  $('role-name').textContent = ROLE_NAMES[role];
  show('work');
  renderQueue();
}

function resetState() {
  state.unsubscribe.forEach((u) => u());
  state.unsubscribe = [];
  stopCamera();
  clearUndo();
  Object.assign(state, { uid: null, contestId: null, contest: null, bands: new Map(), entries: {} });
  $('result').hidden = true;
}

export function init() {
  renderConnection();
  window.addEventListener('online', renderConnection);
  window.addEventListener('offline', renderConnection);

  $('signin-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('signin-button');
    btn.disabled = true;
    $('signin-error').textContent = '';
    try {
      await signInWithEmailAndPassword(auth, $('email').value.trim(), $('password').value);
      $('password').value = '';
    } catch (err) {
      $('signin-error').textContent = ['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email'].includes(err.code)
        ? 'That email and password do not match a steward login. Check them and try again.'
        : `Could not log in (${err.code}). Check the signal and try again.`;
    }
    btn.disabled = false;
  });

  for (const b of document.querySelectorAll('[data-role]')) {
    b.addEventListener('click', () => {
      saveRole(b.dataset.role);
      startWork(b.dataset.role);
    });
  }

  $('camera').addEventListener('click', () => (state.scanner ? stopCamera() : startCamera()));
  $('torch').addEventListener('click', toggleTorch);
  $('open-search').addEventListener('click', openSearch);
  $('close-search').addEventListener('click', closeSearch);
  $('search-input').addEventListener('input', renderSearch);
  $('change-role').addEventListener('click', () => { stopCamera(); show('role'); });
  $('sign-out').addEventListener('click', async () => {
    if (!confirm('Log out of this phone? You will need the steward email and password to log in again.')) return;
    resetState();
    await signOut(auth);
  });
  $('problem-sign-out').addEventListener('click', () => signOut(auth));

  onAuthStateChanged(auth, (user) => {
    if (!user) {
      resetState();
      show('signin');
      return;
    }
    loadSteward(user).catch((err) => {
      $('problem-text').textContent = `The contest could not be loaded (${err.code ?? err.message}). Check the signal and reload the page.`;
      show('problem');
    });
  });

  // Keep the screen on while the page is open, where the browser allows.
  const keepAwake = async () => { try { await navigator.wakeLock?.request('screen'); } catch { /* carry on */ } };
  keepAwake();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') keepAwake();
  });
}
