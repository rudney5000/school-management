import { pgTable, uuid, varchar, timestamp } from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';
import { currencies } from './currencies';
import { departments } from './department';

export const countries = pgTable('countries', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: varchar('name', { length: 100 }).notNull(),
  code: varchar('code', { length: 3 }).notNull().unique(),
  /**
   * The currency a school of this country bills in unless a fee line says another. None: the
   * platform has not said, and the school writes the currency its documents use.
   */
  currencyId: uuid('currency_id').references(() => currencies.id, { onDelete: 'restrict' }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const countriesRelations = relations(countries, ({ many }) => ({
  departments: many(departments),
}));
