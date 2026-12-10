import { Stack } from 'expo-router';

import { RequireSignedIn } from '@/features/auth/guard';

export default function OnboardingLayout() {
  return (
    <RequireSignedIn>
      <Stack screenOptions={{ headerShown: false }} />
    </RequireSignedIn>
  );
}
