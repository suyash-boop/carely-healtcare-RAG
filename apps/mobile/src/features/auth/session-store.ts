import { create } from 'zustand';

import type { Schemas } from '@/lib/api/client';

import { clearRefreshToken, loadRefreshToken, saveRefreshToken } from './token-storage';

export type User = Schemas['UserOut'];
export type Session = Schemas['SessionOut'];

type State = {
  status: 'loading' | 'signed_out' | 'signed_in';
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
};

type Actions = {
  /** Called once at start-up: reads the stored refresh token (the API client then refreshes). */
  hydrate: () => Promise<string | null>;
  setSession: (session: Session) => Promise<void>;
  setUser: (user: User) => void;
  clear: () => Promise<void>;
};

export const useSession = create<State & Actions>((set) => ({
  status: 'loading',
  user: null,
  accessToken: null,
  refreshToken: null,

  hydrate: async () => {
    const refreshToken = await loadRefreshToken();
    if (!refreshToken) set({ status: 'signed_out' });
    else set({ refreshToken });
    return refreshToken;
  },

  setSession: async (session) => {
    await saveRefreshToken(session.refresh_token);
    set({
      status: 'signed_in',
      user: session.user,
      accessToken: session.access_token,
      refreshToken: session.refresh_token,
    });
  },

  setUser: (user) => set({ user }),

  clear: async () => {
    await clearRefreshToken();
    set({ status: 'signed_out', user: null, accessToken: null, refreshToken: null });
  },
}));
