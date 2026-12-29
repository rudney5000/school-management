import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CommonError } from '@shared/helperClass/CommonError';
import { issuedDocumentApi } from '@entities/issued-document/api/issued-document.api';
import type {
  FamilyDocument,
  IssueContext,
  IssueBulletinDto,
  IssueEnrollmentDto,
  IssuePayslipDto,
  IssueResultsSummaryDto,
  IssueTeacherContractDto,
  IssuedDocument,
  IssuedDocumentFilters,
  PreviewIssueDto,
} from '@entities/issued-document/model/types';

export const issuedDocumentKeys = {
  all: ['issued-document'] as const,
  list: (subSchoolId: string | undefined, filters?: IssuedDocumentFilters) =>
    ['issued-document', 'list', subSchoolId, filters ?? {}] as const,
};

/** Thrown by the hooks below, so the page can explain the backend's code. */
export class IssuedDocumentError extends Error {
  constructor(
    readonly code: string,
    message: string,
    /** Problems by path (a field key for INVALID_FIELDS), as the backend sends them. */
    readonly details: Record<string, string[]> = {},
  ) {
    super(message);
  }
}

const fail = (result: unknown): never => {
  const error = result as CommonError;
  const data = error.data as { response?: { data?: { error?: { details?: unknown } } } };
  const details = (data?.response?.data?.error?.details ?? {}) as Record<string, string[]>;
  throw new IssuedDocumentError(error.Code, error.Message, details);
};

export const useIssuedDocuments = (
  subSchoolId: string | undefined,
  filters?: IssuedDocumentFilters,
) =>
  useQuery<IssuedDocument[], Error>({
    queryKey: issuedDocumentKeys.list(subSchoolId, filters),
    enabled: !!subSchoolId,
    queryFn: async () => {
      const response = await issuedDocumentApi.list({ subSchoolId: subSchoolId!, ...filters });
      return response.IsSuccess ? (response.result as IssuedDocument[]) : fail(response.result);
    },
  });

export const useIssueBulletin = () => {
  const queryClient = useQueryClient();
  return useMutation<IssuedDocument, Error, IssueBulletinDto>({
    mutationFn: async (dto) => {
      const response = await issuedDocumentApi.issueBulletin(dto);
      return response.IsSuccess ? (response.result as IssuedDocument) : fail(response.result);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: issuedDocumentKeys.all }),
    // An issue may answer a family's request, and a refusal may mean it was answered.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['document-request'] }),
  });
};

/** The fiche d'inscription of one enrollment: it takes a number and is stored. */
export const useIssueEnrollment = () => {
  const queryClient = useQueryClient();
  return useMutation<IssuedDocument, Error, IssueEnrollmentDto>({
    mutationFn: async (dto) => {
      const response = await issuedDocumentApi.issueEnrollment(dto);
      return response.IsSuccess ? (response.result as IssuedDocument) : fail(response.result);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: issuedDocumentKeys.all }),
  });
};

/** The contract of one teacher: it takes a number and is stored. */
export const useIssueTeacherContract = () => {
  const queryClient = useQueryClient();
  return useMutation<IssuedDocument, Error, IssueTeacherContractDto>({
    mutationFn: async (dto) => {
      const response = await issuedDocumentApi.issueTeacherContract(dto);
      return response.IsSuccess ? (response.result as IssuedDocument) : fail(response.result);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: issuedDocumentKeys.all }),
  });
};

/** The payslip of one paid line of the payroll: it takes a number and is stored. */
export const useIssuePayslip = () => {
  const queryClient = useQueryClient();
  return useMutation<IssuedDocument, Error, IssuePayslipDto>({
    mutationFn: async (dto) => {
      const response = await issuedDocumentApi.issuePayslip(dto);
      return response.IsSuccess ? (response.result as IssuedDocument) : fail(response.result);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: issuedDocumentKeys.all }),
  });
};

/** The results summary of a term: it takes a number and is stored. */
export const useIssueResultsSummary = () => {
  const queryClient = useQueryClient();
  return useMutation<IssuedDocument, Error, IssueResultsSummaryDto>({
    mutationFn: async (dto) => {
      const response = await issuedDocumentApi.issueResultsSummary(dto);
      return response.IsSuccess ? (response.result as IssuedDocument) : fail(response.result);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: issuedDocumentKeys.all }),
  });
};

