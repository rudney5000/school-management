import type { DocumentTypeKey } from '../document-types/define';
import type { LayoutInput } from '../engine/layout';

/**
 * Starting points the team copies when a school asks for its first template.
 * They are only seeds: once copied, a template lives in the database and its
 * versions never change with these files.
 */
export interface Starter {
  key: string;
  name: string;
  documentType: DocumentTypeKey;
  /** Whether the secretary and the admin may issue it, as well as the head of the school. */
  delegable?: boolean;
  layout: LayoutInput;
}

export const bulletinOfficielRdc: Starter = {
  key: 'bulletin-officiel-rdc',
  name: 'Bulletin officiel',
  documentType: 'bulletin',
  // The secretary and the admin issue report cards too, once the period is closed.
  delegable: true,
  layout: {
    format: 1,
    page: {
      size: 'A4',
      orientation: 'portrait',
      margins: { top: 12, right: 14, bottom: 14, left: 14 },
    },
    theme: {
      primary: '#1e3a5f',
      accent: '#c9a227',
      schoolColor: true,
      font: 'NotoSans',
      fontSize: 9.5,
    },
    blocks: [
      {
        type: 'header',
        schoolLogo: true,
        band: true,
        align: 'center',
        lines: [
          { text: '{{school.country|upper}}', size: 8 },
          { text: '{{school.ministry}}', size: 7.5 },
          { text: '{{school.name|upper}}', size: 15, bold: true },
          { text: 'Bulletin — {{period.name}} {{period.schoolYear}}', size: 10, color: 'accent' },
        ],
      },
      {
        type: 'infoGrid',
        columns: 2,
        band: true,
        items: [
          { label: 'Élève', value: '{{student.fullName}}' },
          { label: 'Classe', value: '{{class.name}}' },
          { label: 'Né(e) le', value: '{{student.birthDate|date|default:—}}' },
          { label: 'Niveau', value: '{{class.level}}' },
          { label: 'Matricule', value: '{{student.matricule|default:—}}' },
          { label: 'N°', value: '{{document.number}}' },
        ],
      },
      { type: 'spacer', height: 2 },
      {
        type: 'gradesTable',
        columns: ['course', 'score', 'max', 'coefficient', 'points'],
        showTotals: true,
        showRank: true,
      },
      {
        type: 'text',
        text: '**Mention :** {{mention|default:—}}   **Décision :** {{decision|default:—}}',
      },
      {
        type: 'signatures',
        place: 'Fait à {{school.city}}, le {{document.issuedAt|date}}',
        slots: [{ role: '{{document.signerTitle}}', name: '{{document.signerName}}' }],
      },
      { type: 'qrVerify', position: 'bottom-left', size: 22 },
    ],
  },
};

export const enrollmentFiche: Starter = {
  key: 'enrollment-fiche',
  name: "Fiche d'inscription",
  documentType: 'enrollment',
  // The director, the admin and the secretary already handled enrollments:
  // the template opens to the same people as the old signature.
  delegable: true,
  layout: {
    format: 1,
    page: {
      size: 'A4',
      orientation: 'portrait',
      margins: { top: 14, right: 16, bottom: 14, left: 16 },
    },
    theme: {
      primary: '#1e3a5f',
      accent: '#c9a227',
      schoolColor: true,
      font: 'NotoSans',
      fontSize: 10,
    },
    blocks: [
      {
        type: 'header',
        schoolLogo: true,
        band: true,
        align: 'center',
        lines: [
          { text: '{{school.country|upper}}', size: 8 },
          { text: '{{school.ministry}}', size: 7.5 },
          { text: '{{school.name|upper}}', size: 15, bold: true },
          { text: "FICHE D'INSCRIPTION — {{enrollment.schoolYear}}", size: 10, color: 'accent' },
        ],
      },
      { type: 'title', text: "Fiche d'inscription", size: 16 },
      {
        type: 'infoGrid',
        columns: 2,
        band: true,
        items: [
          { label: 'Élève', value: '{{student.fullName}}' },
          { label: 'Classe', value: '{{class.name}}' },
          { label: 'Né(e) le', value: '{{student.birthDate|date|default:—}}' },
          { label: 'Sexe', value: '{{student.gender|default:—}}' },
          { label: 'Lieu de naissance', value: '{{student.birthPlace|default:—}}' },
          { label: 'Âge', value: '{{student.age|default:—}}' },
          { label: 'Date d’inscription', value: '{{enrollment.date|date}}' },
          { label: 'Niveau', value: '{{class.level}}' },
        ],
      },
      { type: 'spacer', height: 3 },
      { type: 'text', text: '**Parent ou tuteur**' },
      {
        type: 'infoGrid',
        columns: 1,
        band: false,
        items: [
          { label: 'Nom', value: '{{parent.fullName|default:—}}' },
          { label: 'Téléphone', value: '{{parent.phone|default:—}}' },
        ],
      },
      {
        type: 'text',
        text: "L'inscription est enregistrée pour l'année scolaire {{enrollment.schoolYear}}.",
      },
      {
        type: 'signatures',
        place: 'Fait à {{school.city}}, le {{document.issuedAt|date}}',
        slots: [{ role: '{{document.signerTitle}}', name: '{{document.signerName}}' }],
      },
      { type: 'qrVerify', position: 'bottom-left', size: 22 },
    ],
  },
};

