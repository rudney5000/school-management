import { sql } from 'drizzle-orm';
import { classFees, enrollments } from '@/db/schema';

/**
 * A student who already had an active enrollment in an earlier year than this one comes back; the
 * others are new. Reads `enrollments` unaliased, as a correlated subquery.
 */
export const hasEarlierEnrollment = sql`EXISTS (
  SELECT 1 FROM enrollments earlier
  WHERE earlier.student_id = ${enrollments.studentId}
    AND earlier.archived_at IS NULL
    AND earlier.school_year < ${enrollments.schoolYear}
)`;

/**
 * Whether a fee line is asked from the student of the enrollment it is joined with: every line for
 * everyone, the registration of the new students, the re-registration of those who come back.
 */
export const feeAppliesToStudent = sql`(
  ${classFees.audience} = 'ALL'
  OR (${classFees.audience} = 'RETURNING' AND ${hasEarlierEnrollment})
  OR (${classFees.audience} = 'NEW' AND NOT ${hasEarlierEnrollment})
)`;
