// The steward page: login (S1), phone role (S2), booking-in and stage
// scans by camera or search (S3, S4, S8), the large confirmation with undo
// (S5), marking the previous band played (S6), the sense checks (S7) and
// the contest buttons (S10), and the queue list with its actions (S9).
//
// Every change is a plain merge write, or a batch of them, that is not
// awaited, so the page keeps working with no signal: Firestore applies the
// change locally at once and syncs it later (offline first). Batches work
// offline; transactions do not, so there are none here.

import {
  db, doc, collection, getDoc, getDocs, onSnapshot, writeBatch, Timestamp, serverTimestamp,
} from './firebase.js';
import { auth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from './auth.js';
import { startScanner } from './scanner.js';
import { normaliseBandId } from './core/band-id.js';
import { entryStatus, queuePosition, waitingOrder, playingNow, toMs } from './core/entries.js';
import { bookingInOutcome } from './core/booking.js';
import { scanKind, stageOutcome, contestWarning } from './core/stage.js';
import { searchBands } from './core/search.js';
import { syncStatus, logOutWarning } from './core/sync.js';
import { queueActions, correctedTime, correctionMovesQueue, correctionWarning, EVENT_NAMES } from './core/queue.js';

const UNDO_SECONDS = 30;
const ROLE_KEY = 'swf.deviceRole';
const ROLES = ['booking', 'stage', 'both'];
const ROLE_NAMES = { booking: 'Booking-in', stage: 'Stage', both: 'Booking-in and stage' };
const STATUS_WORDS = { waiting: 'Waiting', playing: 'Playing now', played: 'Played', withdrawn: 'Withdrawn' };
const CONTEST_WORDS = {
  'not open': 'not open yet',
  open: 'open for booking-in',
  closed: 'booking-in closed',
  ended: 'finished',
};

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

const state = {
  uid: null,
  role: null,
  contestId: null,
  contest: null,
  bands: new Map(),
  entries: {},
  scanner: null,
  torchOn: false,
  undo: null, // { timer }
  unsubscribe: [],
  // What Firestore reports about this phone's copy (S11).
  sync: { fromCache: false, pendingEntries: 0, pendingContest: 0 },
};

// ---- Small helpers -------------------------------------------------------

function show(section) {
  for (const id of ['signin', 'role', 'work', 'problem']) $(id).hidden = id !== section;
}

function readRole() {
  try {
    const role = localStorage.getItem(ROLE_KEY);
    return ROLES.includes(role) ? role : null;
  } catch {
    return null;
  }
}

function saveRole(role) {
  try { localStorage.setItem(ROLE_KEY, role); } catch { /* private mode: ask again next time */ }
}

const deviceNow = () => Timestamp.fromDate(new Date());
const bandName = (id) => state.bands.get(id)?.name ?? id;
const entryRef = (bandId) => doc(db, `contests/${state.contestId}/entries`, bandId);
const contestRef = () => doc(db, 'contests', state.contestId);

// The who and when that every entry write must carry (rules, D25).
const stamp = (now) => ({ updatedBy: state.uid, updatedDeviceAt: now });

function eventFields(event, now) {
  return { [`${event}At`]: serverTimestamp(), [`${event}DeviceAt`]: now, [`${event}By`]: state.uid };
}

function clearedFields(event) {
  return { [`${event}At`]: null, [`${event}DeviceAt`]: null, [`${event}By`]: null };
}

// Runs a batch without waiting, so it works offline. A refusal from the
// server (a bug, or a removed login) is shown.
function commit(batch) {
  batch.commit().catch((err) => {
    showResult({
      kind: 'bad',
      title: 'Not saved',
      detail: `This change was refused (${err.code}). Write it on the paper sheet and tell the organiser.`,
    });
  });
}

// Applies changes to this phone's copy of the queue at once, so positions
// and "playing now" are right before the write comes back.
function applyLocally(changes) {
  for (const [id, fields] of Object.entries(changes)) {
    state.entries = { ...state.entries, [id]: { ...state.entries[id], ...fields } };
  }
  renderQueue();
}

// Writes changes to several bands as one batch, and shows them at once.
function writeEntries(changes) {
  const batch = writeBatch(db);
  for (const [id, fields] of Object.entries(changes)) batch.set(entryRef(id), fields, { merge: true });
  commit(batch);
  applyLocally(changes);
}

function timeText(value) {
  const ms = toMs(value);
  return ms == null ? '' : new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

// ---- The result panel (S5) ----------------------------------------------

function clearUndo() {
  if (state.undo) clearInterval(state.undo.timer);
  state.undo = null;
}

/**
 * @param {{ kind: 'ok' | 'info' | 'bad' | 'warn', title: string, name?: string, detail?: string, body?: Node,
 *           actions?: { label: string, onClick: () => void, primary?: boolean }[] }} r
 * @param {{ quiet?: boolean }} [options] quiet: a redraw of the same
 *   result (the undo countdown), so no vibration and no scrolling.
 */
function showResult(r, { quiet = false } = {}) {
  const panel = $('result');
  const icons = { ok: '✓', info: 'i', bad: '✕', warn: '!' };
  panel.className = `result ${r.kind}`;
  panel.replaceChildren(
    el('p', { className: 'result-title' }, el('span', { className: 'icon', ariaHidden: 'true', textContent: icons[r.kind] }), r.title),
  );
  if (r.name) panel.append(el('p', { className: 'result-name', textContent: r.name }));
  if (r.detail) panel.append(el('p', { className: 'result-detail', textContent: r.detail }));
  if (r.body) panel.append(r.body);
  if (r.actions?.length) {
    panel.append(el('div', { className: 'result-actions' }, ...r.actions.map((a) => {
      const b = el('button', { type: 'button', textContent: a.label, className: a.primary ? '' : 'secondary' });
      b.addEventListener('click', a.onClick);
      return b;
    })));
  }
  panel.hidden = false;
  if (quiet) return;
  panel.scrollIntoView({ block: 'nearest' });
  navigator.vibrate?.(r.kind === 'ok' ? 80 : [60, 60, 60]);
}

/** A confirmation that offers Undo for 30 seconds. */
function showWithUndo(result, undo) {
  clearUndo();
  const endsAt = Date.now() + UNDO_SECONDS * 1000;
  const render = (quiet) => {
    const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
    showResult({
      ...result,
      actions: left > 0 ? [{ label: `Undo (${left})`, onClick: () => { clearUndo(); undo(); } }] : [],
    }, { quiet });
    if (left === 0) clearUndo();
  };
  state.undo = { timer: setInterval(() => render(true), 1000) };
  render(false);
}

function confirmFirst(name, reasons, label, go) {
  showResult({
    kind: 'warn',
    title: 'Check before going ahead',
    name,
    detail: reasons.join(' '),
    actions: [
      { label, primary: true, onClick: go },
      { label: 'Cancel', onClick: () => showResult({ kind: 'info', title: 'Nothing changed', name }) },
    ],
  });
}

// ---- Booking in (S4) ----------------------------------------------------------

function bookIn(bandId) {
  const now = deviceNow();
  const fields = { ...eventFields('checkedIn', now), queueKey: now, ...stamp(now) };
  const batch = writeBatch(db);
  batch.set(entryRef(bandId), fields, { merge: true });
  commit(batch);
  applyLocally({ [bandId]: fields });

  showWithUndo(
    { kind: 'ok', title: 'Booked in', name: bandName(bandId), detail: `Number ${queuePosition(state.entries, bandId)} in the queue.` },
    () => {
      const t = deviceNow();
      const undo = { ...clearedFields('checkedIn'), queueKey: null, ...stamp(t) };
      const b = writeBatch(db);
      b.set(entryRef(bandId), undo, { merge: true });
      commit(b);
      applyLocally({ [bandId]: undo });
      showResult({ kind: 'info', title: 'Booking-in undone', name: bandName(bandId), detail: 'The band is no longer in the queue.' });
    },
  );
}

// ---- Stage (S6) ---------------------------------------------------------------

function startBand(bandId) {
  const now = deviceNow();
  const previous = playingNow(state.entries).filter((id) => id !== bandId);
  const changes = { [bandId]: { ...eventFields('started', now), ...stamp(now) } };
  for (const id of previous) changes[id] = { ...eventFields('played', now), ...stamp(now) };

  const batch = writeBatch(db);
  for (const [id, fields] of Object.entries(changes)) batch.set(entryRef(id), fields, { merge: true });
  commit(batch);
  applyLocally(changes);

  const detail = previous.length
    ? `${previous.map(bandName).join(' and ')} marked as finished.`
    : 'No band was playing before this one.';
  showWithUndo({ kind: 'ok', title: 'Now playing', name: bandName(bandId), detail }, () => {
    const t = deviceNow();
    const undo = { [bandId]: { ...clearedFields('started'), ...stamp(t) } };
    for (const id of previous) undo[id] = { ...clearedFields('played'), ...stamp(t) };
    const b = writeBatch(db);
    for (const [id, fields] of Object.entries(undo)) b.set(entryRef(id), fields, { merge: true });
    commit(b);
    applyLocally(undo);
    showResult({
      kind: 'info',
      title: 'Start undone',
      name: bandName(bandId),
      detail: previous.length ? `${previous.map(bandName).join(' and ')} is shown as playing again.` : 'The band is back in the queue.',
    });
  });
}

// ---- Queue actions (S9) ----------------------------------------------------------

const eventMs = (entry, event) => toMs(entry?.[`${event}DeviceAt`]) ?? toMs(entry?.[`${event}At`]);

function timesText(entry) {
  const parts = [];
  for (const [event, words] of [['checkedIn', 'Booked in'], ['started', 'Started'], ['played', 'Finished'], ['withdrawn', 'Withdrawn']]) {
    const ms = eventMs(entry, event);
    if (ms != null) parts.push(`${words} at ${timeText(ms)}.`);
  }
  return parts.join(' ') || 'No times recorded here.';
}

function openBand(bandId) {
  clearUndo();
  const entry = state.entries[bandId];
  const status = entryStatus(entry);
  const position = queuePosition(state.entries, bandId);
  const labels = {
    sendToBack: ['Send to back', () => sendToBack(bandId)],
    withdraw: ['Withdraw', () => withdraw(bandId)],
    undoWithdraw: ['Undo withdrawal', () => undoWithdraw(bandId)],
    'correct:checkedIn': ['Correct booking-in time', () => showCorrection(bandId, 'checkedIn')],
    'correct:started': ['Correct start time', () => showCorrection(bandId, 'started')],
  };
  showResult({
    kind: 'info',
    title: position ? `${STATUS_WORDS[status]}: number ${position}` : (STATUS_WORDS[status] ?? 'Not here'),
    name: bandName(bandId),
    detail: timesText(entry),
    actions: [
      ...queueActions(entry).map((a) => ({ label: labels[a][0], onClick: labels[a][1] })),
      { label: 'Close', onClick: () => { $('result').hidden = true; } },
    ],
  });
  $('result').scrollIntoView({ block: 'start' });
}

function sendToBack(bandId) {
  const before = state.entries[bandId];
  const now = deviceNow();
  writeEntries({ [bandId]: { queueKey: now, ...stamp(now) } });
  showWithUndo(
    { kind: 'ok', title: 'Sent to the back', name: bandName(bandId), detail: `Now number ${queuePosition(state.entries, bandId)} in the queue.` },
    () => {
      const t = deviceNow();
      writeEntries({ [bandId]: { queueKey: before.queueKey ?? null, ...stamp(t) } });
      showResult({ kind: 'info', title: 'Back in its place', name: bandName(bandId), detail: `Number ${queuePosition(state.entries, bandId)} in the queue.` });
    },
  );
}

function withdraw(bandId) {
  const now = deviceNow();
  writeEntries({ [bandId]: { ...eventFields('withdrawn', now), ...stamp(now) } });
  showWithUndo(
    { kind: 'ok', title: 'Withdrawn', name: bandName(bandId), detail: 'The band is no longer in the queue here.' },
    () => undoWithdraw(bandId),
  );
}

function undoWithdraw(bandId) {
  clearUndo();
  const now = deviceNow();
  writeEntries({ [bandId]: { ...clearedFields('withdrawn'), ...stamp(now) } });
  const position = queuePosition(state.entries, bandId);
  showResult({
    kind: 'info',
    title: 'Withdrawal undone',
    name: bandName(bandId),
    detail: position ? `Number ${position} in the queue.` : STATUS_WORDS[entryStatus(state.entries[bandId])],
  });
}

function showCorrection(bandId, event, message = '') {
  clearUndo();
  const entry = state.entries[bandId];
  const existing = eventMs(entry, event);
  const input = el('input', { type: 'time', id: 'correct-time', required: true, value: existing == null ? '' : timeText(existing) });
  const body = el('div', { className: 'correct' },
    el('label', { htmlFor: 'correct-time', textContent: `${EVENT_NAMES[event]}, as it should be` }),
    input,
    el('p', { className: 'error-text', role: 'alert', textContent: message }));
  const save = (force) => {
    const result = correctedTime(input.value, existing, Date.now());
    if ('error' in result) {
      body.querySelector('.error-text').textContent = result.error;
      return;
    }
    const warning = force ? null : correctionWarning(entry, event, result.ms);
    if (warning) {
      showResult({
        kind: 'warn',
        title: 'Check this time',
        name: bandName(bandId),
        detail: `${warning} Save it anyway, or go back and change it.`,
        actions: [
          { label: 'Save anyway', primary: true, onClick: () => saveCorrection(bandId, event, result.ms) },
          { label: 'Go back', onClick: () => showCorrection(bandId, event) },
        ],
      });
      return;
    }
    saveCorrection(bandId, event, result.ms);
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(false); });
  showResult({
    kind: 'info',
    title: `Correct the ${EVENT_NAMES[event].toLowerCase()}`,
    name: bandName(bandId),
    detail: existing == null ? 'No time is recorded yet.' : `Recorded as ${timeText(existing)}.`,
    body,
    actions: [
      { label: 'Save', primary: true, onClick: () => save(false) },
      { label: 'Cancel', onClick: () => openBand(bandId) },
    ],
  });
  input.focus();
}

function saveCorrection(bandId, event, ms) {
  const entry = state.entries[bandId];
  const before = {
    [`${event}DeviceAt`]: entry[`${event}DeviceAt`] ?? null,
    [`${event}By`]: entry[`${event}By`] ?? null,
    ...(correctionMovesQueue(entry, event) ? { queueKey: entry.queueKey ?? null } : {}),
  };
  const corrected = Timestamp.fromMillis(ms);
  const now = deviceNow();
  writeEntries({
    [bandId]: {
      [`${event}DeviceAt`]: corrected,
      [`${event}By`]: state.uid,
      ...(correctionMovesQueue(entry, event) ? { queueKey: corrected } : {}),
      ...stamp(now),
    },
  });
  const position = queuePosition(state.entries, bandId);
  showWithUndo(
    {
      kind: 'ok',
      title: `${EVENT_NAMES[event]} corrected`,
      name: bandName(bandId),
      detail: `Now ${timeText(ms)}.${position ? ` Number ${position} in the queue.` : ''}`,
    },
    () => {
      writeEntries({ [bandId]: { ...before, ...stamp(deviceNow()) } });
      showResult({ kind: 'info', title: 'Correction undone', name: bandName(bandId), detail: timesText(state.entries[bandId]) });
    },
  );
}

// ---- What a scan does -----------------------------------------------------------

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
  clearUndo();

  const status = entryStatus(state.entries[bandId]);
  const kind = scanKind(state.role, status);
  const outcome = kind === 'booking'
    ? bookingInOutcome(status, band.section, state.contest?.eligibleSections)
    : stageOutcome(status);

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

  const go = kind === 'booking' ? () => bookIn(bandId) : () => startBand(bandId);
  const reasons = [contestWarning(kind, state.contest?.status), outcome.kind === 'confirm' ? outcome.reason : null].filter(Boolean);
  if (reasons.length) {
    confirmFirst(band.name, reasons, kind === 'booking' ? 'Book in anyway' : 'Start anyway', go);
    return;
  }
  go();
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

// ---- Contest buttons (S10) ------------------------------------------------------

function setContestStatus(status) {
  const now = deviceNow();
  const batch = writeBatch(db);
  batch.update(contestRef(), { status, statusAt: serverTimestamp(), statusBy: state.uid });

  // The end of the contest marks the last band as finished (S6).
  const finished = status === 'ended' ? playingNow(state.entries) : [];
  const changes = {};
  for (const id of finished) {
    changes[id] = { ...eventFields('played', now), ...stamp(now) };
    batch.set(entryRef(id), changes[id], { merge: true });
  }
  commit(batch);
  state.contest = { ...state.contest, status };
  applyLocally(changes);
  renderContest();

  const words = {
    open: ['Booking-in is open', 'Bands can now be booked in.'],
    closed: ['Booking-in is closed', 'Bands already in the queue can still play.'],
    ended: ['The contest has finished', finished.length ? `${finished.map(bandName).join(' and ')} marked as finished.` : ''],
    'not open': ['Contest set to not open', ''],
  }[status];
  showResult({ kind: 'ok', title: words[0], detail: words[1] });
}

function askContestStatus(status, question, label) {
  clearUndo();
  showResult({
    kind: 'warn',
    title: question,
    detail: status === 'ended' ? 'This marks the band playing now as finished. Only do this when the last band has played.' : '',
    actions: [
      { label, primary: true, onClick: () => setContestStatus(status) },
      { label: 'Cancel', onClick: () => { $('result').hidden = true; } },
    ],
  });
}

function renderContest() {
  const status = state.contest?.status ?? 'not open';
  $('contest-status').textContent = CONTEST_WORDS[status] ?? status;
  const button = (label, onClick, secondary = true, danger = false) => {
    const b = el('button', { type: 'button', textContent: label, className: danger ? 'danger' : secondary ? 'secondary' : '' });
    b.addEventListener('click', onClick);
    return b;
  };
  const actions = [];
  if (status === 'not open') actions.push(button('Open booking-in', () => askContestStatus('open', 'Open booking-in?', 'Open booking-in'), false));
  if (status === 'open') actions.push(button('Close booking-in', () => askContestStatus('closed', 'Close booking-in?', 'Close booking-in')));
  if (status === 'closed') actions.push(button('Reopen booking-in', () => askContestStatus('open', 'Reopen booking-in?', 'Reopen booking-in')));
  if (status === 'open' || status === 'closed') actions.push(button('End of contest', () => askContestStatus('ended', 'End the contest?', 'End the contest'), true, true));
  if (status === 'ended') actions.push(button('Reopen the contest', () => askContestStatus('closed', 'Reopen the contest?', 'Reopen the contest')));
  $('contest-actions').replaceChildren(...actions);
}

// ---- Camera and torch (S3) ------------------------------------------------

async function startCamera() {
  const btn = $('camera');
  btn.disabled = true;
  btn.textContent = 'Starting camera…';
  try {
    state.scanner = await startScanner($('video'), handleScan);
    $('viewer').classList.add('on');
    btn.textContent = 'Stop scanning';
    $('torch').hidden = !state.scanner.torchAvailable;
  } catch (err) {
    btn.textContent = 'Start scanning';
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
  $('camera').textContent = 'Start scanning';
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

// ---- Queue and stage panel ------------------------------------------------------

function renderQueue() {
  const order = waitingOrder(state.entries);
  $('queue-count').textContent = String(order.length);
  $('queue-words').textContent = order.length === 1 ? 'band in the queue' : 'bands in the queue';

  const playing = playingNow(state.entries);
  $('now-playing').textContent = playing.length
    ? playing.map((id) => `${bandName(id)} (from ${timeText(state.entries[id].startedDeviceAt ?? state.entries[id].startedAt)})`).join(', ')
    : 'No band';
  $('next-up').textContent = order.length ? bandName(order[0]) : 'No band waiting';
  renderQueueList(order, playing);
  if (!$('search').hidden) renderSearch();
}

function bandButton(bandId, label, meta, now = false) {
  const b = el('button', { type: 'button', className: now ? 'band-row now' : 'band-row' },
    el('span', { className: 'row-label', textContent: label }),
    el('span', { className: 'row-name', textContent: bandName(bandId) }),
    el('span', { className: 'row-meta', textContent: meta }));
  b.addEventListener('click', () => openBand(bandId));
  return el('li', {}, b);
}

function renderQueueList(order, playing) {
  const current = [
    ...playing.map((id) => bandButton(id, 'Playing', `from ${timeText(eventMs(state.entries[id], 'started'))}`, true)),
    ...order.map((id, i) => bandButton(id, String(i + 1), `booked in ${timeText(eventMs(state.entries[id], 'checkedIn'))}`)),
  ];
  $('queue-list').replaceChildren(...current);
  $('queue-empty').hidden = current.length > 0;

  const done = Object.keys(state.entries)
    .filter((id) => ['played', 'withdrawn'].includes(entryStatus(state.entries[id])))
    .sort((a, b) => (eventMs(state.entries[b], 'played') ?? eventMs(state.entries[b], 'withdrawn') ?? 0)
      - (eventMs(state.entries[a], 'played') ?? eventMs(state.entries[a], 'withdrawn') ?? 0));
  $('done-count').textContent = String(done.length);
  $('done-list').replaceChildren(...done.map((id) => {
    const status = entryStatus(state.entries[id]);
    const ms = eventMs(state.entries[id], status === 'played' ? 'started' : 'withdrawn');
    return bandButton(id, STATUS_WORDS[status], status === 'played' ? `started ${timeText(ms)}` : `at ${timeText(ms)}`);
  }));
}

// ---- Connection ---------------------------------------------------------------------

const pendingCount = () => state.sync.pendingEntries + state.sync.pendingContest;

function renderConnection() {
  const { kind, text } = syncStatus({
    connected: navigator.onLine && !state.sync.fromCache,
    pending: pendingCount(),
  });
  $('conn').textContent = text;
  $('conn').className = `conn ${kind}`;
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

  const [contestSnap, bandsSnap] = await Promise.all([getDoc(contestRef()), getDocs(collection(db, 'bands'))]);
  state.contest = contestSnap.data() ?? {};
  state.bands = new Map(bandsSnap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
  $('contest-name').textContent = state.contest.name ?? state.contestId;
  renderContest();

  // includeMetadataChanges: also told when a change reaches the server, so
  // the indicator can count what is still only on this phone (S11).
  const withSync = { includeMetadataChanges: true };
  // A refused listener stops for good, so say so rather than leave the
  // page showing figures that no longer update.
  const stopped = (err) => {
    $('problem-text').textContent = err.code === 'permission-denied'
      ? 'This login can no longer see the contest. Ask the organiser to check it, and use the paper sheet meanwhile.'
      : `The live queue stopped updating (${err.code ?? err.message}). Reload the page, and use the paper sheet meanwhile.`;
    stopCamera();
    show('problem');
  };
  state.unsubscribe.push(onSnapshot(collection(db, `contests/${state.contestId}/entries`), withSync, (snap) => {
    state.entries = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
    state.sync.pendingEntries = snap.docs.filter((d) => d.metadata.hasPendingWrites).length;
    state.sync.fromCache = snap.metadata.fromCache;
    renderQueue();
    renderConnection();
  }, stopped));
  state.unsubscribe.push(onSnapshot(contestRef(), withSync, (snap) => {
    state.contest = snap.data() ?? state.contest;
    state.sync.pendingContest = snap.metadata.hasPendingWrites ? 1 : 0;
    renderContest();
    renderConnection();
  }, stopped));

  const role = readRole();
  if (role) startWork(role);
  else show('role');
}

function startWork(role) {
  state.role = role;
  $('role-name').textContent = ROLE_NAMES[role];
  $('stage-panel').hidden = role === 'booking';
  show('work');
  renderQueue();
}

function resetState() {
  state.unsubscribe.forEach((u) => u());
  state.unsubscribe = [];
  stopCamera();
  clearUndo();
  Object.assign(state, {
    uid: null, role: null, contestId: null, contest: null, bands: new Map(), entries: {},
    sync: { fromCache: false, pendingEntries: 0, pendingContest: 0 },
  });
  renderConnection();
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
  $('change-role').addEventListener('click', () => { stopCamera(); clearUndo(); $('result').hidden = true; show('role'); });
  $('sign-out').addEventListener('click', async () => {
    const unsent = logOutWarning(pendingCount());
    if (unsent) {
      showResult({ kind: 'bad', title: 'Not logged out', detail: unsent });
      return;
    }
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

  // Keep a copy of the page so it opens with no signal (sw.js).
  navigator.serviceWorker?.register('sw.js').catch(() => { /* the page still works online */ });

  // Keep the screen on while the page is open, where the browser allows.
  const keepAwake = async () => { try { await navigator.wakeLock?.request('screen'); } catch { /* carry on */ } };
  keepAwake();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') keepAwake();
  });
}
