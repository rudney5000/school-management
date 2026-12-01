import { sql } from 'drizzle-orm';
import {
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { academicPeriods } from './academicPeriod';
import { documentTemplates, issuedDocuments } from './documents';
import { students } from './students';
import { subSchools } from './subSchool';

/** The templates a school lets students and parents ask for. None by default. */
export const documentRequestableTemplates = pgTable(
  'document_requestable_templates',
  {
    subSchoolId: uuid('sub_school_id')
      .notNull()
      .references(() => subSchools.id, { onDelete: 'cascade' }),
    templateId: uuid('template_id')
      .notNull()
      .references(() => documentTemplates.id, { onDelete: 'cascade' }),
  },
  (t) => ({ pk: primaryKey({ columns: [t.subSchoolId, t.templateId] }) }),
);

export const DOCUMENT_REQUEST_STATUSES = ['pending', 'issued', 'rejected', 'cancelled'] as const;

/** A document a student or a parent asked the school for. */
export const documentRequests = pgTable(
  'document_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    subSchoolId: uuid('sub_school_id')
      .notNull()
      .references(() => subSchools.id, { onDelete: 'cascade' }),
    studentId: uuid('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    templateId: uuid('template_id')
      .notNull()
      .references(() => documentTemplates.id, { onDelete: 'cascade' }),
    /** Report cards only: the period asked for. */
    academicPeriodId: uuid('academic_period_id').references(() => academicPeriods.id, {
      onDelete: 'cascade',
    }),
    note: text('note'),
    status: varchar('status', { length: 16, enum: DOCUMENT_REQUEST_STATUSES })
      .notNull()
      .default('pending'),
    /**
     * No foreign key on who asked or who handled it: a family's account may exist
     * in the cloud only, and the request travels to the school's server (ADR-012).
     */
    requestedBy: uuid('requested_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    /** Set while a document is being issued for it, so two people do not answer it twice. */
    claimedAt: timestamp('claimed_at', { withTimezone: true }),
    handledBy: uuid('handled_by'),
    handledAt: timestamp('handled_at', { withTimezone: true }),
    rejectionReason: text('rejection_reason'),
    issuedDocumentId: uuid('issued_document_id').references(() => issuedDocuments.id, {
      onDelete: 'restrict',
    }),
  },
  (t) => ({
    bySchool: index('idx_document_requests_school').on(t.subSchoolId, t.status, t.createdAt),
    byStudent: index('idx_document_requests_student').on(t.studentId, t.createdAt),
    /** One waiting request for a given document, however many accounts ask. */
    onePending: uniqueIndex('uq_document_requests_pending')
      .on(
        t.studentId,
        t.templateId,
        sql`coalesce(${t.academicPeriodId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
      )
      .where(sql`${t.status} = 'pending'`),
  }),
);
