// The public summary for one contest: bands waiting, measured turnaround
// and estimated wait (spec, "Wait-time calculation"). Run by the summary
// Cloud Function whenever an entry or the contest changes. Pure, so it is
// unit tested in Node.

import { entryStatus, startTimes } from './entries.js';

export const DEFAULT_TURNAROUND_MINS = 7;
export const MIN_INTERVALS = 3;
export const RECENT_INTERVALS = 5;
export const MAX_INTERVAL_MINS = 30;

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Turnaround in minutes: the median of the last 5 intervals between
 * consecutive stage scans, ignoring breaks over 30 minutes, or 7 minutes
 * until there are 3 usable intervals.
 * @param {number[]} startMs Start times, earliest first.
 */
export function turnaroundMins(startMs) {
  const intervals = [];
  for (let i = 1; i < startMs.length; i++) {
    const mins = (startMs[i] - startMs[i - 1]) / 60000;
    if (mins > 0 && mins <= MAX_INTERVAL_MINS) intervals.push(mins);
  }
  if (intervals.length < MIN_INTERVALS) return DEFAULT_TURNAROUND_MINS;
  return Math.round(median(intervals.slice(-RECENT_INTERVALS)) * 10) / 10;
}

/**
 * The fields of public/{contestId}, apart from updatedAt, which the
 * function sets to the server time. Holds counts only: nothing that names
 * or identifies a band (P6).
 *
 * @param {Record<string, object>} entries Keyed by band ID.
 * @param {string | undefined} contestStatus
 */
export function buildSummary(entries, contestStatus) {
  const waiting = Object.values(entries).filter((e) => entryStatus(e) === 'waiting').length;
  const turnaround = turnaroundMins(startTimes(entries));
  return {
    status: contestStatus ?? 'not open',
    waiting,
    turnaroundMins: turnaround,
    estWaitMins: Math.round(waiting * turnaround),
  };
}
