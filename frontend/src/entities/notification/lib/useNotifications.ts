import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CommonError } from '@shared/helperClass/CommonError';
import { notificationApi } from '@entities/notification/api/notification.api';
import type { Inbox } from '@entities/notification/model/types';

const KEY = 'notification';
/** How often the application asks for news, while its tab is visible. */
const EVERY_MS = 60_000;

function unwrap<T>(response: { IsSuccess: boolean; result: unknown }): T {
  if (response.IsSuccess) return response.result as T;
  throw new Error((response.result as CommonError).Message);
}

/** The key holds the account: nobody sees another's cached notifications. */
export const useInbox = (account: string | null) =>
  useQuery<Inbox, Error>({
    queryKey: [KEY, account],
    enabled: !!account,
    refetchInterval: EVERY_MS,
    queryFn: async () => unwrap<Inbox>(await notificationApi.inbox()),
  });

export const useMarkRead = () => {
  const queryClient = useQueryClient();
  return useMutation<unknown, Error, string | 'all'>({
    mutationFn: async (id) =>
      unwrap(
        id === 'all' ? await notificationApi.markAllRead() : await notificationApi.markRead(id),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
};
