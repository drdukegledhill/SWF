// CSV parsing for registration exports (requirement A1).
//
// Follows RFC 4180: fields may be quoted, quoted fields may contain commas,
// line breaks and doubled quotes, and lines may end in CRLF or LF. A leading
// byte order mark, which Excel and Google Sheets sometimes add, is ignored.
// Runs unchanged in the browser and in Node.

/**
 * Parses CSV text into an array of rows, each an array of strings.
 * Blank lines are skipped.
 * @param {string} text
 * @returns {string[][]}
 */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;

  const endField = () => {
    row.push(field);
    field = '';
  };
  const endRow = () => {
    endField();
    if (!(row.length === 1 && row[0] === '')) rows.push(row);
    row = [];
  };

  for (; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      endField();
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else {
      field += c;
    }
  }
  if (inQuotes) throw new Error('CSV ends inside a quoted field');
  if (field !== '' || row.length > 0) endRow();
  return rows;
}

/**
 * Parses CSV text whose first row is a header row.
 * @param {string} text
 * @returns {{ headers: string[], records: Record<string, string>[] }}
 */
export function parseCsvWithHeaders(text) {
  const [headerRow = [], ...dataRows] = parseCsv(text);
  const headers = headerRow.map((h) => h.trim());
  const records = dataRows.map((cells) => {
    const record = {};
    headers.forEach((h, idx) => {
      record[h] = (cells[idx] ?? '').trim();
    });
    return record;
  });
  return { headers, records };
}