const words = (text: string) => ({ type: 'text' as const, text });
const data = (path: string, bold = false) => ({
  type: 'variable' as const,
  attrs: { path },
  ...(bold ? { marks: [{ type: 'bold' as const }] } : {}),
});
const heading = (text: string) => ({
  type: 'heading' as const,
  attrs: { level: 3 as const, textAlign: 'left' as const },
  content: [words(text)],
});
const paragraph = (...content: (ReturnType<typeof words> | ReturnType<typeof data>)[]) => ({
  type: 'paragraph' as const,
  attrs: { textAlign: 'justify' as const },
  content,
});

/**
 * The same wording as the free "Contrat d'enseignant", but filled from the
 * teacher's record and assignment instead of typed in. The currency is the
 * school's: it is written here, and the school edits it.
 */
export const teacherContractStarter: Starter = {
  key: 'teacher-contract',
  name: "Contrat d'enseignant (fiche de l'enseignant)",
  documentType: 'teacher_contract',
  // The salary is in it: the head of the school signs, nobody by delegation.
  delegable: false,
  layout: {
    format: 1,
    page: {
      size: 'A4',
      orientation: 'portrait',
      margins: { top: 12, right: 16, bottom: 14, left: 16 },
    },
    theme: {
      primary: '#1e3a5f',
      accent: '#c9a227',
      schoolColor: true,
      font: 'NotoSans',
      fontSize: 10,
    },
    blocks: [
      {
        type: 'header',
        schoolLogo: true,
        band: true,
        align: 'center',
        lines: [
          { text: '{{school.country|upper}}', size: 8 },
          { text: '{{school.ministry}}', size: 7.5 },
          { text: '{{school.name|upper}}', size: 15, bold: true },
        ],
      },
      { type: 'spacer', height: 8 },
      {
        type: 'title',
        text: "CONTRAT D'ENGAGEMENT D'ENSEIGNANT",
        subtitle: 'N° {{document.number}}',
        size: 16,
        color: 'primary',
        align: 'center',
      },
      { type: 'spacer', height: 6 },
      {
        type: 'richText',
        content: [
          paragraph(
            words('Entre '),
            data('school.name', true),
            words(', représenté(e) par '),
            data('document.signerName'),
            words(", ci-après « l'employeur »,"),
          ),
          paragraph(
            words('et '),
            data('teacher.fullName', true),
            words(', né(e) le '),
            data('teacher.birthDate'),
            words(', qualification : '),
            data('teacher.qualification'),
            words(", ci-après « l'enseignant(e) », il est convenu ce qui suit."),
          ),
          heading('1. Fonction'),
          paragraph(
            words("L'enseignant(e) est engagé(e) pour enseigner : "),
            data('contract.subjects'),
            words('.'),
          ),
          heading('2. Durée'),
          paragraph(
            words('Contrat '),
            data('contract.typeLabel'),
            words('. Début : '),
            data('contract.hireDate'),
            words('. Fin : '),
            data('contract.endDate'),
            words('.'),
          ),
          heading('3. Horaire et rémunération'),
          paragraph(
            words('Horaire : '),
            data('contract.weeklyHours'),
            words(' heures par semaine. Salaire mensuel : '),
            data('contract.salary', true),
            words(' '),
            data('school.currency'),
            words('.'),
          ),
          heading('4. Clauses particulières'),
          paragraph(data('contract.clauses')),
        ],
      },
      { type: 'spacer', height: 8 },
      {
        type: 'signatures',
        place: 'Fait à {{school.city}}, le {{document.issuedAt|date}}',
        slots: [
          { role: '{{document.signerTitle}}', name: '{{document.signerName}}' },
          { role: "L'enseignant(e)" },
        ],
      },
      { type: 'qrVerify', position: 'bottom-left', size: 22 },
    ],
  },
};

