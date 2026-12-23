import writeXlsxFile from 'write-excel-file/node';
import { bold, head, type ExportLocale } from './enrollment-export';
import type { ResultCounts, ResultStatistics } from './statistics.service';

type Labels = {
  byLevel: string;
  byClass: string;
  level: string;
  noLevel: string;
  classCount: string;
  class: string;
  total: string;
  students: string;
  graded: string;
  passed: string;
  failed: string;
  average: string;
  passRate: string;
};

const LABELS: Record<ExportLocale, Labels> = {
  fr: {
    byLevel: 'Par niveau',
    byClass: 'Par classe',
    level: 'Niveau',
    noLevel: 'Sans niveau',
    classCount: 'Classes',
    class: 'Classe',
    total: 'Total',
    students: 'Inscrits',
    graded: 'Avec résultat',
    passed: 'Réussis',
    failed: 'Échecs',
    average: 'Moyenne',
    passRate: 'Taux de réussite (%)',
  },
  en: {
    byLevel: 'By level',
    byClass: 'By class',
    level: 'Level',
    noLevel: 'No level',
    classCount: 'Classes',
    class: 'Class',
    total: 'Total',
    students: 'Enrolled',
    graded: 'With a result',
    passed: 'Passed',
    failed: 'Failed',
    average: 'Average',
    passRate: 'Success rate (%)',
  },
  ru: {
    byLevel: 'По уровням',
    byClass: 'По классам',
    level: 'Уровень',
    noLevel: 'Без уровня',
    classCount: 'Классы',
    class: 'Класс',
    total: 'Всего',
    students: 'Зачислено',
    graded: 'С результатом',
    passed: 'Сдали',
    failed: 'Не сдали',
    average: 'Средний результат',
    passRate: 'Доля успешных (%)',
  },
  ln: {
    byLevel: 'Na etape',
    byClass: 'Na kalasi',
    level: 'Etape',
    noLevel: 'Etape ezali te',
    classCount: 'Bakalasi',
    class: 'Kalasi',
    total: 'Nyonso',
    students: 'Bakomisami',
    graded: 'Na mbuma',
    passed: 'Balekaki',
    failed: 'Balekaki te',
    average: 'Moyenne',
    passRate: 'Motango ya bolekisi (%)',
  },
};

/**
 * The results as a workbook of two sheets, by level and by class, each closed by a total row. The
 * average is in the unit the school reads results in, and said so in its heading.
 */
export async function resultsWorkbook(
  stats: ResultStatistics,
  locale: ExportLocale,
): Promise<Buffer> {
  const t = LABELS[locale];
  const outOf20 = stats.scale.display === 'out_of_20';
  const unit = outOf20 ? '/20' : '%';
  // Empty, not zero, when nobody is graded.
  const number = (value: number | null) => (value === null ? '' : { value, format: '0.0' });
  const averageOf = (percent: number | null) =>
    number(percent === null ? null : outOf20 ? Math.round((percent / 5) * 100) / 100 : percent);
  const counts = (c: ResultCounts) => [
    c.students,
    c.graded,
    c.passed,
    c.failed,
    averageOf(c.averagePercent),
    number(c.passRate),
  ];
  const heads = [
    t.students,
    t.graded,
    t.passed,
    t.failed,
    `${t.average} (${unit})`,
    t.passRate,
  ].map(head);

  const byLevel = [
    [head(t.level), head(t.classCount), ...heads],
    ...stats.byLevel.map((row) => [row.gradeLevel ?? t.noLevel, row.classes, ...counts(row)]),
    [
      bold(t.total),
      bold(stats.byLevel.reduce((sum, row) => sum + row.classes, 0)),
      ...counts(stats.totals),
    ],
  ];
  const byClass = [
    [head(t.class), ...heads],
    ...stats.byClass.map((row) => [row.name, ...counts(row)]),
    [bold(t.total), ...counts(stats.totals)],
  ];

  const widths = (first: number, more: number) => [
    { width: first },
    ...Array.from({ length: more }, () => ({ width: 16 })),
  ];
  return writeXlsxFile([
    { sheet: t.byLevel, data: byLevel, columns: widths(24, 7) },
    { sheet: t.byClass, data: byClass, columns: widths(26, 6) },
  ]).toBuffer();
}
