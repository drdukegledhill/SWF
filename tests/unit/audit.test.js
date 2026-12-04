import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeChange, ukTime } from '../../docs/js/core/audit.js';

const at = (hhmm) => new Date(`2027-05-21T${hhmm}:00+01:00`).getTime();
const booked = { checkedInAt: at('18:00'), checkedInDeviceAt: at('18:00'), queueKey: at('18:00') };

test('times are shown in UK time', () => {
  assert.equal(ukTime(at('18:05')), '18:05');
});

test('each scan is described', () => {
  assert.deepEqual(describeChange(null, booked), ['Booked in at 18:00']);
  assert.deepEqual(describeChange(booked, { ...booked, startedDeviceAt: at('18:20') }), ['Started playing at 18:20']);
  assert.deepEqual(describeChange({ ...booked, startedDeviceAt: at('18:20') }, { ...booked, startedDeviceAt: at('18:20'), playedDeviceAt: at('18:28') }), ['Marked as finished at 18:28']);
});

test('undoing a scan is described', () => {
  assert.deepEqual(describeChange(booked, { checkedInAt: null, checkedInDeviceAt: null, queueKey: null }), ['Booking-in undone']);
  assert.deepEqual(describeChange({ ...booked, startedDeviceAt: at('18:20') }, { ...booked, startedDeviceAt: null }), ['Start undone']);
});

test('queue actions are described', () => {
  assert.deepEqual(describeChange(booked, { ...booked, queueKey: at('18:30') }), ['Sent to the back of the queue']);
  assert.deepEqual(describeChange(booked, { ...booked, withdrawnDeviceAt: at('18:40') }), ['Withdrawn at 18:40']);
  assert.deepEqual(describeChange({ ...booked, withdrawnDeviceAt: at('18:40') }, booked), ['Withdrawal undone']);
});

test('a corrected time shows the old and new times, and is not mistaken for a send to back', () => {
  assert.deepEqual(
    describeChange(booked, { ...booked, checkedInDeviceAt: at('17:55'), queueKey: at('17:55') }),
    ['Booking-in time corrected from 18:00 to 17:55'],
  );
  assert.deepEqual(
    describeChange({ ...booked, startedDeviceAt: at('18:20') }, { ...booked, startedDeviceAt: at('18:17') }),
    ['Start time corrected from 18:20 to 18:17'],
  );
});

test('a deletion, and a write that changed no event, are described', () => {
  assert.deepEqual(describeChange(booked, null), ['Entry deleted']);
  assert.deepEqual(describeChange(booked, { ...booked }), ['No change to the record']);
});
