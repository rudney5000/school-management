import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { CommonError } from '@shared/helperClass/CommonError';
import { dataHistoryApi } from '@entities/data-history/api/data-history.api';
import type { HistoryPage } from '@entities/data-history/model/types';

export const useDataHistory = (subSchoolId: string | undefined, page: number) =>
  useQuery<HistoryPage, Error>({
    queryKey: ['data-history', subSchoolId, page],
    enabled: !!subSchoolId,
    staleTime: 0,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const response = await dataHistoryApi.list(subSchoolId!, page);
      if (response.IsSuccess) return response.result as HistoryPage;
      throw new Error((response.result as CommonError).Message);
    },
  });
