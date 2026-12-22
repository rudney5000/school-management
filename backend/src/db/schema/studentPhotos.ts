import { check, customType, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { students } from './students';
import { subSchools } from './subSchool';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => 'bytea',
});

/**
 * The photo of a student: one small JPEG, kept in the database like the logo of a campus, apart
 * from `students` so that the list of students never carries the pictures.
 */
export const studentPhotos = pgTable(
  'student_photos',
  {
    studentId: uuid('student_id')
      .primaryKey()
      .references(() => students.id, { onDelete: 'cascade' }),
    subSchoolId: uuid('sub_school_id')
      .notNull()
      .references(() => subSchools.id, { onDelete: 'cascade' }),
    mime: varchar('mime', { length: 30 }).notNull(),
    data: bytea('data').notNull(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    // The server turns what it receives into a small JPEG; the database holds the line whatever reaches it.
    ck_student_photos_jpeg: check('ck_student_photos_jpeg', sql`${table.mime} = 'image/jpeg'`),
    ck_student_photos_size: check(
      'ck_student_photos_size',
      sql`octet_length(${table.data}) <= 204800`,
    ),
  }),
);
