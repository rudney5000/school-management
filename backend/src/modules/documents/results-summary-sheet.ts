import type { ResultsSummaryPayload } from '@school-hub/documents';

type Row = ResultsSummaryPayload['rows'][number];
type RetakeRow = ResultsSummaryPayload['retake']['rows'][number];

const ADMITTED = [18, 17, 16, 15, 14, 13, 12, 11, 10] as const;
const FAILED = [9, 8, 7, 6, 5, 4, 3, 2, 1, 0] as const;
const RETAKE = [
  ['b980', '9,80'],
  ['b960', '9,60'],
  ['b940', '9,40'],
  ['b920', '9,20'],
  ['b900', '9,00'],
] as const;

/** A cell: text is quoted when it needs to be, a number is written with a decimal comma. */
function cell(value: string | number): string {
  if (typeof value === 'number') return String(value).replace('.', ',');
  // A cell that starts like a formula would be run by the spreadsheet: it is kept as text.
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[;"\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const line = (cells: Array<string | number>) => cells.map(cell).join(';');

/**
 * The statement of the results of a term as a spreadsheet: the table of the classes, then the table
 * of those who failed by a hair. Semicolons and decimal commas, with a byte order mark, so that
 * Excel in French opens it in columns without asking; LibreOffice reads it the same way.
 */
export function resultsSummarySheet(payload: ResultsSummaryPayload): string {
  const main = (row: Row): Array<string | number> => [
    row.class,
    row.enrolled.total,
    row.enrolled.girls,
    row.present.total,
    row.present.girls,
    row.absent.total,
    row.absent.girls,
    ...ADMITTED.map((band) => row.admitted[`b${band}`]),
    row.admitted.total,
    row.admitted.girls,
    row.admitted.percent,
    ...FAILED.map((band) => row.failed[`b${band}`]),
    row.failed.total,
    row.failed.girls,
    row.failed.percent,
  ];
  const retake = (row: RetakeRow): Array<string | number> => [
    row.class,
    ...RETAKE.map(([key]) => row[key]),
    row.total,
    row.girls,
    row.percent,
  ];

  const lines = [
    line([payload.school.name]),
    line([`Relevé des résultats : ${payload.period.name}`, payload.period.schoolYear]),
    '',
    line([
      'Classe',
      'Inscrits',
      'dont filles',
      'Présents',
      'dont filles',
      'Absents',
      'dont filles',
      ...ADMITTED.map((band) => (band === 18 ? '18 et +' : String(band))),
      'Admis',
      'dont filles',
      '% admis',
      ...FAILED.map((band) => String(band)),
      'Échoués',
      'dont filles',
      '% échoués',
    ]),
    ...payload.rows.map((row) => line(main(row))),
    line(main(payload.totals)),
    '',
    line(['Échoués de justesse, de 9,80 à 9,00 (cumulés)']),
    line(['Classe', ...RETAKE.map(([, label]) => `dès ${label}`), 'Total', 'dont filles', '%']),
    ...payload.retake.rows.map((row) => line(retake(row))),
    line(retake(payload.retake.totals)),
  ];
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
