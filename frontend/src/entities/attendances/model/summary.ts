export type AttendanceCounts = Record<'present' | 'absent' | 'late' | 'excused', number>;

export interface AttendanceSummary {
  students: AttendanceCounts;
  teachers: AttendanceCounts;
  /** Only the months that have at least one record, oldest first. */
  months: { month: string; students: AttendanceCounts; teachers: AttendanceCounts }[];
}

export interface AttendanceSummaryQueryDto {
  subSchoolId: string;
  from: string;
  to: string;
}

export const recordedCount = (counts: AttendanceCounts) =>
  counts.present + counts.absent + counts.late + counts.excused;

/** Share of the records that are present, late included; null when nothing was recorded. */
export const attendanceRate = (counts: AttendanceCounts) => {
  const total = recordedCount(counts);
  return total > 0 ? ((counts.present + counts.late) / total) * 100 : null;
};
