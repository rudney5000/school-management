import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { handleApiError } from '@shared/lib';
import type { CommonError } from '@shared/helperClass/CommonError';
import { announcementApi } from '@entities/announcement/api/announcement.api';
import type {
  Announcement,
  AnnouncementAudiences,
  CreateAnnouncementDto,
} from '@entities/announcement/model/types';

/** The answer of a call, or the error as a message a person can read. */
function unwrap<T>(response: { IsSuccess: boolean; result: unknown }): T {
  if (response.IsSuccess) return response.result as T;
  throw new Error((response.result as CommonError).Message);
}

const keys = {
  all: ['announcements'] as const,
  audiences: ['announcements', 'audiences'] as const,
};

/** What the account may read: the school's, and those of its classes. */
export const useAnnouncements = (subSchoolId?: string) =>
  useQuery<Announcement[], Error>({
    queryKey: [...keys.all, subSchoolId],
    enabled: !!subSchoolId,
    queryFn: async () => unwrap(await announcementApi.list()),
  });

/** Whom this account may write to; only asked by those who write. */
export const useAudiences = (enabled: boolean) =>
  useQuery<AnnouncementAudiences, Error>({
    queryKey: keys.audiences,
    enabled,
    queryFn: async () => unwrap(await announcementApi.audiences()),
  });

export const usePublishAnnouncement = () => {
  const queryClient = useQueryClient();
  return useMutation<{ id: string }, Error, CreateAnnouncementDto>({
    mutationFn: async (dto) => unwrap(await announcementApi.create(dto)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.all }),
    onError: handleApiError,
  });
};

export const useRemoveAnnouncement = () => {
  const queryClient = useQueryClient();
  return useMutation<void, Error, string>({
    mutationFn: async (id) => unwrap(await announcementApi.remove(id)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.all }),
    onError: handleApiError,
  });
};
