/**
 * A table as a CSV file, written so that a spreadsheet opens it as it is meant:
 * a byte order mark for the accents, the separator the language expects (a
 * comma in English, a semicolon where the comma is the decimal mark), quotes
 * around what needs them, and no cell a spreadsheet would run as a formula.
 */

const FORMULA_START = /^[=+\-@\t\r]/;

const cell = (value: string | number, separator: string): string => {
  let text = String(value);
  // A text starting with = + - or @ is read as a formula: make it plain text.
  if (typeof value === 'string' && FORMULA_START.test(text)) text = `'${text}`;
  return /["\n\r]/.test(text) || text.includes(separator) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const csvSeparator = (locale: string): string => (locale === 'en' ? ',' : ';');

export const toCsv = (rows: (string | number)[][], separator: string): string =>
  rows.map((row) => row.map((value) => cell(value, separator)).join(separator)).join('\r\n');

/** Offers the rows to the user as a file to save. */
export const downloadCsv = (filename: string, rows: (string | number)[][], locale: string) => {
  const blob = new Blob(['\ufeff', toCsv(rows, csvSeparator(locale))], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

/** A name fit for a file: no accents, no spaces, no characters a system refuses. */
export const fileSlug = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
