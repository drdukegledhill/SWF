import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseCsv, parseCsvWithHeaders } from '../../docs/js/core/csv.js';

test('parses plain rows with LF and CRLF line endings', () => {
  assert.deepEqual(parseCsv('a,b\n1,2\r\n3,4'), [
    ['a', 'b'],
    ['1', '2'],
    ['3', '4'],
  ]);
});

test('handles quoted fields with commas, quotes and line breaks', () => {
  const text = 'name,note\n"Ridgeway, District","He said ""play""\nloudly"\n';
  assert.deepEqual(parseCsv(text), [
    ['name', 'note'],
    ['Ridgeway, District', 'He said "play"\nloudly'],
  ]);
});

test('ignores a byte order mark and blank lines', () => {
  assert.deepEqual(parseCsv('﻿a,b\n\n1,2\n'), [
    ['a', 'b'],
    ['1', '2'],
  ]);
});

test('keeps empty trailing fields', () => {
  assert.deepEqual(parseCsv('a,b,c\n1,,\n'), [
    ['a', 'b', 'c'],
    ['1', '', ''],
  ]);
});

test('rejects an unterminated quoted field', () => {
  assert.throws(() => parseCsv('a\n"unfinished'), /quoted field/);
});

for (const file of ['bands-google-sheet.csv', 'bands-civicrm.csv']) {
  test(`reads all 24 sample bands from ${file}, including awkward names`, async () => {
    const text = await readFile(new URL(`../../data/sample/${file}`, import.meta.url), 'utf8');
    const { headers, records } = parseCsvWithHeaders(text);
    assert.equal(records.length, 24);
    assert.ok(headers.length >= 4);
    const allText = JSON.stringify(records);
    for (const name of ["St Agnes' Boys' Band", 'Ridgeway & District Band', 'Musikverein Bärenwil', 'Ølstad Brass']) {
      assert.ok(allText.includes(name), `missing ${name}`);
    }
  });
}
