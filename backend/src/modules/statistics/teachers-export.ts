import writeXlsxFile from 'write-excel-file/node';
import { bold, head, type ExportLocale } from './enrollment-export';
import type { ContractType, TeacherStatistics } from './statistics.service';

type Labels = {
  teachers: string;
  byContract: string;
  teacher: string;
  gender: string;
  male: string;
  female: string;
  /** One person, as against the plural heads of the contract sheet. */
  man: string;
  woman: string;
  contract: string;
  noContract: string;
  contractTypes: Record<ContractType, string>;
  hours: string;
  classes: string;
  present: string;
  absent: string;
  late: string;
  excused: string;
  recorded: string;
  rate: string;
  total: string;
};

const LABELS: Record<ExportLocale, Labels> = {
  fr: {
    teachers: 'Enseignants',
    byContract: 'Par contrat',
    teacher: 'Enseignant',
    gender: 'Genre',
    male: 'Hommes',
    female: 'Femmes',
    man: 'Homme',
    woman: 'Femme',
    contract: 'Contrat',
    noContract: 'Sans contrat',
    contractTypes: {
      permanent: 'Permanent',
      fixed_term: 'Durée déterminée',
      part_time: 'Temps partiel',
    },
    hours: 'Heures par semaine',
    classes: 'Classes',
    present: 'Présents',
    absent: 'Absents',
    late: 'Retards',
    excused: 'Justifiés',
    recorded: 'Relevés',
    rate: 'Taux de présence (%)',
    total: 'Total',
  },
  en: {
    teachers: 'Teachers',
    byContract: 'By contract',
    teacher: 'Teacher',
    gender: 'Gender',
    male: 'Men',
    female: 'Women',
    man: 'Man',
    woman: 'Woman',
    contract: 'Contract',
    noContract: 'No contract',
    contractTypes: { permanent: 'Permanent', fixed_term: 'Fixed term', part_time: 'Part time' },
    hours: 'Hours per week',
    classes: 'Classes',
    present: 'Present',
    absent: 'Absent',
    late: 'Late',
    excused: 'Excused',
    recorded: 'Records',
    rate: 'Attendance rate (%)',
    total: 'Total',
  },
  ru: {
    teachers: 'Преподаватели',
    byContract: 'По договору',
    teacher: 'Преподаватель',
    gender: 'Пол',
    male: 'Мужчины',
    female: 'Женщины',
    man: 'Мужской',
    woman: 'Женский',
    contract: 'Договор',
    noContract: 'Без договора',
    contractTypes: {
      permanent: 'Бессрочный',
      fixed_term: 'Срочный',
      part_time: 'Неполная занятость',
    },
    hours: 'Часов в неделю',
    classes: 'Классы',
    present: 'Присутствовали',
    absent: 'Отсутствовали',
    late: 'Опоздания',
    excused: 'По уважительной причине',
    recorded: 'Отметки',
    rate: 'Посещаемость (%)',
    total: 'Всего',
  },
  ln: {
    teachers: 'Bateyi',
    byContract: 'Na kontra',
    teacher: 'Moteyi',
    gender: 'Mobali to mwasi',
    male: 'Babali',
    female: 'Basi',
    man: 'Mobali',
    woman: 'Mwasi',
    contract: 'Kontra',
    noContract: 'Kontra te',
    contractTypes: {
      permanent: 'Ya pérmanan',
      fixed_term: 'Ya ntango moke',
      part_time: 'Ya ngonga moke',
    },
    hours: 'Ngonga na poso',
    classes: 'Kalasi',
    present: 'Bazalaki',
    absent: 'Bazalaki te',
    late: 'Balendaki',
    excused: 'Bazwi nzela',
    recorded: 'Bokoma',
    rate: 'Motango ya bozali (%)',
    total: 'Nyonso',
  },
};

/**
 * The teachers as a workbook of two sheets: one row a teacher with the attendance of the year, and
 * the headcount by contract. Each is closed by a total row.
 */
export async function teachersWorkbook(
  stats: TeacherStatistics,
  locale: ExportLocale,
): Promise<Buffer> {
  const t = LABELS[locale];
  const contract = (type: ContractType | null) =>
    type === null ? t.noContract : t.contractTypes[type];
  const genderOf = (gender: 'male' | 'female') => (gender === 'male' ? t.man : t.woman);
  // Empty, not zero, when nothing was recorded.
  const rate = (value: number | null) => (value === null ? '' : { value, format: '0.0' });

  const list = [
    [
      t.teacher,
      t.gender,
      t.contract,
      t.hours,
      t.classes,
      t.present,
      t.absent,
      t.late,
      t.excused,
      t.recorded,
      t.rate,
    ].map(head),
    ...stats.teachers.map((row) => [
      row.name,
      genderOf(row.gender),
      contract(row.contractType),
      row.weeklyHours ?? '',
      row.classes,
      row.attendance.present,
      row.attendance.absent,
      row.attendance.late,
      row.attendance.excused,
      row.attendance.total,
      rate(row.attendance.presenceRate),
    ]),
    [
      bold(t.total),
      '',
      '',
      stats.totals.weeklyHours,
      '',
      stats.attendance.present,
      stats.attendance.absent,
      stats.attendance.late,
      stats.attendance.excused,
      stats.attendance.total,
      rate(stats.attendance.presenceRate),
    ],
  ];

  const byContract = [
    [t.contract, t.female, t.male, t.total].map(head),
    ...stats.byContract.map((row) => [contract(row.contractType), row.female, row.male, row.total]),
    [bold(t.total), stats.totals.female, stats.totals.male, stats.totals.total],
  ];

  return writeXlsxFile([
    {
      sheet: t.teachers,
      data: list,
      columns: [
        { width: 28 },
        ...Array.from({ length: 10 }, (_, i) => ({ width: i === 1 ? 14 : 16 })),
      ],
    },
    {
      sheet: t.byContract,
      data: byContract,
      columns: [{ width: 24 }, { width: 12 }, { width: 12 }, { width: 12 }],
    },
  ]).toBuffer();
}
