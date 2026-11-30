import { count, desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { dataHistory } from '@/db/schema';

export const HISTORY_PAGE_SIZE = 30;

/** Read only: the history is written by the database, and by nothing else. */
export class DataHistoryService {
  async list(subSchoolId: string, page: number) {
    const ofCampus = eq(dataHistory.subSchoolId, subSchoolId);
    const [data, [{ total }]] = await Promise.all([
      db
        .select()
        .from(dataHistory)
        .where(ofCampus)
        .orderBy(desc(dataHistory.createdAt), desc(dataHistory.id))
        .limit(HISTORY_PAGE_SIZE)
        .offset((page - 1) * HISTORY_PAGE_SIZE),
      db.select({ total: count() }).from(dataHistory).where(ofCampus),
    ]);
    return { data, total, page, limit: HISTORY_PAGE_SIZE };
  }
}
