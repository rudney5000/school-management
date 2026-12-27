import type { LayoutBlock } from './layout';

/** Blocks the "Insert" menu offers, in menu order. */
export const INSERTABLE_BLOCKS = [
  'header',
  'title',
  'infoGrid',
  'panels',
  'table',
  'image',
  'gradesTable',
  'signatures',
  'qrVerify',
  'spacer',
  'watermark',
] as const;

export type InsertableBlock = (typeof INSERTABLE_BLOCKS)[number];

/**
 * A new block, ready to print. Its texts are the wording of school papers,
 * in French: the school rewords them in the block's settings.
 */
/** The types a school keeps one template of: the person issuing names no template. */
export const SINGLE_TEMPLATE_TYPES = [
  'bulletin',
  'enrollment',
  'teacher_contract',
  'payslip',
  'results_summary',
] as const;
export type SingleTemplateType = (typeof SINGLE_TEMPLATE_TYPES)[number];
export const isSingleTemplateType = (type: string): type is SingleTemplateType =>
  (SINGLE_TEMPLATE_TYPES as readonly string[]).includes(type);

export function newBlock(type: InsertableBlock, documentType: string): LayoutBlock {
  const bulletin = documentType === 'bulletin';
  const enrollment = documentType === 'enrollment';
  const contract = documentType === 'teacher_contract';
  switch (type) {
    case 'header':
      return {
        type: 'header',
        align: 'center',
        band: false,
        lines: [
          { text: '{{school.country|upper}}', size: 8 },
          { text: '{{school.ministry}}', size: 7.5 },
          { text: '{{school.name|upper}}', size: 14, bold: true },
          ...(bulletin
            ? [{ text: '{{period.name}} — {{period.schoolYear}}', size: 10, color: 'accent' }]
            : enrollment
              ? [
                  {
                    text: "FICHE D'INSCRIPTION — {{enrollment.schoolYear}}",
                    size: 10,
                    color: 'accent',
                  },
                ]
              : contract
                ? [
                    {
                      text: "CONTRAT D'ENSEIGNANT — {{contract.schoolYear}}",
                      size: 10,
                      color: 'accent',
                    },
                  ]
                : []),
        ],
      };
    case 'title':
      return {
        type: 'title',
        text: bulletin
          ? 'BULLETIN SCOLAIRE'
          : enrollment
            ? "FICHE D'INSCRIPTION"
            : contract
              ? "CONTRAT D'ENGAGEMENT D'ENSEIGNANT"
              : 'TITRE',
        size: 16,
        align: 'center',
      };
    case 'infoGrid':
      return bulletin
        ? {
            type: 'infoGrid',
            columns: 2,
            band: false,
            items: [
              { label: 'Élève', value: '{{student.fullName}}' },
              { label: 'Classe', value: '{{class.name}}' },
              { label: 'Né(e) le', value: '{{student.birthDate|date|default:—}}' },
              { label: 'Matricule', value: '{{student.matricule|default:—}}' },
            ],
          }
        : enrollment
          ? {
              type: 'infoGrid',
              columns: 2,
              band: false,
              items: [
                { label: 'Élève', value: '{{student.fullName}}' },
                { label: 'Classe', value: '{{class.name}}' },
                { label: 'Né(e) le', value: '{{student.birthDate|date|default:—}}' },
                { label: 'Date d’inscription', value: '{{enrollment.date|date}}' },
              ],
            }
          : contract
            ? {
                type: 'infoGrid',
                columns: 2,
                band: false,
                items: [
                  { label: 'Enseignant', value: '{{teacher.fullName}}' },
                  { label: 'Type de contrat', value: '{{contract.typeLabel}}' },
                  { label: 'Début', value: '{{contract.hireDate|date}}' },
                  { label: 'Fin', value: '{{contract.endDate|date|default:—}}' },
                ],
              }
            : {
                type: 'infoGrid',
                columns: 2,
                band: false,
                items: [
                  { label: 'École', value: '{{school.name}}' },
                  { label: 'N°', value: '{{document.number}}' },
                ],
              };
    case 'gradesTable':
      return {
        type: 'gradesTable',
        columns: ['course', 'score', 'max', 'coefficient', 'points'],
        showTotals: true,
        showRank: true,
      };
    case 'signatures':
      return {
        type: 'signatures',
        place: 'Fait à {{school.city}}, le {{document.issuedAt|date}}',
        slots: bulletin
          ? [{ role: 'Le Titulaire' }, { role: "Le Chef d'établissement" }]
          : enrollment
            ? [{ role: '{{document.signerTitle}}', name: '{{document.signerName}}' }]
            : contract
              ? [
                  { role: '{{document.signerTitle}}', name: '{{document.signerName}}' },
                  { role: "L'enseignant(e)" },
                ]
              : [{ role: "Le Chef d'établissement" }],
      };
    case 'qrVerify':
      return { type: 'qrVerify', position: 'bottom-left', size: 22 };
    case 'table':
      return {
        type: 'table',
        source: 'rows',
        columns: [
          { header: 'Cours', path: 'course', width: 3 },
          { header: 'Note', path: 'score', format: 'number|default:—', align: 'right' },
          { header: 'Maximum', path: 'max', align: 'right' },
        ],
      };
    case 'panels':
      return bulletin
        ? {
            type: 'panels',
            gap: 3,
            panels: [
              {
                title: 'DÉCISIONS DU CONSEIL DE CLASSE',
                titleStyle: 'dark',
                rounded: true,
                rows: [
                  { kind: 'field', label: 'Absences', value: '—' },
                  { kind: 'field', label: 'Retards', value: '—' },
                  { kind: 'field', label: 'Avertissements', value: '—' },
                ],
              },
              {
                title: 'MENTION',
                titleStyle: 'dark',
                rounded: true,
                rows: [
                  { kind: 'field', label: 'Rang', value: '{{rank.position}}/{{rank.of}}' },
                  { kind: 'pill', text: '{{mention|default:—}}' },
                ],
              },
            ],
          }
        : {
            type: 'panels',
            gap: 3,
            panels: [
              {
                title: 'TITRE',
                titleStyle: 'dark',
                rounded: true,
                rows: [{ kind: 'field', label: 'Libellé', value: '—' }],
              },
              {
                title: 'TITRE',
                titleStyle: 'light',
                rounded: true,
                rows: [{ kind: 'text', text: 'Texte' }],
              },
            ],
          };
    // No picture yet: the settings open at once and the block is dropped if none is chosen.
    case 'image':
      return { type: 'image', width: 40, align: 'center' };
    case 'spacer':
      return { type: 'spacer', height: 6 };
    case 'watermark':
      return { type: 'watermark', text: 'ORIGINAL', opacity: 0.08 };
  }
}

