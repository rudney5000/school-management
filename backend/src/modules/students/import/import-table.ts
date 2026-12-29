/**
 * Reads the list a school keeps its students in: finds the columns by the words schools use for
 * them, and turns each cell into what the student record holds. Pure functions: nothing here
 * touches the database.
 */

export type Field =
  | 'lastName'
  | 'postName'
  | 'firstName'
  | 'gender'
  | 'dateOfBirth'
  | 'birthPlace'
  | 'matricule'
  | 'nationality'
  | 'regime'
  | 'stateAssigned'
  | 'email'
  | 'phone'
  | 'address'
  | 'className'
  | 'enrollmentDate';

/** Without these four a student cannot be created. */
export const REQUIRED_FIELDS: readonly Field[] = ['lastName', 'firstName', 'gender', 'dateOfBirth'];

/** Letters without accents, case or punctuation: "Né(e) le" and "ne e le" are the same words. */
export const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const HEADER_WORDS: Record<Field, string[]> = {
  lastName: ['nom', 'noms', 'nom de famille', 'nom famille', 'last name', 'lastname', 'surname'],
  postName: ['postnom', 'post nom', 'postnoms', 'middle name'],
  firstName: ['prenom', 'prenoms', 'first name', 'firstname', 'given name'],
  gender: ['sexe', 'genre', 'gender', 'sex'],
  dateOfBirth: [
    'date de naissance',
    'date naissance',
    'date de naiss',
    'naissance',
    'ne le',
    'ne e le',
    'nee le',
    'date of birth',
    'birth date',
    'birthdate',
    'dob',
  ],
  birthPlace: [
    'lieu de naissance',
    'lieu naissance',
    'lieu',
    'ne a',
    'ne e a',
    'place of birth',
    'birth place',
    'birthplace',
  ],
  nationality: ['nationalite', 'nationality', 'pays'],
  regime: ['regime', 'internat', 'regime scolaire', 'boarding'],
  stateAssigned: ['affecte', 'affecte e', 'affectation', 'affecte par l etat', 'state assigned'],
  matricule: [
    'matricule',
    'n matricule',
    'no matricule',
    'numero matricule',
    'numero de matricule',
    'student id',
    'student number',
  ],
  email: ['email', 'e mail', 'mail', 'courriel', 'adresse email', 'adresse mail', 'adresse e mail'],
  phone: [
    'telephone',
    'tel',
    'phone',
    'mobile',
    'portable',
    'contact',
    'numero de telephone',
    'n tel',
    'gsm',
  ],
  address: ['adresse', 'address', 'domicile', 'residence', 'adresse physique'],
  className: ['classe', 'class', 'salle'],
  enrollmentDate: [
    'date d inscription',
    'date inscription',
    'inscription',
    'date d admission',
    'enrollment date',
    'date of enrollment',
  ],
};

const FIELD_OF = new Map<string, Field>(
  (Object.entries(HEADER_WORDS) as Array<[Field, string[]]>).flatMap(([field, words]) =>
    words.map((word) => [word, field] as const),
  ),
);

export interface Column {
  index: number;
  header: string;
  /** What the column holds, or null when it is not one this import reads. */
  field: Field | null;
}

/** Which column holds which field; the first of two columns with the same words wins. */
export function mapColumns(headers: readonly string[]): Column[] {
  const taken = new Set<Field>();
  return headers.map((header, index) => {
    const field = FIELD_OF.get(fold(header)) ?? null;
    if (field && taken.has(field)) return { index, header, field: null };
    if (field) taken.add(field);
    return { index, header, field };
  });
}

export const missingFields = (columns: readonly Column[]): Field[] =>
  REQUIRED_FIELDS.filter((field) => !columns.some((column) => column.field === field));

