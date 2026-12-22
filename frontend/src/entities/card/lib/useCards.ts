import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CommonError } from '@shared/helperClass/CommonError';
import { handleApiError } from '@shared/lib';
import { cardApi } from '@entities/card/api/card.api';
import type { CardVerification, ClassCards, IssuedCards } from '@entities/card/model/types';

/** The answer of a call, or the error as a message a person can read. */
function unwrap<T>(response: { IsSuccess: boolean; result: unknown }): T {
  if (response.IsSuccess) return response.result as T;
  throw new Error((response.result as CommonError).Message);
}

const keys = {
  all: ['cards'] as const,
  class: (classId?: string) => ['cards', 'class', classId] as const,
};

export const useClassCards = (classId?: string) =>
  useQuery<ClassCards, Error>({
    queryKey: keys.class(classId),
    enabled: !!classId,
    queryFn: async () => unwrap(await cardApi.classCards(classId!)),
  });

/** Printing makes the cards exist: the lists are read again. */
export const useIssueCards = () => {
  const queryClient = useQueryClient();
  return useMutation<IssuedCards, Error, string[]>({
    mutationFn: async (studentIds) => unwrap(await cardApi.issue(studentIds)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.all }),
    onError: handleApiError,
  });
};

export const useRevokeCard = () => {
  const queryClient = useQueryClient();
  return useMutation<void, Error, string>({
    mutationFn: async (cardId) => unwrap<void>(await cardApi.revoke(cardId)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.all }),
    onError: handleApiError,
  });
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * What a QR code says about a card. `data` is null when no card has this id: a forged or
 * mistyped code is an answer, not an error. Only a network or server failure is an error.
 */
export const useCardVerification = (id: string) =>
  useQuery<CardVerification | null, Error>({
    queryKey: ['cards', 'verify', id],
    retry: 1,
    queryFn: async () => {
      if (!UUID.test(id)) return null;
      const response = await cardApi.verify(id);
      if (response.IsSuccess) return response.result as CardVerification;

      const error = response.result as CommonError;
      if (error.StatusCode === 404 || error.StatusCode === 400) return null;
      throw new Error(error.Message);
    },
  });
