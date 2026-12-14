import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAddedPlaces } from '@entities/school-signup';
import { mergeCities, type City } from './places';

/**
 * The places suggested for a country: those of public/geo (built by
 * scripts/geo/build-places.mjs from OpenStreetMap, not complete), and the ones
 * schools added that the platform accepted. Only suggestions: a failed load
 * leaves free typing.
 */
export function usePlaces(countryCode: string) {
  const enabled = !!countryCode && countryCode !== 'OTHER';
  const { data: mapped = [] } = useQuery<City[]>({
    queryKey: ['places', countryCode],
    enabled,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const response = await fetch(`${import.meta.env.BASE_URL}geo/${countryCode}.json`);
      if (!response.ok) return [];
      return ((await response.json()) as { cities: City[] }).cities;
    },
  });
  const { data: added = [] } = useAddedPlaces(countryCode, enabled);
  return useMemo(() => mergeCities(mapped, added), [mapped, added]);
}