/**
 * The payslip of one person for one month, issued once the pay has been paid. The amounts are
 * the ones of the payroll, written with the currency of the school.
 */
export const payslipStarter: Starter = {
  key: 'payslip',
  name: 'Fiche de paie',
  documentType: 'payslip',
  // The admin runs the payroll with the head of the school, so the admin may issue it too. The
  // secretary may not, and never reads it: a pay is private (see private-documents.ts).
  delegable: true,
  layout: {
    format: 1,
    page: {
      size: 'A4',
      orientation: 'portrait',
      margins: { top: 12, right: 16, bottom: 14, left: 16 },
    },
    theme: {
      primary: '#1e3a5f',
      accent: '#c9a227',
      schoolColor: true,
      font: 'NotoSans',
      fontSize: 10,
    },
    blocks: [
      {
        type: 'header',
        schoolLogo: true,
        band: true,
        align: 'center',
        lines: [
          { text: '{{school.country|upper}}', size: 8 },
          { text: '{{school.ministry}}', size: 7.5 },
          { text: '{{school.name|upper}}', size: 15, bold: true },
        ],
      },
      { type: 'spacer', height: 8 },
      {
        type: 'title',
        text: 'FICHE DE PAIE',
        subtitle: '{{pay.monthLabel}} — N° {{document.number}}',
        size: 16,
        color: 'primary',
        align: 'center',
      },
      { type: 'spacer', height: 6 },
      {
        type: 'infoGrid',
        columns: 2,
        band: true,
        items: [
          { label: 'Nom', value: '{{employee.fullName}}' },
          { label: 'Fonction', value: '{{employee.position}}' },
          { label: 'Mois', value: '{{pay.monthLabel}}' },
          { label: 'Payé le', value: '{{pay.paidOn|date}}' },
        ],
      },
      { type: 'spacer', height: 6 },
      {
        type: 'infoGrid',
        columns: 2,
        band: false,
        items: [
          { label: 'Salaire de base', value: '{{pay.baseAmount|number}} {{school.currency}}' },
          { label: 'Primes', value: '{{pay.bonus|number}} {{school.currency}}' },
          { label: 'Retenues', value: '{{pay.deduction|number}} {{school.currency}}' },
          { label: 'Net payé', value: '{{pay.net|number}} {{school.currency}}' },
        ],
      },
      { type: 'spacer', height: 4 },
      {
        type: 'text',
        text: '**Mode de paiement :** {{pay.methodLabel}}',
      },
      { type: 'text', text: '{{pay.note|default:}}' },
      { type: 'spacer', height: 8 },
      {
        type: 'signatures',
        place: 'Fait à {{school.city}}, le {{document.issuedAt|date}}',
        slots: [
          { role: '{{document.signerTitle}}', name: '{{document.signerName}}' },
          { role: "L'intéressé(e)" },
        ],
      },
      { type: 'qrVerify', position: 'bottom-left', size: 22 },
    ],
  },
};

