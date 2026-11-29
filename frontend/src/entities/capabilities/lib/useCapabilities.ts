import { useQuery } from '@tanstack/react-query';
import { capabilitiesApi } from '@entities/capabilities/api/capabilities.api';
import { type Capabilities, CLOUD_CAPABILITIES } from '@entities/capabilities/model/types';

/**
 * What the API offers, read once per session: a server does not change mode
 * while it runs. Until it answers, or if it fails, everything stays on.
 */
export function useCapabilities(): Capabilities {
  const { data } = useQuery<Capabilities>({
    queryKey: ['capabilities'],
    queryFn: async () => {
      const response = await capabilitiesApi.get();
      if (!response.IsSuccess) throw new Error('capabilities unavailable');
      return response.result as Capabilities;
    },
    staleTime: Infinity,
    retry: 2,
  });

  return data ?? CLOUD_CAPABILITIES;
}
