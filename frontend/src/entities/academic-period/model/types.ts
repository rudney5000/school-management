export enum AcademicPeriodType {
  Trimester = 'trimester',
  Semester = 'semester',
  Annual = 'annual',
}

export interface AcademicPeriod {
  id: string;
  subSchoolId: string;
  name: string;
  type: AcademicPeriodType;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  /** Set once the period is closed: its grades are then corrected only with a reason (ADR-010 D5). */
  closedAt: string | null;
  closedBy: string | null;
  createdAt: string;
  updatedAt: string;
}
