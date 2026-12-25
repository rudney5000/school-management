import { check, decimal, index, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { feeAudienceEnum, feeFrequencyEnum } from './enums';
import { sql } from 'drizzle-orm';
import { academicPeriods } from './academicPeriod';
import { classes } from './classes';
import { currencies } from './currencies';
import { subSchools } from './subSchool';

/**
 * What a class owes: one line per fee (school fees, registration, exam…), set by the director.
 * A student owes the lines of the classes they are enrolled in; what they paid is in `payments`.
 */
export const classFees = pgTable(
  'class_fees',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    subSchoolId: uuid('sub_school_id')
      .notNull()
      .references(() => subSchools.id, { onDelete: 'cascade' }),
    classId: uuid('class_id')
      .notNull()
      .references(() => classes.id, { onDelete: 'cascade' }),
    /** The term the line is due for; none for a fee of the whole year. */
    academicPeriodId: uuid('academic_period_id').references(() => academicPeriods.id, {
      onDelete: 'set null',
    }),
    label: varchar('label', { length: 100 }).notNull(),
    frequency: feeFrequencyEnum('frequency').notNull().default('YEARLY'),
    /** Whom the line is asked from: everyone, the new students, or the ones coming back. */
    audience: feeAudienceEnum('audience').notNull().default('ALL'),
    amount: decimal('amount', { precision: 12, scale: 2 }).notNull(),
    /**
     * What the amount is in. None only for a school whose country has no currency of its own in
     * the catalogue: its amounts are then in the currency its documents write (`country-profile`).
     */
    currencyId: uuid('currency_id').references(() => currencies.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    idx_class_fees_class: index('idx_class_fees_class').on(table.classId),
    ck_class_fees_amount: check('ck_class_fees_amount', sql`${table.amount} > 0`),
  }),
);
