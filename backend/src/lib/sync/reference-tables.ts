import type { PgTable } from 'drizzle-orm/pg-core';
import { cities, countries, departments, districts, schools, subSchools } from '@/db/schema';

/**
 * The reference data the cloud writes and a school's server only receives
 * (ADR-011, family 2). Document templates are not sent yet: their files need a
 * transfer of their own. Each of these has a journal trigger (migration 0027).
 */
export const REFERENCE_TABLES: Record<string, PgTable> = {
  countries,
  departments,
  cities,
  districts,
  schools,
  sub_schools: subSchools,
};
