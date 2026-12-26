import { DocumentError } from '../errors';
import { bulletin } from './bulletin';
import { enrollment } from './enrollment';
import { freeDocument } from './free';
import { payslip } from './payslip';
import { resultsSummary } from './results-summary';
import { teacherContract } from './teacher-contract';
import type { DocumentTypeDefinition, DocumentTypeKey } from './define';

export * from './define';
export { bulletin, bulletinPayload, type BulletinPayload } from './bulletin';
export { enrollment, enrollmentPayload, type EnrollmentPayload } from './enrollment';
export { freeDocument, freePayload, type FreePayload } from './free';
export { payslip, payslipPayload, type PayslipPayload } from './payslip';
export {
  resultsSummary,
  resultsSummaryPayload,
  type ResultsSummaryPayload,
} from './results-summary';
export {
  teacherContract,
  teacherContractPayload,
  type TeacherContractPayload,
} from './teacher-contract';

/** The types the engine knows today; the others arrive with their collectors. */
export const DOCUMENT_TYPES: Partial<Record<DocumentTypeKey, DocumentTypeDefinition>> = {
  bulletin,
  enrollment,
  free: freeDocument,
  teacher_contract: teacherContract,
  payslip,
  results_summary: resultsSummary,
};

export function getDocumentType(key: string): DocumentTypeDefinition {
  const type = DOCUMENT_TYPES[key as DocumentTypeKey];
  if (!type) throw new DocumentError('UNKNOWN_DOCUMENT_TYPE', `Unknown document type: ${key}`);
  return type;
}
