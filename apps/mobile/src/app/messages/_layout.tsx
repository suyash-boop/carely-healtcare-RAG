import { Stack } from 'expo-router';

import { RequireRole } from '@/features/auth/guard';

/** Messages between patients and their doctors: the same screens for both. */
export default function MessagesLayout() {
  return (
    <RequireRole role={['patient', 'doctor']}>
      <Stack screenOptions={{ headerShown: false }} />
    </RequireRole>
  );
}
