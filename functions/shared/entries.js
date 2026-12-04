// Entry status and queue order (decision D18). Pure functions, used by the
// steward page and by the summary Cloud Function, and unit tested in Node.
//
// An entry never stores its status. Each event has its own fields, and the
// status is worked out from which are set, so two phones syncing in either
// order cannot undo each other's work. An event counts as set when either
// its server time (...At) or the phone's own time (...DeviceAt) is present:
// the device time is there at once, even before an offline write syncs.

/** Milliseconds from a Firestore Timestamp, a Date, a number, or null. */
export function toMs(value) {
  if (value == null) return null;
  if (typeof value === 'number') return value;
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (value instanceof Date) return value.getTime();
  return null;
}

function eventMs(entry, event) {
  return toMs(entry?.[`${event}DeviceAt`]) ?? toMs(entry?.[`${event}At`]);
}

const isSet = (entry, event) => entry?.[`${event}DeviceAt`] != null || entry?.[`${event}At`] != null;

/**
 * @returns {'none' | 'waiting' | 'playing' | 'played' | 'withdrawn'}
 */
export function entryStatus(entry) {
  if (!entry) return 'none';
  if (isSet(entry, 'withdrawn')) return 'withdrawn';
  if (isSet(entry, 'played')) return 'played';
  if (isSet(entry, 'started')) return 'playing';
  if (isSet(entry, 'checkedIn')) return 'waiting';
  return 'none';
}

/** The order a waiting band was booked in, or sent to the back. */
export function queueMs(entry) {
  return toMs(entry?.queueKey) ?? eventMs(entry, 'checkedIn');
}

/**
 * Waiting bands in playing order: earliest queue key first, then band ID
 * so the order is the same on every device.
 * @param {Record<string, object>} entries Keyed by band ID.
 * @returns {string[]} Band IDs.
 */
export function waitingOrder(entries) {
  return Object.entries(entries)
    .filter(([, e]) => entryStatus(e) === 'waiting')
    .sort(([idA, a], [idB, b]) => (queueMs(a) ?? Infinity) - (queueMs(b) ?? Infinity) || idA.localeCompare(idB))
    .map(([id]) => id);
}

/** A band's place in the queue, counting from 1, or null if not waiting. */
export function queuePosition(entries, bandId) {
  const i = waitingOrder(entries).indexOf(bandId);
  return i < 0 ? null : i + 1;
}

/** Device times at which bands started playing, earliest first. */
export function startTimes(entries) {
  return Object.values(entries)
    .filter((e) => isSet(e, 'started'))
    .map((e) => eventMs(e, 'started'))
    .filter((ms) => ms != null)
    .sort((a, b) => a - b);
}

/** Band IDs of bands playing now. Normally one; more only after a mistake. */
export function playingNow(entries) {
  return Object.entries(entries)
    .filter(([, e]) => entryStatus(e) === 'playing')
    .map(([id]) => id);
}
