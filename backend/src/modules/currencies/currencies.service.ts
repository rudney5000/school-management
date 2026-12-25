import { asc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { countries, currencies } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import type { CreateCurrencyDto, UpdateCurrencyDto } from './currencies.schema';

export type CurrencyRecord = typeof currencies.$inferSelect;

/** PostgreSQL's code for a unique or a foreign key that refuses. */
const isViolation = (error: unknown, code: '23505' | '23503'): boolean => {
  const found = error as { code?: string; cause?: { code?: string } };
  return found?.code === code || found?.cause?.code === code;
};

export class CurrenciesService {
  /** The ones a school can pick, or all of them for the platform. */
  async list(includeOff: boolean): Promise<CurrencyRecord[]> {
    const rows = await db.select().from(currencies).orderBy(asc(currencies.code));
    return includeOff ? rows : rows.filter((row) => row.isActive);
  }

  async findById(id: string): Promise<CurrencyRecord> {
    const [row] = await db.select().from(currencies).where(eq(currencies.id, id));
    if (!row) throw new AppError('NOT_FOUND', 'Monnaie introuvable', 404);
    return row;
  }

  async create(input: CreateCurrencyDto): Promise<CurrencyRecord> {
    try {
      const [row] = await db.insert(currencies).values(input).returning();
      return row!;
    } catch (error) {
      if (isViolation(error, '23505')) {
        throw new AppError('CURRENCY_CODE_TAKEN', 'Ce code de monnaie existe déjà', 409);
      }
      throw error;
    }
  }

  async update(id: string, input: UpdateCurrencyDto): Promise<CurrencyRecord> {
    await this.findById(id);
    const [row] = await db
      .update(currencies)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(currencies.id, id))
      .returning();
    return row!;
  }

  /** The countries of the platform with the currency their schools bill in by default. */
  async countries() {
    return db
      .select({
        id: countries.id,
        name: countries.name,
        code: countries.code,
        currencyId: countries.currencyId,
      })
      .from(countries)
      .orderBy(asc(countries.name));
  }

  async setCountryCurrency(countryId: string, currencyId: string | null) {
    const [country] = await db.select().from(countries).where(eq(countries.id, countryId));
    if (!country) throw new AppError('NOT_FOUND', 'Pays introuvable', 404);
    if (currencyId) {
      const currency = await this.findById(currencyId);
      if (!currency.isActive) throw new AppError('BAD_REQUEST', 'Monnaie inconnue', 400);
    }
    await db
      .update(countries)
      .set({ currencyId, updatedAt: new Date() })
      .where(eq(countries.id, countryId));
    return { id: country.id, name: country.name, code: country.code, currencyId };
  }

  /** Removed only while nothing refers to it; otherwise it is turned off. */
  async remove(id: string): Promise<void> {
    await this.findById(id);
    try {
      await db.delete(currencies).where(eq(currencies.id, id));
    } catch (error) {
      if (isViolation(error, '23503')) {
        throw new AppError(
          'CURRENCY_IN_USE',
          'Cette monnaie est utilisée : désactivez-la plutôt',
          409,
        );
      }
      throw error;
    }
  }
}
