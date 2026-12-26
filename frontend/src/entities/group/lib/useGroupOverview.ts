import { useMutation, useQuery } from '@tanstack/react-query';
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

/** Hands a file to the browser to save. */
const saveFile = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/** Downloads the overview of a school year as a spreadsheet. */
export const useDownloadGroupSheet = () =>
  useMutation<void, Error, { year: string; locale: string }>({
    mutationFn: async ({ year, locale }) =>
      saveFile(await groupApi.overviewSheet(year, locale), `groupe-${year}.xlsx`),
  });
