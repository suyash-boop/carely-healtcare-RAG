import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Platform, Share } from 'react-native';

import { api, errorMessage, type Schemas } from '@/lib/api/client';

export type EmailPreferences = Schemas['Preferences'];
export type EmailPreferenceKey = keyof EmailPreferences;

export const settingsKeys = {
  preferences: ['me', 'preferences'] as const,
  copilotUsage: ['copilot', 'usage'] as const,
};

/** Which emails this person wants (all on unless they switched one off). */
export function useEmailPreferences() {
  return useQuery({
    queryKey: settingsKeys.preferences,
    queryFn: async () => {
      const { data, error } = await api.GET('/me/preferences');
      if (!data) throw new Error(errorMessage(error));
      return data;
    },
  });
}

/** Switches one email on or off: shown straight away, put back if saving fails. */
export function useSaveEmailPreference() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ key, value }: { key: EmailPreferenceKey; value: boolean }) => {
      const { data, error } = await api.PATCH('/me/preferences', { body: { [key]: value } });
      if (!data) throw new Error(errorMessage(error));
      return data;
    },
    onMutate: async ({ key, value }) => {
      await qc.cancelQueries({ queryKey: settingsKeys.preferences });
      const before = qc.getQueryData<EmailPreferences>(settingsKeys.preferences);
      if (before) qc.setQueryData<EmailPreferences>(settingsKeys.preferences, { ...before, [key]: value });
      return { before };
    },
    onError: (_e, _vars, context) => {
      if (context?.before) qc.setQueryData(settingsKeys.preferences, context.before);
    },
    onSuccess: (data) => qc.setQueryData(settingsKeys.preferences, data),
  });
}

/** The hospital's copilot spending today, shared by all doctors, and the daily cap. */
export function useCopilotUsage() {
  return useQuery({
    queryKey: settingsKeys.copilotUsage,
    queryFn: async () => {
      const { data, error } = await api.GET('/copilot/usage');
      if (!data) throw new Error(errorMessage(error));
      return data;
    },
  });
}

/**
 * A copy of everything the app holds about the patient, as JSON. On the web it downloads as a
 * file; on a phone it opens the share sheet (save to Files, email it to yourself, ...).
 * Returns 'downloaded' or 'shared'; throws with a readable message on failure.
 */
export async function exportMyData(shareTitle: string): Promise<'downloaded' | 'shared'> {
  const { data, error } = await api.GET('/me/export');
  if (!data) throw new Error(errorMessage(error));
  const json = JSON.stringify(data, null, 2);
  const day = new Date().toISOString().slice(0, 10);
  const filename = `my-health-data-${day}.json`;

  if (Platform.OS === 'web') {
    const doc = globalThis.document;
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = doc.createElement('a');
    link.href = url;
    link.download = filename;
    doc.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return 'downloaded';
  }
  await Share.share({ title: shareTitle, message: json });
  return 'shared';
}

/** Closes the patient's account for good. The caller signs out afterwards. */
export async function closeMyAccount(): Promise<void> {
  const { error, response } = await api.POST('/me/close', { body: { confirm: 'CLOSE' } });
  if (!response.ok) throw new Error(errorMessage(error));
}
