import { useQuery } from '@tanstack/react-query';

import { api, type Schemas } from '@/lib/api/client';

export type Health = Schemas['HealthResponse'];

/** Polls the API's health endpoint. A 503 still carries a full health report. */
export function useHealth() {
  return useQuery({
    queryKey: ['system', 'health'],
    queryFn: async (): Promise<Health> => {
      const { data, error } = await api.GET('/health');
      if (data) return data;
      if (error) return error;
      throw new Error('The API returned an empty response.');
    },
    refetchInterval: 15_000,
  });
}
