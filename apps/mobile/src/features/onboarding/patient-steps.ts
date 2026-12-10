import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { useCallback, useState } from 'react';

import { api, errorMessage, type Schemas } from '@/lib/api/client';

export type PatientOnboarding = Schemas['PatientOnboardingOut'];

export const PATIENT_STEPS = [
  { key: 'about', route: '/onboarding/patient/about', label: 'About you' },
  { key: 'body', route: '/onboarding/patient/body', label: 'Your body' },
  { key: 'history', route: '/onboarding/patient/history', label: 'Health history' },
  { key: 'allergies', route: '/onboarding/patient/allergies', label: 'Allergies' },
  { key: 'medicines', route: '/onboarding/patient/medicines', label: 'Medicines' },
  { key: 'lifestyle', route: '/onboarding/patient/lifestyle', label: 'Lifestyle' },
  { key: 'emergency_contact', route: '/onboarding/patient/emergency-contact', label: 'Emergency contact' },
  { key: 'consent', route: '/onboarding/patient/consent', label: 'Consent' },
] as const satisfies readonly { key: string; route: Href; label: string }[];

export type PatientStepKey = (typeof PATIENT_STEPS)[number]['key'];

export const PATIENT_ONBOARDING_KEY = ['patient-onboarding'] as const;

export function usePatientOnboarding(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: PATIENT_ONBOARDING_KEY,
    enabled: options.enabled ?? true,
    queryFn: async () => {
      const { data, error } = await api.GET('/patient/onboarding');
      if (!data) throw new Error(errorMessage(error));
      return data;
    },
  });
}

type Result = { data?: PatientOnboarding; error?: unknown };

/** Saves one step, stores the new progress and moves to the next step. */
export function usePatientStep(step: PatientStepKey) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const index = PATIENT_STEPS.findIndex((s) => s.key === step);
  const meta = PATIENT_STEPS[index]!;

  const run = useCallback(
    async (call: () => Promise<Result>, after?: (data: PatientOnboarding) => Promise<void> | void) => {
      setBusy(true);
      setError(null);
      try {
        const { data, error: apiError } = await call();
        if (!data) {
          setError(errorMessage(apiError, 'Please check the highlighted answers.'));
          return;
        }
        queryClient.setQueryData(PATIENT_ONBOARDING_KEY, data);
        if (after) await after(data);
        else router.push(PATIENT_STEPS[index + 1]?.route ?? '/onboarding/patient/consent');
      } finally {
        setBusy(false);
      }
    },
    [index, queryClient],
  );

  const skip = useCallback(
    () =>
      run(() =>
        api.POST('/patient/onboarding/skip/{step}', { params: { path: { step } } }),
      ),
    [run, step],
  );

  return {
    run,
    skip,
    busy,
    error,
    setError,
    progress: { current: index + 1, total: PATIENT_STEPS.length, label: meta.label },
  };
}
