import { Redirect } from 'expo-router';
import type { ReactNode } from 'react';

import { routeFor } from './routing';
import { useSession } from './session-store';

type Role = 'patient' | 'doctor' | 'admin';

/**
 * Keeps people on the screens that fit their account. Signed-out visitors go to welcome
 * (except in development, where screens can be previewed). Signed-in people whose role or
 * onboarding doesn't match are sent where they belong.
 */
export function RequireRole({ role, children }: { role: Role | Role[]; children: ReactNode }) {
  const status = useSession((s) => s.status);
  const user = useSession((s) => s.user);
  const allowed = Array.isArray(role) ? role : [role];
  if (status === 'signed_out') return __DEV__ ? <>{children}</> : <Redirect href="/welcome" />;
  if (status === 'signed_in' && (!allowed.includes(user?.role as Role) || user?.status !== 'complete')) {
    return <Redirect href={routeFor(user)} />;
  }
  return <>{children}</>;
}

export function RequireSignedIn({ children }: { children: ReactNode }) {
  const status = useSession((s) => s.status);
  if (status === 'signed_out') return <Redirect href="/welcome" />;
  return <>{children}</>;
}
