// Queue actions on the steward page (S9): send to back, withdraw and
// correct a time. Pure, so every case is unit tested; the page does the
// writes.
//
// A correction changes the phone-time field of an event (…DeviceAt),
// which is the one the queue order and the wait estimate read (entries.js).
// The server time (…At) is left as it was, so the record still shows when
// the original scan reached the server, and the audit log shows both.

import { entryStatus, toMs } from './entries.js';

export const EVENT_NAMES = {
  checkedIn: 'Booking-in time',
  started: 'Start time',
};

/**
 * The actions offered for a band, given its state.
 * @param {object | undefined} entry
 * @returns {('sendToBack' | 'withdraw' | 'undoWithdraw' | 'correct:checkedIn' | 'correct:started')[]}
 */
export function queueActions(entry) {
  const status = entryStatus(entry);
  const has = (event) => toMs(entry?.[`${event}DeviceAt`]) != null || toMs(entry?.[`${event}At`]) != null;
  const corrections = ['checkedIn', 'started'].filter(has).map((e) => `correct:${e}`);
  switch (status) {
    case 'waiting':
      return ['sendToBack', 'withdraw', ...corrections];
    case 'playing':
    case 'played':
      return corrections;
    case 'withdrawn':
      return ['undoWithdraw'];
    default:
      return [];
  }
}

/**
 * Turns a time typed by the steward ("18:05") into a moment on the same
 * day as the time it replaces.
 * @param {string} hhmm
 * @param {number | null} existingMs The time being corrected.
 * @param {number} nowMs
 * @returns {{ ms: number } | { error: string }}
 */
export function correctedTime(hhmm, existingMs, nowMs) {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(String(hhmm).trim());
  if (!match) return { error: 'Enter the time as hours and minutes, such as 18:05.' };
  const date = new Date(existingMs ?? nowMs);
  date.setHours(Number(match[1]), Number(match[2]), 0, 0);
  const ms = date.getTime();
  // A minute's grace for a phone clock that is slightly behind.
  if (ms > nowMs + 60_000) return { error: 'That time is later than now. Check it and try again.' };
  return { ms };
}

/**
 * Whether correcting the booking-in time should also move the band's
 * place in the queue. It does unless the band was sent to the back, which
 * set its place apart from its booking-in time.
 */
export function correctionMovesQueue(entry, event) {
  if (event !== 'checkedIn') return false;
  const key = toMs(entry?.queueKey);
  return key == null || key === toMs(entry?.checkedInDeviceAt);
}

/**
 * A sense check on a corrected time, or null. It warns rather than
 * refuses, because the steward may be fixing the other time next.
 */
export function correctionWarning(entry, event, ms) {
  const checkedIn = toMs(entry?.checkedInDeviceAt) ?? toMs(entry?.checkedInAt);
  const started = toMs(entry?.startedDeviceAt) ?? toMs(entry?.startedAt);
  if (event === 'started' && checkedIn != null && ms < checkedIn) {
    return 'This start time is earlier than the band’s booking-in time.';
  }
  if (event === 'checkedIn' && started != null && ms > started) {
    return 'This booking-in time is later than the band’s start time.';
  }
  return null;
}
