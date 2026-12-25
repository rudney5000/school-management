import i18n from '@app/i18n/i18n';

/**
 * What a person is told when the server refuses. The server's own sentence is
 * written for developers (in English, or the name of a rule): the screen says what
 * happened and what to do, in the language of the application. The key is the
 * error's code; a code this list does not know falls back to its HTTP status.
 * A backend test checks that every code has its text in every language.
 */
const KEY_OF_CODE: Record<string, string> = {
  // The request itself
  VALIDATION_ERROR: 'invalid',
  BAD_REQUEST: 'invalid',
  INVALID_PARAMS: 'invalid',
  INVALID_FIELDS: 'invalid',
  UNKNOWN_FIELD: 'invalid',
  DUPLICATE_FIELD: 'invalid',
  FIELDS_NOT_ALLOWED: 'invalid',
  NOT_FOUND: 'notFound',
  UNAUTHORIZED: 'unauthorized',
  FORBIDDEN: 'forbidden',
  CONFLICT: 'conflict',
  INVALID_STATE: 'conflict',
  RATE_LIMITED: 'busy',
  TOO_MANY_ATTEMPTS: 'busy',
  INTERNAL_ERROR: 'server',
  NOT_CONFIGURED: 'notConfigured',
  BATCH_NOT_SUPPORTED: 'batch',
  // Documents
  NO_TEMPLATE: 'noTemplate',
  NO_COLLECTOR: 'notConfigured',
  UNKNOWN_DOCUMENT_TYPE: 'invalid',
  DOCUMENTS_INCOMPLETE: 'dossierIncomplete',
  INVALID_PAYLOAD: 'payload',
  NOT_DELEGABLE: 'notDelegable',
  ALREADY_ISSUED: 'alreadyIssued',
  FEES_UNPAID: 'feesUnpaid',
  ATTENDANCE_TOO_LOW: 'attendance',
  ROLE_NOT_ALLOWED: 'roleNotAllowed',
  NOT_SIGNED: 'notSigned',
  SIGNATURE_STALE: 'conflict',
  INVALID_LAYOUT: 'layout',
  UNKNOWN_BLOCK: 'layout',
  BLOCK_NOT_ALLOWED: 'layout',
  UNKNOWN_VARIABLE: 'layout',
  UNKNOWN_FORMATTER: 'layout',
  INVALID_FORMATTER_VALUE: 'layout',
  UNKNOWN_ASSET: 'layout',
  REQUIRED_BLOCK_MISSING: 'layout',
  INVALID_POLICY: 'policy',
  UNKNOWN_FUNCTION: 'policy',
  EVENT_NOT_ALLOWED: 'policy',
  FUNCTION_NOT_ALLOWED: 'policy',
  INVALID_ARGS: 'policy',
  TOO_MANY_STEPS: 'policy',
  // Grades and periods
  GRADES_INCOMPLETE: 'gradesIncomplete',
  MISSING_GRADES: 'gradesIncomplete',
  CURRICULUM_NOT_CONFIGURED: 'curriculum',
  PERIOD_OPEN: 'periodOpen',
  PERIOD_CLOSED: 'periodClosed',
  COEFFICIENT_LOCKED: 'coefficientLocked',
  SUBJECT_HAS_GRADES: 'subjectHasGrades',
  REASON_REQUIRED: 'reasonRequired',
  SHEET_OUTDATED: 'sheetOutdated',
  // Accounts and codes
  OTP_INVALID: 'otpInvalid',
  OTP_EXPIRED: 'otpExpired',
  ACTIVATION_CODE_INVALID: 'activationCode',
  // The platform's catalogue
  CURRENCY_CODE_TAKEN: 'currencyCodeTaken',
  CURRENCY_IN_USE: 'currencyInUse',
  // Where the action can be done
  USE_CHANGE_REQUEST: 'useChangeRequest',
  CLOUD_ONLY: 'cloudOnly',
  AT_SCHOOL: 'atSchool',
  PAYMENT_NOT_CONFIRMED: 'payment',
  // Live sessions
  CALL_ENDED: 'liveUnavailable',
  NOT_LIVE: 'liveUnavailable',
  VIDEO_UNAVAILABLE: 'liveUnavailable',
};

const KEY_OF_STATUS: Record<number, string> = {
  400: 'invalid',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'notFound',
  409: 'conflict',
  422: 'cannot',
  429: 'busy',
};

/** The sentence for an error: its code, else its HTTP status, else a general one. */
export function friendlyErrorMessage(
  code: string | undefined,
  status: number | undefined,
  reachedServer: boolean,
): string {
  const key =
    (code && KEY_OF_CODE[code]) ??
    (status !== undefined && status >= 500 ? 'server' : undefined) ??
    (status !== undefined ? KEY_OF_STATUS[status] : undefined) ??
    (reachedServer ? 'unknown' : 'network');
  return i18n.t(`apiErrors.${key}`);
}
