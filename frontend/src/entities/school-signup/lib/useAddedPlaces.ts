import { useQuery } from '@tanstack/react-query';
import { schoolSignupApi } from '@entities/school-signup/api/school-signup.api';
import type { AddedPlace } from '@entities/school-signup/model/types';

/** The places schools wrote in that the platform accepted; none when the call fails. */
export function useAddedPlaces(countryCode: string, enabled: boolean) {
  return useQuery<AddedPlace[]>({
    queryKey: ['added-places', countryCode],
    enabled,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const response = await schoolSignupApi.places(countryCode);
      return response.IsSuccess ? (response.result as AddedPlace[]) : [];
    },
  });
}
