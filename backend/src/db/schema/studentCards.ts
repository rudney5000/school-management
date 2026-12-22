import { index, pgTable, timestamp, uniqueIndex, uuid, varchar } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { students } from './students';
import { subSchools } from './subSchool';
import { users } from './users';

/**
 * A student's school card: one per student and school year. Its id is the secret the QR code
 * carries, so a card can be checked without anything else, and a card that is lost is revoked and
 * replaced by a new one with another id.
 */
export const studentCards = pgTable(
  'student_cards',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    subSchoolId: uuid('sub_school_id')
      .notNull()
      .references(() => subSchools.id, { onDelete: 'cascade' }),
    /** `2026-2027`: the year the card is good for. */
    schoolYear: varchar('school_year', { length: 9 }).notNull(),
    issuedBy: uuid('issued_by').references(() => users.id, { onDelete: 'set null' }),
    issuedAt: timestamp('issued_at').notNull().defaultNow(),
    revokedAt: timestamp('revoked_at'),
  },
  (table) => ({
    idx_student_cards_student: index('idx_student_cards_student').on(table.studentId),
    // A student holds one card at a time for a year: a replacement comes after a revocation.
    idx_student_cards_active: uniqueIndex('idx_student_cards_active')
      .on(table.studentId, table.schoolYear)
      .where(sql`${table.revokedAt} IS NULL`),
  }),
);
