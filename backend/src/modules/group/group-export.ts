import writeXlsxFile from 'write-excel-file/node';
import { bold, head, type ExportLocale } from '@/modules/statistics/enrollment-export';
import type { GroupOverview } from './group.service';

type Labels = {
  campuses: string;
  fees: string;
  campus: string;
  code: string;
  students: string;
  classes: string;
  teachers: string;
  presence: string;
  results: string;
  passRate: string;
  currency: string;
  due: string;
  collected: string;
  balance: string;
  rate: string;
  group: string;
};

const LABELS: Record<ExportLocale, Labels> = {
  fr: {
    campuses: 'Campus',
    fees: 'Frais',
    campus: 'Campus',
    code: 'Code',
    students: 'Élèves',
    classes: 'Classes',
    teachers: 'Enseignants',
    presence: 'Présence (%)',
    results: 'Résultat moyen (%)',
    passRate: 'Réussite (%)',
    currency: 'Monnaie',
    due: 'Dû',
    collected: 'Encaissé',
    balance: 'Reste',
    rate: "Taux d'encaissement (%)",
    group: 'Groupe',
  },
  en: {
    campuses: 'Campuses',
    fees: 'Fees',
    campus: 'Campus',
    code: 'Code',
    students: 'Students',
    classes: 'Classes',
    teachers: 'Teachers',
    presence: 'Attendance (%)',
    results: 'Average result (%)',
    passRate: 'Pass rate (%)',
    currency: 'Currency',
    due: 'Due',
    collected: 'Collected',
    balance: 'Balance',
    rate: 'Collection rate (%)',
    group: 'Group',
  },
  ru: {
    campuses: 'Кампусы',
    fees: 'Оплата',
    campus: 'Кампус',
    code: 'Код',
    students: 'Ученики',
    classes: 'Классы',
    teachers: 'Учителя',
    presence: 'Посещаемость (%)',
    results: 'Средний результат (%)',
    passRate: 'Успеваемость (%)',
    currency: 'Валюта',
    due: 'К оплате',
    collected: 'Получено',
    balance: 'Остаток',
    rate: 'Доля собранного (%)',
    group: 'Группа',
  },
  ln: {
    campuses: 'Ba campus',
    fees: 'Frais',
    campus: 'Campus',
    code: 'Code',
    students: 'Bana',
    classes: 'Bakalasi',
    teachers: 'Bateyi',
    presence: 'Kozala (%)',
    results: 'Motango ya katikati (%)',
    passRate: 'Bakomi (%)',
    currency: 'Mbongo',
    due: 'Esengeli kozwama',
    collected: 'Ezwami',
    balance: 'Etikali',
    rate: 'Motango ya kozwama (%)',
    group: 'Lisanga',
  },
};

const MONEY = '#,##0.00';
const PERCENT = '0.0';

/** Empty, not zero, when there is nothing to measure. */
const percent = (value: number | null) => (value === null ? '' : { value, format: PERCENT });
const money = (value: number) => ({ value, format: MONEY });

/**
 * The group as a workbook of two sheets: one row a campus with what it holds and how it fares,
 * and the fees one row a campus and a currency, closed by a total for each currency. Money of two
 * currencies is never added up.
 */
export async function groupWorkbook(
  overview: GroupOverview,
  locale: ExportLocale,
): Promise<Buffer> {
  const t = LABELS[locale];
  const { totals } = overview;

  const campuses = [
    [
      head(t.campus),
      head(t.code),
      head(t.students),
      head(t.classes),
      head(t.teachers),
      head(t.presence),
      head(t.results),
      head(t.passRate),
    ],
    ...overview.campuses.map((campus) => [
      campus.name,
      campus.code,
      campus.students,
      campus.classes,
      campus.teachers,
      percent(campus.presenceRate),
      percent(campus.averagePercent),
      percent(campus.passRate),
    ]),
    [
      bold(t.group),
      '',
      bold(totals.students),
      bold(totals.classes),
      bold(totals.teachers),
      percent(totals.presenceRate),
      percent(totals.averagePercent),
      percent(totals.passRate),
    ],
  ];

  const line = (
    name: string,
    fees: {
      currency: string;
      due: number;
      received: number;
      balance: number;
      collectionRate: number | null;
    },
  ) => [
    name,
    fees.currency,
    money(fees.due),
    money(fees.received),
    money(fees.balance),
    percent(fees.collectionRate),
  ];
  const fees = [
    [
      head(t.campus),
      head(t.currency),
      head(t.due),
      head(t.collected),
      head(t.balance),
      head(t.rate),
    ],
    // A campus with nothing billed in a currency has no row for it.
    ...overview.campuses.flatMap((campus) =>
      [campus.fees, ...campus.otherFees]
        .filter((entry) => entry.due > 0 || entry.received > 0)
        .map((entry) => line(campus.name, entry)),
    ),
    ...totals.fees.map((entry) =>
      line(`${t.group}`, entry).map((cell, i) => (i === 0 ? bold(String(cell)) : cell)),
    ),
  ];

  return writeXlsxFile([
    {
      sheet: t.campuses,
      data: campuses,
      columns: [
        { width: 28 },
        { width: 12 },
        { width: 10 },
        { width: 10 },
        { width: 12 },
        { width: 14 },
        { width: 18 },
        { width: 14 },
      ],
    },
    {
      sheet: t.fees,
      data: fees,
      columns: [
        { width: 28 },
        { width: 10 },
        { width: 16 },
        { width: 16 },
        { width: 16 },
        { width: 22 },
      ],
    },
  ]).toBuffer();
}
