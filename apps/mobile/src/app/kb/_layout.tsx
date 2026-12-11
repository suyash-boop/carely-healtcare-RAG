import { Stack } from 'expo-router';

import { RequireRole } from '@/features/auth/guard';

/** Collection detail, pushed over the admin tabs. */
export default function KnowledgeLayout() {
  return (
    <RequireRole role="admin">
      <Stack screenOptions={{ headerShown: false }} />
    </RequireRole>
  );
}
