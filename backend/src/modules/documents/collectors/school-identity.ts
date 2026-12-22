import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { cities, countries, departments, districts, schools, subSchools } from '@/db/schema';
import { countryProfile } from './country-profile';

/**
 * What a document prints about its school, all of it from what was given when
 * the school was registered.
 */
export async function schoolIdentity(subSchoolId: string) {
  const [row] = await db
    .select({
      name: subSchools.name,
      code: subSchools.code,
      city: cities.name,
      countryCode: countries.code,
      countryName: countries.name,
      color: subSchools.themeColor,
    })
    .from(subSchools)
    .innerJoin(schools, eq(schools.id, subSchools.schoolId))
    .innerJoin(districts, eq(districts.id, schools.districtId))
    .innerJoin(cities, eq(cities.id, districts.cityId))
    .innerJoin(departments, eq(departments.id, cities.departmentId))
    .innerJoin(countries, eq(countries.id, departments.countryId))
    .where(eq(subSchools.id, subSchoolId));
  if (!row) return undefined;

  const { countryCode, countryName, color, ...school } = row;
  return {
    ...school,
    ...countryProfile(countryCode, countryName),
    // A campus that kept the default colour has none to print.
    ...(color ? { color } : {}),
  };
}
