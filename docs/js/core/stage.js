// What a scan does on a Stage or Both phone (S2, S4, S6, S7, S10). Pure,
// so every case is unit tested. The page acts on the answer.

/**
 * Which scan a phone makes. A Both phone lets the band's state decide: a
 * band not yet seen here is booked in, anything else is a stage scan.
 * @param {'booking' | 'stage' | 'both'} role
 * @param {'none' | 'waiting' | 'playing' | 'played' | 'withdrawn'} status
 * @returns {'booking' | 'stage'}
 */
export function scanKind(role, status) {
  if (role === 'booking') return 'booking';
  if (role === 'stage') return 'stage';
  return status === 'none' ? 'booking' : 'stage';
}

/**
 * @param {'none' | 'waiting' | 'playing' | 'played' | 'withdrawn'} status
 * @returns {{ kind: 'start' } | { kind: 'confirm', reason: string } | { kind: 'info', message: string }}
 */
export function stageOutcome(status) {
  switch (status) {
    case 'waiting':
      return { kind: 'start' };
    case 'none':
      // The booking-in phone may simply not have synced yet (D19).
      return {
        kind: 'confirm',
        reason: 'This band has not been booked in here, as far as this phone knows. The booking-in phone may not have caught up yet.',
      };
    case 'playing':
      return { kind: 'info', message: 'Already playing. Nothing has changed.' };
    case 'played':
      return { kind: 'info', message: 'Has already played here. Nothing has changed.' };
    case 'withdrawn':
      return { kind: 'info', message: 'Withdrawn from this contest. Nothing has changed.' };
    default:
      return { kind: 'info', message: 'Nothing has changed.' };
  }
}

/**
 * A reason to check before a scan, given the contest's status (S10), or
 * null if the scan can go ahead.
 * @param {'booking' | 'stage'} kind
 * @param {string | undefined} contestStatus
 */
export function contestWarning(kind, contestStatus) {
  if (contestStatus === 'ended') return 'This contest has been marked as finished.';
  if (kind === 'booking') {
    if (contestStatus === 'not open') return 'Booking-in has not been opened yet.';
    if (contestStatus === 'closed') return 'Booking-in has been closed.';
  }
  if (kind === 'stage' && contestStatus === 'not open') return 'The contest has not been opened yet.';
  return null;
}
