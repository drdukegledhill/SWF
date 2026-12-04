import { test } from 'node:test';
import assert from 'node:assert/strict';
import { syncStatus, logOutWarning } from '../../docs/js/core/sync.js';

test('online with nothing waiting says all sent', () => {
  assert.deepEqual(syncStatus({ connected: true, pending: 0 }), { kind: 'live', text: 'Online: all sent' });
});

test('online with changes waiting says they are being sent', () => {
  assert.deepEqual(syncStatus({ connected: true, pending: 1 }), { kind: 'sending', text: 'Sending 1 change' });
  assert.equal(syncStatus({ connected: true, pending: 3 }).text, 'Sending 3 changes');
});

test('no signal says how many changes are only on this phone', () => {
  assert.deepEqual(syncStatus({ connected: false, pending: 0 }), { kind: 'offline', text: 'No signal: nothing waiting to send' });
  assert.deepEqual(syncStatus({ connected: false, pending: 2 }), { kind: 'offline-pending', text: 'No signal: 2 changes not sent yet' });
});

test('logging out warns only when changes are waiting', () => {
  assert.equal(logOutWarning(0), null);
  assert.match(logOutWarning(1), /^1 change has not been sent/);
  assert.match(logOutWarning(4), /^4 changes have not been sent/);
});
