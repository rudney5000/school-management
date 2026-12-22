import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { accountPhotoApi, type PersonKind } from '@entities/account-photo/api/account-photo.api';
import type { CommonError } from '@shared/helperClass/CommonError';

const FIVE_MINUTES = 5 * 60 * 1000;

/** The photo of whoever is signed in, or null; undefined while it loads. */
export const useMyPhoto = () =>
  useQuery<string | null, Error>({
    queryKey: ['account-photo', 'me'],
    staleTime: FIVE_MINUTES,
    retry: false,
    queryFn: async () => {
      const response = await accountPhotoApi.getMine();
      if (!response.IsSuccess) throw new Error((response.result as CommonError).Message);
      return response.result as string | null;
    },
  });

/** The photo of a teacher or a parent. Nothing is asked for a person without one. */
export const usePersonPhoto = (kind: PersonKind, id: string, hasPhoto: boolean | undefined) =>
  useQuery<string, Error>({
    queryKey: ['account-photo', kind, id],
    enabled: !!id && !!hasPhoto,
    staleTime: FIVE_MINUTES,
    retry: false,
    queryFn: async () => {
      const response = await accountPhotoApi.getOf(kind, id);
      if (!response.IsSuccess) throw new Error((response.result as CommonError).Message);
      return response.result as string;
    },
  });

function usePhotoMutation<T>(run: (variables: T) => ReturnType<typeof accountPhotoApi.removeMine>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (variables: T) => {
      const response = await run(variables);
      if (!response.IsSuccess) throw new Error((response.result as CommonError).Message);
    },
    onSuccess: () => {
      // Every avatar shows the new photo, and the lists say who has one.
      queryClient.invalidateQueries({ queryKey: ['account-photo'] });
      queryClient.invalidateQueries({ queryKey: ['student-photo'] });
      queryClient.invalidateQueries({ queryKey: ['teachers'] });
      queryClient.invalidateQueries({ queryKey: ['teacher'] });
      queryClient.invalidateQueries({ queryKey: ['parents'] });
      queryClient.invalidateQueries({ queryKey: ['parent'] });
      queryClient.invalidateQueries({ queryKey: ['students'] });
    },
  });
}

export const useSetMyPhoto = () =>
  usePhotoMutation((picture: Blob) => accountPhotoApi.setMine(picture));

export const useRemoveMyPhoto = () => usePhotoMutation(() => accountPhotoApi.removeMine());

export const useSetPersonPhoto = () =>
  usePhotoMutation(({ kind, id, picture }: { kind: PersonKind; id: string; picture: Blob }) =>
    accountPhotoApi.setFor(kind, id, picture),
  );

export const useRemovePersonPhoto = () =>
  usePhotoMutation(({ kind, id }: { kind: PersonKind; id: string }) =>
    accountPhotoApi.removeFor(kind, id),
  );

/** The photo of whoever is signed in, as an address for an image; undefined when there is none. */
export const useOwnPhotoUrl = () => useMyPhoto().data ?? undefined;
