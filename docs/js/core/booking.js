// What a booking-in scan should do (S4, S7, decision D20). Pure, so every
// case is unit tested. The page acts on the answer.

/**
 * @param {'none' | 'waiting' | 'playing' | 'played' | 'withdrawn'} status
 *   The band's status at this contest, as this phone sees it.
 * @param {string} section The band's section.
 * @param {string[] | undefined} eligibleSections The contest's sections.
 * @returns {{ kind: 'book' } | { kind: 'confirm', reason: string } | { kind: 'info', message: string }}
 */
export function bookingInOutcome(status, section, eligibleSections) {
  switch (status) {
    case 'waiting':
      return { kind: 'info', message: 'Already booked in. Nothing has changed.' };
    case 'playing':
      return { kind: 'info', message: 'Playing now. Nothing has changed.' };
    case 'played':
      return { kind: 'info', message: 'Has already played here. Nothing has changed.' };
    case 'withdrawn':
      return { kind: 'info', message: 'Withdrawn from this contest. Nothing has changed.' };
    default:
      break;
  }
  if (Array.isArray(eligibleSections) && eligibleSections.length && !eligibleSections.includes(section)) {
    return { kind: 'confirm', reason: `${section} section bands are not normally eligible for this contest.` };
  }
  return { kind: 'book' };
}
