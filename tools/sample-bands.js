// Reads the fictional sample bands and gives each its band ID, so the
// seed script and the sample QR code sheet always agree.

import { readFile } from 'node:fs/promises';
import { parseCsvWithHeaders } from '../docs/js/core/csv.js';
import { makeBandId } from '../docs/js/core/band-id.js';

export const YEAR = 2027;

export async function loadSampleBands() {
  const csv = await readFile(new URL('../data/sample/bands-google-sheet.csv', import.meta.url), 'utf8');
  const { records } = parseCsvWithHeaders(csv);

  // Only the four fields the app is allowed to hold are copied across;
  // contact details and BOPA figures in the sample file are left behind.
  return records.map((r, i) => ({
    id: makeBandId(YEAR, i + 1),
    name: r['Band name'],
    section: r['Section'],
    youth: r['Youth'].toLowerCase() === 'yes',
    sourceId: r['Ref'],
  }));
}
