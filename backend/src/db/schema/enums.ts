import { pgEnum } from 'drizzle-orm/pg-core';

export const genderEnum = pgEnum('gender', ['male', 'female']);

export const dayOfWeekEnum = pgEnum('day_of_week', [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
]);

export const attendanceStatusEnum = pgEnum('attendance_status', [
  'PRESENT',
  'ABSENT',
  'LATE',
  'EXCUSED',
]);

export const paymentStatusEnum = pgEnum('payment_status', [
  'PENDING',
  'PAID',
  'FAILED',
  'REFUNDED',
]);

export const payrollStatusEnum = pgEnum('payroll_status', ['PENDING', 'PAID', 'CANCELLED']);

/** A fee is due every month of the school year, or once for the whole year (registration…). */
export const feeFrequencyEnum = pgEnum('fee_frequency', ['MONTHLY', 'YEARLY']);

/**
 * Whom a fee line is asked from: every student of the class, those enrolled for the first time
 * (registration), or those who come back from an earlier year (re-registration).
 */
export const feeAudienceEnum = pgEnum('fee_audience', ['ALL', 'NEW', 'RETURNING']);

/** How the money reached the school: written by hand, nothing is collected through a provider. */
export const paymentMethodEnum = pgEnum('payment_method', [
  'CASH',
  'MOBILE_MONEY',
  'BANK_TRANSFER',
  'OTHER',
]);

/** What a school spends money on. Salaries are here too, until the payroll writes its own. */
export const expenseCategoryEnum = pgEnum('expense_category', [
  'SUPPLIES',
  'MAINTENANCE',
  'UTILITIES',
  'SALARIES',
  'TRANSPORT',
  'EVENTS',
  'TAXES',
  'OTHER',
]);

export const paymentTypeEnum = pgEnum('payment_type', [
  'TUITION',
  'CANTEEN',
  'UNIFORM',
  'EXAM_FEE',
  'TRANSPORT',
  'ACTIVITY',
  'OTHER',
]);

export const roleEnum = pgEnum('role', [
  'super_admin',
  'admin',
  'director',
  'teacher',
  'worker',
  'parent',
  'student',
  'secretary',
  'treasurer',
]);

export const identifierTypeEnum = pgEnum('identifier_type', ['email', 'phone', 'username']);

export const EventTypeEnum = pgEnum('event_type', [
  'EXAM',
  'MEETING',
  'SPORT',
  'CULTURAL',
  'TRIP',
  'HOLIDAY',
  'COMPETITION',
  'OTHER',
]);

export const attendanceTargetEnum = pgEnum('attendance_target', ['student', 'teacher']);

export const examTypeEnum = pgEnum('exam_type', ['quiz', 'midterm', 'final', 'homework', 'oral']);

export const examStatusEnum = pgEnum('exam_status', [
  'scheduled',
  'ongoing',
  'completed',
  'cancelled',
]);

export const gradeTypeEnum = pgEnum('grade_type', [
  'homework',
  'participation',
  'project',
  'oral',
  'exam',
]);

export const conversationTypeEnum = pgEnum('conversation_type', [
  'dm',
  'group',
  'class',
  'course',
  'announcement',
  'parent_group',
]);

export const memberRoleEnum = pgEnum('member_role', ['admin', 'member']);

export const messageTypeEnum = pgEnum('message_type', ['text', 'image', 'file', 'system']);

export const videoCallStatusEnum = pgEnum('video_call_status', ['active', 'ended']);

export const liveSessionStatusEnum = pgEnum('live_session_status', ['scheduled', 'live', 'ended']);

export const disputeStatusEnum = pgEnum('dispute_status', ['pending', 'approved', 'rejected']);

export const signatureStatusEnum = pgEnum('signature_status', ['active', 'revoked']);

export const certificateTypeEnum = pgEnum('certificate_type', [
  'enrollment',
  'completion',
  'transfer',
  'conduct',
  'graduation',
]);

/** The stage of schooling a class belongs to, whatever the school system calls it. */
export const classCycleEnum = pgEnum('class_cycle', [
  'preschool',
  'primary',
  'lower_secondary',
  'upper_secondary',
]);

export const enrollmentStatusEnum = pgEnum('enrollment_status', ['draft', 'complete']);

/** What became of a student at the end of the year of an enrollment. */
export const enrollmentOutcomeEnum = pgEnum('enrollment_outcome', [
  'promoted',
  'repeated',
  'graduated',
  'left',
]);

export const attachmentCategoryEnum = pgEnum('attachment_category', [
  'birth_certificate',
  'medical_certificate',
  'previous_report',
  'parent_id',
  'student_photo',
  'teacher_photo',
  'payment_receipt',
  'diploma',
  'criminal_record',
  'resume',
  'identity_document',
  'guardianship_proof',
  'report_evidence',
  'curriculum',
  'other',
]);

export const attachmentStatusEnum = pgEnum('attachment_status', [
  'pending',
  'validated',
  'rejected',
]);

export const attachableTypeEnum = pgEnum('attachable_type', [
  'conversation',
  'message',
  'enrollment',
  'payment',
  'teacher',
  'report',
  'curriculum',
]);

export const contractTypeEnum = pgEnum('contract_type', ['permanent', 'fixed_term', 'part_time']);

export const maritalStatusEnum = pgEnum('marital_status', [
  'single',
  'married',
  'divorced',
  'widowed',
]);

export const reportCategoryEnum = pgEnum('report_category', [
  'harassment',
  'behavior',
  'material',
  'security',
  'teacher_absence',
  'other',
]);

export const reportStatusEnum = pgEnum('report_status', [
  'new',
  'in_review',
  'resolved',
  'dismissed',
]);

export const reporterRoleEnum = pgEnum('reporter_role', ['student', 'parent', 'teacher', 'staff']);

export const involvedPersonRoleEnum = pgEnum('involved_person_role', [
  'teacher',
  'staff',
  'director',
  'student',
  'other',
]);

export const curriculumTypeEnum = pgEnum('curriculum_type', ['national', 'school']);

export const curriculumStatusEnum = pgEnum('curriculum_status', ['draft', 'published']);
