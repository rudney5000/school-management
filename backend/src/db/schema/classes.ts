import {
  pgTable,
  uuid,
  varchar,
  timestamp,
  index,
  integer,
  uniqueIndex,
  numeric,
  check,
} from 'drizzle-orm/pg-core';
import { relations, sql } from 'drizzle-orm';
import { subSchools } from './subSchool';
import { courses } from '@/db/schema/courses';
import { classCycleEnum } from '@/db/schema/enums';
import { teachers } from '@/db/schema/teacher';

export const classes = pgTable(
  'classes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 100 }).notNull(), // ex: "6ème A", "Terminale S2"
    gradeLevel: varchar('grade_level', { length: 50 }), // ex: "6ème", "1ère", "CP"
    /** The branch of the upper secondary school (A, C, D, TI, G…); none before it. */
    series: varchar('series', { length: 20 }),
    /** Preschool, primary, lower or upper secondary: what the school calls it is up to the school. */
    cycle: classCycleEnum('cycle'),
    capacity: integer('capacity').default(30), // Nombre max d'élèves (optionnel)
    subSchoolId: uuid('sub_school_id')
      .notNull()
      .references(() => subSchools.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    idx_classes_sub_school: index('idx_classes_sub_school').on(table.subSchoolId),
    idx_classes_grade: index('idx_classes_grade').on(table.gradeLevel),
  }),
);

export const classCourses = pgTable(
  'class_courses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    classId: uuid('class_id')
      .notNull()
      .references(() => classes.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    /**
     * The weight of this subject in the average of this class, set once for the class. Empty until
     * the school sets it: the report card then falls back on the coefficient of the grades.
     */
    coefficient: numeric('coefficient', { precision: 4, scale: 2 }),
    /**
     * Who teaches this subject in this class. Empty until the school names one: the subject's own
     * teacher (`courses.teacherId`) then teaches it, as before. Naming one lets two teachers
     * share a subject, each in their own classes.
     */
    teacherId: uuid('teacher_id').references(() => teachers.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
  },
  (table) => ({
    ck_class_courses_coefficient: check(
      'ck_class_courses_coefficient',
      sql`${table.coefficient} IS NULL OR (${table.coefficient} > 0 AND ${table.coefficient} < 100)`,
    ),
    idx_class_courses_unique: uniqueIndex('idx_class_courses_unique').on(
      table.classId,
      table.courseId,
    ),
    idx_class_courses_teacher: index('idx_class_courses_teacher').on(table.teacherId),
  }),
);

export const classesRelations = relations(classes, ({ one }) => ({
  subSchool: one(subSchools, {
    fields: [classes.subSchoolId],
    references: [subSchools.id],
  }),
}));

export const classCoursesRelations = relations(classCourses, ({ one }) => ({
  class: one(classes, {
    fields: [classCourses.classId],
    references: [classes.id],
  }),
  course: one(courses, {
    fields: [classCourses.courseId],
    references: [courses.id],
  }),
}));
