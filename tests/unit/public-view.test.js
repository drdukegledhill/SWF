import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatWait, formatAge, buildRows, STALE_AFTER_MINS } from '../../docs/js/core/public-view.js';
import { CONTEST_IDS } from '../../docs/js/core/contests.js';

const MIN = 60000;

describe('formatWait', () => {
  it('says there is no queue when nobody is waiting', () => {
    assert.equal(formatWait(0, 0), 'No queue');
    assert.equal(formatWait(12, 0), 'No queue');
  });

  it('rounds to the nearest 5 minutes', () => {
    assert.equal(formatWait(7, 1), 'About 5 min');
    assert.equal(formatWait(8, 1), 'About 10 min');
    assert.equal(formatWait(33, 5), 'About 35 min');
  });

  it('says under 5 minutes for very short waits', () => {
    assert.equal(formatWait(2, 1), 'Under 5 min');
  });

  it('uses hours for long waits', () => {
    assert.equal(formatWait(60, 9), 'About 1 hr');
    assert.equal(formatWait(83, 12), 'About 1 hr 25 min');
  });
});

describe('formatAge', () => {
  it('describes recent and older updates', () => {
    assert.equal(formatAge(20 * 1000), 'Updated just now');
    assert.equal(formatAge(4 * MIN + 59000), 'Updated 4 min ago');
    assert.equal(formatAge(75 * MIN), 'Updated 1 hr 15 min ago');
    assert.equal(formatAge(120 * MIN), 'Updated 2 hr ago');
  });

  it('treats a clock slightly ahead as just now', () => {
    assert.equal(formatAge(-30 * 1000), 'Updated just now');
  });
});

describe('buildRows', () => {
  const now = Date.UTC(2027, 4, 21, 18, 0);

  it('gives one row per contest, in Area sheet order, even with no data', () => {
    const rows = buildRows({}, now);
    assert.deepEqual(rows.map((r) => r.id), CONTEST_IDS);
    assert.ok(rows.every((r) => r.status === 'unknown' && !r.showFigures));
  });

  it('shows figures for open and closed contests only', () => {
    const base = { waiting: 4, estWaitMins: 26, updatedAtMs: now - MIN };
    const rows = buildRows({
      delph: { ...base, status: 'open' },
      denshaw: { ...base, status: 'closed' },
      diggle: { ...base, status: 'not open' },
      dobcross: { ...base, status: 'ended' },
    }, now);
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    assert.equal(byId.delph.waiting, 4);
    assert.equal(byId.delph.waitText, 'About 25 min');
    assert.equal(byId.denshaw.statusText, 'Booking-in closed');
    assert.equal(byId.denshaw.waiting, 4);
    assert.equal(byId.diggle.waiting, null);
    assert.equal(byId.diggle.statusText, 'Not open yet');
    assert.equal(byId.dobcross.waiting, null);
    assert.equal(byId.dobcross.statusText, 'Finished');
  });

  it(`flags an open contest not updated for over ${STALE_AFTER_MINS} minutes (P4)`, () => {
    const rows = buildRows({
      delph: { status: 'open', waiting: 2, estWaitMins: 14, updatedAtMs: now - 16 * MIN },
      denshaw: { status: 'open', waiting: 2, estWaitMins: 14, updatedAtMs: now - 15 * MIN },
      diggle: { status: 'closed', waiting: 2, estWaitMins: 14, updatedAtMs: now - 60 * MIN },
    }, now);
    assert.equal(rows[0].stale, true);
    assert.equal(rows[1].stale, false);
    assert.equal(rows[2].stale, false, 'only open contests are flagged');
  });

  it('ignores an unrecognised status rather than guessing', () => {
    const [delph] = buildRows({ delph: { status: 'paused', waiting: 3 } }, now);
    assert.equal(delph.status, 'unknown');
    assert.equal(delph.showFigures, false);
  });
});
