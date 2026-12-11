import { Stack } from 'expo-router';

import { RequireRole } from '@/features/auth/guard';

/** The chat, full screen over the patient tabs (it has its own input bar). */
export default function AssistantLayout() {
  return (
    <RequireRole role="patient">
      <Stack screenOptions={{ headerShown: false }} />
    </RequireRole>
  );
}
