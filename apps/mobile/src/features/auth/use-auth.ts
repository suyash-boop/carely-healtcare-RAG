import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useCallback } from 'react';

import { api, refreshSession } from '@/lib/api/client';

import { usePendingSignIn } from './pending-sign-in';
import { routeFor } from './routing';
import { useSession, type Session } from './session-store';

/** Sign-in helpers shared by the auth and onboarding screens. */
export function useAuth() {
  const queryClient = useQueryClient();
  const user = useSession((s) => s.user);

  /** Store a new session and go wherever this person belongs. */
  const startSession = useCallback(async (session: Session) => {
    await useSession.getState().setSession(session);
    router.replace(routeFor(session.user));
  }, []);

  /** Re-read the account (status changes after onboarding steps) and go to the right place. */
  const reloadAndRoute = useCallback(async () => {
    const { data } = await api.GET('/me');
    if (data) {
      useSession.getState().setUser(data);
      router.replace(routeFor(data));
    }
  }, []);

  const signOut = useCallback(async () => {
    const { refreshToken, clear } = useSession.getState();
    if (refreshToken) {
      await api.POST('/auth/sign-out', { body: { refresh_token: refreshToken } }).catch(() => undefined);
    }
    await clear();
    usePendingSignIn.getState().clear();
    queryClient.clear();
    router.replace('/welcome');
  }, [queryClient]);

  /** Ends every session on every device (a lost phone, a shared computer), then this one. */
  const signOutEverywhere = useCallback(async () => {
    await api.POST('/auth/sign-out-everywhere').catch(() => undefined);
    await signOut();
  }, [signOut]);

  return { user, startSession, reloadAndRoute, signOut, signOutEverywhere };
}

/** On launch: restore the session from the stored refresh token, then load the account. */
export async function restoreSession(): Promise<void> {
  const refreshToken = await useSession.getState().hydrate();
  if (!refreshToken) return;
  const ok = await refreshSession();
  if (!ok) await useSession.getState().clear();
}
