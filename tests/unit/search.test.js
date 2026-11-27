import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { foldName, searchBands } from '../../docs/js/core/search.js';
import { makeBandId } from '../../docs/js/core/band-id.js';

const bands = [
  { id: makeBandId(2027, 1), name: 'Brindlecombe Brass' },
  { id: makeBandId(2027, 2), name: 'Ashworth Moor Silver Band' },
  { id: makeBandId(2027, 3), name: "Brüggen Boys' Band" },
  { id: makeBandId(2027, 42), name: 'Moorside Youth Brass' },
];

describe('foldName', () => {
  it('ignores case, accents and apostrophes', () => {
    assert.equal(foldName("Brüggen Boys' Band"), 'bruggen boys band');
  });
});

describe('searchBands', () => {
  it('finds a band by the start of its name', () => {
    assert.deepEqual(searchBands(bands, 'brin').map((b) => b.name), ['Brindlecombe Brass']);
  });

  it('finds names with accents and apostrophes typed plainly', () => {
    assert.deepEqual(searchBands(bands, 'bruggen boys').map((b) => b.name), ["Brüggen Boys' Band"]);
  });

  it('matches the start of each word typed', () => {
    assert.deepEqual(searchBands(bands, 'ash silv').map((b) => b.name), ['Ashworth Moor Silver Band']);
  });

  it('puts names that start with the words above names that contain them', () => {
    assert.deepEqual(searchBands(bands, 'moor').map((b) => b.name), ['Moorside Youth Brass', 'Ashworth Moor Silver Band']);
  });

  it('finds a full band ID however it is typed', () => {
    const id = makeBandId(2027, 42);
    assert.deepEqual(searchBands(bands, id.toLowerCase().replace(/-/g, ' ')).map((b) => b.id), [id]);
  });

  it('finds a band by part of its ID', () => {
    assert.deepEqual(searchBands(bands, '042').map((b) => b.name), ['Moorside Youth Brass']);
  });

  it('returns nothing for an empty search', () => {
    assert.deepEqual(searchBands(bands, '  '), []);
  });
});
