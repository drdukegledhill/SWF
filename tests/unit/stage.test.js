import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { scanKind, stageOutcome, contestWarning } from '../../docs/js/core/stage.js';
import { playingNow } from '../../docs/js/core/entries.js';

describe('scanKind', () => {
  it('follows the phone role for Booking-in and Stage phones', () => {
    for (const status of ['none', 'waiting', 'playing']) {
      assert.equal(scanKind('booking', status), 'booking');
      assert.equal(scanKind('stage', status), 'stage');
    }
  });

  it('lets the band decide on a Both phone (S4)', () => {
    assert.equal(scanKind('both', 'none'), 'booking');
    assert.equal(scanKind('both', 'waiting'), 'stage');
    assert.equal(scanKind('both', 'playing'), 'stage');
    assert.equal(scanKind('both', 'played'), 'stage');
  });
});

describe('stageOutcome', () => {
  it('starts a waiting band', () => {
    assert.deepEqual(stageOutcome('waiting'), { kind: 'start' });
  });

  it('asks before starting a band not seen booked in (S7, D19)', () => {
    assert.equal(stageOutcome('none').kind, 'confirm');
  });

  it('changes nothing for a band playing, played or withdrawn (S7)', () => {
    for (const status of ['playing', 'played', 'withdrawn']) {
      const o = stageOutcome(status);
      assert.equal(o.kind, 'info');
      assert.match(o.message, /Nothing has changed/);
    }
  });
});

describe('contestWarning', () => {
  it('lets scans through while the contest is open', () => {
    assert.equal(contestWarning('booking', 'open'), null);
    assert.equal(contestWarning('stage', 'open'), null);
  });

  it('lets bands already booked in play after booking-in closes', () => {
    assert.equal(contestWarning('stage', 'closed'), null);
    assert.match(contestWarning('booking', 'closed'), /closed/);
  });

  it('asks before any scan once the contest has finished or before it opens', () => {
    assert.match(contestWarning('stage', 'ended'), /finished/);
    assert.match(contestWarning('booking', 'ended'), /finished/);
    assert.match(contestWarning('booking', 'not open'), /not been opened/);
    assert.match(contestWarning('stage', 'not open'), /not been opened/);
  });
});

describe('playingNow', () => {
  it('lists bands started but not finished', () => {
    const t = new Date();
    assert.deepEqual(playingNow({
      a: { startedDeviceAt: t, playedDeviceAt: t },
      b: { startedDeviceAt: t },
      c: { checkedInDeviceAt: t },
    }), ['b']);
  });
});
