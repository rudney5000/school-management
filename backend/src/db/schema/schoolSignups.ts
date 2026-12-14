import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { schools } from './school';
import { subSchools } from './subSchool';
import { users } from './users';

/**
 * A request to open a school, sent by anyone from the public site. It creates
 * nothing by itself: the platform's super-admin accepts or rejects it. It lives
 * in the cloud only and is never synchronised.
 */
export const schoolSignupRequests = pgTable(
  'school_signup_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Given to the requester, to name their request on the phone. */
    reference: varchar('reference', { length: 12 }).notNull().unique(),
    /** `pending`, `accepted` or `rejected`. */
    status: varchar('status', { length: 10 }).notNull().default('pending'),
    /** `school`, or `higher`: recorded, but not supported yet. */
    establishmentType: varchar('establishment_type', { length: 10 }).notNull(),
    schoolName: varchar('school_name', { length: 255 }).notNull(),
    /** ISO 3166-1 alpha-3, or `OTHER`. */
    countryCode: varchar('country_code', { length: 5 }).notNull(),
    city: varchar('city', { length: 100 }).notNull(),
    /** Arrondissement or commune, where the city has them. */
    commune: varchar('commune', { length: 100 }),
    district: varchar('district', { length: 100 }).notNull(),
    address: text('address'),
    phone: varchar('phone', { length: 20 }).notNull(),
    email: varchar('email', { length: 255 }),
    studentCount: integer('student_count'),
    levels: jsonb('levels').$type<string[]>().notNull(),
    /** `percent`, `french` (out of 20) or `other`; null for higher education. */
    gradingChoice: varchar('grading_choice', { length: 10 }),
    gradingOther: varchar('grading_other', { length: 255 }),
    requesterFirstName: varchar('requester_first_name', { length: 100 }).notNull(),
    requesterLastName: varchar('requester_last_name', { length: 100 }).notNull(),
    requesterRole: varchar('requester_role', { length: 10 }).notNull(),
    requesterPhone: varchar('requester_phone', { length: 20 }).notNull(),
    requesterEmail: varchar('requester_email', { length: 255 }).notNull(),
    locale: varchar('locale', { length: 2 }).notNull(),
    consentAt: timestamp('consent_at').notNull(),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    decidedAt: timestamp('decided_at'),
    decidedBy: uuid('decided_by').references(() => users.id, { onDelete: 'set null' }),
    rejectionReason: text('rejection_reason'),
    schoolId: uuid('school_id').references(() => schools.id, { onDelete: 'set null' }),
    subSchoolId: uuid('sub_school_id').references(() => subSchools.id, { onDelete: 'set null' }),
    directorUserId: uuid('director_user_id').references(() => users.id, { onDelete: 'set null' }),
  },
  (table) => ({
    byStatus: index('idx_school_signups_status').on(table.status, table.createdAt),
    // One request waiting per person, even when two arrive at once.
    pendingPhone: uniqueIndex('idx_school_signups_pending_phone')
      .on(table.requesterPhone)
      .where(sql`status = 'pending'`),
    pendingEmail: uniqueIndex('idx_school_signups_pending_email')
      .on(table.requesterEmail)
      .where(sql`status = 'pending'`),
  }),
);
