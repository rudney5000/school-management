import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CommonError } from '@shared/helperClass/CommonError';
import { documentRequestApi } from '@entities/document-request/api/document-request.api';
import type {
  AskDocumentDto,
  DocumentRequest,
  RequestOption,
  SchoolDocumentRequest,
} from '@entities/document-request/model/types';

const KEY = 'document-request';

function unwrap<T>(response: { IsSuccess: boolean; result: unknown }): T {
  if (response.IsSuccess) return response.result as T;
  throw new Error((response.result as CommonError).Message);
}

/** The key holds the account: one family never sees another's cached requests. */
export const useRequestOptions = (account: string | null) =>
  useQuery<RequestOption[], Error>({
    queryKey: [KEY, 'options', account],
    queryFn: async () => unwrap(await documentRequestApi.options()),
  });

export const useMyDocumentRequests = (account: string | null) =>
  useQuery<DocumentRequest[], Error>({
    queryKey: [KEY, 'mine', account],
    queryFn: async () => unwrap(await documentRequestApi.listMine()),
  });

export const usePendingDocumentRequests = (subSchoolId: string | undefined) =>
  useQuery<SchoolDocumentRequest[], Error>({
    queryKey: [KEY, 'pending', subSchoolId],
    enabled: !!subSchoolId,
    queryFn: async () => unwrap(await documentRequestApi.list(subSchoolId!, 'pending')),
  });

export const useRequestableTemplates = (subSchoolId: string | undefined) =>
  useQuery({
    queryKey: [KEY, 'templates', subSchoolId],
    enabled: !!subSchoolId,
    queryFn: async () =>
      unwrap<Array<{ id: string; name: string; requestable: boolean }>>(
        await documentRequestApi.templates(subSchoolId!),
      ),
  });

function useRequestMutation<T>(action: (input: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation<unknown, Error, T>({
    mutationFn: action,
    // Refreshed after a refusal too: the request may have been answered meanwhile.
    onSettled: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

export const useAskDocument = () =>
  useRequestMutation(async (dto: AskDocumentDto) => unwrap(await documentRequestApi.ask(dto)));

export const useCancelDocumentRequest = () =>
  useRequestMutation(async (id: string) => unwrap(await documentRequestApi.cancel(id)));

export const useRejectDocumentRequest = () =>
  useRequestMutation(async ({ id, reason }: { id: string; reason: string }) =>
    unwrap(await documentRequestApi.reject(id, reason)),
  );

export const useSetRequestable = (subSchoolId: string | undefined) =>
  useRequestMutation(
    async ({ templateId, requestable }: { templateId: string; requestable: boolean }) =>
      unwrap(await documentRequestApi.setRequestable(subSchoolId!, templateId, requestable)),
  );