/**
 * The report card of a Congolese school: two boxes for the school and the state, the term and the
 * year in a ruled title, the identity of the student as a table, the grades with the class work, the
 * exam, the average, the rank and the teacher of each course, then the conduct, the mention and the
 * class figures side by side, and the visas in ruled boxes with the verification QR code.
 */
const detailedBulletin = (motto: string): Starter['layout'] => ({
  format: 1,
  page: {
    size: 'A4',
    orientation: 'portrait',
    margins: { top: 8, right: 12, bottom: 12, left: 12 },
  },
  theme: {
    primary: '#1e3a5f',
    accent: '#c9a227',
    schoolColor: true,
    font: 'NotoSans',
    fontSize: 9,
  },
  footer: {
    left: 'Imprimé le {{document.issuedAt|date}}',
    center: '{{school.name}}',
    right: 'Page {{page}} / {{pages}}',
    size: 7,
    line: true,
  },
  blocks: [
    {
      type: 'panels',
      gap: 4,
      panels: [
        {
          width: 1,
          rounded: true,
          schoolLogo: true,
          rows: [
            { kind: 'text', text: '{{school.name|upper}}', bold: true, size: 11, align: 'center' },
            { kind: 'text', text: 'Code : {{school.code}}', size: 7.5, align: 'center' },
            { kind: 'text', text: '{{school.city}}', size: 8, align: 'center' },
          ],
        },
        {
          width: 1,
          rounded: true,
          rows: [
            {
              kind: 'text',
              text: '{{school.country|upper}}',
              bold: true,
              size: 10,
              align: 'center',
            },
            { kind: 'text', text: motto, size: 7, align: 'center' },
            { kind: 'text', text: '{{school.ministry}}', size: 7, align: 'center' },
          ],
        },
      ],
    },
    {
      type: 'title',
      text: 'BULLETIN DE NOTES : {{period.name}}',
      aside: 'Année scolaire : {{period.schoolYear}}',
      box: 'outlined',
      size: 12,
      align: 'left',
      color: 'text',
    },
    {
      type: 'infoGrid',
      style: 'table',
      columns: 2,
      items: [
        { label: 'Matricule', value: '{{student.matricule|default:—}}' },
        { label: 'Sexe', value: '{{student.gender|default:—}}' },
        { label: 'Nom', value: '{{student.lastName}}' },
        { label: 'Prénom', value: '{{student.firstName}}' },
        { label: 'Né(e) le', value: '{{student.birthDate|date|default:—}}' },
        { label: 'Lieu de naissance', value: '{{student.birthPlace|default:—}}' },
        { label: 'Classe', value: '{{class.name}}' },
        { label: 'Effectif', value: '{{class.size}}' },
        { label: 'Adresse', value: '{{student.address|default:—}}' },
        { label: 'Nationalité', value: '{{student.nationality|default:—}}' },
        { label: 'Filière', value: '{{class.series|default:—}}' },
        { label: 'Régime', value: '{{student.regime|default:—}}' },
        { label: 'Affecté(e)', value: '{{student.assigned|default:—}}' },
        { label: 'Redoublant(e)', value: '{{student.repeater|default:—}}' },
        { label: 'N°', value: '{{document.number}}' },
      ],
    },
    {
      type: 'gradesTable',
      columns: [
        'course',
        'continuous',
        'composition',
        'average',
        'coefficient',
        'weighted',
        'rank',
        'appreciation',
      ],
      labels: {
        course: 'Matières',
        continuous: 'Moy. de classe',
        average: 'Moy. générale',
        weighted: 'M×Coef.',
        rank: 'Rang',
      },
      bordered: true,
      showTeacher: true,
      totalsRow: true,
      headerStyle: 'light',
      showTotals: false,
      showRank: false,
    },
    {
      type: 'panels',
      gap: 3,
      panels: [
        {
          width: 1.2,
          title: 'DÉCISIONS DU CONSEIL DE CLASSE',
          rounded: true,
          rows: [
            { kind: 'field', label: 'Absences', value: '{{attendance.absences}} jour(s)' },
            { kind: 'field', label: 'Retards', value: '{{attendance.lates}} jour(s)' },
            { kind: 'field', label: 'Avertissements', value: '{{council.warnings}}' },
            { kind: 'field', label: 'Blâmes de conduite', value: '{{council.reprimands}}' },
            { kind: 'field', label: 'Exclusions (en jours)', value: '{{council.exclusionDays}}' },
            { kind: 'field', label: 'Distinction', value: '{{council.distinction|default:—}}' },
          ],
        },
        {
          width: 1,
          title: 'MENTION',
          rounded: true,
          rows: [
            {
              kind: 'field',
              label: 'Rang',
              value: '{{rank.position|default:—}} / {{rank.of|default:—}}',
            },
            {
              kind: 'field',
              label: 'Moy. période',
              value: '{{summary.average|number|default:—}} / 20',
            },
            {
              kind: 'field',
              label: 'Moy. classe',
              value: '{{classStats.average|number|default:—}}',
            },
            {
              kind: 'field',
              label: 'Min / Max',
              value: '{{classStats.min|number|default:—}} - {{classStats.max|number|default:—}}',
            },
            { kind: 'pill', text: '{{mention|default:—}}' },
          ],
        },
      ],
    },
    {
      type: 'text',
      text: '**Décision du conseil de classe :** {{decision|default:—}}   **Appréciation :** {{councilRemark|default:—}}',
    },
    {
      type: 'signatures',
      boxed: true,
      height: 22,
      place: 'Fait à {{school.city}}, le {{document.issuedAt|date}}',
      slots: [
        { role: 'Vérification', qr: true },
        { role: 'Visa des parents ou tuteurs' },
        { role: "Visa du chef d'établissement", name: '{{document.signerName}}' },
      ],
    },
  ],
});

