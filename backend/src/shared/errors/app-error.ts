export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'CONFLICT'
  | 'BAD_REQUEST'
  | 'INTERNAL_ERROR'
  | 'CALL_ENDED'
  | 'INVALID_STATE'
  | 'NOT_LIVE'
  | 'NOT_SIGNED'
  | 'SIGNATURE_STALE'
  | 'GRADES_INCOMPLETE'
  | 'DOCUMENTS_INCOMPLETE'
  | 'CURRICULUM_NOT_CONFIGURED'
  | 'BATCH_NOT_SUPPORTED'
  | 'PAYMENT_NOT_CONFIRMED'
  | 'RATE_LIMITED'
  | 'OTP_INVALID'
  | 'OTP_EXPIRED'
  | 'TOO_MANY_ATTEMPTS'
  | 'NOT_CONFIGURED'
  | 'VIDEO_UNAVAILABLE'
  | 'ACTIVATION_CODE_INVALID'
  | 'USE_CHANGE_REQUEST'
  | 'CLOUD_ONLY'
  | 'AT_SCHOOL'
  | 'PERIOD_CLOSED'
  | 'REASON_REQUIRED'
  | 'SHEET_OUTDATED'
  | 'PERIOD_OPEN'
  | 'COEFFICIENT_LOCKED'
  | 'SUBJECT_HAS_GRADES'
  | 'CURRENCY_CODE_TAKEN'
  | 'CURRENCY_IN_USE';

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly statusCode: number;
  readonly details?: Record<string, string[]>;

  constructor(
    code: ErrorCode,
    message: string,
    statusCode: number,
    details?: Record<string, string[]>,
  ) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}
