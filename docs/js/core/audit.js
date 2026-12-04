// Plain-words descriptions of audit records (A5), for the admin page.
// The summary function stores each entry as it was before and after a
// change (D25); this works out what the change was. Pure, unit tested.

import { toMs } from './entries.js';

const EVENTS = [
  ['checkedIn', 'Booked in', 'Booking-in undone', 'Booking-in time'],
  ['started', 'Started playing', 'Start undone', 'Start time'],
  ['played', 'Marked as finished', 'Finish undone', 'Finish time'],
  ['withdrawn', 'Withdrawn', 'Withdrawal undone', 'Withdrawal time'],
];

/** "18:05" in UK time, whatever the computer's own time zone. */
export function ukTime(ms) {
  return new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });
}

const eventMs = (entry, event) => toMs(entry?.[`${event}DeviceAt`]) ?? toMs(entry?.[`${event}At`]);

/**
 * @param {object | null} before The entry before the change, or null.
 * @param {object | null} after The entry after the change, or null.
 * @returns {string[]} One line per thing that changed.
 */
export function describeChange(before, after) {
  if (before && !after) return ['Entry deleted'];
  const lines = [];
  for (const [event, set, cleared, timeName] of EVENTS) {
    const was = eventMs(before, event);
    const now = eventMs(after, event);
    if (was == null && now != null) lines.push(`${set} at ${ukTime(now)}`);
    else if (was != null && now == null) lines.push(cleared);
    else if (was != null && now != null && was !== now) lines.push(`${timeName} corrected from ${ukTime(was)} to ${ukTime(now)}`);
  }
  // A new queue place on its own (not as part of booking in or a
  // corrected booking-in time) is a send to back.
  const keyWas = toMs(before?.queueKey);
  const keyNow = toMs(after?.queueKey);
  const checkInChanged = eventMs(before, 'checkedIn') !== eventMs(after, 'checkedIn');
  if (keyWas != null && keyNow != null && keyWas !== keyNow && !checkInChanged) {
    lines.push(keyNow > keyWas ? 'Sent to the back of the queue' : 'Queue place moved earlier');
  }
  return lines.length ? lines : ['No change to the record'];
}
