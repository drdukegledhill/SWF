import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { bookingInOutcome } from '../../docs/js/core/booking.js';

const FRIEZLAND = ['3rd', '4th', 'Youth', 'University', 'Unregistered'];

describe('bookingInOutcome', () => {
  it('books in a band not yet seen here', () => {
    assert.deepEqual(bookingInOutcome('none', '1st', undefined), { kind: 'book' });
    assert.deepEqual(bookingInOutcome('none', '4th', FRIEZLAND), { kind: 'book' });
  });

  it('asks before booking in a band whose section is not eligible (D20)', () => {
    const outcome = bookingInOutcome('none', 'Championship', FRIEZLAND);
    assert.equal(outcome.kind, 'confirm');
    assert.match(outcome.reason, /Championship/);
  });

  it('changes nothing for a band already waiting, playing, played or withdrawn (S7)', () => {
    for (const status of ['waiting', 'playing', 'played', 'withdrawn']) {
      const outcome = bookingInOutcome(status, '1st', undefined);
      assert.equal(outcome.kind, 'info', status);
      assert.match(outcome.message, /Nothing has changed/);
    }
  });

  it('does not warn about the section for a band already booked in', () => {
    assert.equal(bookingInOutcome('waiting', 'Championship', FRIEZLAND).kind, 'info');
  });
});