/** The document as it would print now, as an object URL for the preview drawer. */
export const usePreviewIssuedDocument = () =>
  useMutation<string, Error, PreviewIssueDto>({
    mutationFn: async (dto) => {
      try {
        return URL.createObjectURL(await issuedDocumentApi.previewIssue(dto));
      } catch (error) {
        throw new IssuedDocumentError(new CommonError(error).Code, new CommonError(error).Message);
      }
    },
  });

/** `details` holds the field problems sent back by the engine, by field key. */
export const useIssueFreeDocument = () => {
  const queryClient = useQueryClient();
  return useMutation<
    IssuedDocument,
    Error,
    {
      subSchoolId: string;
      templateId: string;
      fields: Record<string, string>;
      studentId?: string;
      requestId?: string;
    }
  >({
    mutationFn: async ({ subSchoolId, templateId, fields, studentId, requestId }) => {
      const response = await issuedDocumentApi.issueFree(
        subSchoolId,
        templateId,
        fields,
        studentId,
        requestId,
      );
      return response.IsSuccess ? (response.result as IssuedDocument) : fail(response.result);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: issuedDocumentKeys.all }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['document-request'] }),
  });
};

export const useRevokeIssuedDocument = () => {
  const queryClient = useQueryClient();
  return useMutation<IssuedDocument, Error, { id: string; reason: string }>({
    mutationFn: async ({ id, reason }) => {
      const response = await issuedDocumentApi.revoke(id, reason);
      return response.IsSuccess ? (response.result as IssuedDocument) : fail(response.result);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: issuedDocumentKeys.all }),
  });
};

/** The key holds the account: the signer is whoever is signed in. */
export const useIssueContext = (subSchoolId: string | undefined, account: string | null) =>
  useQuery<IssueContext, Error>({
    queryKey: [...issuedDocumentKeys.all, 'context', subSchoolId, account],
    enabled: !!subSchoolId,
    queryFn: async () => {
      const response = await issuedDocumentApi.issueContext(subSchoolId!);
      return response.IsSuccess ? (response.result as IssueContext) : fail(response.result);
    },
  });

/** Read again at each choice: the record or the grades may just have changed. */
export const useStudentPrefill = (subSchoolId: string | undefined, studentId: string | undefined) =>
  useQuery<Record<string, string>, Error>({
    queryKey: [...issuedDocumentKeys.all, 'prefill', subSchoolId, studentId],
    enabled: !!subSchoolId && !!studentId,
    gcTime: 0,
    queryFn: async () => {
      const response = await issuedDocumentApi.prefill(studentId!, subSchoolId!);
      if (!response.IsSuccess) return fail(response.result);
      return (response.result as { fields: Record<string, string> }).fields;
    },
  });

/** The key holds the account: one family never sees another's cached list. */
export const useMyDocuments = (account: string | null) =>
  useQuery<FamilyDocument[], Error>({
    queryKey: [...issuedDocumentKeys.all, 'mine', account],
    queryFn: async () => {
      const response = await issuedDocumentApi.listMine();
      return response.IsSuccess ? (response.result as FamilyDocument[]) : fail(response.result);
    },
  });

async function savePdf(fetchPdf: () => Promise<Blob>, number: string, extension = 'pdf') {
  try {
    const url = URL.createObjectURL(await fetchPdf());
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${number}.${extension}`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    throw new IssuedDocumentError(new CommonError(error).Code, new CommonError(error).Message);
  }
}

/** Saves the stored PDF under its number, e.g. GSJ-BUL-2025-2026-000001.pdf. */
export const downloadIssuedDocument = (doc: Pick<IssuedDocument, 'id' | 'number'>) =>
  savePdf(() => issuedDocumentApi.downloadPdf(doc.id), doc.number);

/** Saves the figures of a results summary as a spreadsheet under the number of the document. */
export const downloadIssuedSheet = (doc: Pick<IssuedDocument, 'id' | 'number'>) =>
  savePdf(() => issuedDocumentApi.downloadSheet(doc.id), doc.number, 'csv');

/** Opens the stored PDF in a new tab. */
export async function openIssuedDocument(doc: Pick<IssuedDocument, 'id'>) {
  try {
    const url = URL.createObjectURL(await issuedDocumentApi.downloadPdf(doc.id));
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    throw new IssuedDocumentError(new CommonError(error).Code, new CommonError(error).Message);
  }
}

export const downloadMyDocument = (doc: Pick<FamilyDocument, 'id' | 'number'>) =>
  savePdf(() => issuedDocumentApi.downloadMine(doc.id), doc.number);
