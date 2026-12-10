import { Stack } from 'expo-router';

import { RequireRole } from '@/features/auth/guard';

/** Booking and visit screens, pushed over the patient tabs. */
export default function VisitsLayout() {
  return (
    <RequireRole role="patient">
      <Stack screenOptions={{ headerShown: false }} />
    </RequireRole>
  );
}
