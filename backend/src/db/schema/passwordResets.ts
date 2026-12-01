import { index, integer, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { users } from './users';

/**
 * A one-time code that lets someone choose a new password (ADR-010 D4): a
 * director generates it for a teacher or a member of the school, hands it over,
 * and it works for 15 minutes, once, for a few tries. Only a hash is kept. It
 * stays on the server where it was made: it is not synchronised.
 */
export const passwordResetCodes = pgTable(
  'password_reset_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    codeHash: varchar('code_hash', { length: 64 }).notNull(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').notNull().defaultNow(),
    expiresAt: timestamp('expires_at').notNull(),
    /** Wrong tries: the code stops working after a few. */
    attempts: integer('attempts').notNull().default(0),
    usedAt: timestamp('used_at'),
    /** A new code for the same account cancels the one still waiting. */
    cancelledAt: timestamp('cancelled_at'),
  },
  (table) => ({ byUser: index('idx_password_reset_codes_user').on(table.userId, table.createdAt) }),
);
