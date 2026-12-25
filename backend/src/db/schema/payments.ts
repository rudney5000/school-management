import {
  pgTable,
  uuid,
  decimal,
  timestamp,
  text,
  index,
  check,
  varchar,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { relations } from 'drizzle-orm';
import { students } from './students';
import { paymentMethodEnum, paymentStatusEnum, paymentTypeEnum, payrollStatusEnum } from './enums';
import { currencies } from './currencies';
import { expenses } from './expenses';
import { subSchools } from './subSchool';
import { users } from './users';
import { workers } from './workers';
import { teachers } from './teacher';

export const payments = pgTable(
  'payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'restrict' }),
    amount: decimal('amount', { precision: 10, scale: 2 }).notNull(),
    /** What the amount is in: the currency of the fee it pays; see `class_fees.currency_id`. */
    currencyId: uuid('currency_id').references(() => currencies.id, { onDelete: 'restrict' }),
    type: paymentTypeEnum('payment_type').notNull(),
    status: paymentStatusEnum('status').notNull().default('PENDING'),
    paymentDate: timestamp('payment_date').notNull().defaultNow(),
    description: text('description'),
    method: paymentMethodEnum('method'),
    /** Who took the money, kept so that a receipt can say it. */
    /** The month a school fee is paid for, `YYYY-MM`; none for a fee of the whole year. */
    feeMonth: varchar('fee_month', { length: 7 }),
    /**
     * The school year (`2026-2027`) a payment of the fees of the whole year is for. None for a
     * month, which carries its year already.
     */
    feeYear: varchar('fee_year', { length: 9 }),
    /** The payments taken at once (several months in one go) share it, and one receipt. */
    batchId: uuid('batch_id'),
    receivedBy: uuid('received_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => ({
    idx_payments_student: index('idx_payments_student').on(table.studentId),
    idx_payments_status: index('idx_payments_status').on(table.status),
    ck_payments_fee_month: check(
      'ck_payments_fee_month',
      sql`${table.feeMonth} IS NULL OR ${table.feeMonth} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`,
    ),
    ck_payments_fee_year: check(
      'ck_payments_fee_year',
      sql`${table.feeYear} IS NULL OR ${table.feeYear} ~ '^[0-9]{4}-[0-9]{4}$'`,
    ),
  }),
);

/**
 * The pay of one person for one month: their base, what is added and taken off, and the net that
 * is paid. Paying it writes an expense of the cash (`expenseId`), so that the journal of the cash
 * has the salaries too. Exactly one of `teacherId` and `workerId` is set.
 */
export const payrolls = pgTable(
  'payrolls',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    subSchoolId: uuid('sub_school_id')
      .notNull()
      .references(() => subSchools.id, { onDelete: 'cascade' }),
    workerId: uuid('worker_id').references(() => workers.id, { onDelete: 'restrict' }),
    teacherId: uuid('teacher_id').references(() => teachers.id, { onDelete: 'restrict' }),
    /** The month it pays, `YYYY-MM`. */
    month: varchar('month', { length: 7 }).notNull(),
    baseAmount: decimal('base_amount', { precision: 12, scale: 2 }).notNull().default('0'),
    bonus: decimal('bonus', { precision: 12, scale: 2 }).notNull().default('0'),
    deduction: decimal('deduction', { precision: 12, scale: 2 }).notNull().default('0'),
    note: text('note'),
    /** The net: base plus bonus less deduction. What is paid. */
    amount: decimal('amount', { precision: 12, scale: 2 }).notNull(),
    /** What the amounts of the line are in; see `class_fees.currency_id`. */
    currencyId: uuid('currency_id').references(() => currencies.id, { onDelete: 'restrict' }),
    periodStart: timestamp('period_start').notNull(),
    periodEnd: timestamp('period_end').notNull(),
    status: payrollStatusEnum('status').notNull().default('PENDING'),
    method: paymentMethodEnum('method'),
    paidAt: timestamp('paid_at'),
    paidBy: uuid('paid_by').references(() => users.id, { onDelete: 'set null' }),
    expenseId: uuid('expense_id').references(() => expenses.id, { onDelete: 'set null' }),
    cancelReason: text('cancel_reason'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => ({
    idx_payrolls_worker: index('idx_payrolls_worker').on(table.workerId),
    idx_payrolls_teacher: index('idx_payrolls_teacher').on(table.teacherId),
    idx_payrolls_status: index('idx_payrolls_status').on(table.status),
    idx_payrolls_school_month: index('idx_payrolls_school_month').on(
      table.subSchoolId,
      table.month,
    ),
    // One line a month and a person; a cancelled line leaves the place free to write it again.
    uq_payrolls_teacher_month: uniqueIndex('uq_payrolls_teacher_month')
      .on(table.subSchoolId, table.month, table.teacherId)
      .where(sql`${table.teacherId} IS NOT NULL AND ${table.status} <> 'CANCELLED'`),
    uq_payrolls_worker_month: uniqueIndex('uq_payrolls_worker_month')
      .on(table.subSchoolId, table.month, table.workerId)
      .where(sql`${table.workerId} IS NOT NULL AND ${table.status} <> 'CANCELLED'`),
    ck_payrolls_one_person: check(
      'ck_payrolls_one_person',
      sql`num_nonnulls(${table.teacherId}, ${table.workerId}) = 1`,
    ),
    ck_payrolls_month: check(
      'ck_payrolls_month',
      sql`${table.month} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`,
    ),
    ck_payrolls_amounts: check(
      'ck_payrolls_amounts',
      sql`${table.baseAmount} >= 0 AND ${table.bonus} >= 0 AND ${table.deduction} >= 0 AND ${table.amount} >= 0`,
    ),
  }),
);

export const paymentsRelations = relations(payments, ({ one }) => ({
  student: one(students, {
    fields: [payments.studentId],
    references: [students.id],
  }),
}));

export const payrollsRelations = relations(payrolls, ({ one }) => ({
  worker: one(workers, {
    fields: [payrolls.workerId],
    references: [workers.id],
  }),
  teacher: one(teachers, {
    fields: [payrolls.teacherId],
    references: [teachers.id],
  }),
}));
