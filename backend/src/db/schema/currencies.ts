import { boolean, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

/**
 * The currencies a school can bill in, kept by the platform so that adding one is a row and not
 * a release. The code is the ISO 4217 one (CDF, USD, XAF…); the symbol is how an amount is written
 * on a screen or a receipt. A currency that is no longer offered is turned off, not removed, since
 * what was billed in it keeps its meaning.
 */
export const currencies = pgTable('currencies', {
  id: uuid('id').primaryKey().defaultRandom(),
  code: varchar('code', { length: 3 }).notNull().unique(),
  name: varchar('name', { length: 80 }).notNull(),
  symbol: varchar('symbol', { length: 8 }).notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});
