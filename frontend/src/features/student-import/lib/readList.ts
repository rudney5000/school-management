import type { ImportSource } from '@entities/student';

/** Why a file could not be read, as a code the screen writes in the person's language. */
export type ReadError = 'unsupported' | 'oldExcel' | 'tooBig' | 'unreadable' | 'empty';

export class ReadListError extends Error {
  constructor(readonly code: ReadError) {
    super(code);
  }
}

const MAX_BYTES = 5 * 1024 * 1024;

/** A cell as text; a date is written `YYYY-MM-DD`, from its UTC day, as the file holds it. */
function cellText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'boolean') return null;
  const text = String(value).trim();
  return text === '' ? null : text;
}

/**
 * Text of a CSV file. A file saved by a spreadsheet on Windows is often not UTF-8: it is read as
 * Windows-1252 when UTF-8 cannot make sense of it, so that the accents stay accents.
 */
async function csvText(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/**
 * Reads a school's list from a file chosen on the screen: the first sheet of an Excel file, or a CSV
 * file. Nothing is understood here, the server finds the columns and reads the cells.
 */
export async function readList(file: File): Promise<ImportSource> {
  if (file.size > MAX_BYTES) throw new ReadListError('tooBig');
  const name = file.name.toLowerCase();

  if (name.endsWith('.csv') || name.endsWith('.txt')) {
    return { csv: await csvText(file) };
  }
  if (name.endsWith('.xls')) throw new ReadListError('oldExcel');
  if (!name.endsWith('.xlsx')) throw new ReadListError('unsupported');

  try {
    // Loaded on demand: most visits never import anything.
    const { readSheet } = await import('read-excel-file/universal-single-thread');
    const sheet = await readSheet(file);
    const lines = sheet
      .map((row) => row.map(cellText))
      .filter((row) => row.some((cell) => cell !== null));
    const [headers, ...rows] = lines;
    if (!headers) throw new ReadListError('empty');
    return {
      table: {
        headers: headers.map((header) => header ?? ''),
        rows,
      },
    };
  } catch (error) {
    if (error instanceof ReadListError) throw error;
    throw new ReadListError('unreadable');
  }
}
