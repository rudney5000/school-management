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

export const STARTERS: readonly Starter[] = [
  bulletinOfficielRdc,
  enrollmentFiche,
  teacherContractStarter,
  payslipStarter,
];
