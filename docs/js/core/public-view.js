// Turns the public summaries into what the public table and the contest
// screen show (P1, P4). Pure functions, so they are unit tested in Node.
//
// A summary holds only: waiting, turnaroundMins, estWaitMins, status and
// updatedAt (as milliseconds here). Nothing about any band.

import { CONTESTS } from './contests.js';

/** Figures older than this, at an open contest, are flagged (P4). */
export const STALE_AFTER_MINS = 15;

const STATUS_TEXT = {
  'not open': 'Not open yet',
  open: 'Open',
  closed: 'Booking-in closed',
  ended: 'Finished',
};

/**
 * The estimated wait in words, rounded to the nearest 5 minutes.
 * @param {number} estWaitMins
 * @param {number} waiting
 */
export function formatWait(estWaitMins, waiting) {
  if (!waiting) return 'No queue';
  const rounded = Math.round(estWaitMins / 5) * 5;
  if (rounded < 5) return 'Under 5 min';
  if (rounded < 60) return `About ${rounded} min`;
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  return `About ${hours} hr${mins ? ` ${mins} min` : ''}`;
}

/**
 * How long ago the figures were updated, in words.
 * @param {number} ageMs
 */
export function formatAge(ageMs) {
  const mins = Math.floor(Math.max(0, ageMs) / 60000);
  if (mins < 1) return 'Updated just now';
  if (mins < 60) return `Updated ${mins} min ago`;
  const hours = Math.floor(mins / 60);
  const rest = mins % 60;
  return `Updated ${hours} hr${rest ? ` ${rest} min` : ''} ago`;
}

/**
 * One row per contest, in the Area sheet order, whether or not a summary
 * exists for it yet.
 *
 * @param {Record<string, {waiting?: number, estWaitMins?: number, status?: string, updatedAtMs?: number}>} summaries
 * @param {number} nowMs
 */
export function buildRows(summaries, nowMs) {
  return CONTESTS.map(({ id, name }) => {
    const s = summaries[id];
    if (!s || !(s.status in STATUS_TEXT)) {
      return {
        id, name, status: 'unknown', statusText: 'No information yet',
        showFigures: false, waiting: null, waitText: '', updatedText: '', stale: false,
      };
    }
    const showFigures = s.status === 'open' || s.status === 'closed';
    const waiting = Number.isFinite(s.waiting) ? s.waiting : 0;
    const ageMs = Number.isFinite(s.updatedAtMs) ? nowMs - s.updatedAtMs : null;
    const stale = s.status === 'open' && ageMs !== null && ageMs > STALE_AFTER_MINS * 60000;
    return {
      id,
      name,
      status: s.status,
      statusText: STATUS_TEXT[s.status],
      showFigures,
      waiting: showFigures ? waiting : null,
      waitText: showFigures ? formatWait(s.estWaitMins ?? 0, waiting) : '',
      updatedText: ageMs === null ? '' : formatAge(ageMs),
      stale,
    };
  });
}
