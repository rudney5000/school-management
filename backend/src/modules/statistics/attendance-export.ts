import writeXlsxFile from 'write-excel-file/node';
import { bold, head, type ExportLocale } from './enrollment-export';
import type { AttendanceCounts, AttendanceStatistics } from './statistics.service';

type Labels = {
  byClass: string;
  byMonth: string;
  class: string;
  month: string;
  present: string;
  absent: string;
  late: string;
  excused: string;
  total: string;
  rate: string;
};

const LABELS: Record<ExportLocale, Labels> = {
  fr: {
    byClass: 'Par classe',
    byMonth: 'Par mois',
    class: 'Classe',
    month: 'Mois',
    present: 'Présents',
    absent: 'Absents',
    late: 'Retards',
    excused: 'Justifiés',
    total: 'Total',
    rate: 'Taux de présence (%)',
  },
  en: {
    byClass: 'By class',
    byMonth: 'By month',
    class: 'Class',
    month: 'Month',
    present: 'Present',
    absent: 'Absent',
    late: 'Late',
    excused: 'Excused',
    total: 'Total',
    rate: 'Attendance rate (%)',
  },
  ru: {
    byClass: 'По классам',
    byMonth: 'По месяцам',
    class: 'Класс',
    month: 'Месяц',
    present: 'Присутствовали',
    absent: 'Отсутствовали',
    late: 'Опоздания',
    excused: 'По уважительной причине',
    total: 'Всего',
    rate: 'Посещаемость (%)',
  },
  ln: {
    byClass: 'Na kalasi',
    byMonth: 'Na sanza',
    class: 'Kalasi',
    month: 'Sanza',
    present: 'Bazalaki',
    absent: 'Bazalaki te',
    late: 'Balendaki',
    excused: 'Bazwi nzela',
    total: 'Nyonso',
    rate: 'Motango ya bozali (%)',
  },
};

/** `2025-09` as the month is written in the language of the sheet. */
const monthName = (key: string, locale: ExportLocale): string => {
  const [year, month] = key.split('-').map(Number) as [number, number];
  try {
    return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(locale, {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
  } catch {
    return key;
  }
};

const counts = (c: AttendanceCounts) => [
  c.present,
  c.absent,
  c.late,
  c.excused,
  c.total,
  // Empty, not zero, when nothing was recorded.
  c.presenceRate === null ? '' : { value: c.presenceRate, format: '0.0' },
];

/** The attendance as a workbook of two sheets, by class and by month, each closed by a total row. */
export async function attendanceWorkbook(
  stats: AttendanceStatistics,
  locale: ExportLocale,
): Promise<Buffer> {
  const t = LABELS[locale];
  const heads = [t.present, t.absent, t.late, t.excused, t.total, t.rate].map(head);
  const total = (c: AttendanceCounts) => [bold(t.total), ...counts(c)];

  const byClass = [
    [head(t.class), ...heads],
    ...stats.byClass.map((row) => [row.name, ...counts(row)]),
    total(stats.totals),
  ];
  const byMonth = [
    [head(t.month), ...heads],
    ...stats.byMonth.map((row) => [monthName(row.month, locale), ...counts(row)]),
    total(stats.totals),
  ];

  const widths = [{ width: 26 }, ...Array.from({ length: 6 }, () => ({ width: 14 }))];
  return writeXlsxFile([
    { sheet: t.byClass, data: byClass, columns: widths },
    { sheet: t.byMonth, data: byMonth, columns: widths },
  ]).toBuffer();
}
