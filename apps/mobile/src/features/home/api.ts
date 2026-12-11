import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, errorMessage, type Schemas } from '@/lib/api/client';
import { i18n } from '@/lib/i18n';
import { visitKeys } from '@/features/visits/api';

export type MedicineToday = Schemas['MedicineToday'];
export type ReadingIn = Schemas['ReadingIn'];
export type ReadingKind = ReadingIn['kind'];

const MEDICINES_KEY = ['medicines-today'] as const;

function unwrap<T>({ data, error }: { data?: T; error?: unknown }): T {
  if (data === undefined) throw new Error(errorMessage(error, i18n.t('home:reading.checkNumbers')));
  return data;
}

export function useMedicinesToday(enabled: boolean) {
  return useQuery({
    queryKey: MEDICINES_KEY,
    enabled,
    queryFn: async () => unwrap(await api.GET('/patient/medicines/today')),
  });
}

/** Take or undo a dose; the list comes back updated, and the home gauge refreshes. */
export function useDose() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, undo }: { id: string; undo?: boolean }) => {
      const path = { params: { path: { medication_id: id } } };
      return unwrap(
        undo
          ? await api.DELETE('/patient/medicines/{medication_id}/doses/last', path)
          : await api.POST('/patient/medicines/{medication_id}/doses', path),
      );
    },
    onSuccess: (list) => {
      queryClient.setQueryData(MEDICINES_KEY, list);
      void queryClient.invalidateQueries({ queryKey: visitKeys.home });
    },
  });
}

export function useAddReading() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: ReadingIn) => unwrap(await api.POST('/patient/readings', { body })),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: visitKeys.home }),
  });
}
