import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CommonError } from '@shared/helperClass/CommonError';
import { promotionApi } from '@entities/promotion/api/promotion.api';
import type { PromoteDto, PromotionResult, Roster } from '@entities/promotion/model/types';

/** The answer of a call, or the error as a message a person can read. */
function unwrap<T>(response: { IsSuccess: boolean; result: unknown }): T {
  if (response.IsSuccess) return response.result as T;
  throw new Error((response.result as CommonError).Message);
}

const keys = {
  all: ['promotions'] as const,
  roster: (classId?: string, year?: string) => ['promotions', classId, year] as const,
};

/** The students of a class for a year that ends, and where each already goes next. */
export const useRoster = (classId?: string, year?: string) =>
  useQuery<Roster, Error>({
    queryKey: keys.roster(classId, year),
    enabled: !!classId && !!year,
    queryFn: async () => unwrap(await promotionApi.roster(classId!, year!)),
  });

/** Enrolls the students who move on for the next year; the headcounts change with it. */
export const usePromote = () => {
  const queryClient = useQueryClient();
  return useMutation<PromotionResult, Error, PromoteDto>({
    mutationFn: async (dto) => unwrap(await promotionApi.promote(dto)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: keys.all });
      void queryClient.invalidateQueries({ queryKey: ['statistics'] });
    },
  });
};
