import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkCharacter, makeBandId, normaliseBandId } from '../../docs/js/core/band-id.js';

const ALPHABET = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';

test('builds IDs in the WF27-042-K shape', () => {
  assert.match(makeBandId(2027, 42), /^WF27-042-[0-9A-HJ-NP-Z]$/);
  assert.match(makeBandId(2027, 1), /^WF27-001-/);
  assert.match(makeBandId(2027, 999), /^WF27-999-/);
});

test('refuses numbers outside 1 to 999', () => {
  assert.throws(() => makeBandId(2027, 0));
  assert.throws(() => makeBandId(2027, 1000));
  assert.throws(() => makeBandId(2027, 1.5));
});

test('every generated ID validates', () => {
  for (let n = 1; n <= 999; n++) {
    const id = makeBandId(2027, n);
    assert.equal(normaliseBandId(id), id);
  }
});

test('normalises typed variations of a valid ID', () => {
  const id = makeBandId(2027, 42);
  const compact = id.replace(/-/g, '');
  assert.equal(normaliseBandId(compact.toLowerCase()), id);
  assert.equal(normaliseBandId(` ${id.slice(0, 4)} ${id.slice(5, 8)} ${id.slice(9)} `), id);
});

test('catches every single-character mistake in the number or check character', () => {
  for (let n = 1; n <= 999; n += 7) {
    const id = makeBandId(2027, n);
    const compact = id.replace(/-/g, '');
    for (let pos = 4; pos < compact.length; pos++) {
      for (const ch of ALPHABET) {
        if (ch === compact[pos]) continue;
        const wrong = compact.slice(0, pos) + ch + compact.slice(pos + 1);
        assert.equal(normaliseBandId(wrong), null, `${wrong} should be rejected`);
      }
    }
  }
});

test('rejects things that are not band IDs', () => {
  for (const bad of ['', 'WF27-042', 'Brindlecombe Brass', 'WF27-0421-K', 'XX27-042-K', null, 42]) {
    assert.equal(normaliseBandId(bad), null);
  }
});

test('check character is stable', () => {
  // Pinned so a change to the algorithm, which would invalidate printed
  // QR codes, fails loudly.
  assert.equal(makeBandId(2027, 1), 'WF27-001-D');
  assert.equal(makeBandId(2027, 42), 'WF27-042-7');
  assert.equal(makeBandId(2027, 999), 'WF27-999-4');
  assert.equal(checkCharacter('WF27042'), '7');
});
