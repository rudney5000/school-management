import { eq, isNull, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { db } from '@/db';
import {
  cities,
  countries,
  currencies,
  departments,
  districts,
  schools,
  subSchools,
} from '@/db/schema';
import { schoolIdentity } from '@/modules/documents/collectors/school-identity';

/**
 * The currency of a country, by its ISO 3166-1 alpha-3 code, for the countries the platform
 * serves. It is where a school starts from; the migration that gave the first fee lines their
 * currency (0069) uses the same pairs. A country that is not here has none: its school writes
 * its amounts in the currency of its documents, as before.
 */
const COUNTRY_CURRENCY: Record<string, string> = { COD: 'CDF', COG: 'XAF', GIN: 'GNF' };

/** A currency as an amount shows it. `id` is null for a school that has no catalogue currency. */
export interface CurrencyRef {
  id: string | null;
  code: string;
  symbol: string;
}

export const toRef = (row: typeof currencies.$inferSelect): CurrencyRef => ({
  id: row.id,
  code: row.code,
  symbol: row.symbol,
});

/** Every currency of the catalogue, by id: small, and read once per request. */
export async function catalogueById(): Promise<Map<string, typeof currencies.$inferSelect>> {
  const rows = await db.select().from(currencies);
  return new Map(rows.map((row) => [row.id, row]));
}

/** The currency a campus bills in unless a fee line says another. */
export async function defaultCurrencyOf(subSchoolId: string): Promise<CurrencyRef> {
  const [country] = await db
    .select({ code: countries.code })
    .from(subSchools)
    .innerJoin(schools, eq(schools.id, subSchools.schoolId))
    .innerJoin(districts, eq(districts.id, schools.districtId))
    .innerJoin(cities, eq(cities.id, districts.cityId))
    .innerJoin(departments, eq(departments.id, cities.departmentId))
    .innerJoin(countries, eq(countries.id, departments.countryId))
    .where(eq(subSchools.id, subSchoolId));
  const code = COUNTRY_CURRENCY[country?.code ?? ''];
  if (code) {
    const [row] = await db.select().from(currencies).where(eq(currencies.code, code));
    if (row) return toRef(row);
  }
  return { id: null, code: '', symbol: (await schoolIdentity(subSchoolId))?.currency ?? '' };
}

/** `column` is this currency; for none, the amounts that were never given one. */
export const inCurrency = (column: AnyColumn, currencyId: string | null): SQL =>
  currencyId === null ? isNull(column) : sql`${column} = ${currencyId}`;
