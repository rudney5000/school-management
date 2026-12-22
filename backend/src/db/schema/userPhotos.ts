import { check, customType, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import { users } from './users';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => 'bytea',
});

/**
 * The photo of an account: one small JPEG, whoever the person is (a teacher, a parent, someone of
 * the administration). It follows the account, so a teacher of two campuses has the same face in
 * both. Kept apart from `users` so that nothing that reads accounts ever carries the picture.
 */
export const userPhotos = pgTable(
  'user_photos',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    mime: varchar('mime', { length: 30 }).notNull(),
    data: bytea('data').notNull(),
    updatedAt: timestamp('updated_at').notNull().defaultNow(),
  },
  (table) => ({
    ck_user_photos_jpeg: check('ck_user_photos_jpeg', sql`${table.mime} = 'image/jpeg'`),
    ck_user_photos_size: check('ck_user_photos_size', sql`octet_length(${table.data}) <= 204800`),
  }),
);
