import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { useCallback, useState } from 'react';

import { api, errorMessage, type Schemas } from '@/lib/api/client';

export type DoctorOnboarding = Schemas['DoctorOnboardingOut'];

export const DOCTOR_STEPS = [
  { key: 'about', route: '/onboarding/doctor/about', label: 'About you' },
  { key: 'specialty', route: '/onboarding/doctor/specialty', label: 'Specialty' },
  { key: 'registration', route: '/onboarding/doctor/registration', label: 'Registration' },
  { key: 'practice', route: '/onboarding/doctor/practice', label: 'Where you work' },
  { key: 'availability', route: '/onboarding/doctor/availability', label: 'Availability' },
] as const satisfies readonly { key: string; route: Href; label: string }[];

export type DoctorStepKey = (typeof DOCTOR_STEPS)[number]['key'];

export const DOCTOR_ONBOARDING_KEY = ['doctor-onboarding'] as const;

export function useDoctorOnboarding() {
  return useQuery({
    queryKey: DOCTOR_ONBOARDING_KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/doctor/onboarding');
      if (!data) throw new Error(errorMessage(error));
      return data;
    },
  });
}

export function useSpecialties() {
  return useQuery({
    queryKey: ['specialties'],
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await api.GET('/doctor/specialties');
      if (!data) throw new Error(errorMessage(error));
      return data;
    },
  });
}

type Result = { data?: DoctorOnboarding; error?: unknown };

export function useDoctorStep(step: DoctorStepKey) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const index = DOCTOR_STEPS.findIndex((s) => s.key === step);

  const run = useCallback(
    async (call: () => Promise<Result>, after?: (data: DoctorOnboarding) => Promise<void> | void) => {
      setBusy(true);
      setError(null);
      try {
        const { data, error: apiError } = await call();
        if (!data) {
          setError(errorMessage(apiError, 'Please check the highlighted answers.'));
          return;
        }
        queryClient.setQueryData(DOCTOR_ONBOARDING_KEY, data);
        if (after) await after(data);
        else router.push(DOCTOR_STEPS[index + 1]?.route ?? '/onboarding/doctor/status');
      } finally {
        setBusy(false);
      }
    },
    [index, queryClient],
  );

  return {
    run,
    busy,
    error,
    setError,
    progress: { current: index + 1, total: DOCTOR_STEPS.length, label: DOCTOR_STEPS[index]!.label },
  };
}