export const bulletinDetailleCg: Starter = {
  key: 'bulletin-detaille-cg',
  name: 'Bulletin détaillé — Congo-Brazzaville',
  documentType: 'bulletin',
  delegable: true,
  layout: detailedBulletin('Unité • Travail • Progrès'),
};

export const bulletinDetailleCd: Starter = {
  key: 'bulletin-detaille-cd',
  name: 'Bulletin détaillé — RDC',
  documentType: 'bulletin',
  delegable: true,
  layout: detailedBulletin('Justice • Paix • Travail'),
};

/** Whole marks the admitted and failed columns start at, from the highest. */
const ADMITTED_BANDS = [18, 17, 16, 15, 14, 13, 12, 11, 10] as const;
const FAILED_BANDS = [9, 8, 7, 6, 5, 4, 3, 2, 1, 0] as const;
const RETAKE_BANDS = [
  ['b980', '9,80'],
  ['b960', '9,60'],
  ['b940', '9,40'],
  ['b920', '9,20'],
  ['b900', '9,00'],
] as const;

const countColumn = (header: string, path: string) => ({
  header,
  path,
  format: 'nozero',
  align: 'center' as const,
  width: 0.8,
});
const figureColumn = (header: string, path: string, bold = false) => ({
  header,
  path,
  format: 'number',
  align: 'center' as const,
  width: 1,
  ...(bold ? { bold: true } : {}),
});