/** A table from CSV text: the delimiter (`;`, `,` or tab) is the one the first line uses most. */
export function parseCsv(text: string): { headers: string[]; rows: string[][] } {
  const source = text.replace(/^\uFEFF/, '');
  const firstLine = source.split(/\r?\n/, 1)[0] ?? '';
  const outsideQuotes = firstLine.replace(/"[^"]*"/g, '');
  const delimiter = ([';', ',', '\t'] as const)
    .map((candidate) => ({ candidate, count: outsideQuotes.split(candidate).length - 1 }))
    .sort((a, b) => b.count - a.count)[0]!.candidate;

  const lines: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endCell = () => {
    row.push(cell);
    cell = '';
  };
  const endRow = () => {
    endCell();
    if (row.some((value) => value.trim() !== '')) lines.push(row);
    row = [];
  };

  for (let i = 0; i < source.length; i++) {
    const char = source[i]!;
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === delimiter) endCell();
    else if (char === '\n') endRow();
    else if (char !== '\r') cell += char;
  }
  if (cell !== '' || row.length > 0) endRow();

  const [headers = [], ...rows] = lines;
  return { headers: headers.map((header) => header.trim()), rows };
}

const GENDERS: Record<string, 'male' | 'female'> = {
  m: 'male',
  masculin: 'male',
  garcon: 'male',
  g: 'male',
  h: 'male',
  homme: 'male',
  male: 'male',
  f: 'female',
  feminin: 'female',
  fille: 'female',
  femme: 'female',
  female: 'female',
};

export const parseGender = (value: string): 'male' | 'female' | null =>
  GENDERS[fold(value)] ?? null;

const REGIMES: Record<string, 'day' | 'boarding' | 'half_boarding'> = {
  externe: 'day',
  externes: 'day',
  e: 'day',
  day: 'day',
  interne: 'boarding',
  internes: 'boarding',
  i: 'boarding',
  boarding: 'boarding',
  boarder: 'boarding',
  'demi pensionnaire': 'half_boarding',
  'demi pension': 'half_boarding',
  dp: 'half_boarding',
  'half boarding': 'half_boarding',
};

/** Externe, Interne or Demi-pensionnaire, as schools write them; null when it is none of them. */
export const parseRegime = (value: string): 'day' | 'boarding' | 'half_boarding' | null =>
  REGIMES[fold(value)] ?? null;

const YES_NO: Record<string, boolean> = {
  oui: true,
  o: true,
  yes: true,
  y: true,
  true: true,
  '1': true,
  non: false,
  n: false,
  no: false,
  false: false,
  '0': false,
};

/** Oui / Non, as schools write them; null when it is neither. */
export const parseYesNo = (value: string): boolean | null => YES_NO[fold(value)] ?? null;

const pad = (n: number) => String(n).padStart(2, '0');

/** A real calendar day, or null: 31/02 is not a date. */
function isoDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  const real =
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return real ? `${year}-${pad(month)}-${pad(day)}` : null;
}

/**
 * A date as schools write it, as `YYYY-MM-DD`: day first (12/03/2011, 12-03-2011, 12.03.2011), or
 * year first (2011-03-12), or the number a spreadsheet keeps a date as. A year with two digits
 * is the 2000s up to this year, else the 1900s.
 */
export function parseDate(value: string, today = new Date()): string | null {
  const text = value.trim();
  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text);
  if (match) return isoDate(Number(match[1]), Number(match[2]), Number(match[3]));

  match = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2}|\d{4})$/.exec(text);
  if (match) {
    let year = Number(match[3]);
    if (match[3]!.length === 2) year += year <= today.getUTCFullYear() % 100 ? 2000 : 1900;
    return isoDate(year, Number(match[2]), Number(match[1]));
  }

  // A spreadsheet date as a number of days since 1899-12-30.
  if (/^\d{5}$/.test(text)) {
    const date = new Date(Date.UTC(1899, 11, 30) + Number(text) * 86_400_000);
    return isoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  }
  return null;
}

/** A birth date a student can have: from 2 to 30 years old. */
export function isPlausibleBirthDate(iso: string, today = new Date()): boolean {
  const [year, month, day] = iso.split('-').map(Number) as [number, number, number];
  let age = today.getUTCFullYear() - year;
  if (
    today.getUTCMonth() + 1 < month ||
    (today.getUTCMonth() + 1 === month && today.getUTCDate() < day)
  ) {
    age -= 1;
  }
  return age >= 2 && age <= 30;
}

/** A phone number without the spaces and dots people write it with, or null when it is not one. */
export function parsePhone(value: string): string | null {
  const cleaned = value.replace(/[\s.\-()]/g, '');
  return /^\+?\d{5,19}$/.test(cleaned) ? cleaned : null;
}
