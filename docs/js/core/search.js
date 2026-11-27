// Manual search for a band by name or ID (S8), for a phone with a flat
// battery or a code that will not scan. Pure, so it is unit tested.

import { normaliseBandId } from './band-id.js';

/** Lower case, accents and punctuation removed: "Brüggen Boys' Band" matches "bruggen boys". */
export function foldName(text) {
  return String(text)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Bands matching what was typed, best first: an exact band ID, then names
 * starting with the words typed, then names containing them.
 *
 * @param {{id: string, name: string}[]} bands
 * @param {string} query
 * @param {number} [limit]
 */
export function searchBands(bands, query, limit = 8) {
  const q = foldName(query);
  if (!q) return [];

  const id = normaliseBandId(query);
  if (id) {
    const exact = bands.find((b) => b.id === id);
    if (exact) return [exact];
  }

  // A partial ID, such as "042" or "wf27-04".
  const compact = query.toUpperCase().replace(/[\s-]/g, '');
  const words = q.split(' ');
  const scored = [];
  for (const band of bands) {
    const name = foldName(band.name);
    let score = 0;
    if (name.startsWith(q)) score = 3;
    else if (words.every((w) => name.split(' ').some((n) => n.startsWith(w)))) score = 2;
    else if (name.includes(q)) score = 1;
    else if (compact.length >= 3 && band.id.replace(/-/g, '').includes(compact)) score = 1;
    if (score) scored.push({ band, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.band.name.localeCompare(b.band.name))
    .slice(0, limit)
    .map((s) => s.band);
}
