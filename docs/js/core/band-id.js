// Band IDs, as carried in each band's QR code (decisions D6 and D21).
//
// Format: WF<two-digit year>-<three-digit number>-<check character>,
// for example WF27-042-K. The check character uses the Luhn mod N
// algorithm over an alphabet without I and O, so a mistyped or misread
// character is caught when a steward types an ID by hand (S8). Runs
// unchanged in the browser and in Node.

const ALPHABET = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const N = ALPHABET.length;

function codePoint(ch) {
  const idx = ALPHABET.indexOf(ch);
  if (idx < 0) throw new Error(`Character not allowed in a band ID: ${ch}`);
  return idx;
}

function luhnSum(chars, startFactor) {
  let factor = startFactor;
  let sum = 0;
  for (let i = chars.length - 1; i >= 0; i--) {
    let addend = factor * codePoint(chars[i]);
    factor = factor === 2 ? 1 : 2;
    addend = Math.floor(addend / N) + (addend % N);
    sum += addend;
  }
  return sum;
}

/**
 * Returns the check character for a payload such as "WF27042".
 * @param {string} payload
 */
export function checkCharacter(payload) {
  const remainder = luhnSum(payload, 2) % N;
  return ALPHABET[(N - remainder) % N];
}

/**
 * Builds a band ID from a year and a sequence number.
 * @param {number} year Full year, such as 2027.
 * @param {number} number Sequence number from 1 to 999.
 */
export function makeBandId(year, number) {
  if (!Number.isInteger(number) || number < 1 || number > 999) {
    throw new Error(`Band number must be between 1 and 999, not ${number}`);
  }
  const yy = String(year % 100).padStart(2, '0');
  const nnn = String(number).padStart(3, '0');
  return `WF${yy}-${nnn}-${checkCharacter(`WF${yy}${nnn}`)}`;
}

/**
 * Turns whatever a scanner or a steward produced into the canonical form,
 * or returns null if it is not a valid band ID. Accepts lower case, spaces
 * and missing hyphens, so "wf27 042k" becomes "WF27-042-K".
 * @param {string} input
 * @returns {string | null}
 */
export function normaliseBandId(input) {
  if (typeof input !== 'string') return null;
  const compact = input.toUpperCase().replace(/[\s-]/g, '');
  const match = /^WF(\d{2})(\d{3})([0-9A-Z])$/.exec(compact);
  if (!match) return null;
  const [, yy, nnn, check] = match;
  if (!ALPHABET.includes(check)) return null;
  if (luhnSum(`WF${yy}${nnn}${check}`, 1) % N !== 0) return null;
  return `WF${yy}-${nnn}-${check}`;
}
