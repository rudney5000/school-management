export interface City {
  name: string;
  communes?: string[];
  quarters?: string[];
}

/** Accents, case and punctuation aside: how two spellings of one name are told. */
export const fold = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, '');

const union = (first: string[] = [], second: string[] = []) => {
  const names = new Map(first.map((name) => [fold(name), name]));
  for (const name of second) if (!names.has(fold(name))) names.set(fold(name), name);
  return [...names.values()].sort((a, b) => a.localeCompare(b, 'fr'));
};

/** Two lists of cities as one, a name spelled two ways offered once, the first list's way. */
export function mergeCities(first: City[], second: City[]): City[] {
  const cities = new Map(first.map((city) => [fold(city.name), city]));
  for (const city of second) {
    const known = cities.get(fold(city.name));
    cities.set(fold(city.name), {
      name: known?.name ?? city.name,
      communes: union(known?.communes, city.communes),
      quarters: union(known?.quarters, city.quarters),
    });
  }
  return [...cities.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}
