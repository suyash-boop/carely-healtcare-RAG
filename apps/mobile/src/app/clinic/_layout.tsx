import { Stack } from 'expo-router';

import { RequireRole } from '@/features/auth/guard';

/** Patient screen, visit workspace and prescription writer, pushed over the doctor tabs. */
export default function ClinicLayout() {
  return (
    <RequireRole role="doctor">
      <Stack screenOptions={{ headerShown: false }} />
    </RequireRole>
  );
}
