/**
 * The levels of a school system, in the order a student goes through them, by country. The year-end
 * promotion uses them to propose the class that follows. A level is how a class is labelled in its
 * `gradeLevel`, which is free text: each level lists the other ways people write it.
 */
type Level = { label: string; aliases?: string[] };

const ordinal = (n: number) => (n === 1 ? `${n}ère` : `${n}ème`);

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

/**
 * Congo-Brazzaville: primary school (CP1 to CM2), collège (6ème to 3ème), then lycée (2nde to
 * Terminale).
 */
const CONGO: Level[] = [
  { label: 'CP1' },
  { label: 'CP2' },
  { label: 'CE1' },
  { label: 'CE2' },
  { label: 'CM1' },
  { label: 'CM2' },
  { label: '6ème' },
  { label: '5ème' },
  { label: '4ème' },
  { label: '3ème' },
  { label: '2nde', aliases: ['Seconde'] },
  { label: '1ère', aliases: ['Première'] },
  { label: 'Terminale', aliases: ['Tle'] },
];

/**
 * DRC: six years of primary school, then six of secondary school. The 7th and 8th years of the
 * basic education are the 1st and 2nd years of secondary school.
 */
const DRC: Level[] = [
  ...range(1, 6).map((n) => ({
    label: `${ordinal(n)} année primaire`,
    aliases: [`Primaire ${n}`, `${ordinal(n)} primaire`],
  })),
  ...range(1, 6).map((n) => ({
    label: `${ordinal(n)} année secondaire`,
    aliases: [
      `Secondaire ${n}`,
      `${ordinal(n)} secondaire`,
      ...(n === 1 ? ['7ème année'] : n === 2 ? ['8ème année'] : []),
    ],
  })),
];

/**
 * Guinea: six years of primary school (1ère to 6ème année, also written CP1 to CM2), four of
 * collège (7ème to 10ème année), then the lycée (11ème, 12ème année and Terminale). A class of the
 * lycée written with its section ("Terminale SM") is not in the ladder, and proposes nothing.
 */
const GUINEA: Level[] = [
  ...['CP1', 'CP2', 'CE1', 'CE2', 'CM1', 'CM2'].map((cycle, i) => ({
    label: `${ordinal(i + 1)} année`,
    aliases: [cycle, `${ordinal(i + 1)} année primaire`],
  })),
  ...range(7, 10).map((n) => ({ label: `${n}ème année`, aliases: [`${n}e`, `${n}ème`] })),
  { label: '11ème année', aliases: ['11e', '11ème'] },
  { label: '12ème année', aliases: ['12e', '12ème'] },
  { label: 'Terminale', aliases: ['Tle'] },
];

const LADDERS: Record<string, Level[]> = { COG: CONGO, COD: DRC, GIN: GUINEA };

/** `1ère Année Secondaire`, `1e secondaire` and `Secondaire 1`'s cousins all become comparable. */
const keyOf = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/(\d)(?:eme|ere|er|re|nde|de|e)/g, '$1')
    .replace(/annee/g, '');

const indexed = new Map(
  Object.entries(LADDERS).map(([country, levels]) => [
    country,
    levels.map((level) => ({
      label: level.label,
      keys: new Set([level.label, ...(level.aliases ?? [])].map(keyOf)),
    })),
  ]),
);

/** Where a written level stands in the ladder of a country, or -1 when it is not in it. */
const positionOf = (countryCode: string, gradeLevel: string | null): number => {
  const levels = indexed.get(countryCode);
  if (!levels || !gradeLevel) return -1;
  const key = keyOf(gradeLevel);
  return levels.findIndex((level) => level.keys.has(key));
};

/** The level that follows `gradeLevel` in the school system of `countryCode`, if it is known. */
export function nextLevelOf(countryCode: string, gradeLevel: string | null): string | null {
  const at = positionOf(countryCode, gradeLevel);
  return at === -1 ? null : (indexed.get(countryCode)![at + 1]?.label ?? null);
}

/** Whether nothing follows this level in the school system (the last year of the lycée, say). */
export function isLastLevel(countryCode: string, gradeLevel: string | null): boolean {
  const at = positionOf(countryCode, gradeLevel);
  return at !== -1 && at === indexed.get(countryCode)!.length - 1;
}

type ClassLevel = { id: string; name: string; gradeLevel: string | null; series?: string | null };

/** A series compared the way it is read: without spaces or case (`SM`, ` sm `). */
const seriesKey = (series: string | null | undefined): string =>
  (series ?? '').replace(/\s+/g, '').toLowerCase();

/** The section of a class when its name ends with one letter: `1ère Année Secondaire A` → `A`. */
const sectionOf = (name: string): string | null =>
  /(?:^|\s)([A-Za-z])$/.exec(name.trim())?.[1]?.toUpperCase() ?? null;

/**
 * The class of the next level a class moves up to. A class with a series goes to the class of the
 * same series: a class of another series is not a candidate, since a pupil of series C does not
 * move to series D. With several classes left at that level, the one of the same section (A to A);
 * when that cannot be told, none rather than a guess.
 */
export function nextClassOf<T extends ClassLevel>(
  countryCode: string,
  current: ClassLevel,
  classes: T[],
): T | null {
  const at = positionOf(countryCode, current.gradeLevel);
  if (at === -1 || at + 1 >= indexed.get(countryCode)!.length) return null;

  const wanted = seriesKey(current.series);
  const candidates = classes.filter(
    (klass) =>
      klass.id !== current.id &&
      positionOf(countryCode, klass.gradeLevel) === at + 1 &&
      // A class with no series is open to every one; one with a series is for that series only.
      (!wanted || !seriesKey(klass.series) || seriesKey(klass.series) === wanted),
  );
  if (candidates.length <= 1) return candidates[0] ?? null;

  const section = sectionOf(current.name);
  const same = candidates.filter((klass) => section && sectionOf(klass.name) === section);
  return same.length === 1 ? same[0]! : null;
}
