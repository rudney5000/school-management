/** One line of a campus's history (backend: GET /api/data-history, ADR-014). */
export type HistoryValues = Record<string, string | null>;

export interface HistoryEntry {
  id: string;
  tableName: 'grades' | 'student_attendances';
  action: 'create' | 'update' | 'delete';
  subject: {
    studentName: string;
    courseName: string | null;
    periodName?: string;
    gradeType?: string;
    date?: string;
  };
  /** Null for a creation. */
  before: HistoryValues | null;
  /** Null for a removal. */
  after: HistoryValues | null;
  actorName: string | null;
  actorRole: string | null;
  changeRequestId: string | null;
  /** The director who allowed a change asked from outside the school. */
  approvedByName: string | null;
  createdAt: string;
}

export interface HistoryPage {
  data: HistoryEntry[];
  total: number;
  page: number;
  limit: number;
}
