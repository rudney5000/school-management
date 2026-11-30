/** A change asked from outside a school that has its own server (ADR-010 D3). */
export type ChangeTargetName = 'grades' | 'student_attendances';

export type ChangeRequestStatus = 'pending' | 'applied' | 'conflict' | 'rejected';

/** Which record it is about, in words, as it stood when it was asked. */
export interface ChangeSubject {
  studentName: string;
  courseName: string | null;
  periodName?: string;
  gradeType?: string;
  date?: string;
}

export type ChangeValue = string | null;
export type ChangeValues = Record<string, ChangeValue>;

export interface ChangeRequest {
  id: string;
  tableName: ChangeTargetName;
  subject: ChangeSubject;
  changes: Record<string, { from: ChangeValue; to: ChangeValue }>;
  reason: string;
  status: ChangeRequestStatus;
  requestedByName: string;
  createdAt: string;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  /** The record as it stands in this database; null once removed. */
  current: { version: number; values: ChangeValues } | null;
}

export interface ChangeRequestContext {
  side: 'cloud' | 'school';
  serverActive: boolean;
  relevant: boolean;
}

export interface ChangeTarget {
  rowId: string;
  subject: ChangeSubject;
  values: ChangeValues;
}

export interface CreateChangeRequestDto {
  tableName: ChangeTargetName;
  rowId: string;
  /** Numbers for a grade's figures, text or null otherwise. */
  changes: Record<string, string | number | null>;
  reason: string;
}

export type DecideChangeRequestDto =
  | { decision: 'apply'; currentVersion: number; note?: string }
  | { decision: 'reject'; note?: string };
