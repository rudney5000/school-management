import { createHash } from 'crypto';

/** What the administration reads from a filled sheet: one line per student, in the sheet's order. */
export type SheetEntry = {
  studentId: string;
  number: number;
  name: string;
  /** `score` has a figure, `absent` was marked absent, `blank` was left empty. */
  status: 'score' | 'absent' | 'blank';
  score: number | null;
};

export type SheetError = { line: number; message: string };

export type SheetStudent = { id: string; number: number; name: string };

const ABSENT = new Set(['abs', 'a', 'ab', 'absent', 'absente']);
const BLANK = new Set(['', '-', '—', '–', '?']);

/** The code printed on a sheet: it changes when the class list does, and so does the numbering. */
export function sheetCode(examId: string, studentIds: string[]): string {
  const hex = createHash('sha256')
    .update(`${examId}|${studentIds.join(',')}`)
    .digest('hex')
    .slice(0, 8)
    .toUpperCase();
  return `${hex.slice(0, 4)}-${hex.slice(4)}`;
}

/** The code as typed (any case, spaces or dashes) reduced to what was printed. */
export const normalizeSheetCode = (input: string): string =>
  input.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** A grade as the teacher wrote it: `12`, `12,5`, `abs`, or nothing. */
function readToken(
  raw: string,
  max: number,
): { status: SheetEntry['status']; score: number | null } | string {
  const token = raw.trim().toLowerCase();
  if (ABSENT.has(token)) return { status: 'absent', score: null };
  if (BLANK.has(token)) return { status: 'blank', score: null };
  if (!/^\d+([.,]\d{1,2})?$/.test(token)) return `« ${raw.trim()} » n'est pas une note`;
  const score = Number(token.replace(',', '.'));
  if (score > max) return `${score} dépasse le maximum (${max})`;
  return { status: 'score', score };
}

/**
 * Reads the grades the administration typed from a filled sheet. Two forms, never
 * mixed: one grade per line, in the sheet's order; or `number; grade` per line.
 * Nothing is guessed: a line that is not clear is an error, and the whole list is
 * refused until none is left, so a grade never lands on the wrong student.
 */
export function readSheet(
  text: string,
  students: SheetStudent[],
  max: number,
): { entries: SheetEntry[]; errors: SheetError[] } {
  const lines = text
    .split(/\r?\n/)
    .map((line, index) => ({ line: index + 1, text: line.trim() }))
    .filter((line) => line.text !== '');

  const numbered = lines.length > 0 && lines.every((l) => /^\d+\s*[;:\t]/.test(l.text));
  const errors: SheetError[] = [];
  const found = new Map<number, ReturnType<typeof readToken> & object>();

  if (numbered) {
    for (const { line, text: value } of lines) {
      const [, digits, rest] = /^(\d+)\s*[;:\t]\s*(.*)$/.exec(value)!;
      const number = Number(digits);
      if (number < 1 || number > students.length) {
        errors.push({ line, message: `Le numéro ${number} n'est pas sur la feuille` });
        continue;
      }
      if (found.has(number)) {
        errors.push({ line, message: `Le numéro ${number} est donné deux fois` });
        continue;
      }
      const read = readToken(rest, max);
      if (typeof read === 'string') errors.push({ line, message: read });
      else found.set(number, read);
    }
  } else {
    if (lines.length !== students.length) {
      errors.push({
        line: 0,
        message: `${lines.length} lignes pour ${students.length} élèves : une note par élève, dans l'ordre de la feuille`,
      });
    } else {
      lines.forEach(({ line, text: value }, index) => {
        const read = readToken(value, max);
        if (typeof read === 'string') errors.push({ line, message: read });
        else found.set(index + 1, read);
      });
    }
  }

  const entries: SheetEntry[] = students.map((student) => {
    const read = found.get(student.number);
    return {
      studentId: student.id,
      number: student.number,
      name: student.name,
      status: read?.status ?? 'blank',
      score: read?.score ?? null,
    };
  });
  return { entries, errors };
}
