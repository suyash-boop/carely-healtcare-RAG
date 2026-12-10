import { Redirect } from 'expo-router';

import { routeFor } from '@/features/auth/routing';
import { useSession } from '@/features/auth/session-store';

/** Launch gate: sends each person to sign-in, onboarding or their home. */
export default function Index() {
  const status = useSession((s) => s.status);
  const user = useSession((s) => s.user);
  if (status === 'loading') return null;
  return <Redirect href={status === 'signed_in' ? routeFor(user) : '/welcome'} />;
}
