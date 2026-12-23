import writeXlsxFile from 'write-excel-file/node';
import type { EnrollmentStatistics } from './statistics.service';

export const EXPORT_LOCALES = ['fr', 'en', 'ru', 'ln'] as const;
export type ExportLocale = (typeof EXPORT_LOCALES)[number];

export const exportLocaleOf = (value: unknown): ExportLocale =>
  EXPORT_LOCALES.find((locale) => locale === value) ?? 'fr';

type Labels = {
  levels: string;
  classes: string;
  level: string;
  classCount: string;
  class: string;
  boys: string;
  girls: string;
  total: string;
  noLevel: string;
};

const LABELS: Record<ExportLocale, Labels> = {
  fr: {
    levels: 'Par niveau',
    classes: 'Par classe',
    level: 'Niveau',
    classCount: 'Classes',
    class: 'Classe',
    boys: 'Garçons',
    girls: 'Filles',
    total: 'Total',
    noLevel: 'Sans niveau',
  },
  en: {
    levels: 'By level',
    classes: 'By class',
    level: 'Level',
    classCount: 'Classes',
    class: 'Class',
    boys: 'Boys',
    girls: 'Girls',
    total: 'Total',
    noLevel: 'No level',
  },
  ru: {
    levels: 'По уровням',
    classes: 'По классам',
    level: 'Уровень',
    classCount: 'Классы',
    class: 'Класс',
    boys: 'Мальчики',
    girls: 'Девочки',
    total: 'Всего',
    noLevel: 'Без уровня',
  },
  ln: {
    levels: 'Na etape',
    classes: 'Na kalasi',
    level: 'Etape',
    classCount: 'Bakalasi',
    class: 'Kalasi',
    boys: 'Mibali',
    girls: 'Basi',
    total: 'Nyonso',
    noLevel: 'Etape ezali te',
  },
};

const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const XLSX_MIME = MIME;

export const head = (value: string) => ({
  value,
  fontWeight: 'bold' as const,
  backgroundColor: '#E8EEF7',
});
export const bold = (value: string | number) => ({ value, fontWeight: 'bold' as const });

/** The headcount as a workbook of two sheets, by level and by class, each closed by a total row. */
export async function enrollmentWorkbook(
  stats: EnrollmentStatistics,
  locale: ExportLocale,
): Promise<Buffer> {
  const t = LABELS[locale];

  const byLevel = [
    [head(t.level), head(t.classCount), head(t.boys), head(t.girls), head(t.total)],
    ...stats.byLevel.map((row) => [
      row.gradeLevel ?? t.noLevel,
      row.classes,
      row.male,
      row.female,
      row.total,
    ]),
    [
      bold(t.total),
      bold(stats.byLevel.reduce((sum, row) => sum + row.classes, 0)),
      bold(stats.totals.male),
      bold(stats.totals.female),
      bold(stats.totals.total),
    ],
  ];

  const byClass = [
    [head(t.class), head(t.boys), head(t.girls), head(t.total)],
    ...stats.byClass.map((row) => [row.name, row.male, row.female, row.total]),
    [bold(t.total), bold(stats.totals.male), bold(stats.totals.female), bold(stats.totals.total)],
  ];

  return writeXlsxFile([
    {
      sheet: t.levels,
      data: byLevel,
      columns: [{ width: 24 }, { width: 10 }, { width: 10 }, { width: 10 }, { width: 10 }],
    },
    {
      sheet: t.classes,
      data: byClass,
      columns: [{ width: 24 }, { width: 10 }, { width: 10 }, { width: 10 }],
    },
  ]).toBuffer();
}
