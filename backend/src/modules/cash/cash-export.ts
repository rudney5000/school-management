import writeXlsxFile from 'write-excel-file/node';
import { bold, head, type ExportLocale } from '@/modules/statistics/enrollment-export';
import type { CashService } from './cash.service';

type Journal = Awaited<ReturnType<CashService['journal']>>;
type Expense = Awaited<ReturnType<CashService['listExpenses']>>[number];

type Labels = {
  journal: string;
  expenses: string;
  date: string;
  receipts: string;
  spent: string;
  balance: string;
  total: string;
  opening: string;
  closing: string;
  cashOpening: string;
  cashClosing: string;
  byMethod: string;
  byCategory: string;
  category: string;
  label: string;
  payee: string;
  method: string;
  amount: string;
  methods: Record<string, string>;
  categories: Record<string, string>;
};

const LABELS: Record<ExportLocale, Labels> = {
  fr: {
    journal: 'Journal de caisse',
    expenses: 'Dépenses',
    date: 'Date',
    receipts: 'Recettes',
    spent: 'Dépenses',
    balance: 'Solde',
    total: 'Total',
    opening: 'Solde d’ouverture',
    closing: 'Solde de clôture',
    cashOpening: 'Espèces à l’ouverture',
    cashClosing: 'Espèces à la clôture',
    byMethod: 'Recettes par moyen de paiement',
    byCategory: 'Dépenses par catégorie',
    category: 'Catégorie',
    label: 'Libellé',
    payee: 'Bénéficiaire',
    method: 'Moyen de paiement',
    amount: 'Montant',
    methods: {
      CASH: 'Espèces',
      MOBILE_MONEY: 'Mobile Money',
      BANK_TRANSFER: 'Virement',
      OTHER: 'Autre',
      UNSPECIFIED: 'Non précisé',
    },
    categories: {
      SUPPLIES: 'Fournitures',
      MAINTENANCE: 'Entretien et réparations',
      UTILITIES: 'Eau, électricité, internet',
      SALARIES: 'Salaires',
      TRANSPORT: 'Transport',
      EVENTS: 'Événements et activités',
      TAXES: 'Impôts et taxes',
      OTHER: 'Autres',
    },
  },
  en: {
    journal: 'Cash journal',
    expenses: 'Expenses',
    date: 'Date',
    receipts: 'Receipts',
    spent: 'Expenses',
    balance: 'Balance',
    total: 'Total',
    opening: 'Opening balance',
    closing: 'Closing balance',
    cashOpening: 'Cash at opening',
    cashClosing: 'Cash at closing',
    byMethod: 'Receipts by method',
    byCategory: 'Expenses by category',
    category: 'Category',
    label: 'Description',
    payee: 'Paid to',
    method: 'Method',
    amount: 'Amount',
    methods: {
      CASH: 'Cash',
      MOBILE_MONEY: 'Mobile money',
      BANK_TRANSFER: 'Bank transfer',
      OTHER: 'Other',
      UNSPECIFIED: 'Not specified',
    },
    categories: {
      SUPPLIES: 'Supplies',
      MAINTENANCE: 'Maintenance and repairs',
      UTILITIES: 'Water, electricity, internet',
      SALARIES: 'Salaries',
      TRANSPORT: 'Transport',
      EVENTS: 'Events and activities',
      TAXES: 'Taxes and duties',
      OTHER: 'Other',
    },
  },
  ru: {
    journal: 'Кассовый журнал',
    expenses: 'Расходы',
    date: 'Дата',
    receipts: 'Поступления',
    spent: 'Расходы',
    balance: 'Сальдо',
    total: 'Всего',
    opening: 'Остаток на начало',
    closing: 'Остаток на конец',
    cashOpening: 'Наличные на начало',
    cashClosing: 'Наличные на конец',
    byMethod: 'Поступления по способу оплаты',
    byCategory: 'Расходы по категориям',
    category: 'Категория',
    label: 'Описание',
    payee: 'Получатель',
    method: 'Способ оплаты',
    amount: 'Сумма',
    methods: {
      CASH: 'Наличные',
      MOBILE_MONEY: 'Мобильные деньги',
      BANK_TRANSFER: 'Банковский перевод',
      OTHER: 'Другое',
      UNSPECIFIED: 'Не указано',
    },
    categories: {
      SUPPLIES: 'Материалы и канцтовары',
      MAINTENANCE: 'Содержание и ремонт',
      UTILITIES: 'Коммунальные услуги и интернет',
      SALARIES: 'Зарплаты',
      TRANSPORT: 'Транспорт',
      EVENTS: 'Мероприятия',
      TAXES: 'Налоги и сборы',
      OTHER: 'Прочее',
    },
  },
  ln: {
    journal: 'Buku ya mbongo',
    expenses: 'Mosolo oyo ebimi',
    date: 'Mokolo',
    receipts: 'Oyo ezwami',
    spent: 'Oyo ebimi',
    balance: 'Etikali',
    total: 'Nyonso',
    opening: 'Etikali ya ebandeli',
    closing: 'Etikali ya suka',
    cashOpening: 'Mbongo na loboko ya ebandeli',
    cashClosing: 'Mbongo na loboko ya suka',
    byMethod: 'Oyo ezwami na lolenge ya kofuta',
    byCategory: 'Oyo ebimi na lolenge',
    category: 'Lolenge',
    label: 'Ndimbola',
    payee: 'Moto oyo afutami',
    method: 'Lolenge ya kofuta',
    amount: 'Motango',
    methods: {
      CASH: 'Mbongo na loboko',
      MOBILE_MONEY: 'Mobile Money',
      BANK_TRANSFER: 'Virement ya banque',
      OTHER: 'Mosusu',
      UNSPECIFIED: 'Elobami te',
    },
    categories: {
      SUPPLIES: 'Biloko ya kosalela',
      MAINTENANCE: 'Kobongisa',
      UTILITIES: 'Mai, mwinda, internet',
      SALARIES: 'Mosolo ya basali',
      TRANSPORT: 'Mobembo',
      EVENTS: 'Makambo ya kelasi',
      TAXES: 'Mpako',
      OTHER: 'Makambo mosusu',
    },
  },
};

