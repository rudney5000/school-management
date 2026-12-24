import { useQuery } from '@tanstack/react-query';
import type { CommonError } from '@shared/helperClass/CommonError';
import { groupApi } from '@entities/group/api/group.api';
import type { GroupOverview } from '@entities/group/model/types';

/** The campuses of the group side by side over a school year. */
export const useGroupOverview = (year: string) =>
  useQuery<GroupOverview, Error>({
    queryKey: ['group', 'overview', year],
    queryFn: async () => {
      const response = await groupApi.overview(year);
      if (response.IsSuccess) return response.result as GroupOverview;
      throw new Error((response.result as CommonError).Message);
    },
  });
