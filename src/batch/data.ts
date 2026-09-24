type Field = { id: string; label: string; value: string };
export type Variant = { name: string; values: Record<string, string> };
export const MAX_VARIANTS = 50;
export const validVariantName = (name: string) =>
  !!name.trim() &&
  name.length <= 80 &&
  ![...name].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);

// CSV/TSV, including quoted delimiters, escaped quotes and multiline cells.
export function importVariants(source: string, fields: Field[]): Variant[] {
  if (source.length > 1_000_000) throw Error('Import limited to 1 MB.');
  const text = source.replace(/^\uFEFF/, '');
  let quoted = false;
  const counts = new Map([
    [',', 0],
    ['\t', 0],
    [';', 0],
  ]);
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') i++;
      else quoted = !quoted;
    } else if (!quoted) {
      if (c === '\r' || c === '\n') break;
      if (counts.has(c)) counts.set(c, counts.get(c)! + 1);
    }
  }
  const delimiter = [...counts].sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [],
    cell = '',
    closed = false;
  quoted = false;
  function finishCell() {
    if (cell.length > 5000) throw Error('Each field is limited to 5,000 characters.');
    row.push(cell);
    cell = '';
    closed = false;
  }
  function finishRow() {
    finishCell();
    if (row.some((value) => value.trim())) rows.push(row);
    row = [];
    if (rows.length > MAX_VARIANTS + 1) throw Error('Import up to 50 variants at a time.');
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (c === delimiter) finishCell();
    else if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      finishRow();
    } else if (c === '"' && !cell && !closed) quoted = true;
    else {
      if (closed || c === '"') throw Error('Invalid CSV quoting.');
      cell += c;
    }
  }
  if (quoted) throw Error('An imported cell has an unclosed quote.');
  finishRow();
  const headers = rows.shift();
  if (!headers || !rows.length) throw Error('Include a header row and at least one variant.');
  const columns = headers.map((header) => {
    const key = header.trim().toLowerCase();
    if (key === '_filename') return null;
    const exact = fields.find((field) => field.id.toLowerCase() === key);
    const matches = exact ? [exact] : fields.filter((field) => field.label.toLowerCase() === key);
    if (matches.length !== 1) throw Error('Unknown or ambiguous column: ' + header);
    return matches[0].id;
  });
  if (new Set(columns).size !== columns.length) throw Error('Duplicate columns are not allowed.');
  return rows.map((cells, index) => {
    if (cells.length !== columns.length)
      throw Error('Column count differs on variant ' + (index + 1) + '.');
    const values = Object.fromEntries(fields.map((field) => [field.id, field.value]));
    let name = 'Variant ' + String(index + 1).padStart(2, '0');
    columns.forEach((id, column) => {
      if (id === null) name = cells[column].trim();
      else values[id] = cells[column];
    });
    if (!validVariantName(name))
      throw Error('Variant names must contain 1–80 printable characters.');
    return { name, values };
  });
}
