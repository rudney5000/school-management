import {
  pgTable,
  uuid,
  decimal,
  timestamp,
  text,
  index,
  check,
  varchar,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { relations } from 'drizzle-orm';
import { students } from './students';
import { paymentMethodEnum, paymentStatusEnum, paymentTypeEnum, payrollStatusEnum } from './enums';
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

export const payrolls = pgTable(
  'payrolls',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workerId: uuid('worker_id').references(() => workers.id, { onDelete: 'restrict' }),
    teacherId: uuid('teacher_id').references(() => teachers.id, { onDelete: 'restrict' }),
    amount: decimal('amount', { precision: 10, scale: 2 }).notNull(),
    periodStart: timestamp('period_start').notNull(),
    periodEnd: timestamp('period_end').notNull(),
    status: payrollStatusEnum('status').notNull().default('PENDING'),
    paidAt: timestamp('paid_at'),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => ({
    idx_payrolls_worker: index('idx_payrolls_worker').on(table.workerId),
    idx_payrolls_teacher: index('idx_payrolls_teacher').on(table.teacherId),
    idx_payrolls_status: index('idx_payrolls_status').on(table.status),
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
