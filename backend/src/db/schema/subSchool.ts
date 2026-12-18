import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  index,
  check,
  customType,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { relations } from 'drizzle-orm';
import { schools } from './school';
import { classes } from './classes';

export const subSchools = pgTable(
  'sub_schools',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: varchar('name', { length: 255 }).notNull(),
    code: varchar('code', { length: 50 }).notNull().unique(),
    email: varchar('email', { length: 255 }).unique(),
    phone: varchar('phone', { length: 20 }),
    address: text('address'),
    logo: text('logo'),
    /** The school's own colour, `#rrggbb`, or null for the platform's default blue. */
    themeColor: varchar('theme_color', { length: 7 }),
    schoolId: uuid('school_id')
      .notNull()
      .references(() => schools.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    idx_sub_schools_school: index('idx_sub_schools_school').on(table.schoolId),
    idx_sub_schools_code: index('idx_sub_schools_code').on(table.code),
    // It ends up in a style attribute on every page of the school: only a hex colour gets in.
    ck_sub_schools_theme_color: check(
      'ck_sub_schools_theme_color',
      sql`${table.themeColor} ~ '^#[0-9a-f]{6}$'`,
    ),
  }),
);

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => 'bytea',
});

/**
 * The logo of a campus: one small PNG, kept in the database so it follows the campus's row to
 * its own server and shows with no internet. Apart from `sub_schools` so that the list of
 * campuses never carries the picture.
 */
export const subSchoolLogos = pgTable(
  'sub_school_logos',
  {
    subSchoolId: uuid('sub_school_id')
      .primaryKey()
      .references(() => subSchools.id, { onDelete: 'cascade' }),
    mime: varchar('mime', { length: 30 }).notNull(),
    data: bytea('data').notNull(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    // The server resizes it to a small PNG; the database holds the line whatever reaches it.
    ck_sub_school_logos_png: check('ck_sub_school_logos_png', sql`${table.mime} = 'image/png'`),
    ck_sub_school_logos_size: check(
      'ck_sub_school_logos_size',
      sql`octet_length(${table.data}) <= 262144`,
    ),
  }),
);

export const subSchoolsRelations = relations(subSchools, ({ one, many }) => ({
  school: one(schools, {
    fields: [subSchools.schoolId],
    references: [schools.id],
  }),
  classes: many(classes),
}));
