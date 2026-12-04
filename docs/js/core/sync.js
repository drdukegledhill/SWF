// The connection indicator on the steward page (S11). Pure, so every case
// is unit tested.
//
// "Changes" counts the bands (and the contest itself) whose latest changes
// this phone has saved but the server has not yet confirmed. Several scans
// of one band while offline count once, which is what matters to a
// steward: how many records are still only on this phone.

/**
 * @param {{ connected: boolean, pending: number }} s connected is false
 *   when the browser reports no network or Firestore is working from the
 *   phone's own copy.
 * @returns {{ kind: 'live' | 'sending' | 'offline' | 'offline-pending', text: string }}
 */
export function syncStatus({ connected, pending }) {
  const changes = pending === 1 ? '1 change' : `${pending} changes`;
  if (connected) {
    return pending > 0
      ? { kind: 'sending', text: `Sending ${changes}` }
      : { kind: 'live', text: 'Online: all sent' };
  }
  return pending > 0
    ? { kind: 'offline-pending', text: `No signal: ${changes} not sent yet` }
    : { kind: 'offline', text: 'No signal: nothing waiting to send' };
}

/** The warning shown before logging out with changes not yet sent. */
export function logOutWarning(pending) {
  if (pending === 0) return null;
  const changes = pending === 1 ? '1 change has' : `${pending} changes have`;
  return `${changes} not been sent to the server yet. Stay logged in until the indicator at the top says "all sent", or they may be lost.`;
}
