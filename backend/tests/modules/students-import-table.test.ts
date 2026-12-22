import { describe, expect, it } from 'vitest';
import {
  fold,
  isPlausibleBirthDate,
  mapColumns,
  missingFields,
  parseCsv,
  parseDate,
  parseGender,
  parsePhone,
} from '@/modules/students/import/import-table';

const TODAY = new Date('2026-12-22T00:00:00Z');

describe('the columns of a school list', () => {
  it('are found by the words schools use, in French or English, with or without accents', () => {
    const columns = mapColumns([
      'N°',
      'Noms',
      'Post-nom',
      'Prénom',
      'SEXE',
      'Né(e) le',
      'Lieu de naissance',
      'E-mail',
      'Téléphone',
      'Adresse',
      'Classe',
      "Date d'inscription",
    ]);

    expect(columns.map((c) => c.field)).toEqual([
      null,
      'lastName',
      'postName',
      'firstName',
      'gender',
      'dateOfBirth',
      'birthPlace',
      'email',
      'phone',
      'address',
      'className',
      'enrollmentDate',
    ]);
    expect(
      mapColumns(['Last name', 'First name', 'Gender', 'Date of birth']).map((c) => c.field),
    ).toEqual(['lastName', 'firstName', 'gender', 'dateOfBirth']);
  });

  it('take the first of two columns that mean the same, and leave the others alone', () => {
    const columns = mapColumns(['Nom', 'Nom', 'Prénom', 'Remarques']);

    expect(columns.map((c) => c.field)).toEqual(['lastName', null, 'firstName', null]);
  });

  it('say which of the four needed ones are missing', () => {
    expect(missingFields(mapColumns(['Nom', 'Prénom']))).toEqual(['gender', 'dateOfBirth']);
    expect(missingFields(mapColumns(['Nom et prénom', 'Sexe', 'Date de naissance']))).toEqual([
      'lastName',
      'firstName',
    ]);
    expect(missingFields(mapColumns(['Nom', 'Prénom', 'Sexe', 'Date de naissance']))).toEqual([]);
  });

  it('ignore case, accents and punctuation', () => {
    expect(fold("  Né(e) À L'ÉCOLE  ")).toBe('ne e a l ecole');
  });
});

describe('a CSV file', () => {
  it('is read with the delimiter its first line uses', () => {
    expect(parseCsv('Nom;Prénom\nMukendi;Grace\nKabila;Marie').rows).toEqual([
      ['Mukendi', 'Grace'],
      ['Kabila', 'Marie'],
    ]);
    expect(parseCsv('Nom,Prénom\nMukendi,Grace').headers).toEqual(['Nom', 'Prénom']);
    expect(parseCsv('Nom\tPrénom\nMukendi\tGrace').rows).toEqual([['Mukendi', 'Grace']]);
  });

  it('keeps quoted delimiters, doubled quotes and line breaks, and drops the byte order mark', () => {
    const table = parseCsv('﻿Nom;Remarque\r\n"Ngoy; fils";"Il dit ""oui""\nlà"\r\n');

    expect(table.headers).toEqual(['Nom', 'Remarque']);
    expect(table.rows).toEqual([['Ngoy; fils', 'Il dit "oui"\nlà']]);
  });

  it('skips empty lines and reads a last line without a line break', () => {
    expect(parseCsv('Nom;Prénom\n\n;\nMukendi;Grace').rows).toEqual([['Mukendi', 'Grace']]);
  });

  it('is empty when there is nothing', () => {
    expect(parseCsv('')).toEqual({ headers: [], rows: [] });
  });
});

describe('a date of birth', () => {
  it.each([
    ['12/03/2011', '2011-03-12'],
    ['12-03-2011', '2011-03-12'],
    ['12.03.2011', '2011-03-12'],
    ['2011-03-12', '2011-03-12'],
    ['2011/3/2', '2011-03-02'],
    ['1/2/2011', '2011-02-01'],
    ['12/03/11', '2011-03-12'],
    ['12/03/98', '1998-03-12'],
    ['40614', '2011-03-12'],
  ])('reads %s as %s', (text, iso) => {
    expect(parseDate(text, TODAY)).toBe(iso);
  });

  it.each(['31/02/2011', '2011-13-01', '12 mars 2011', 'hier', '', '12/2011', '12/03/20111'])(
    'refuses %j',
    (text) => {
      expect(parseDate(text, TODAY)).toBeNull();
    },
  );

  it('is a day first: 03/04/2011 is the 3rd of April', () => {
    expect(parseDate('03/04/2011', TODAY)).toBe('2011-04-03');
  });

  it('is plausible for a student from 2 to 30 years old', () => {
    expect(isPlausibleBirthDate('2011-03-12', TODAY)).toBe(true);
    expect(isPlausibleBirthDate('2024-12-22', TODAY)).toBe(true);
    expect(isPlausibleBirthDate('2024-12-23', TODAY)).toBe(false);
    // 30 until the day before the 31st birthday.
    expect(isPlausibleBirthDate('1995-12-23', TODAY)).toBe(true);
    expect(isPlausibleBirthDate('1995-12-22', TODAY)).toBe(false);
    expect(isPlausibleBirthDate('1911-03-12', TODAY)).toBe(false);
    expect(isPlausibleBirthDate('2031-03-12', TODAY)).toBe(false);
  });
});

describe('the sex of a student', () => {
  it.each([
    ['M', 'male'],
    ['Masculin', 'male'],
    ['garçon', 'male'],
    ['H', 'male'],
    ['F', 'female'],
    ['féminin', 'female'],
    ['Fille', 'female'],
    ['FEMME', 'female'],
    ['male', 'male'],
  ])('reads %s as %s', (text, gender) => {
    expect(parseGender(text)).toBe(gender);
  });

  it.each(['', 'x', 'masc', 'enfant'])('refuses %j', (text) => {
    expect(parseGender(text)).toBeNull();
  });
});

describe('a phone number', () => {
  it('loses the spaces, dots and dashes people write it with', () => {
    expect(parsePhone('+242 06 123-45.67')).toBe('+242061234567');
    expect(parsePhone('(0243) 81 111 2222')).toBe('0243811112222');
  });

  it.each(['abc', '12', '+', '06 123 45 67 89 01 23 45 67 89 0'])('refuses %j', (text) => {
    expect(parsePhone(text)).toBeNull();
  });
});
