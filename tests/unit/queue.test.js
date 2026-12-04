process.env.TZ = 'Europe/London';

const { test } = await import('node:test');
const assert = (await import('node:assert/strict')).default;
const { queueActions, correctedTime, correctionMovesQueue, correctionWarning } = await import('../../docs/js/core/queue.js');

const at = (hhmm) => new Date(`2027-05-21T${hhmm}:00+01:00`).getTime();
const NOW = at('19:30');

test('a waiting band can be sent to the back, withdrawn or have its booking-in time corrected', () => {
  assert.deepEqual(queueActions({ checkedInDeviceAt: at('18:00') }), ['sendToBack', 'withdraw', 'correct:checkedIn']);
});

test('a playing or finished band can have its times corrected', () => {
  assert.deepEqual(queueActions({ checkedInDeviceAt: at('18:00'), startedDeviceAt: at('18:20') }), ['correct:checkedIn', 'correct:started']);
  assert.deepEqual(queueActions({ checkedInDeviceAt: at('18:00'), startedDeviceAt: at('18:20'), playedDeviceAt: at('18:30') }), ['correct:checkedIn', 'correct:started']);
});

test('a band started without a booking-in scan offers only its start time', () => {
  assert.deepEqual(queueActions({ startedDeviceAt: at('18:20') }), ['correct:started']);
});

test('a withdrawn band can only have the withdrawal undone; an unknown band has no actions', () => {
  assert.deepEqual(queueActions({ checkedInDeviceAt: at('18:00'), withdrawnDeviceAt: at('18:10') }), ['undoWithdraw']);
  assert.deepEqual(queueActions(undefined), []);
});

test('a corrected time keeps the date of the time it replaces', () => {
  assert.deepEqual(correctedTime('18:05', at('18:20'), NOW), { ms: at('18:05') });
  assert.deepEqual(correctedTime(' 7:05 ', at('18:20'), NOW), { ms: at('07:05') });
});

test('a corrected time must be a real time and not in the future', () => {
  assert.ok('error' in correctedTime('25:00', at('18:20'), NOW));
  assert.ok('error' in correctedTime('18.05', at('18:20'), NOW));
  assert.ok('error' in correctedTime('', at('18:20'), NOW));
  assert.match(correctedTime('19:45', at('18:20'), NOW).error, /later than now/);
  assert.deepEqual(correctedTime('19:31', at('18:20'), NOW), { ms: at('19:31') }, 'a minute of grace for a slow clock');
});

test('correcting the booking-in time moves the queue place unless the band was sent to the back', () => {
  assert.equal(correctionMovesQueue({ checkedInDeviceAt: at('18:00'), queueKey: at('18:00') }, 'checkedIn'), true);
  assert.equal(correctionMovesQueue({ checkedInDeviceAt: at('18:00') }, 'checkedIn'), true);
  assert.equal(correctionMovesQueue({ checkedInDeviceAt: at('18:00'), queueKey: at('18:25') }, 'checkedIn'), false);
  assert.equal(correctionMovesQueue({ checkedInDeviceAt: at('18:00'), queueKey: at('18:00') }, 'started'), false);
});

test('a correction that puts the times out of order is warned about', () => {
  const entry = { checkedInDeviceAt: at('18:00'), startedDeviceAt: at('18:20') };
  assert.match(correctionWarning(entry, 'started', at('17:50')), /earlier than the band/);
  assert.match(correctionWarning(entry, 'checkedIn', at('18:30')), /later than the band/);
  assert.equal(correctionWarning(entry, 'started', at('18:25')), null);
  assert.equal(correctionWarning({ checkedInDeviceAt: at('18:00') }, 'checkedIn', at('18:30')), null);
});
