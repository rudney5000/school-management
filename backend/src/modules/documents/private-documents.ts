/**
 * Documents that carry what a person is paid. The staff who work with documents all see the list
 * of the issued ones, so these are read, issued and revoked by those who run the payroll only.
 */
const PRIVATE_TYPES: readonly string[] = ['payslip'];
const MAY_READ_PRIVATE: readonly string[] = ['super_admin', 'director', 'admin', 'treasurer'];

/**
 * Roles that work with the documents of the money only: a pay slip, never a report card or a
 * certificate.
 */
const FINANCE_ONLY: readonly string[] = ['treasurer'];

export const isFinanceOnly = (role: string): boolean => FINANCE_ONLY.includes(role);

export const isPrivateType = (type: string): boolean => PRIVATE_TYPES.includes(type);

export const mayReadPrivate = (role: string): boolean => MAY_READ_PRIVATE.includes(role);

/**
 * Statements built from the grades of whole classes. The direction reads the grades; the secretary,
 * who has no access to them, does not read what sums them up.
 */
const ACADEMIC_TYPES: readonly string[] = ['results_summary'];
const MAY_READ_ACADEMIC: readonly string[] = ['super_admin', 'director', 'admin'];

export const isAcademicType = (type: string): boolean => ACADEMIC_TYPES.includes(type);

export const mayReadAcademic = (role: string): boolean => MAY_READ_ACADEMIC.includes(role);
