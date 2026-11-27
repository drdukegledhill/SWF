import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  entryStatus, waitingOrder, queuePosition, startTimes, toMs,
} from '../../docs/js/core/entries.js';
import { buildSummary, turnaroundMins, DEFAULT_TURNAROUND_MINS } from '../../docs/js/core/summary.js';

const T0 = Date.UTC(2027, 4, 21, 15, 0);
const at = (mins) => new Date(T0 + mins * 60000);
const MIN = 60000;

describe('entryStatus', () => {
  it('derives the status from which events are set', () => {
    assert.equal(entryStatus(undefined), 'none');
    assert.equal(entryStatus({}), 'none');
    assert.equal(entryStatus({ checkedInDeviceAt: at(1) }), 'waiting');
    assert.equal(entryStatus({ checkedInDeviceAt: at(1), startedDeviceAt: at(9) }), 'playing');
    assert.equal(entryStatus({ checkedInDeviceAt: at(1), startedDeviceAt: at(9), playedDeviceAt: at(15) }), 'played');
    assert.equal(entryStatus({ checkedInDeviceAt: at(1), withdrawnDeviceAt: at(5) }), 'withdrawn');
  });

  it('counts an event with only its server time, as an admin correction has', () => {
    assert.equal(entryStatus({ checkedInAt: at(1) }), 'waiting');
  });

  it('treats an undone event (fields set to null) as not having happened', () => {
    assert.equal(entryStatus({ checkedInAt: null, checkedInDeviceAt: null, checkedInBy: null }), 'none');
  });

  it('gives the same result whichever phone synced first', () => {
    const booking = { checkedInDeviceAt: at(1), checkedInBy: 'a', queueKey: at(1) };
    const stage = { startedDeviceAt: at(9), startedBy: 'b' };
    assert.equal(entryStatus({ ...booking, ...stage }), entryStatus({ ...stage, ...booking }));
  });

  it('counts a band started without a booking-in as playing (S7)', () => {
    assert.equal(entryStatus({ startedDeviceAt: at(3) }), 'playing');
  });
});

describe('queue order', () => {
  const entries = {
    'WF27-003-9': { checkedInDeviceAt: at(3), queueKey: at(3) },
    'WF27-001-D': { checkedInDeviceAt: at(1), queueKey: at(1) },
    'WF27-002-B': { checkedInDeviceAt: at(2), queueKey: at(2), startedDeviceAt: at(10) },
    'WF27-004-7': { checkedInDeviceAt: at(4), queueKey: at(20) }, // sent to the back
    'WF27-005-5': { checkedInDeviceAt: at(5), queueKey: at(5) },
  };

  it('lists waiting bands by queue key, leaving out bands already playing', () => {
    assert.deepEqual(waitingOrder(entries), ['WF27-001-D', 'WF27-003-9', 'WF27-005-5', 'WF27-004-7']);
  });

  it('gives a position from 1, or null for a band not waiting', () => {
    assert.equal(queuePosition(entries, 'WF27-001-D'), 1);
    assert.equal(queuePosition(entries, 'WF27-004-7'), 4);
    assert.equal(queuePosition(entries, 'WF27-002-B'), null);
    assert.equal(queuePosition(entries, 'WF27-999-X'), null);
  });

  it('breaks a tie in queue key by band ID, so every phone agrees', () => {
    const tie = { B: { checkedInDeviceAt: at(1) }, A: { checkedInDeviceAt: at(1) } };
    assert.deepEqual(waitingOrder(tie), ['A', 'B']);
  });
});

describe('toMs', () => {
  it('reads Firestore Timestamps, Dates and numbers', () => {
    assert.equal(toMs({ toMillis: () => 42 }), 42);
    assert.equal(toMs(new Date(7)), 7);
    assert.equal(toMs(9), 9);
    assert.equal(toMs(null), null);
  });
});

describe('turnaroundMins', () => {
  it('defaults to 7 minutes until there are 3 intervals', () => {
    assert.equal(turnaroundMins([]), DEFAULT_TURNAROUND_MINS);
    assert.equal(turnaroundMins([0, 5 * MIN, 10 * MIN]), DEFAULT_TURNAROUND_MINS);
  });

  it('uses the median of the last 5 intervals', () => {
    // Intervals: 10, 6, 5, 7, 4, 6. The last five are 6, 5, 7, 4, 6: median 6.
    const starts = [0, 10, 16, 21, 28, 32, 38].map((m) => m * MIN);
    assert.equal(turnaroundMins(starts), 6);
  });

  it('is not skewed by one slow band', () => {
    const starts = [0, 5, 10, 15, 40].map((m) => m * MIN); // 5, 5, 5, 25
    assert.equal(turnaroundMins(starts), 5);
  });

  it('ignores breaks over 30 minutes', () => {
    const starts = [0, 6, 12, 18, 60, 66].map((m) => m * MIN); // 6, 6, 6, (42), 6
    assert.equal(turnaroundMins(starts), 6);
  });

  it('averages the middle two of an even number of intervals', () => {
    const starts = [0, 4, 10, 15, 22].map((m) => m * MIN); // 4, 6, 5, 7: median 5.5
    assert.equal(turnaroundMins(starts), 5.5);
  });
});

describe('buildSummary', () => {
  it('counts waiting bands and multiplies by the turnaround', () => {
    const entries = {
      a: { startedDeviceAt: at(0), playedDeviceAt: at(6) },
      b: { startedDeviceAt: at(6), playedDeviceAt: at(12) },
      c: { startedDeviceAt: at(12), playedDeviceAt: at(18) },
      d: { startedDeviceAt: at(18) },
      e: { checkedInDeviceAt: at(2) },
      f: { checkedInDeviceAt: at(3) },
      g: { checkedInDeviceAt: at(4), withdrawnDeviceAt: at(5) },
    };
    assert.deepEqual(buildSummary(entries, 'open'), {
      status: 'open', waiting: 2, turnaroundMins: 6, estWaitMins: 12,
    });
  });

  it('holds counts only, never anything about a band', () => {
    const summary = buildSummary({ 'WF27-001-D': { checkedInDeviceAt: at(1), checkedInBy: 'steward-delph' } }, 'open');
    assert.deepEqual(Object.keys(summary).sort(), ['estWaitMins', 'status', 'turnaroundMins', 'waiting']);
    assert.ok(!JSON.stringify(summary).includes('WF27'));
    assert.ok(!JSON.stringify(summary).includes('steward'));
  });

  it('treats a contest with no status as not open', () => {
    assert.equal(buildSummary({}, undefined).status, 'not open');
  });
});