/** A bulletin started from an empty page: the grades table it cannot be published without. */
export const blankBulletinLayout = () => ({
  format: 1,
  page: { size: 'A4', orientation: 'portrait' },
  theme: { font: 'NotoSans', fontSize: 10 },
  blocks: [
    newBlock('header', 'bulletin'),
    newBlock('infoGrid', 'bulletin'),
    newBlock('gradesTable', 'bulletin'),
    newBlock('signatures', 'bulletin'),
  ],
});

/** A fiche d'inscription started from an empty page: the blocks it cannot be published without. */
export const blankEnrollmentLayout = () => ({
  format: 1,
  page: { size: 'A4', orientation: 'portrait' },
  theme: { font: 'NotoSans', fontSize: 10 },
  blocks: [
    newBlock('header', 'enrollment'),
    newBlock('infoGrid', 'enrollment'),
    newBlock('signatures', 'enrollment'),
  ],
});

/** A teacher contract started from an empty page: the blocks it cannot be published without. */
export const blankTeacherContractLayout = () => ({
  format: 1,
  page: { size: 'A4', orientation: 'portrait' },
  theme: { font: 'NotoSans', fontSize: 10 },
  blocks: [
    newBlock('header', 'teacher_contract'),
    newBlock('infoGrid', 'teacher_contract'),
    newBlock('signatures', 'teacher_contract'),
  ],
});
