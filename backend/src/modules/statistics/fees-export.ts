import writeXlsxFile from 'write-excel-file/node';
import { bold, head, type ExportLocale } from './enrollment-export';
import type { FeeCollection, FeeStatistics } from './statistics.service';

type Labels = {
  sheet: string;
  class: string;
  students: string;
  paid: string;
  partial: string;
  unpaid: string;
  collected: string;
  due: string;
  balance: string;
  rate: string;
  total: string;
};

const LABELS: Record<ExportLocale, Labels> = {
  fr: {
    sheet: 'Frais de scolarité',
    class: 'Classe',
    students: 'Élèves',
    paid: 'Soldés',
    partial: 'Partiels',
    unpaid: 'Impayés',
    collected: 'Encaissé',
    due: 'À encaisser',
    balance: 'Reste dû',
    rate: 'Taux de recouvrement (%)',
    total: 'Total',
  },
  en: {
    sheet: 'School fees',
    class: 'Class',
    students: 'Students',
    paid: 'Settled',
    partial: 'Partial',
    unpaid: 'Unpaid',
    collected: 'Collected',
    due: 'Due',
    balance: 'Balance',
    rate: 'Collection rate (%)',
    total: 'Total',
  },
  ru: {
    sheet: 'Оплата обучения',
    class: 'Класс',
    students: 'Ученики',
    paid: 'Оплатили',
    partial: 'Частично',
    unpaid: 'Не оплатили',
    collected: 'Собрано',
    due: 'К оплате',
    balance: 'Остаток',
    rate: 'Доля собранного (%)',
    total: 'Всего',
  },
  ln: {
    sheet: 'Mosolo ya kelasi',
    class: 'Kalasi',
    students: 'Bana',
    paid: 'Bafuti nyonso',
    partial: 'Bafuti eteni',
    unpaid: 'Bafuti te',
    collected: 'Ezwami',
    due: 'Esengeli kozwama',
    balance: 'Etikali',
    rate: 'Motango ya kozwama (%)',
    total: 'Nyonso',
  },
};

const MONEY = '#,##0.00';

/** The fees as a one-sheet workbook, a row a class closed by a total row. */
export async function feesWorkbook(stats: FeeStatistics, locale: ExportLocale): Promise<Buffer> {
  const t = LABELS[locale];
  // The currency of the school goes in the heads of the amounts, once, not in every cell.
  const amount = (label: string) => head(stats.currency ? `${label} (${stats.currency})` : label);
  const money = (value: number) => ({ value, format: MONEY });
  const counts = (c: FeeCollection) => [
    c.students,
    c.paid,
    c.partial,
    c.unpaid,
    money(c.received),
    money(c.due),
    money(c.balance),
    // Empty, not zero, when nothing is due.
    c.collectionRate === null ? '' : { value: c.collectionRate, format: '0.0' },
  ];

  const data = [
    [
      head(t.class),
      head(t.students),
      head(t.paid),
      head(t.partial),
      head(t.unpaid),
      amount(t.collected),
      amount(t.due),
      amount(t.balance),
      head(t.rate),
    ],
    ...stats.byClass.map((row) => [row.name, ...counts(row)]),
    [bold(t.total), ...counts(stats.totals)],
  ];

  return writeXlsxFile([
    {
      sheet: t.sheet,
      data,
      columns: [{ width: 26 }, ...Array.from({ length: 8 }, () => ({ width: 18 }))],
    },
  ]).toBuffer();
}