export const resultsSummaryStarter: Starter = {
  key: 'results-summary',
  name: 'Résultats globaux',
  documentType: 'results_summary',
  delegable: false,
  layout: {
    format: 1,
    page: {
      size: 'A4',
      orientation: 'landscape',
      margins: { top: 10, right: 10, bottom: 14, left: 10 },
    },
    theme: {
      primary: '#1e3a5f',
      accent: '#c9a227',
      schoolColor: true,
      font: 'NotoSans',
      fontSize: 8,
    },
    footer: {
      left: 'Imprimé le {{document.issuedAt|date}}',
      center: '{{school.name}}',
      right: 'Page {{page}} / {{pages}}',
      size: 7,
      line: true,
    },
    blocks: [
      {
        type: 'panels',
        gap: 4,
        panels: [
          {
            width: 1,
            rounded: true,
            schoolLogo: true,
            rows: [
              {
                kind: 'text',
                text: '{{school.name|upper}}',
                bold: true,
                size: 11,
                align: 'center',
              },
              { kind: 'text', text: '{{school.city}}', size: 8, align: 'center' },
            ],
          },
          {
            width: 1,
            rounded: true,
            rows: [
              {
                kind: 'text',
                text: '{{school.country|upper}}',
                bold: true,
                size: 10,
                align: 'center',
              },
              { kind: 'text', text: '{{school.ministry}}', size: 7, align: 'center' },
            ],
          },
        ],
      },
      {
        type: 'title',
        text: 'RÉSULTATS GLOBAUX',
        subtitle: '{{period.name|upper}} ({{period.schoolYear}})',
        box: 'outlined',
        size: 18,
        align: 'center',
        color: 'text',
      },
      {
        type: 'text',
        align: 'center',
        text: '**Élèves des classes :** {{scope.classes}}\n\n**Sexes affichés :** {{scope.sexes}}   **{{scope.subjects}}**',
      },
      {
        type: 'table',
        source: 'rows',
        total: 'totals',
        size: 7,
        groups: [
          { label: '', span: 1 },
          { label: 'Inscrits', span: 2 },
          { label: 'Présents', span: 2 },
          { label: 'Absents', span: 2 },
          { label: 'ADMIS', span: ADMITTED_BANDS.length + 3 },
          { label: 'ÉCHOUÉS', span: FAILED_BANDS.length + 3 },
        ],
        columns: [
          { header: 'Classes', path: 'class', width: 3.2, bold: true },
          figureColumn('T', 'enrolled.total'),
          figureColumn('DF', 'enrolled.girls'),
          figureColumn('T', 'present.total'),
          figureColumn('DF', 'present.girls'),
          figureColumn('T', 'absent.total'),
          figureColumn('DF', 'absent.girls'),
          ...ADMITTED_BANDS.map((band) =>
            countColumn(band === 18 ? '18+' : `${band}`, `admitted.b${band}`),
          ),
          figureColumn('T', 'admitted.total', true),
          figureColumn('DF', 'admitted.girls'),
          { ...figureColumn('%', 'admitted.percent', true), width: 1.4 },
          ...FAILED_BANDS.map((band) => countColumn(`${band}`, `failed.b${band}`)),
          figureColumn('T', 'failed.total', true),
          figureColumn('DF', 'failed.girls'),
          { ...figureColumn('%', 'failed.percent', true), width: 1.4 },
        ],
      },
      {
        type: 'text',
        size: 7,
        text: 'Chaque colonne compte les élèves dont la moyenne est comprise entre le nombre indiqué et le suivant (18+ : 18 et plus). Admis : moyenne de 10 sur 20 ou plus.',
      },
      {
        type: 'table',
        source: 'retake.rows',
        total: 'retake.totals',
        size: 7,
        groups: [
          { label: 'Peuvent être repêchés (moyenne d’au moins)', span: RETAKE_BANDS.length + 4 },
        ],
        columns: [
          { header: 'Classes', path: 'class', width: 3.2, bold: true },
          ...RETAKE_BANDS.map(([path, header]) => countColumn(header, path)),
          figureColumn('T', 'total', true),
          figureColumn('DF', 'girls'),
          { ...figureColumn('%', 'percent', true), width: 1.4 },
        ],
      },
      {
        type: 'signatures',
        place: 'Fait à {{school.city}}, le {{document.issuedAt|date}}',
        slots: [{ role: '{{document.signerTitle}}', name: '{{document.signerName}}' }],
      },
      { type: 'qrVerify', position: 'bottom-left', size: 18 },
    ],
  },
};

export const STARTERS: readonly Starter[] = [
  bulletinOfficielRdc,
  enrollmentFiche,
  teacherContractStarter,
  payslipStarter,
  resultsSummaryStarter,
];

/**
 * Starting points a school picks for itself, apart from the ones installed in every school:
 * a report card is one per school, so these are applied to the one it has, not installed.
 */
export const OFFERED_STARTERS: readonly Starter[] = [bulletinDetailleCg, bulletinDetailleCd];

/** Every starter the application can start a template from. */
export const ALL_STARTERS: readonly Starter[] = [...STARTERS, ...OFFERED_STARTERS];
