/** One closing or reopening of a period, kept with who and why (ADR-010 D5). */
export interface PeriodEvent {
  id: string;
  academicPeriodId: string;
  periodName: string;
  action: 'close' | 'reopen';
  reason: string | null;
  actorName: string | null;
  createdAt: string;
}
