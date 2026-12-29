import {
  pgTable,
  uuid,
  varchar,
  date,
  boolean,
  timestamp,
  index,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { relations, sql } from 'drizzle-orm';
import { parents } from './parents';
import { enrollments } from './enrollments';
import { genderEnum } from './enums';
import { studentAttendances } from '@/db/schema/attendances';
import { subSchools } from '@/db/schema/subSchool';

export const students = pgTable(
  'students',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    firstName: varchar('first_name', { length: 100 }).notNull(),
    lastName: varchar('last_name', { length: 100 }).notNull(),
    /** Many students have none: it is unique when given, and the student signs in another way. */
    email: varchar('email', { length: 255 }).unique(),
    phone: varchar('phone', { length: 20 }),
    address: text('address'),
    gender: genderEnum('gender').notNull(),
    image: text('image'),
    dateOfBirth: date('date_of_birth').notNull(),
    birthPlace: varchar('birth_place', { length: 120 }),
    /** The school's registration number of the student; unique in a campus when given. */
    matricule: varchar('matricule', { length: 40 }),
    nationality: varchar('nationality', { length: 60 }),
    /** `day`, `boarding` or `half_boarding`: how the student attends, null while unknown. */
    regime: varchar('regime', { length: 20 }),
    /** Placed in the school by the State ("affecté"); null while unknown. */
    stateAssigned: boolean('state_assigned'),
    enrollmentDate: date('enrollment_date').notNull(),
    subSchoolId: uuid('sub_school_id')
      .notNull()
      .references(() => subSchools.id, { onDelete: 'cascade' }),
    parentId: uuid('parent_id').references(() => parents.id, { onDelete: 'set null' }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
    deletedAt: timestamp('deleted_at'),
  },
  (table) => ({
    idx_students_subSchool: index('idx_students_sub-school').on(table.subSchoolId),
    idx_students_parent: index('idx_students_parent').on(table.parentId),
    idx_students_name: index('idx_students_email').on(table.email),
    uq_students_matricule: uniqueIndex('uq_students_matricule')
      .on(table.subSchoolId, table.matricule)
      .where(sql`${table.matricule} is not null`),
  }),
);

export const studentsRelations = relations(students, ({ one, many }) => ({
  subSchool: one(subSchools, {
    fields: [students.subSchoolId],
    references: [subSchools.id],
  }),
  parent: one(parents, {
    fields: [students.parentId],
    references: [parents.id],
  }),
  enrollments: many(enrollments),
  attendances: many(studentAttendances),
}));