const MONEY = '#,##0.00';

/** The cash journal of a period as a workbook: the journal with its figures, then the expenses. */
export async function journalWorkbook(
  journal: Journal,
  expenses: Expense[],
  locale: ExportLocale,
): Promise<Buffer> {
  const t = LABELS[locale];
  const amount = (label: string) =>
    head(journal.currency ? `${label} (${journal.currency})` : label);
  const money = (value: number) => ({ value, format: MONEY });

  const journalRows = [
    [head(t.date), amount(t.receipts), amount(t.spent), amount(t.balance)],
    ...journal.days.map((day) => [
      day.date,
      money(day.receipts),
      money(day.expenses),
      money(day.balance),
    ]),
    [
      bold(t.total),
      money(journal.receipts.total),
      money(journal.expenses.total),
      money(journal.balance),
    ],
    [],
    [t.opening, money(journal.opening)],
    [t.closing, money(journal.closing)],
    [t.cashOpening, money(journal.cash.opening)],
    [t.cashClosing, money(journal.cash.closing)],
    [],
    [head(t.byMethod), amount(t.amount)],
    ...Object.entries(journal.receipts.byMethod).map(([method, total]) => [
      t.methods[method] ?? method,
      money(total),
    ]),
    [],
    [head(t.byCategory), amount(t.amount)],
    ...Object.entries(journal.expenses.byCategory).map(([category, total]) => [
      t.categories[category] ?? category,
      money(total),
    ]),
  ];

  const expenseRows = [
    [
      head(t.date),
      head(t.category),
      head(t.label),
      head(t.payee),
      head(t.method),
      amount(t.amount),
    ],
    // The oldest day first, as a ledger is read.
    ...[...expenses]
      .reverse()
      .map((expense) => [
        expense.expenseDate,
        t.categories[expense.category] ?? expense.category,
        expense.label,
        expense.payee ?? '',
        t.methods[expense.method] ?? expense.method,
        money(expense.amount),
      ]),
  ];

  return writeXlsxFile([
    {
      sheet: t.journal,
      data: journalRows,
      columns: [{ width: 34 }, { width: 20 }, { width: 20 }, { width: 20 }],
    },
    {
      sheet: t.expenses,
      data: expenseRows,
      columns: [
        { width: 14 },
        { width: 26 },
        { width: 36 },
        { width: 24 },
        { width: 18 },
        { width: 18 },
      ],
    },
  ]).toBuffer();
}
