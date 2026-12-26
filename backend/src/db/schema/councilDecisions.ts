import {
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { academicPeriods } from './academicPeriod';
import { students } from './students';
import { subSchools } from './subSchool';
import { users } from './users';

/**
 * What the class council decided about a student for a term: the wording the school prints on the
 * report card ("Admise", "Redouble"…), and a remark of the council. One per student and term.
 */
export const councilDecisions = pgTable(
  'council_decisions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    subSchoolId: uuid('sub_school_id')
      .notNull()
      .references(() => subSchools.id, { onDelete: 'cascade' }),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    academicPeriodId: uuid('academic_period_id')
      .notNull()
      .references(() => academicPeriods.id, { onDelete: 'cascade' }),
    /**
     * As the school writes it: it is printed as it stands. Empty when the council only recorded the
     * conduct of the term below, which is not a decision about the year.
     */
    decision: varchar('decision', { length: 100 }).notNull(),
    remark: text('remark'),
    /** The honour of the term, as the school writes it ("Tableau d'honneur + Félicitations"). */
    distinction: varchar('distinction', { length: 100 }),
    /** The conduct of the term, as the council counted it. */
    warnings: integer('warnings').notNull().default(0),
    reprimands: integer('reprimands').notNull().default(0),
    exclusionDays: integer('exclusion_days').notNull().default(0),
    decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
    decidedAt: timestamp('decided_at').notNull().defaultNow(),
  },
  (table) => ({
    uq_council_student_period: unique('uq_council_student_period').on(
      table.studentId,
      table.academicPeriodId,
    ),
    idx_council_period: index('idx_council_period').on(table.academicPeriodId),
  }),
);
