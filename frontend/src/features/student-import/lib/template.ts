import { downloadCsv } from '@shared/lib';

/** A model file to fill in: the columns the import reads, and one example line. */
export function downloadTemplate(locale: string): void {
  const english = locale === 'en';
  const rows: string[][] = english
    ? [
        [
          'Last name',
          'First name',
          'Gender',
          'Date of birth',
          'Place of birth',
          'Class',
          'Phone',
          'Email',
        ],
        ['Mukendi', 'Grace', 'F', '12/03/2012', 'Brazzaville', '6th A', '', ''],
      ]
    : [
        [
          'Nom',
          'Prénom',
          'Sexe',
          'Date de naissance',
          'Lieu de naissance',
          'Classe',
          'Téléphone',
          'Email',
        ],
        ['Mukendi', 'Grace', 'F', '12/03/2012', 'Brazzaville', '6ème A', '', ''],
      ];
  downloadCsv(english ? 'students-model.csv' : 'modele-eleves.csv', rows, locale);
}
