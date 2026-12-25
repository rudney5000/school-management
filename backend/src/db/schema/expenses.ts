import { sql } from 'drizzle-orm';
import {
  check,
  date,
  decimal,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { currencies } from './currencies';
import { expenseCategoryEnum, paymentMethodEnum } from './enums';
import { subSchools } from './subSchool';
import { users } from './users';

/**
 * What a school spends: the other half of its cash journal, whose first half is what it received
 * (`payments`). An expense is never deleted: a mistake is voided, with its reason, and stays.
 */
export const expenses = pgTable(
  'expenses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    subSchoolId: uuid('sub_school_id')
      .notNull()
      .references(() => subSchools.id, { onDelete: 'cascade' }),
    /** The day it was spent, as the school writes it: no time of day, so no time zone. */
    expenseDate: date('expense_date', { mode: 'string' }).notNull(),
    category: expenseCategoryEnum('category').notNull(),
    label: varchar('label', { length: 200 }).notNull(),
    amount: decimal('amount', { precision: 12, scale: 2 }).notNull(),
    /** What the amount is in; see `class_fees.currency_id`. */
    currencyId: uuid('currency_id').references(() => currencies.id, { onDelete: 'restrict' }),
    /** How it was paid out; the cash on hand only follows the cash. */
    method: paymentMethodEnum('method').notNull().default('CASH'),
    payee: varchar('payee', { length: 150 }),
    recordedBy: uuid('recorded_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    voidedAt: timestamp('voided_at'),
    voidedBy: uuid('voided_by').references(() => users.id, { onDelete: 'set null' }),
    voidReason: text('void_reason'),
  },
  (table) => ({
    idx_expenses_school_date: index('idx_expenses_school_date').on(
      table.subSchoolId,
      table.expenseDate,
    ),
    ck_expenses_amount: check('ck_expenses_amount', sql`${table.amount} > 0`),
  }),
);

export const isActiveExpense = () => sql`${expenses.voidedAt} IS NULL`;
